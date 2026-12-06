'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { encryptStream, decryptFile } = require('../scripts/lib/backup-crypto.cjs');

test('cifra archivos grandes por streaming y los descifra con la frase correcta', async (context) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'gpw-crypto-'));
  context.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const source = crypto.randomBytes(2 * 1024 * 1024 + 73);
  const encryptedPath = path.join(directory, 'payload.enc');
  const restoredPath = path.join(directory, 'payload.restore');

  await encryptStream(Readable.from([source.subarray(0, 101), source.subarray(101)]), encryptedPath, 'frase-local-de-prueba-larga');
  await decryptFile(encryptedPath, restoredPath, 'frase-local-de-prueba-larga');

  assert.deepEqual(await fs.promises.readFile(restoredPath), source);
  assert.notDeepEqual(await fs.promises.readFile(encryptedPath), source);
});

test('rechaza frases incorrectas y alteraciones sin dejar archivo descifrado parcial', async (context) => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'gpw-crypto-'));
  context.after(() => fs.promises.rm(directory, { recursive: true, force: true }));
  const encryptedPath = path.join(directory, 'payload.enc');
  const restoredPath = path.join(directory, 'payload.restore');
  await encryptStream(Readable.from(['contenido']), encryptedPath, 'frase-local-de-prueba-larga');
  await assert.rejects(decryptFile(encryptedPath, restoredPath, 'frase-incorrecta-muy-larga'));
  assert.equal(fs.existsSync(restoredPath), false);

  const alteredPath = path.join(directory, 'altered.enc');
  const altered = await fs.promises.readFile(encryptedPath);
  altered[altered.length - 1] ^= 0x01;
  await fs.promises.writeFile(alteredPath, altered);
  await assert.rejects(decryptFile(alteredPath, restoredPath, 'frase-local-de-prueba-larga'));
  assert.equal(fs.existsSync(restoredPath), false);
});

test('rechaza claves cortas antes de crear un respaldo', async () => {
  await assert.rejects(encryptStream(Readable.from(['dato']), path.join(os.tmpdir(), 'nunca-creado.enc'), 'corta'));
});
