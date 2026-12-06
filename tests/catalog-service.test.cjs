'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createCatalogService, CatalogServiceError } = require('../nodered/modules/catalog-service.cjs');

test('enumera catálogo activo con límite parametrizado', async () => {
  let call;
  const rows = [{ id: 'product-1', name: 'Demo', variants: [{ price: '123.4500', currency: 'ARS' }] }];
  const service = createCatalogService({ query: async (...args) => { call = args; return { rows }; } });
  assert.deepEqual(await service.listCatalog({ limit: 40 }), rows);
  assert.match(call[0], /LIMIT \$1/);
  assert.deepEqual(call[1], [40]);
  assert.match(call[0], /pv\.current_price::text/);
  assert.match(call[0], /p\.active = true/);
  assert.match(call[0], /pv\.active = true/);
});

test('rechaza límites inválidos sin consultar PostgreSQL', async () => {
  let calls = 0;
  const service = createCatalogService({ query: async () => { calls++; return { rows: [] }; } });
  await assert.rejects(service.listCatalog({ limit: 0 }), { code: 'INVALID_LIMIT', status: 400 });
  await assert.rejects(service.listCatalog({ limit: 101 }), CatalogServiceError);
  await assert.rejects(service.listCatalog({ limit: '1; DROP TABLE products' }), CatalogServiceError);
  assert.equal(calls, 0);
});
