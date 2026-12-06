'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const flows = JSON.parse(fs.readFileSync(path.join(root, 'nodered/data/flows.json'), 'utf8'));
assert(Array.isArray(flows) && flows.length > 0, 'flows.json must contain a nonempty array');

const ids = new Set();
for (const node of flows) {
  assert(node.id && !ids.has(node.id), `Missing or duplicate flow node id: ${node.id}`);
  ids.add(node.id);
}
for (const node of flows) {
  for (const output of node.wires || []) {
    for (const target of output) assert(ids.has(target), `${node.id} wires to missing node ${target}`);
  }
}

const functions = flows.filter((node) => node.type === 'function');
assert(functions.length > 0, 'At least one Function node is expected');
for (const node of functions) {
  assert(!node.func.includes('\\n'), `${node.name || node.id} contains literal \\n instead of line breaks`);
  new vm.Script(`(function (msg) {\n${node.func}\n})`, { filename: `flow:${node.name || node.id}` });
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'nodered/data/package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'nodered/data/package-lock.json'), 'utf8'));
assert.equal(lock.packages[''].version, pkg.version, 'package-lock root version differs');
assert.deepEqual(lock.packages[''].dependencies, pkg.dependencies, 'package-lock root dependencies differ');
for (const [name, version] of Object.entries(pkg.dependencies)) {
  assert.equal(lock.packages[`node_modules/${name}`]?.version, version, `Locked version differs for ${name}`);
}

const migration = fs.readFileSync(path.join(root, 'postgres/migrations/001_core.sql'), 'utf8');
for (const table of ['customers','products','product_variants','orders','order_items','payments','conversations','inbound_events','outbound_messages','admin_users','admin_sessions','audit_log','business_settings']) {
  assert.match(migration, new RegExp(`CREATE TABLE ${table}\\s*\\(`, 'i'), `Missing table ${table}`);
}
assert(!/CREATE TABLE\s+schema_migrations\b/i.test(migration), 'schema_migrations is owned by the migration runner');

const orderMigration = fs.readFileSync(path.join(root, 'postgres/migrations/002_order_transactions.sql'), 'utf8');
for (const fn of ['get_or_create_customer_draft', 'add_variant_to_draft', 'confirm_draft_order']) {
  assert.match(orderMigration, new RegExp(`CREATE OR REPLACE FUNCTION public\\.${fn}\\s*\\(`, 'i'), `Missing transactional function ${fn}`);
}
assert.match(orderMigration, /SECURITY DEFINER/g, 'Order functions must execute with the constrained owner role');
assert.match(orderMigration, /FOR UPDATE/g, 'Order operations must lock the order row');
assert.match(orderMigration, /ON CONFLICT \(idempotency_key\) DO NOTHING/i, 'Confirmation outbox insertion must be idempotent');

const catalogFlow = flows.find((node) => node.type === 'http in' && node.url === '/api/v1/catalog');
assert(catalogFlow && catalogFlow.method === 'get', 'Public catalog must be read-only GET');
const catalogService = fs.readFileSync(path.join(root, 'nodered/modules/catalog-service.cjs'), 'utf8');
assert.match(catalogService, /LIMIT \$1/, 'Catalog query must parameterize its row limit');
assert.match(catalogService, /pv\.current_price::text/, 'Catalog prices must preserve decimal precision');

console.log(`PASS: ${flows.length} flow nodes (${functions.length} Function nodes), dependency lock, core schema, order functions and read-only catalog endpoint verified.`);
