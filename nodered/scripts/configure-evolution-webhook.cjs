'use strict';

async function main() {
  const required = ['EVOLUTION_API_URL', 'EVOLUTION_API_KEY', 'EVOLUTION_WEBHOOK_TOKEN', 'EVOLUTION_INSTANCE_NAME'];
  for (const name of required) {
    if (!process.env[name]) throw new Error(`Falta la configuración ${name}.`);
  }
  const instance = process.env.EVOLUTION_INSTANCE_NAME;
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(instance)) throw new Error('El nombre de instancia no cumple el formato permitido.');

  const base = process.env.EVOLUTION_API_URL.replace(/\/+$/, '');
  const endpoint = `${base}/webhook/set/${encodeURIComponent(instance)}`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      apikey: process.env.EVOLUTION_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      webhook: {
        enabled: true,
        url: 'http://nodered:1880/webhook/evolution',
        headers: { 'X-Gestor-Webhook-Token': process.env.EVOLUTION_WEBHOOK_TOKEN },
        events: ['MESSAGES_UPSERT'],
        byEvents: false,
        base64: false,
      },
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) throw new Error(`Evolution API respondió HTTP ${response.status}. Verifica que exista la instancia y esté disponible.`);
  process.stdout.write(`Webhook MESSAGES_UPSERT configurado para la instancia ${instance}.\n`);
}

main().catch((error) => {
  process.stderr.write(`${error.message || 'No se pudo configurar el webhook.'}\n`);
  process.exitCode = 1;
});
