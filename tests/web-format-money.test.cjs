'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../web/assets/app.js'), 'utf8');
const functionSource = source.match(/function formatMoney\(amount, currency\) \{[\s\S]*?\n\}/)?.[0];
assert(functionSource, 'formatMoney must remain defined in the panel source');
const formatMoney = vm.runInNewContext(`${functionSource}\nformatMoney`);

test('formatea importes según moneda y locale sin tocar el valor persistido', () => {
  const expected = new Intl.NumberFormat('es-AR', {
    style: 'currency', currency: 'ARS', currencyDisplay: 'code',
  }).format(2900);
  assert.equal(formatMoney('2900.0000', 'ARS'), expected);
});

test('conserva un fallback legible para códigos o importes inválidos y valores enormes', () => {
  assert.equal(formatMoney('10.00', 'A1R'), 'A1R 10.00');
  assert.equal(formatMoney('9999999999999999.99', 'ARS'), 'ARS 9999999999999999.99');
});
