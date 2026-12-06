'use strict';

const readline = require('node:readline/promises');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

async function ask(prompt) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(prompt);
  } finally {
    rl.close();
  }
}

function askSecret(prompt) {
  const input = process.stdin;
  if (!input.isTTY || typeof input.setRawMode !== 'function') {
    return Promise.reject(new Error('La entrada debe ser una terminal interactiva.'));
  }

  readline.emitKeypressEvents(input);
  return new Promise((resolve, reject) => {
    const priorRawMode = input.isRaw;
    let value = '';
    const finish = (error) => {
      input.removeListener('keypress', onKeypress);
      input.setRawMode(Boolean(priorRawMode));
      input.pause();
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onKeypress = (character, key = {}) => {
      if (key.ctrl && key.name === 'c') return finish(new Error('Operación cancelada.'));
      if (key.name === 'return' || key.name === 'enter') return finish();
      if (key.name === 'backspace') {
        const chars = Array.from(value);
        chars.pop();
        value = chars.join('');
        return;
      }
      if (!key.ctrl && !key.meta && character && Buffer.byteLength(value + character, 'utf8') <= 72) {
        value += character;
      }
    };

    process.stdout.write(prompt);
    input.setRawMode(true);
    input.on('keypress', onKeypress);
    input.resume();
  });
}

async function readPipedCredentials() {
  const chunks = [];
  let byteLength = 0;
  for await (const chunk of process.stdin) {
    byteLength += chunk.length;
    if (byteLength > 512) throw new Error('La entrada de aprovisionamiento supera el límite permitido.');
    chunks.push(chunk);
  }
  const lines = Buffer.concat(chunks).toString('utf8').split(/\r?\n/);
  while (lines.length && lines.at(-1) === '') lines.pop();
  if (lines.length !== 3) {
    throw new Error('Se requieren exactamente tres líneas por entrada estándar.');
  }
  return lines;
}

async function main() {
  const minPasswordLength = Number(process.env.ADMIN_PASSWORD_MIN_LENGTH || 12);
  if (!Number.isSafeInteger(minPasswordLength) || minPasswordLength < 8 || minPasswordLength > 64) {
    throw new Error('ADMIN_PASSWORD_MIN_LENGTH debe estar entre 8 y 64.');
  }
  const required = ['BUSINESS_DB_HOST', 'BUSINESS_DB_NAME', 'BUSINESS_DB_USER', 'BUSINESS_DB_PASSWORD'];
  for (const name of required) {
    if (!process.env[name]) throw new Error(`Falta la configuración ${name}.`);
  }

  let username;
  let password;
  let confirmation;
  if (process.stdin.isTTY) {
    username = await ask('Usuario inicial (3 a 64 caracteres: letras, números, punto, guion o guion bajo): ');
    password = await askSecret(`Contraseña del administrador (mínimo ${minPasswordLength} caracteres, no se muestra): `);
    confirmation = await askSecret('Repite la contraseña: ');
  } else {
    process.stdout.write('Recibiendo usuario y contraseña por entrada estándar sin mostrarlos.\n');
    [username, password, confirmation] = await readPipedCredentials();
  }

  username = username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,64}$/.test(username)) throw new Error('El nombre de usuario no cumple el formato permitido.');

  const passwordBytes = Buffer.from(password, 'utf8');
  const confirmationBytes = Buffer.from(confirmation, 'utf8');
  if (Array.from(password).length < minPasswordLength || passwordBytes.length > 72) {
    throw new Error(`La contraseña debe tener al menos ${minPasswordLength} caracteres y no superar 72 bytes UTF-8.`);
  }
  if (passwordBytes.length !== confirmationBytes.length || !require('node:crypto').timingSafeEqual(passwordBytes, confirmationBytes)) {
    throw new Error('Las contraseñas no coinciden.');
  }

  const pool = new Pool({
    host: process.env.BUSINESS_DB_HOST,
    port: Number(process.env.BUSINESS_DB_PORT || 5432),
    database: process.env.BUSINESS_DB_NAME,
    user: process.env.BUSINESS_DB_USER,
    password: process.env.BUSINESS_DB_PASSWORD,
    application_name: 'gestor-admin-provisioner',
    connectionTimeoutMillis: 10000,
    statement_timeout: 15000,
  });

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query('LOCK TABLE public.admin_users IN SHARE ROW EXCLUSIVE MODE');
    const existing = await client.query('SELECT 1 FROM public.admin_users LIMIT 1');
    if (existing.rowCount > 0) throw new Error('Ya existe un administrador; el aprovisionamiento inicial está deshabilitado.');

    const passwordHash = await bcrypt.hash(password, 12);
    await client.query(
      'INSERT INTO public.admin_users(username, password_hash, role) VALUES ($1, $2, $3)',
      [username, passwordHash, 'OWNER'],
    );
    await client.query('COMMIT');
    process.stdout.write(`Administrador inicial ${username} creado. Guarda la contraseña en un gestor seguro.\n`);
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    if (client) client.release();
    await pool.end();
  }
}

main().catch(() => {
  process.stderr.write('No se pudo crear el administrador. Verifica que PostgreSQL esté disponible, que V001 esté aplicada y que no exista ya un administrador.\n');
  process.exitCode = 1;
});
