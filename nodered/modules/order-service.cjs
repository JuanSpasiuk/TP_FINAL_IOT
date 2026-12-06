'use strict';

const E164 = /^\+[1-9][0-9]{1,14}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const QUANTITY = /^(?:0|[1-9][0-9]{0,8})(?:\.[0-9]{1,3})?$/;

class OrderServiceError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'OrderServiceError';
    this.code = code;
    this.status = status;
  }
}

function assertUuid(value, field) {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new OrderServiceError('INVALID_INPUT', `Identificador ${field} inválido.`, 400);
  }
}

function normalizeQuantity(value) {
  const text = typeof value === 'number' ? String(value) : value;
  if (typeof text !== 'string' || !QUANTITY.test(text)) {
    throw new OrderServiceError('INVALID_QUANTITY', 'La cantidad debe ser positiva y tener hasta 3 decimales.', 400);
  }
  const [whole, fraction = ''] = text.split('.');
  const milliunits = BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'));
  if (milliunits <= 0n) {
    throw new OrderServiceError('INVALID_QUANTITY', 'La cantidad debe ser mayor que cero.', 400);
  }
  return `${whole}.${fraction.padEnd(3, '0')}`;
}

function mapDatabaseError(error) {
  const mapped = {
    '22023': ['INVALID_INPUT', 'Los datos enviados no son válidos.', 400],
    'P0002': ['NOT_FOUND', 'No se encontró el pedido o producto disponible.', 404],
    '55000': ['INVALID_STATE', 'El pedido no admite esa operación en su estado actual.', 409],
    '40001': ['VERSION_CONFLICT', 'El pedido cambió; actualiza el detalle antes de reintentar.', 409],
  }[error?.code];
  if (!mapped) return error;
  return new OrderServiceError(...mapped);
}

function createOrderService(database) {
  if (!database || typeof database.query !== 'function') throw new TypeError('Se requiere un cliente con query()');

  return Object.freeze({
    async getOrCreateDraft({ phoneE164, displayName = null, currency = 'ARS' }) {
      if (typeof phoneE164 !== 'string' || !E164.test(phoneE164)) {
        throw new OrderServiceError('INVALID_PHONE', 'El teléfono no tiene formato E.164.', 400);
      }
      if (displayName !== null && (typeof displayName !== 'string' || displayName.length > 150)) {
        throw new OrderServiceError('INVALID_NAME', 'El nombre supera el máximo permitido.', 400);
      }
      if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
        throw new OrderServiceError('INVALID_CURRENCY', 'La moneda debe ser un código ISO de 3 letras.', 400);
      }
      try {
        const result = await database.query(
          'SELECT public.get_or_create_customer_draft($1, $2, $3) AS order_id',
          [phoneE164, displayName, currency],
        );
        return result.rows[0].order_id;
      } catch (error) { throw mapDatabaseError(error); }
    },

    async addVariant({ customerId, orderId, variantId, quantity }) {
      assertUuid(customerId, 'cliente');
      assertUuid(orderId, 'pedido');
      assertUuid(variantId, 'variante');
      const normalizedQuantity = normalizeQuantity(quantity);
      try {
        const result = await database.query(
          'SELECT public.add_variant_to_draft($1::uuid, $2::uuid, $3::uuid, $4::numeric) AS total_amount',
          [customerId, orderId, variantId, normalizedQuantity],
        );
        return result.rows[0].total_amount;
      } catch (error) { throw mapDatabaseError(error); }
    },

    async confirm({ customerId, orderId, expectedVersion }) {
      assertUuid(customerId, 'cliente');
      assertUuid(orderId, 'pedido');
      if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
        throw new OrderServiceError('INVALID_VERSION', 'La versión del pedido es inválida.', 400);
      }
      try {
        const result = await database.query(
          'SELECT public.confirm_draft_order($1::uuid, $2::uuid, $3::integer) AS order_id',
          [customerId, orderId, expectedVersion],
        );
        return result.rows[0].order_id;
      } catch (error) { throw mapDatabaseError(error); }
    },
  });
}

module.exports = { createOrderService, OrderServiceError, normalizeQuantity };
