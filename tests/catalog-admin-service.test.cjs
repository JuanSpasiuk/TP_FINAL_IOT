'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createCatalogAdminService } = require('../nodered/modules/catalog-admin-service.cjs');

const adminId = '6c685bfd-3fa6-4a5b-8c02-6dcedab5786e';
const productId = 'cd59ae58-1b8d-4ae4-bfa8-7e4c911d8660';
const variantId = '836192b7-434d-48ef-9ac4-25cb3ac27c28';

function serviceWithQuery({ currentVersion = 2 } = {}) {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes('SELECT id::text AS id, name, description FROM products')) {
        return { rows: [{ id: productId, name: 'Café', description: 'Tueste medio' }] };
      }
      if (sql.includes('FROM product_variants') && sql.includes('FOR UPDATE')) {
        return { rows: [{ id: variantId, name: '250 g', sku: 'CAF-250', unit: 'unidad', price: '100.0000', currency: 'ARS', version: currentVersion }] };
      }
      if (sql.includes('UPDATE products SET name')) {
        return { rows: [{ id: productId, name: params[0], description: params[1], active: true }] };
      }
      if (sql.includes('UPDATE product_variants')) {
        return { rows: [{ id: variantId, name: params[0], sku: params[1], unit: params[2], price: params[3], currency: params[4], version: currentVersion + 1 }] };
      }
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const service = createCatalogAdminService({ connect: async () => client });
  return { service, calls };
}

const variantPayload = (overrides = {}) => ({
  id: variantId, expectedVersion: 2, name: '500 g', sku: 'CAF-500', unit: 'paquete', price: '120', currency: 'ARS', ...overrides,
});

test('edita producto y variante en una transacción y registra historial de precio', async () => {
  const { service, calls } = serviceWithQuery();
  const result = await service.updateProduct({
    adminId, productId, name: 'Café de especialidad', description: 'Tueste claro', variants: [variantPayload()],
  });
  assert.equal(result.name, 'Café de especialidad');
  assert.equal(result.variants[0].price, '120.0000');
  assert.equal(calls[0].sql, 'BEGIN');
  assert.equal(calls.some((call) => call.sql.includes('INSERT INTO price_history')), true);
  assert.equal(calls.some((call) => call.sql.includes("'PRODUCT_UPDATED'")), true);
  assert.equal(calls.at(-1).sql, 'COMMIT');
});

test('rechaza versiones de variante desactualizadas antes de guardar', async () => {
  const { service, calls } = serviceWithQuery({ currentVersion: 3 });
  await assert.rejects(service.updateProduct({ adminId, productId, name: 'Nuevo', variants: [variantPayload()] }), {
    code: 'VERSION_CONFLICT', status: 409,
  });
  assert.equal(calls.some((call) => call.sql.includes('UPDATE products SET name')), false);
  assert.equal(calls.at(-1).sql, 'ROLLBACK');
});

test('rechaza producto o variantes inválidos antes de abrir transacción', async () => {
  let connects = 0;
  const service = createCatalogAdminService({ connect: async () => { connects++; throw new Error('unexpected'); } });
  await assert.rejects(service.updateProduct({ adminId, productId: 'bad', name: 'Nuevo', variants: [variantPayload()] }), { code: 'INVALID_INPUT' });
  await assert.rejects(service.updateProduct({ adminId, productId, name: 'Nuevo', variants: [] }), { code: 'INVALID_VARIANTS' });
  assert.equal(connects, 0);
});
