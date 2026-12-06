'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);
const MAGIC = Buffer.from('GPWENC01', 'ascii');
const SALT_BYTES = 16;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = MAGIC.length + SALT_BYTES + NONCE_BYTES;

function assertPassphrase(passphrase) {
  if (typeof passphrase !== 'string' || Buffer.byteLength(passphrase, 'utf8') < 12) {
    throw new Error('La frase de cifrado debe tener al menos 12 bytes UTF-8.');
  }
}

async function deriveKey(passphrase, salt) {
  assertPassphrase(passphrase);
  return scrypt(passphrase, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}

async function encryptStream(readable, outputPath, passphrase) {
  assertPassphrase(passphrase);
  const parent = path.dirname(outputPath);
  const ciphertextPath = path.join(parent, `.cipher-${process.pid}-${crypto.randomBytes(6).toString('hex')}`);
  const salt = crypto.randomBytes(SALT_BYTES);
  const nonce = crypto.randomBytes(NONCE_BYTES);
  const key = await deriveKey(passphrase, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG_BYTES });
  const header = Buffer.concat([MAGIC, salt, nonce]);
  try {
    await pipeline(readable, cipher, fs.createWriteStream(ciphertextPath, { flags: 'wx', mode: 0o600 }));
    const tag = cipher.getAuthTag();
    async function* outputParts() {
      yield header;
      for await (const chunk of fs.createReadStream(ciphertextPath)) yield chunk;
      yield tag;
    }
    await pipeline(Readable.from(outputParts()), fs.createWriteStream(outputPath, { flags: 'wx', mode: 0o600 }));
  } catch (error) {
    await fs.promises.rm(outputPath, { force: true }).catch(() => {});
    throw error;
  } finally {
    key.fill(0);
    await fs.promises.rm(ciphertextPath, { force: true }).catch(() => {});
  }
}

async function decryptFile(inputPath, outputPath, passphrase) {
  assertPassphrase(passphrase);
  const input = await fs.promises.open(inputPath, 'r');
  let key;
  try {
    const { size } = await input.stat();
    if (size < HEADER_BYTES + TAG_BYTES) throw new Error('El respaldo cifrado está truncado.');
    const header = Buffer.alloc(HEADER_BYTES);
    await input.read(header, 0, HEADER_BYTES, 0);
    if (!header.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('Formato de respaldo cifrado desconocido.');
    const tag = Buffer.alloc(TAG_BYTES);
    await input.read(tag, 0, TAG_BYTES, size - TAG_BYTES);
    const salt = header.subarray(MAGIC.length, MAGIC.length + SALT_BYTES);
    const nonce = header.subarray(MAGIC.length + SALT_BYTES, HEADER_BYTES);
    key = await deriveKey(passphrase, salt);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG_BYTES });
    decipher.setAuthTag(tag);
    await pipeline(
      fs.createReadStream(inputPath, { start: HEADER_BYTES, end: size - TAG_BYTES - 1 }),
      decipher,
      fs.createWriteStream(outputPath, { flags: 'wx', mode: 0o600 }),
    );
  } catch (error) {
    await fs.promises.rm(outputPath, { force: true }).catch(() => {});
    throw error;
  } finally {
    key?.fill(0);
    await input.close();
  }
}

function createTemporaryPath(suffix = '.tmp') {
  return path.join(os.tmpdir(), `gestor-pedidos-${process.pid}-${crypto.randomBytes(8).toString('hex')}${suffix}`);
}

module.exports = { encryptStream, decryptFile, createTemporaryPath, assertPassphrase };
