'use strict';

const { StringDecoder } = require('node:string_decoder');

function promptHidden(label) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    throw new Error('Ejecuta este comando en una terminal interactiva para ingresar la frase sin eco.');
  }
  process.stdout.write(label);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve, reject) => {
    let value = '';
    const decoder = new StringDecoder('utf8');
    const finish = (error) => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.off('data', onData);
      process.stdout.write('\n');
      error ? reject(error) : resolve(value);
    };
    const onData = (chunk) => {
      for (const character of decoder.write(chunk)) {
        const codePoint = character.codePointAt(0);
        if (codePoint === 3) return finish(new Error('Operación cancelada.'));
        if (codePoint === 13 || codePoint === 10) return finish();
        if (codePoint === 8 || codePoint === 127) { value = Array.from(value).slice(0, -1).join(''); continue; }
        if (codePoint >= 32 && codePoint !== 127 && Buffer.byteLength(value, 'utf8') < 512) value += character;
      }
    };
    process.stdin.on('data', onData);
  });
}

module.exports = { promptHidden };
