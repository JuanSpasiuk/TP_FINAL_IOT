'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createCustomerAdminService,
  CustomerAdminServiceError,
} = require('../nodered/modules/customer-admin-service.cjs');

const customerId = '6c685bfd-3fa6-4a5b-8c02-6dcedab5786e';
const otherCustomerId = 'cd59ae58-1b8d-4ae4-bfa8-7e4c911d8660';
const orderId = '836192b7-434d-48ef-9ac4-25cb3ac27c28';
const createdAt = new Date('2026-12-06T12:00:00.000Z');

test('lista clientes con búsqueda parametrizada y cursor estable', async () => {
  let call;
  const rows = [
    { id: customerId, display_name: 'Ana Demo', phone_e164: '+5491112345678', active: true, created_at: createdAt, updated_at: createdAt, order_count: 2, last_order_at: createdAt },
    { id: otherCustomerId, display_name: null, phone_e164: '+5491198765432', active: true, created_at: new Date('2026-12-05T12:00:00.000Z'), updated_at: createdAt, order_count: 0, last_order_at: null },
  ];
  const service = createCustomerAdminService({ query: async (...args) => { call = args; return { rows }; }, connect: async () => { throw new Error('unexpected transaction'); } });

  const page = await service.listCustomers({ query: 'Ana%', limit: 1 });

  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].created_at, createdAt.toISOString());
  assert.equal(page.items[0].last_order_at, createdAt.toISOString());
  assert.equal(page.nextCursor, Buffer.from(JSON.stringify({ createdAt: createdAt.toISOString(), id: customerId })).toString('base64url'));
  assert.deepEqual(call[1], ['Ana%', null, null, 2]);
  assert.match(call[0], /strpos\(lower\(COALESCE\(c\.display_name/);
  assert.match(call[0], /LIMIT \$4/);
});

test('rechaza búsqueda, límites y cursores inválidos antes de consultar', async () => {
  let calls = 0;
  const service = createCustomerAdminService({ query: async () => { calls++; return { rows: [] }; }, connect: async () => { throw new Error('unexpected transaction'); } });

  await assert.rejects(service.listCustomers({ query: 'x'.repeat(101) }), { code: 'INVALID_QUERY', status: 400 });
  await assert.rejects(service.listCustomers({ limit: 0 }), { code: 'INVALID_LIMIT', status: 400 });
  await assert.rejects(service.listCustomers({ limit: '1; DROP TABLE customers' }), CustomerAdminServiceError);
  await assert.rejects(service.listCustomers({ cursor: 'no-valido' }), { code: 'INVALID_CURSOR', status: 400 });
  assert.equal(calls, 0);
});

test('devuelve historial de pedidos del cliente y pagina por fecha e id', async () => {
  const calls = [];
  const service = createCustomerAdminService({
    query: async (...args) => {
      calls.push(args);
      if (calls.length === 1) return { rows: [{ id: customerId, display_name: 'Ana Demo', phone_e164: '+5491112345678', active: true, created_at: createdAt, updated_at: createdAt }] };
      return { rows: [
        { id: orderId, status: 'CONFIRMED', delivery_date: null, total_amount: '250.00', currency: 'ARS', created_at: createdAt, item_count: 2, net_paid: '100.00' },
        { id: otherCustomerId, status: 'CANCELLED', delivery_date: null, total_amount: '0.00', currency: 'ARS', created_at: new Date('2026-12-05T12:00:00.000Z'), item_count: 0, net_paid: '0.00' },
      ] };
    },
    connect: async () => { throw new Error('unexpected transaction'); },
  });

  const page = await service.getCustomerHistory({ customerId, limit: 1 });

  assert.equal(page.customer.id, customerId);
  assert.equal(page.customer.created_at, createdAt.toISOString());
  assert.equal(page.orders.length, 1);
  assert.equal(page.orders[0].net_paid, '100.00');
  assert.ok(page.nextCursor);
  assert.deepEqual(calls[0][1], [customerId]);
  assert.deepEqual(calls[1][1], [customerId, null, null, 2]);
  assert.match(calls[1][0], /o\.customer_id = \$1::uuid/);
  assert.match(calls[1][0], /LIMIT \$4/);
});

test('no permite consultar un historial con identificador inválido o cliente inexistente', async () => {
  let calls = 0;
  const service = createCustomerAdminService({ query: async () => { calls++; return { rows: [] }; }, connect: async () => { throw new Error('unexpected transaction'); } });

  await assert.rejects(service.getCustomerHistory({ customerId: 'no-uuid' }), { code: 'INVALID_INPUT', status: 400 });
  await assert.rejects(service.getCustomerHistory({ customerId }), { code: 'NOT_FOUND', status: 404 });
  assert.equal(calls, 1);
});

test('actualiza solo el nombre, comprueba el valor anterior y audita sin guardar PII', async () => {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (/^\s*SELECT id::text AS id, display_name/.test(sql)) {
        return { rows: [{ id: customerId, display_name: 'Ana', phone_e164: '+5491112345678', active: true, created_at: createdAt, updated_at: createdAt }] };
      }
      if (/^\s*UPDATE customers/.test(sql)) {
        return { rows: [{ id: customerId, display_name: 'Ana Demo', phone_e164: '+5491112345678', active: true, created_at: createdAt, updated_at: createdAt }] };
      }
      return { rows: [] };
    },
    release() {},
  };
  const service = createCustomerAdminService({
    query: async () => ({ rows: [] }),
    connect: async () => client,
  });

  const updated = await service.updateCustomer({ adminId: otherCustomerId, customerId, displayName: ' Ana Demo ', expectedDisplayName: 'Ana' });

  assert.equal(updated.display_name, 'Ana Demo');
  assert.deepEqual(calls[1].params, [customerId]);
  assert.deepEqual(calls[2].params, ['Ana Demo', customerId]);
  assert.equal(calls[3].params[1], customerId);
  assert.doesNotMatch(calls[3].params[2], /Ana Demo/);
  await assert.rejects(service.updateCustomer({ adminId: otherCustomerId, customerId, displayName: 'Otro', expectedDisplayName: 'Antiguo' }), {
    code: 'VERSION_CONFLICT', status: 409,
  });
});
