'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createEvolutionWebhookService,
  normalizeMessage,
} = require('../nodered/modules/evolution-webhook-service.cjs');

const token = 'test-webhook-token-1234567890';
const instance = 'gestor-pedidos-test';

function makeService({ duplicate = false } = {}) {
  const calls = [];
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (/INSERT INTO inbound_events/.test(sql)) return { rowCount: duplicate ? 0 : 1, rows: [] };
      return { rowCount: 0, rows: [] };
    },
    release() { calls.push({ released: true }); },
  };
  const database = { connect: async () => client };
  return { service: createEvolutionWebhookService(database, { expectedToken: token, expectedInstance: instance }), calls };
}

function payload(text = 'MENU') {
  return {
    event: 'messages.upsert',
    instance,
    data: {
      key: { id: 'wamid-test-001', remoteJid: '5491112345678@s.whatsapp.net', fromMe: false },
      pushName: 'Cliente de prueba',
      message: { conversation: text },
      messageTimestamp: 1796500000,
      messageType: 'conversation',
    },
  };
}

test('acepta y normaliza un mensaje entrante simulado en transacción', async () => {
  const { service, calls } = makeService();
  const result = await service.ingest({ payload: payload(), token });
  assert.deepEqual(result, { accepted: 1, duplicates: 0, ignored: 0 });
  const insert = calls.find((call) => /INSERT INTO inbound_events/.test(call.sql));
  assert.ok(insert);
  assert.equal(insert.params[0], instance);
  assert.equal(insert.params[1], 'wamid-test-001');
  assert.deepEqual(JSON.parse(insert.params[3]), {
    externalEventId: 'wamid-test-001',
    eventType: 'MESSAGES_UPSERT',
    instance,
    phoneE164: '+5491112345678',
    senderName: 'Cliente de prueba',
    remoteJid: '5491112345678@s.whatsapp.net',
    messageText: 'MENU',
    messageKind: 'TEXT',
    providerMessageType: 'conversation',
    messageTimestamp: '1796500000',
  });
  assert.equal(calls.some((call) => call.sql === 'BEGIN'), true);
  assert.equal(calls.some((call) => call.sql === 'COMMIT'), true);
  assert.equal(calls.some((call) => call.released), true);
});

test('rechaza token inválido e instancia distinta antes de guardar', async () => {
  const { service, calls } = makeService();
  await assert.rejects(service.ingest({ payload: payload(), token: 'wrong-token' }), { code: 'UNAUTHORIZED', status: 401 });
  await assert.rejects(service.ingest({ payload: { ...payload(), instance: 'otra-instancia' }, token }), { code: 'UNEXPECTED_INSTANCE', status: 403 });
  assert.equal(calls.length, 0);
});

test('ignora mensajes propios, grupos y eventos repetidos', async () => {
  const { service, calls } = makeService({ duplicate: true });
  const sentByBot = payload();
  sentByBot.data.key.fromMe = true;
  assert.deepEqual(await service.ingest({ payload: sentByBot, token }), { accepted: 0, duplicates: 0, ignored: 1 });
  const groupMessage = payload();
  groupMessage.data.key.remoteJid = '123@g.us';
  assert.deepEqual(await service.ingest({ payload: groupMessage, token }), { accepted: 0, duplicates: 0, ignored: 1 });
  assert.deepEqual(await service.ingest({ payload: payload(), token }), { accepted: 0, duplicates: 1, ignored: 0 });
  assert.equal(calls.some((call) => call.sql === 'ROLLBACK'), false);
});

test('revierte y libera la conexión si falla el almacenamiento', async () => {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (/INSERT INTO inbound_events/.test(sql)) throw Object.assign(new Error('db detail'), { code: '08006' });
      return { rowCount: 0, rows: [] };
    },
    release() { calls.push('RELEASE'); },
  };
  const service = createEvolutionWebhookService({ connect: async () => client }, { expectedToken: token, expectedInstance: instance });
  await assert.rejects(service.ingest({ payload: payload(), token }), /db detail/);
  assert.equal(calls[0], 'BEGIN');
  assert.match(calls[1], /INSERT INTO inbound_events/);
  assert.deepEqual(calls.slice(2), ['ROLLBACK', 'RELEASE']);
});

test('normaliza caption y descarta formato de teléfono inválido', () => {
  const data = payload().data;
  data.message = { imageMessage: { caption: '  Foto del producto  ' } };
  assert.equal(normalizeMessage(payload(), data).messageKind, 'IMAGE');
  data.key.remoteJid = 'abc@s.whatsapp.net';
  assert.equal(normalizeMessage(payload(), data), null);
});
