'use strict';

class EvolutionInstanceAdminError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.name = 'EvolutionInstanceAdminError';
    this.code = code;
    this.status = status;
  }
}

function createEvolutionInstanceAdminService({ apiUrl, apiKey, instance, fetchImpl = fetch }) {
  if (typeof apiUrl !== 'string' || !/^https?:\/\//.test(apiUrl)) throw new TypeError('Se requiere una URL de Evolution válida');
  if (typeof apiKey !== 'string' || apiKey.length < 24) throw new TypeError('Se requiere la API key de Evolution');
  if (typeof instance !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(instance)) throw new TypeError('Se requiere una instancia Evolution válida');

  const base = apiUrl.replace(/\/+$/, '');
  async function call(path, options = {}) {
    let response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        ...options,
        headers: { apikey: apiKey, ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw new EvolutionInstanceAdminError('EVOLUTION_UNAVAILABLE', 'Evolution API no está disponible.');
    }
    let body;
    try { body = await response.json(); } catch { body = null; }
    if (!response.ok) {
      const status = response.status === 404 ? 404 : 502;
      throw new EvolutionInstanceAdminError(status === 404 ? 'INSTANCE_NOT_FOUND' : 'EVOLUTION_REQUEST_FAILED',
        status === 404 ? 'No se encontró la instancia en Evolution.' : `Evolution API respondió HTTP ${response.status}.`, status);
    }
    return body;
  }

  function qrImage(body) {
    const value = body?.qrcode?.base64 || body?.base64 || null;
    if (typeof value !== 'string' || value.length > 1_000_000) return null;
    if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) return value;
    if (/^[A-Za-z0-9+/=]+$/.test(value)) return `data:image/png;base64,${value}`;
    return null;
  }

  async function startPairing() {
    const listing = await call('/instance/fetchInstances');
    const instances = Array.isArray(listing) ? listing : Array.isArray(listing?.instances) ? listing.instances : [];
    const existing = instances.find((item) => (item.instance?.instanceName || item.instanceName || item.name) === instance);
    const state = existing?.instance?.connectionStatus || existing?.connectionStatus || existing?.state || null;
    if (state === 'open' || state === 'connected') return Object.freeze({ connected: true, instance, qrDataUrl: null });

    const result = existing
      ? await call(`/instance/connect/${encodeURIComponent(instance)}`)
      : await call('/instance/create', {
        method: 'POST',
        body: JSON.stringify({ instanceName: instance, integration: 'WHATSAPP-BAILEYS', qrcode: true }),
      });
    const qrDataUrl = qrImage(result);
    if (!qrDataUrl) throw new EvolutionInstanceAdminError('QR_UNAVAILABLE', 'Evolution no devolvió un QR legible. Revisa el estado de la instancia e inténtalo nuevamente.', 502);
    return Object.freeze({ connected: false, instance, qrDataUrl });
  }

  return Object.freeze({ startPairing });
}

module.exports = { createEvolutionInstanceAdminService, EvolutionInstanceAdminError };
