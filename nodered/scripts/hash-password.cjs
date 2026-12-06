'use strict';

const fs = require('node:fs');
const bcrypt = require('/opt/gestor-deps/node_modules/bcryptjs');
const password = fs.readFileSync(0, 'utf8').trim();

if (password.length < 20) {
  console.error('La contraseña recibida está vacía o incompleta.');
  process.exit(2);
}

process.stdout.write(`${bcrypt.hashSync(password, 12)}\n`);
