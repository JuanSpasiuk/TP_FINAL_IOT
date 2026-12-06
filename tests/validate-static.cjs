'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const appCss = fs.readFileSync(path.join(root, 'web/assets/app.css'), 'utf8');
assert.match(appCss, /\[hidden\]\s*\{\s*display:\s*none\s*!important\s*;/,
  'Hidden administrative views must remain hidden when author display rules apply');
const appHtml = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
assert.match(appHtml, /id="metrics-empty-state"[^>]*\shidden>/,
  'Metrics must provide an initially hidden empty state');
const appJs = fs.readFileSync(path.join(root, 'web/assets/app.js'), 'utf8');
assert.match(appJs, /metrics-empty-state'\)\.hidden\s*=\s*Number\(overview\.ordersInPeriod/,
  'Metrics empty state must follow the real order count');
assert.match(appJs, /function formatMoney\(amount, currency\)/,
  'All displayed monetary amounts must use the shared currency formatter');
assert.match(appJs, /\/api\/v1\/admin\/products\/\$\{encodeURIComponent\(product\.id\)\}/,
  'Product editor must call its protected update endpoint');
const flows = JSON.parse(fs.readFileSync(path.join(root, 'nodered/data/flows.json'), 'utf8'));
assert(Array.isArray(flows) && flows.length > 0, 'flows.json must contain a nonempty array');
assert(flows.some((node) => node.type === 'http in' && node.method === 'patch' && node.url === '/api/v1/admin/products/:id'),
  'Protected product edit route must exist');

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

const customersRoute = flows.find((node) => node.type === 'http in' && node.url === '/api/v1/admin/customers');
const historyRoute = flows.find((node) => node.type === 'http in' && node.url === '/api/v1/admin/customers/:id/orders');
const customerUpdateRoute = flows.find((node) => node.type === 'http in' && node.url === '/api/v1/admin/customers/:id');
assert(customersRoute && customersRoute.method === 'get', 'Customer search must be a read-only GET route');
assert(historyRoute && historyRoute.method === 'get', 'Customer history must be a read-only GET route');
assert(customerUpdateRoute && customerUpdateRoute.method === 'patch', 'Customer name update must use PATCH');
for (const route of [customersRoute, historyRoute]) {
  const handler = flows.find((node) => node.id === route.wires?.[0]?.[0]);
  assert(handler && handler.type === 'function', `${route.name} must connect to a Function handler`);
  assert.match(handler.func, /hasMinimumRole\(session\.user, 'READ_ONLY'\)/, `${route.name} must require an authenticated read role`);
}
const customerUpdateHandler = flows.find((node) => node.id === customerUpdateRoute.wires?.[0]?.[0]);
assert(customerUpdateHandler && customerUpdateHandler.type === 'function', 'Customer update must connect to a Function handler');
assert.match(customerUpdateHandler.func, /hasMinimumRole\(session\.user, 'ADMIN'\)/, 'Customer update must require OWNER or ADMIN');
assert.match(customerUpdateHandler.func, /isSameOrigin\(headers\)/, 'Customer update must enforce same-origin');
assert.match(customerUpdateHandler.func, /hasJsonContentType\(headers\)/, 'Customer update must require JSON');
const customerService = fs.readFileSync(path.join(root, 'nodered/modules/customer-admin-service.cjs'), 'utf8');
assert.match(customerService, /strpos\(lower\(COALESCE\(c\.display_name/,
  'Customer name search must be case-insensitive and SQL parameterized');
assert.match(customerService, /o\.customer_id = \$1::uuid/,
  'Customer history must be scoped to the selected customer');
assert.match(customerService, /FOR UPDATE/, 'Customer edits must serialize updates to the row');
assert.match(customerService, /CUSTOMER_NAME_UPDATED/, 'Customer edits must be audited');
assert.match(fs.readFileSync(path.join(root, 'nodered/Dockerfile'), 'utf8'), /customer-admin-service\.cjs/,
  'Customer service must be included in the Node-RED image');

const metricsRoute = flows.find((node) => node.type === 'http in' && node.url === '/api/v1/admin/metrics');
assert(metricsRoute && metricsRoute.method === 'get', 'Metrics must be exposed as a read-only GET route');
const metricsHandler = flows.find((node) => node.id === metricsRoute.wires?.[0]?.[0]);
assert(metricsHandler && metricsHandler.type === 'function', 'Metrics route must connect to a Function handler');
assert.match(metricsHandler.func, /hasMinimumRole\(session\.user, 'READ_ONLY'\)/, 'Metrics must require an authenticated read role');
const metricsService = fs.readFileSync(path.join(root, 'nodered/modules/metrics-admin-service.cjs'), 'utf8');
assert.match(metricsService, /ALLOWED_DAYS/);
assert.match(metricsService, /byStatus/);
assert.match(fs.readFileSync(path.join(root, 'nodered/Dockerfile'), 'utf8'), /metrics-admin-service\.cjs/,
  'Metrics service must be included in the Node-RED image');

console.log(`PASS: ${flows.length} flow nodes (${functions.length} Function nodes), dependency lock, core schema, order functions, catalog, protected customer routes and metrics route verified.`);
