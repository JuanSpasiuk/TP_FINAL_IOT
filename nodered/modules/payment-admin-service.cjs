'use strict';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MONEY = /^(?:0|[1-9][0-9]{0,15})(?:\.[0-9]{1,2})?$/;

class PaymentAdminServiceError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'PaymentAdminServiceError';
    this.code = code;
    this.status = status;
  }
}

function normalizeAmount(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!MONEY.test(text) || Number(text) <= 0) {
    throw new PaymentAdminServiceError('INVALID_AMOUNT', 'El importe debe ser un decimal positivo con hasta 2 posiciones.', 400);
  }
  const [whole, fraction = ''] = text.split('.');
  return `${whole}.${fraction.padEnd(2, '0')}`;
}

function toMinorUnits(value) {
  const [whole, fraction = ''] = String(value).split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}

function optionalText(value, field, maxLength) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.trim().length > maxLength) {
    throw new PaymentAdminServiceError('INVALID_INPUT', `El campo ${field} supera el formato permitido.`, 400);
  }
  const text = value.trim();
  return text || null;
}

function mapDatabaseError(error) {
  if (error instanceof PaymentAdminServiceError) return error;
  const mapped = {
    '23503': ['RELATED_RESOURCE', 'No se encontró el pedido o el usuario relacionado.', 404],
    '23514': ['INVALID_PAYMENT', 'Los datos no cumplen las reglas del pago.', 400],
  }[error?.code];
  return mapped ? new PaymentAdminServiceError(...mapped) : error;
}

function createPaymentAdminService(database) {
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

  async function currentTotals(client, orderId) {
    const result = await client.query(`
      SELECT
        COALESCE(sum(amount) FILTER (WHERE kind = 'PAYMENT' AND status = 'CONFIRMED'), 0)::numeric(18,2)::text AS paid,
        COALESCE(sum(amount) FILTER (WHERE kind = 'REFUND' AND status = 'CONFIRMED'), 0)::numeric(18,2)::text AS refunded,
        COALESCE(sum(amount) FILTER (WHERE kind = 'PAYMENT' AND status = 'PENDING'), 0)::numeric(18,2)::text AS pending_payment,
        COALESCE(sum(amount) FILTER (WHERE kind = 'REFUND' AND status = 'PENDING'), 0)::numeric(18,2)::text AS pending_refund
      FROM payments WHERE order_id = $1::uuid
    `, [orderId]);
    return result.rows[0];
  }

  async function audit(client, adminId, action, paymentId, details) {
    await client.query(`
      INSERT INTO audit_log(admin_user_id, action, resource_type, resource_id, outcome, details)
      VALUES ($1::uuid, $2, 'payment', $3::uuid, 'SUCCESS', $4::jsonb)
    `, [adminId, action, paymentId, JSON.stringify(details)]);
  }

  async function fetchPayment(client, paymentId) {
    const result = await client.query(`
      SELECT id::text AS id, order_id::text AS order_id, kind, status,
             amount::numeric(18,2)::text AS amount, currency, reference, note,
             idempotency_key::text AS idempotency_key, created_at, confirmed_at
      FROM payments WHERE id = $1::uuid
    `, [paymentId]);
    return result.rows[0] || null;
  }

  return Object.freeze({
    async createPayment({ adminId, orderId, kind, amount, currency, reference, note, idempotencyKey }) {
      if (typeof adminId !== 'string' || !UUID.test(adminId) || typeof orderId !== 'string' || !UUID.test(orderId)) {
        throw new PaymentAdminServiceError('INVALID_INPUT', 'El identificador no es válido.', 400);
      }
      if (!UUID.test(idempotencyKey || '')) {
        throw new PaymentAdminServiceError('IDEMPOTENCY_KEY_REQUIRED', 'La clave de idempotencia no es válida.', 400);
      }
      if (!['PAYMENT', 'REFUND'].includes(kind)) {
        throw new PaymentAdminServiceError('INVALID_KIND', 'El tipo debe ser PAYMENT o REFUND.', 400);
      }
      const normalizedAmount = normalizeAmount(amount);
      const normalizedCurrency = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
      if (!/^[A-Z]{3}$/.test(normalizedCurrency)) {
        throw new PaymentAdminServiceError('INVALID_CURRENCY', 'La moneda debe ser un código de 3 letras.', 400);
      }
      const normalizedReference = optionalText(reference, 'referencia', 160);
      const normalizedNote = optionalText(note, 'nota', 500);

      return transaction(async (client) => {
        const duplicateResult = await client.query(`
          SELECT id::text AS id, order_id::text AS order_id, kind,
                 amount::numeric(18,2)::text AS amount, currency, reference, note
          FROM payments WHERE idempotency_key = $1::uuid FOR UPDATE
        `, [idempotencyKey]);
        if (duplicateResult.rowCount) {
          const prior = duplicateResult.rows[0];
          const same = prior.order_id === orderId && prior.kind === kind && prior.amount === normalizedAmount
            && prior.currency === normalizedCurrency && prior.reference === normalizedReference && prior.note === normalizedNote;
          if (!same) throw new PaymentAdminServiceError('IDEMPOTENCY_CONFLICT', 'La clave ya se usó con otros datos.', 409);
          return fetchPayment(client, prior.id);
        }

        const orderResult = await client.query(`
          SELECT id::text AS id, status, currency, total_amount::numeric(18,2)::text AS total_amount
          FROM orders WHERE id = $1::uuid FOR UPDATE
        `, [orderId]);
        const order = orderResult.rows[0];
        if (!order) throw new PaymentAdminServiceError('NOT_FOUND', 'No se encontró el pedido.', 404);
        if (!['CONFIRMED', 'DELIVERED'].includes(order.status)) {
          throw new PaymentAdminServiceError('ORDER_NOT_PAYABLE', 'Solo se pueden registrar pagos en pedidos confirmados o entregados.', 409);
        }
        if (normalizedCurrency !== order.currency) {
          throw new PaymentAdminServiceError('CURRENCY_MISMATCH', 'La moneda debe coincidir con la del pedido.', 409);
        }

        const totals = await currentTotals(client, orderId);
        const value = toMinorUnits(normalizedAmount);
        if (kind === 'REFUND') {
          const available = toMinorUnits(totals.paid) - toMinorUnits(totals.refunded) - toMinorUnits(totals.pending_refund);
          if (value > available) {
            throw new PaymentAdminServiceError('REFUND_EXCEEDS_PAID', 'El reembolso supera el importe confirmado disponible.', 409);
          }
        } else {
          const allowAdvance = await client.query(`
            SELECT COALESCE(setting_value = 'true'::jsonb, false) AS allowed
            FROM business_settings WHERE setting_key = 'allow_advance_payment'
          `);
          const totalPaid = toMinorUnits(totals.paid) - toMinorUnits(totals.refunded) + toMinorUnits(totals.pending_payment);
          if (!allowAdvance.rows[0]?.allowed && totalPaid + value > toMinorUnits(order.total_amount)) {
            throw new PaymentAdminServiceError('PAYMENT_EXCEEDS_BALANCE', 'El pago supera el saldo pendiente del pedido.', 409);
          }
        }

        const inserted = await client.query(`
          INSERT INTO payments(order_id, kind, status, amount, currency, reference, note, created_by_admin, idempotency_key)
          VALUES ($1::uuid, $2, 'PENDING', $3::numeric, $4, $5, $6, $7::uuid, $8::uuid)
          ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
          RETURNING id::text AS id
        `, [orderId, kind, normalizedAmount, normalizedCurrency, normalizedReference, normalizedNote, adminId, idempotencyKey]);
        if (!inserted.rowCount) {
          const existing = await client.query(`
            SELECT id::text AS id, order_id::text AS order_id, kind,
                   amount::numeric(18,2)::text AS amount, currency, reference, note
            FROM payments WHERE idempotency_key = $1::uuid
          `, [idempotencyKey]);
          const prior = existing.rows[0];
          const same = prior && prior.order_id === orderId && prior.kind === kind && prior.amount === normalizedAmount
            && prior.currency === normalizedCurrency && prior.reference === normalizedReference && prior.note === normalizedNote;
          if (!same) throw new PaymentAdminServiceError('IDEMPOTENCY_CONFLICT', 'La clave ya se usó con otros datos.', 409);
          return fetchPayment(client, prior.id);
        }
        await audit(client, adminId, 'PAYMENT_RECORDED', inserted.rows[0].id, { kind, amount: normalizedAmount, currency: normalizedCurrency });
        return fetchPayment(client, inserted.rows[0].id);
      });
    },

    async updateStatus({ adminId, paymentId, status }) {
      if (typeof adminId !== 'string' || !UUID.test(adminId) || typeof paymentId !== 'string' || !UUID.test(paymentId)) {
        throw new PaymentAdminServiceError('INVALID_INPUT', 'El identificador no es válido.', 400);
      }
      if (!['CONFIRMED', 'REJECTED'].includes(status)) {
        throw new PaymentAdminServiceError('INVALID_STATUS', 'El estado debe ser CONFIRMED o REJECTED.', 400);
      }

      return transaction(async (client) => {
        const currentResult = await client.query(`
          SELECT id::text AS id, order_id::text AS order_id, kind, status,
                 amount::numeric(18,2)::text AS amount, currency
          FROM payments WHERE id = $1::uuid
        `, [paymentId]);
        const payment = currentResult.rows[0];
        if (!payment) throw new PaymentAdminServiceError('NOT_FOUND', 'No se encontró el movimiento.', 404);
        const orderResult = await client.query(`
          SELECT status, total_amount::numeric(18,2)::text AS total_amount
          FROM orders WHERE id = $1::uuid FOR UPDATE
        `, [payment.order_id]);
        const order = orderResult.rows[0];
        if (!order) throw new PaymentAdminServiceError('NOT_FOUND', 'No se encontró el pedido relacionado.', 404);
        const lockedResult = await client.query(`
          SELECT id::text AS id, status, kind, amount::numeric(18,2)::text AS amount
          FROM payments WHERE id = $1::uuid FOR UPDATE
        `, [paymentId]);
        const locked = lockedResult.rows[0];
        if (locked.status === status) return fetchPayment(client, paymentId);
        if (locked.status !== 'PENDING') {
          throw new PaymentAdminServiceError('INVALID_TRANSITION', 'Solo un movimiento pendiente puede confirmarse o rechazarse.', 409);
        }

        if (status === 'CONFIRMED') {
          if (!['CONFIRMED', 'DELIVERED'].includes(order.status)) {
            throw new PaymentAdminServiceError('ORDER_NOT_PAYABLE', 'No se puede confirmar un movimiento de un pedido no vigente.', 409);
          }
          const totals = await currentTotals(client, payment.order_id);
          const value = toMinorUnits(locked.amount);
          if (locked.kind === 'PAYMENT') {
            const setting = await client.query(`
              SELECT COALESCE(setting_value = 'true'::jsonb, false) AS allowed
              FROM business_settings WHERE setting_key = 'allow_advance_payment'
            `);
            const net = toMinorUnits(totals.paid) - toMinorUnits(totals.refunded);
            if (!setting.rows[0]?.allowed && net + value > toMinorUnits(order.total_amount)) {
              throw new PaymentAdminServiceError('PAYMENT_EXCEEDS_BALANCE', 'No se puede confirmar: supera el saldo del pedido.', 409);
            }
          } else {
            const available = toMinorUnits(totals.paid) - toMinorUnits(totals.refunded);
            if (value > available) {
              throw new PaymentAdminServiceError('REFUND_EXCEEDS_PAID', 'No se puede confirmar el reembolso por encima de lo pagado.', 409);
            }
          }
        }

        await client.query(`
          UPDATE payments
          SET status = $1,
              confirmed_at = CASE WHEN $1 = 'CONFIRMED' THEN now() ELSE NULL END
          WHERE id = $2::uuid
        `, [status, paymentId]);
        await audit(client, adminId, status === 'CONFIRMED' ? 'PAYMENT_CONFIRMED' : 'PAYMENT_REJECTED', paymentId, {
          kind: locked.kind, amount: locked.amount, status,
        });
        return fetchPayment(client, paymentId);
      });
    },
  });
}

module.exports = { createPaymentAdminService, PaymentAdminServiceError, normalizeAmount };
