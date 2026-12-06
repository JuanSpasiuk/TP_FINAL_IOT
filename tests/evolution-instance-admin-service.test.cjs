'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createEvolutionInstanceAdminService } = require('../nodered/modules/evolution-instance-admin-service.cjs');

const options = { apiUrl: 'http://evolution:8080', apiKey: 'a'.repeat(32), instance: 'gestor-pedidos' };
const qr = `data:image/png;base64,${Buffer.from('fake-qr').toString('base64')}`;

test('crea la instancia Baileys de prueba y devuelve solo el QR necesario', async () => {
  const calls = [];
  const service = createEvolutionInstanceAdminService({ ...options, fetchImpl: async (url, init) => {
    calls.push({ url, init });
    return calls.length === 1
      ? Response.json([])
      : Response.json({ instance: { instanceName: 'gestor-pedidos', status: 'created' }, hash: { apikey: 'secret-must-not-escape' }, qrcode: { base64: qr } });
  } });
  const result = await service.startPairing();
  assert.deepEqual(result, { connected: false, instance: 'gestor-pedidos', qrDataUrl: qr });
  assert.equal(calls[0].init.headers.apikey, options.apiKey);
  assert.equal(calls[1].url, 'http://evolution:8080/instance/create');
  assert.deepEqual(JSON.parse(calls[1].init.body), { instanceName: 'gestor-pedidos', integration: 'WHATSAPP-BAILEYS', qrcode: true });
  assert.equal(JSON.stringify(result).includes('secret-must-not-escape'), false);
});

test('no crea otra instancia si ya figura conectada', async () => {
  let calls = 0;
  const service = createEvolutionInstanceAdminService({ ...options, fetchImpl: async () => {
    calls += 1;
    return Response.json([{ instance: { instanceName: options.instance, connectionStatus: 'open' } }]);
  } });
  assert.deepEqual(await service.startPairing(), { connected: true, instance: options.instance, qrDataUrl: null });
  assert.equal(calls, 1);
});

test('rechaza respuestas sin QR de imagen y mapea desconexión de Evolution', async () => {
  const service = createEvolutionInstanceAdminService({ ...options, fetchImpl: async () => Response.json({}) });
  await assert.rejects(service.startPairing(), { code: 'QR_UNAVAILABLE', status: 502 });
  const disconnected = createEvolutionInstanceAdminService({ ...options, fetchImpl: async () => { throw new Error('private detail'); } });
  await assert.rejects(disconnected.startPairing(), { code: 'EVOLUTION_UNAVAILABLE', status: 502, message: 'Evolution API no está disponible.' });
});
