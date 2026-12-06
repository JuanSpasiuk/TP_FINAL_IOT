'use strict';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class CustomerAdminServiceError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'CustomerAdminServiceError';
    this.code = code;
    this.status = status;
  }
}

function parseCursor(cursor) {
  if (cursor === undefined || cursor === null || cursor === '') return null;
  if (typeof cursor !== 'string' || cursor.length > 512 || !/^[A-Za-z0-9_-]+$/.test(cursor)) {
    throw new CustomerAdminServiceError('INVALID_CURSOR', 'El cursor de paginación no es válido.', 400);
  }
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.createdAt !== 'string' || !Number.isFinite(Date.parse(parsed.createdAt))
        || typeof parsed.id !== 'string' || !UUID.test(parsed.id)) throw new Error('invalid cursor fields');
    return { createdAt: new Date(parsed.createdAt).toISOString(), id: parsed.id };
  } catch {
    throw new CustomerAdminServiceError('INVALID_CURSOR', 'El cursor de paginación no es válido.', 400);
  }
}

function encodeCursor(row) {
  return Buffer.from(JSON.stringify({ createdAt: row.created_at.toISOString(), id: row.id }), 'utf8').toString('base64url');
}

function assertLimit(limit) {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new CustomerAdminServiceError('INVALID_LIMIT', 'El límite debe estar entre 1 y 100.', 400);
  }
}

function createCustomerAdminService(database) {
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
      throw error;
    } finally {
      client.release();
    }
  }

  return Object.freeze({
    async listCustomers({ query = '', limit = 25, cursor = null } = {}) {
      if (typeof query !== 'string' || query.length > 100) {
        throw new CustomerAdminServiceError('INVALID_QUERY', 'La búsqueda debe tener hasta 100 caracteres.', 400);
      }
      assertLimit(limit);
      const search = query.trim();
      const position = parseCursor(cursor);
      const result = await database.query(`
        SELECT c.id::text AS id, c.display_name, c.phone_e164, c.active, c.created_at,
               c.updated_at, count(o.id)::integer AS order_count, max(o.created_at) AS last_order_at
        FROM customers AS c
        LEFT JOIN orders AS o ON o.customer_id = c.id
        WHERE c.deleted_at IS NULL
          AND ($1::text = ''
            OR strpos(lower(COALESCE(c.display_name, '')), lower($1)) > 0
            OR strpos(c.phone_e164, $1) > 0)
          AND ($2::timestamptz IS NULL OR (c.created_at, c.id) < ($2::timestamptz, $3::uuid))
        GROUP BY c.id
        ORDER BY c.created_at DESC, c.id DESC
        LIMIT $4
      `, [search, position?.createdAt ?? null, position?.id ?? null, limit + 1]);

      const hasMore = result.rows.length > limit;
      const rows = hasMore ? result.rows.slice(0, limit) : result.rows;
      return Object.freeze({
        items: rows.map(({ created_at, last_order_at, ...row }) => ({
          ...row,
          created_at: created_at.toISOString(),
          updated_at: row.updated_at.toISOString(),
          last_order_at: last_order_at ? last_order_at.toISOString() : null,
        })),
        nextCursor: hasMore ? encodeCursor(rows[rows.length - 1]) : null,
      });
    },

    async getCustomerHistory({ customerId, limit = 25, cursor = null } = {}) {
      if (typeof customerId !== 'string' || !UUID.test(customerId)) {
        throw new CustomerAdminServiceError('INVALID_INPUT', 'El identificador del cliente no es válido.', 400);
      }
      assertLimit(limit);
      const position = parseCursor(cursor);
      const customerResult = await database.query(`
        SELECT id::text AS id, display_name, phone_e164, active, created_at, updated_at
        FROM customers
        WHERE id = $1::uuid AND deleted_at IS NULL
        LIMIT 1
      `, [customerId]);
      const customer = customerResult.rows[0];
      if (!customer) throw new CustomerAdminServiceError('NOT_FOUND', 'No se encontró el cliente.', 404);

      const ordersResult = await database.query(`
        SELECT o.id::text AS id, o.status, o.delivery_date,
               o.total_amount::text AS total_amount, o.currency, o.created_at,
               (SELECT count(*)::integer FROM order_items AS oi WHERE oi.order_id = o.id) AS item_count,
               (SELECT (COALESCE(sum(p.amount) FILTER (WHERE p.kind = 'PAYMENT' AND p.status = 'CONFIRMED'), 0)
                      - COALESCE(sum(p.amount) FILTER (WHERE p.kind = 'REFUND' AND p.status = 'CONFIRMED'), 0))
                       ::numeric(18,2)::text
                FROM payments AS p WHERE p.order_id = o.id) AS net_paid
        FROM orders AS o
        WHERE o.customer_id = $1::uuid
          AND ($2::timestamptz IS NULL OR (o.created_at, o.id) < ($2::timestamptz, $3::uuid))
        ORDER BY o.created_at DESC, o.id DESC
        LIMIT $4
      `, [customerId, position?.createdAt ?? null, position?.id ?? null, limit + 1]);

      const hasMore = ordersResult.rows.length > limit;
      const orders = hasMore ? ordersResult.rows.slice(0, limit) : ordersResult.rows;
      return Object.freeze({
        customer: {
          ...customer,
          created_at: customer.created_at.toISOString(),
          updated_at: customer.updated_at.toISOString(),
        },
        orders: orders.map(({ created_at, ...order }) => ({ ...order, created_at: created_at.toISOString() })),
        nextCursor: hasMore ? encodeCursor(orders[orders.length - 1]) : null,
      });
    },

    async updateCustomer({ adminId, customerId, displayName, expectedDisplayName } = {}) {
      if (typeof adminId !== 'string' || !UUID.test(adminId) || typeof customerId !== 'string' || !UUID.test(customerId)) {
        throw new CustomerAdminServiceError('INVALID_INPUT', 'El identificador no es válido.', 400);
      }
      if (displayName !== null && typeof displayName !== 'string') {
        throw new CustomerAdminServiceError('INVALID_NAME', 'El nombre no es válido.', 400);
      }
      if (expectedDisplayName !== null && typeof expectedDisplayName !== 'string') {
        throw new CustomerAdminServiceError('INVALID_VERSION', 'El nombre esperado no es válido.', 400);
      }
      const normalizedName = typeof displayName === 'string' ? displayName.trim() || null : null;
      if (normalizedName && normalizedName.length > 150) {
        throw new CustomerAdminServiceError('INVALID_NAME', 'El nombre debe tener hasta 150 caracteres.', 400);
      }

      return transaction(async (client) => {
        const currentResult = await client.query(`
          SELECT id::text AS id, display_name, phone_e164, active, created_at, updated_at
          FROM customers
          WHERE id = $1::uuid AND deleted_at IS NULL
          FOR UPDATE
        `, [customerId]);
        const current = currentResult.rows[0];
        if (!current) throw new CustomerAdminServiceError('NOT_FOUND', 'No se encontró el cliente.', 404);
        if (current.display_name !== expectedDisplayName) {
          throw new CustomerAdminServiceError('VERSION_CONFLICT', 'El cliente cambió; actualiza la lista antes de guardar.', 409);
        }
        if (current.display_name === normalizedName) return current;

        const updatedResult = await client.query(`
          UPDATE customers
          SET display_name = $1, updated_at = now()
          WHERE id = $2::uuid
          RETURNING id::text AS id, display_name, phone_e164, active, created_at, updated_at
        `, [normalizedName, customerId]);
        const updated = updatedResult.rows[0];
        await client.query(`
          INSERT INTO audit_log(admin_user_id, action, resource_type, resource_id, outcome, details)
          VALUES ($1::uuid, 'CUSTOMER_NAME_UPDATED', 'customer', $2::uuid, 'SUCCESS', $3::jsonb)
        `, [adminId, customerId, JSON.stringify({ fields: ['display_name'] })]);
        return {
          ...updated,
          created_at: updated.created_at.toISOString(),
          updated_at: updated.updated_at.toISOString(),
        };
      });
    },
  });
}

module.exports = { createCustomerAdminService, CustomerAdminServiceError };
