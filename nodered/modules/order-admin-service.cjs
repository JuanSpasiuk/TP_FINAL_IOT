'use strict';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ORDER_STATES = Object.freeze(['DRAFT', 'PENDING_CONFIRMATION', 'CONFIRMED', 'CANCELLED', 'DELIVERED']);
const ADMIN_TRANSITIONS = Object.freeze({
  DRAFT: ['CANCELLED'],
  PENDING_CONFIRMATION: ['CANCELLED'],
  CONFIRMED: ['CANCELLED', 'DELIVERED'],
  CANCELLED: [],
  DELIVERED: [],
});

class OrderAdminServiceError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'OrderAdminServiceError';
    this.code = code;
    this.status = status;
  }
}

function parseCursor(cursor) {
  if (cursor === undefined || cursor === null || cursor === '') return null;
  if (typeof cursor !== 'string' || cursor.length > 512 || !/^[A-Za-z0-9_-]+$/.test(cursor)) {
    throw new OrderAdminServiceError('INVALID_CURSOR', 'El cursor de paginación no es válido.', 400);
  }
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.createdAt !== 'string' || !Number.isFinite(Date.parse(parsed.createdAt))
        || typeof parsed.id !== 'string' || !UUID.test(parsed.id)) throw new Error('invalid cursor fields');
    return { createdAt: new Date(parsed.createdAt).toISOString(), id: parsed.id };
  } catch {
    throw new OrderAdminServiceError('INVALID_CURSOR', 'El cursor de paginación no es válido.', 400);
  }
}

function encodeCursor(order) {
  return Buffer.from(JSON.stringify({ createdAt: order.created_at.toISOString(), id: order.id }), 'utf8').toString('base64url');
}

function mapDatabaseError(error) {
  if (error instanceof OrderAdminServiceError) return error;
  const mapped = {
    '23514': ['INVALID_STATE', 'El estado solicitado no cumple las reglas del pedido.', 409],
    '23503': ['RELATED_RESOURCE', 'No se pudo completar la operación por una referencia relacionada.', 409],
  }[error?.code];
  return mapped ? new OrderAdminServiceError(...mapped) : error;
}

function createOrderAdminService(database) {
  if (!database || typeof database.query !== 'function' || typeof database.connect !== 'function') {
    throw new TypeError('Se requiere un pool PostgreSQL con query() y connect()');
  }

  async function transaction(work) {
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw mapDatabaseError(error);
    } finally {
      client.release();
    }
  }

  return Object.freeze({
    async listOrders({ status = null, limit = 25, cursor = null } = {}) {
      if (status !== null && !ORDER_STATES.includes(status)) {
        throw new OrderAdminServiceError('INVALID_STATUS', 'El filtro de estado no es válido.', 400);
      }
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        throw new OrderAdminServiceError('INVALID_LIMIT', 'El límite debe estar entre 1 y 100.', 400);
      }
      const position = parseCursor(cursor);
      const result = await database.query(`
        SELECT o.id::text AS id, o.status, o.delivery_date, o.fulfillment_method,
               o.payment_method, o.total_amount::text AS total_amount,
               o.currency, o.version, o.created_at, c.display_name, c.phone_e164,
               (SELECT count(*)::integer FROM order_items AS oi WHERE oi.order_id = o.id) AS item_count
        FROM orders AS o
        JOIN customers AS c ON c.id = o.customer_id
        WHERE ($1::text IS NULL OR o.status = $1)
          AND ($2::timestamptz IS NULL OR (o.created_at, o.id) < ($2::timestamptz, $3::uuid))
        ORDER BY o.created_at DESC, o.id DESC
        LIMIT $4
      `, [status, position?.createdAt ?? null, position?.id ?? null, limit + 1]);

      const hasMore = result.rows.length > limit;
      const rows = hasMore ? result.rows.slice(0, limit) : result.rows;
      return Object.freeze({
        items: rows.map(({ created_at, ...row }) => ({ ...row, created_at: created_at.toISOString() })),
        nextCursor: hasMore ? encodeCursor(rows[rows.length - 1]) : null,
      });
    },

    async getOrder(orderId) {
      if (typeof orderId !== 'string' || !UUID.test(orderId)) {
        throw new OrderAdminServiceError('INVALID_INPUT', 'El identificador del pedido no es válido.', 400);
      }
      const orderResult = await database.query(`
        SELECT o.id::text AS id, o.status, o.delivery_date, o.fulfillment_method,
               o.delivery_address, o.payment_method, o.notes, o.currency,
               o.total_amount::text AS total_amount, o.version, o.created_at,
               o.confirmed_at, o.cancelled_at, o.delivered_at,
               c.id::text AS customer_id, c.display_name AS customer_name, c.phone_e164
        FROM orders AS o
        JOIN customers AS c ON c.id = o.customer_id
        WHERE o.id = $1::uuid
        LIMIT 1
      `, [orderId]);
      const order = orderResult.rows[0];
      if (!order) throw new OrderAdminServiceError('NOT_FOUND', 'No se encontró el pedido.', 404);

      const [itemsResult, paymentsResult, paymentSummaryResult] = await Promise.all([
        database.query(`
          SELECT id::text AS id, variant_id::text AS variant_id,
                 product_name_snapshot, variant_name_snapshot, unit_label_snapshot,
                 quantity::text AS quantity, unit_price::text AS unit_price,
                 currency, subtotal::text AS subtotal
          FROM order_items WHERE order_id = $1::uuid ORDER BY created_at, id
        `, [orderId]),
        database.query(`
          SELECT id::text AS id, kind, status, amount::text AS amount, currency,
                 reference, note, created_at, confirmed_at
          FROM payments WHERE order_id = $1::uuid ORDER BY created_at, id
        `, [orderId]),
        database.query(`
          SELECT
            COALESCE(sum(p.amount) FILTER (WHERE p.kind = 'PAYMENT' AND p.status = 'CONFIRMED'), 0)::numeric(18,2)::text AS paid,
            COALESCE(sum(p.amount) FILTER (WHERE p.kind = 'REFUND' AND p.status = 'CONFIRMED'), 0)::numeric(18,2)::text AS refunded,
            COALESCE(sum(p.amount) FILTER (WHERE p.kind = 'PAYMENT' AND p.status = 'PENDING'), 0)::numeric(18,2)::text AS pending,
            (COALESCE(sum(p.amount) FILTER (WHERE p.kind = 'PAYMENT' AND p.status = 'CONFIRMED'), 0)
              - COALESCE(sum(p.amount) FILTER (WHERE p.kind = 'REFUND' AND p.status = 'CONFIRMED'), 0)
            )::numeric(18,2)::text AS net_paid,
            (o.total_amount
              - COALESCE(sum(p.amount) FILTER (WHERE p.kind = 'PAYMENT' AND p.status = 'CONFIRMED'), 0)
              + COALESCE(sum(p.amount) FILTER (WHERE p.kind = 'REFUND' AND p.status = 'CONFIRMED'), 0)
            )::numeric(18,2)::text AS balance
          FROM orders AS o
          LEFT JOIN payments AS p ON p.order_id = o.id
          WHERE o.id = $1::uuid
          GROUP BY o.total_amount
        `, [orderId]),
      ]);
      return Object.freeze({
        ...order,
        items: itemsResult.rows,
        payments: paymentsResult.rows,
        paymentSummary: paymentSummaryResult.rows[0],
      });
    },

    async updateStatus({ adminId, orderId, status, expectedVersion }) {
      if (typeof adminId !== 'string' || !UUID.test(adminId) || typeof orderId !== 'string' || !UUID.test(orderId)) {
        throw new OrderAdminServiceError('INVALID_INPUT', 'El identificador no es válido.', 400);
      }
      if (!ORDER_STATES.includes(status)) {
        throw new OrderAdminServiceError('INVALID_STATUS', 'El nuevo estado no es válido.', 400);
      }
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
        throw new OrderAdminServiceError('INVALID_VERSION', 'La versión del pedido no es válida.', 400);
      }

      return transaction(async (client) => {
        const currentResult = await client.query(`
          SELECT id::text AS id, status, version
          FROM orders WHERE id = $1::uuid FOR UPDATE
        `, [orderId]);
        const current = currentResult.rows[0];
        if (!current) throw new OrderAdminServiceError('NOT_FOUND', 'No se encontró el pedido.', 404);
        if (current.status === status) return current;
        if (current.version !== expectedVersion) {
          throw new OrderAdminServiceError('VERSION_CONFLICT', 'El pedido cambió; actualiza la lista antes de reintentar.', 409);
        }
        if (!ADMIN_TRANSITIONS[current.status]?.includes(status)) {
          throw new OrderAdminServiceError('INVALID_TRANSITION', 'Ese cambio de estado no está permitido.', 409);
        }
        if (status === 'CANCELLED') {
          const balanceResult = await client.query(`
            SELECT COALESCE(sum(amount) FILTER (WHERE kind = 'PAYMENT' AND status = 'CONFIRMED'), 0)
                 - COALESCE(sum(amount) FILTER (WHERE kind = 'REFUND' AND status = 'CONFIRMED'), 0) > 0 AS has_unreturned_payment
            FROM payments WHERE order_id = $1::uuid
          `, [orderId]);
          if (balanceResult.rows[0]?.has_unreturned_payment) {
            throw new OrderAdminServiceError('REFUND_REQUIRED', 'Confirma el reembolso del saldo pagado antes de cancelar el pedido.', 409);
          }
          // Draft cancellations have no deduction; confirmed orders return only
          // the inventory movements previously recorded for that order.
          await client.query('SELECT public.restore_order_stock_on_cancel($1::uuid)', [orderId]);
        }

        const updatedResult = await client.query(`
          UPDATE orders
          SET status = $1,
              cancelled_at = CASE WHEN $1 = 'CANCELLED' THEN now() ELSE cancelled_at END,
              delivered_at = CASE WHEN $1 = 'DELIVERED' THEN now() ELSE delivered_at END,
              updated_at = now(),
              version = version + 1
          WHERE id = $2::uuid
          RETURNING id::text AS id, status, version, updated_at
        `, [status, orderId]);
        const updated = updatedResult.rows[0];
        await client.query(`
          INSERT INTO audit_log(admin_user_id, action, resource_type, resource_id, outcome, details)
          VALUES ($1::uuid, 'ORDER_STATUS_UPDATED', 'order', $2::uuid, 'SUCCESS', $3::jsonb)
        `, [adminId, orderId, JSON.stringify({ previousStatus: current.status, newStatus: status, version: updated.version })]);
        if (current.status !== 'DRAFT') {
          const messageType = status === 'CANCELLED' ? 'ORDER_CANCELLED' : 'ORDER_DELIVERED';
          const messageText = status === 'CANCELLED'
            ? 'Tu pedido fue cancelado. Si tienes dudas, comunícate con el negocio.'
            : 'Tu pedido fue marcado como entregado. ¡Gracias por tu compra!';
          await client.query(`
            INSERT INTO outbound_messages(idempotency_key, customer_id, destination_e164, message_type, message_text)
            SELECT 'order-status:' || o.id::text || ':' || $2::text,
                   o.customer_id, c.phone_e164, $3, $4
            FROM orders AS o
            JOIN customers AS c ON c.id = o.customer_id
            WHERE o.id = $1::uuid
            ON CONFLICT (idempotency_key) DO NOTHING
          `, [orderId, status, messageType, messageText]);
        }
        return updated;
      });
    },
  });
}

module.exports = { createOrderAdminService, OrderAdminServiceError, ORDER_STATES };
