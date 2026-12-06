'use strict';

const crypto = require('node:crypto');
const E164 = /^\+[1-9][0-9]{1,14}$/;
const EVENT_NAME = 'MESSAGES_UPSERT';
const MAX_BATCH_SIZE = 100;
const MAX_TEXT_LENGTH = 4000;

class EvolutionWebhookError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'EvolutionWebhookError';
    this.code = code;
    this.status = status;
  }
}

function normalizeEventName(value) {
  return typeof value === 'string' ? value.trim().replace(/[.-]/g, '_').toUpperCase() : '';
}

function phoneFromJid(jid) {
  if (typeof jid !== 'string' || jid.length > 200 || !jid.endsWith('@s.whatsapp.net')) return null;
  const digits = jid.slice(0, -'@s.whatsapp.net'.length);
  const phone = `+${digits}`;
  return E164.test(phone) ? phone : null;
}

function messageText(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) return { text: null, kind: 'UNSUPPORTED' };
  let current = message;
  const wrappers = ['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage'];
  for (let depth = 0; depth < 5; depth += 1) {
    const wrapper = wrappers.find((name) => current[name] && typeof current[name] === 'object');
    if (!wrapper) break;
    current = current[wrapper].message || current[wrapper];
  }

  const textCandidates = [
    ['conversation', current.conversation, 'TEXT'],
    ['extendedTextMessage', current.extendedTextMessage?.text, 'TEXT'],
    ['imageMessage', current.imageMessage?.caption, 'IMAGE'],
    ['videoMessage', current.videoMessage?.caption, 'VIDEO'],
    ['documentMessage', current.documentMessage?.caption, 'DOCUMENT'],
    ['buttonsResponseMessage', current.buttonsResponseMessage?.selectedDisplayText || current.buttonsResponseMessage?.selectedButtonId, 'INTERACTIVE'],
    ['listResponseMessage', current.listResponseMessage?.singleSelectReply?.title || current.listResponseMessage?.title, 'INTERACTIVE'],
    ['templateButtonReplyMessage', current.templateButtonReplyMessage?.selectedDisplayText || current.templateButtonReplyMessage?.selectedId, 'INTERACTIVE'],
  ];
  for (const [, value, kind] of textCandidates) {
    if (typeof value === 'string' && value.trim()) {
      const text = value.trim();
      if (text.length > MAX_TEXT_LENGTH) return { text: null, kind: 'TEXT_TOO_LONG' };
      return { text, kind };
    }
  }
  if (current.audioMessage) return { text: null, kind: 'AUDIO' };
  if (current.stickerMessage) return { text: null, kind: 'STICKER' };
  if (current.locationMessage || current.liveLocationMessage) return { text: null, kind: 'LOCATION' };
  return { text: null, kind: 'UNSUPPORTED' };
}

function normalizeMessage(payload, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const key = data.key;
  if (!key || typeof key !== 'object' || Array.isArray(key) || key.fromMe === true) return null;

  const remoteJid = typeof key.remoteJid === 'string' ? key.remoteJid : '';
  if (/@(?:g\.us|broadcast|newsletter)$/.test(remoteJid) || remoteJid === 'status@broadcast') return null;
  const phoneE164 = phoneFromJid(remoteJid)
    || phoneFromJid(key.remoteJidAlt)
    || phoneFromJid(data.remoteJidAlt)
    || phoneFromJid(data.senderPn)
    || phoneFromJid(key.participantAlt);
  if (!phoneE164 || typeof key.id !== 'string' || !key.id.trim() || key.id.length > 200) return null;

  const message = messageText(data.message);
  const timestampValue = data.messageTimestamp;
  const timestamp = typeof timestampValue === 'number' || typeof timestampValue === 'string'
    ? String(timestampValue).slice(0, 32)
    : null;
  const senderName = typeof data.pushName === 'string' && data.pushName.trim()
    ? data.pushName.trim().slice(0, 150)
    : null;

  return {
    externalEventId: key.id,
    eventType: EVENT_NAME,
    instance: payload.instance,
    phoneE164,
    senderName,
    remoteJid,
    messageText: message.text,
    messageKind: message.kind,
    providerMessageType: typeof data.messageType === 'string' ? data.messageType.slice(0, 80) : null,
    messageTimestamp: timestamp,
  };
}

function createEvolutionWebhookService(database, { expectedToken, expectedInstance, cryptoImpl = crypto } = {}) {
  if (!database || typeof database.connect !== 'function') throw new TypeError('Se requiere un pool PostgreSQL con connect()');
  if (typeof expectedToken !== 'string' || expectedToken.length < 24) throw new TypeError('Se requiere un token de webhook de al menos 24 caracteres');
  if (typeof expectedInstance !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(expectedInstance)) throw new TypeError('Se requiere una instancia Evolution válida');

  function isAuthorized(token) {
    if (typeof token !== 'string') return false;
    const supplied = Buffer.from(token, 'utf8');
    const expected = Buffer.from(expectedToken, 'utf8');
    return supplied.length === expected.length && cryptoImpl.timingSafeEqual(supplied, expected);
  }

  return Object.freeze({
    async ingest({ payload, token }) {
      if (!isAuthorized(token)) throw new EvolutionWebhookError('UNAUTHORIZED', 'Webhook no autorizado.', 401);
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new EvolutionWebhookError('INVALID_PAYLOAD', 'El cuerpo del webhook no es válido.', 400);
      }
      if (normalizeEventName(payload.event) !== EVENT_NAME) {
        return Object.freeze({ accepted: 0, duplicates: 0, ignored: 1 });
      }
      if (typeof payload.instance !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(payload.instance)) {
        throw new EvolutionWebhookError('INVALID_INSTANCE', 'La instancia del webhook no es válida.', 400);
      }
      if (payload.instance !== expectedInstance) {
        throw new EvolutionWebhookError('UNEXPECTED_INSTANCE', 'La instancia del webhook no está autorizada.', 403);
      }
      const data = Array.isArray(payload.data) ? payload.data : [payload.data];
      if (data.length > MAX_BATCH_SIZE) throw new EvolutionWebhookError('BATCH_TOO_LARGE', 'El lote del webhook supera el máximo permitido.', 413);

      const normalized = data.map((item) => normalizeMessage(payload, item)).filter(Boolean);
      if (!normalized.length) return Object.freeze({ accepted: 0, duplicates: 0, ignored: data.length });

      const client = await database.connect();
      let accepted = 0;
      let duplicates = 0;
      try {
        await client.query('BEGIN');
        for (const event of normalized) {
          const serialized = JSON.stringify(event);
          const digest = cryptoImpl.createHash('sha256').update(serialized, 'utf8').digest('hex');
          const result = await client.query(`
            INSERT INTO inbound_events(
              provider, instance, external_event_id, event_type,
              normalized_payload, payload_sha256
            ) VALUES ('evolution', $1, $2, $3, $4::jsonb, $5)
            ON CONFLICT (provider, instance, external_event_id) DO NOTHING
            RETURNING id::text AS id
          `, [event.instance, event.externalEventId, event.eventType, serialized, digest]);
          if (result.rowCount) accepted += 1;
          else duplicates += 1;
        }
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
      return Object.freeze({ accepted, duplicates, ignored: data.length - normalized.length });
    },
  });
}

module.exports = {
  createEvolutionWebhookService,
  EvolutionWebhookError,
  normalizeEventName,
  normalizeMessage,
  messageText,
};
