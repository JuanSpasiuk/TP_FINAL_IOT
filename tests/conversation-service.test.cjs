'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeCommand, normalizeAddress } = require('../nodered/modules/conversation-service.cjs');

test('normaliza comandos en español sin sensibilidad a mayúsculas o acentos', () => {
  assert.equal(normalizeCommand('  menú  '), 'MENU');
  assert.equal(normalizeCommand('Confírmar'), 'CONFIRMAR');
  assert.equal(normalizeCommand('AYUDA'), 'AYUDA');
  assert.equal(normalizeCommand('terminar'), 'TERMINAR');
  assert.equal(normalizeCommand(null), '');
});

test('valida y limpia dirección de entrega sin exceder el límite', () => {
  assert.equal(normalizeAddress('  Av. Siempre Viva 123,  2° B\nCórdoba '), 'Av. Siempre Viva 123, 2° B Córdoba');
  assert.equal(normalizeAddress('abc'), null);
  assert.equal(normalizeAddress('x'.repeat(501)), null);
  assert.equal(normalizeAddress(null), null);
});
