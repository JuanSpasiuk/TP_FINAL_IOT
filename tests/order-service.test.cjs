'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createOrderService, normalizeQuantity, OrderServiceError } = require('../nodered/modules/order-service.cjs');

const customerId = '6c685bfd-3fa6-4a5b-8c02-6dcedab5786e';
const orderId = 'cd59ae58-1b8d-4ae4-bfa8-7e4c911d8660';
const variantId = '836192b7-434d-48ef-9ac4-25cb3ac27c28';

test('normaliza cantidades decimales sin usar aritmética binaria', () => {
  assert.equal(normalizeQuantity('2'), '2.000');
  assert.equal(normalizeQuantity('0.125'), '0.125');
  assert.throws(() => normalizeQuantity('0'), OrderServiceError);
  assert.throws(() => normalizeQuantity('1.0001'), OrderServiceError);
  assert.throws(() => normalizeQuantity('-1'), OrderServiceError);
});

test('crea borrador con consulta parametrizada', async () => {
  let call;
  const service = createOrderService({ query: async (...args) => { call = args; return { rows: [{ order_id: orderId }] }; } });
  assert.equal(await service.getOrCreateDraft({ phoneE164: '+5491112345678', displayName: 'Cliente prueba' }), orderId);
  assert.match(call[0], /get_or_create_customer_draft\(\$1, \$2, \$3\)/);
  assert.deepEqual(call[1], ['+5491112345678', 'Cliente prueba', 'ARS']);
});

test('valida antes de consultar y ata cada mutación al cliente', async () => {
  let calls = 0;
  const service = createOrderService({ query: async () => { calls++; return { rows: [{ total_amount: '125.00', order_id: orderId }] }; } });
  await assert.rejects(service.getOrCreateDraft({ phoneE164: '1234' }), { code: 'INVALID_PHONE' });
  await assert.rejects(service.addVariant({ customerId: 'bad', orderId, variantId, quantity: '1' }), { code: 'INVALID_INPUT' });
  assert.equal(calls, 0);
  assert.equal(await service.addVariant({ customerId, orderId, variantId, quantity: '2.5' }), '125.00');
  assert.equal(calls, 1);
  await service.confirm({ customerId, orderId, expectedVersion: 3 });
  assert.equal(calls, 2);
});

test('mapea conflictos y estados de base a errores HTTP seguros', async () => {
  const service = createOrderService({ query: async () => { throw Object.assign(new Error('internal detail'), { code: '40001' }); } });
  await assert.rejects(service.confirm({ customerId, orderId, expectedVersion: 1 }), { code: 'VERSION_CONFLICT', status: 409, message: 'El pedido cambió; actualiza el detalle antes de reintentar.' });
});
