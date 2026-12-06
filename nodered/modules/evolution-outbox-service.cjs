'use strict';

const crypto = require('node:crypto');

const DEFAULT_MAX_ATTEMPTS = 10;
const MAX_MESSAGE_LENGTH = 4000;
const PERMANENT_HTTP_STATUSES = new Set([400, 401, 403, 404, 405, 415, 422]);

function safeErrorCode(value, fallback = 'EVOLUTION_REQUEST_FAILED') {
  const normalized = typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, 70) : '';
  return normalized || fallback;
}

function createEvolutionOutboxService(database, {
  apiUrl,
  apiKey,
  instance,
  enabled = false,
  fetchImpl = globalThis.fetch,
  cryptoImpl = crypto,
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
  requestTimeoutMs = 15000,
} = {}) {
  if (!database || typeof database.query !== 'function') throw new TypeError('Se requiere un pool PostgreSQL con query()');
  if (typeof apiUrl !== 'string' || !/^https?:\/\//i.test(apiUrl)) throw new TypeError('Se requiere una URL de Evolution API válida');
  if (typeof apiKey !== 'string' || apiKey.length < 16) throw new TypeError('Se requiere la clave de Evolution API');
  if (typeof instance !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/.test(instance)) throw new TypeError('Se requiere una instancia Evolution válida');
  if (typeof fetchImpl !== 'function') throw new TypeError('Se requiere fetch para comunicarse con Evolution API');
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 50) throw new TypeError('maxAttempts debe ser un entero entre 1 y 50');

  let busy = false;
  const endpoint = `${apiUrl.replace(/\/+$/, '')}/message/sendText/${encodeURIComponent(instance)}`;

  async function claimOne() {
    const leaseToken = cryptoImpl.randomUUID();
    const result = await database.query(`
      WITH candidate AS (
        SELECT id
        FROM outbound_messages
        WHERE (status IN ('PENDING','RETRY') AND next_attempt_at <= now())
           OR (status = 'LEASED' AND lease_expires_at <= now())
        ORDER BY next_attempt_at, created_at, id
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      UPDATE outbound_messages AS message
      SET status = 'LEASED',
          attempt_count = message.attempt_count + 1,
          lease_token = $1::uuid,
          lease_expires_at = now() + interval '60 seconds',
          updated_at = now()
      FROM candidate
      WHERE message.id = candidate.id
      RETURNING message.id::text AS id,
                message.destination_e164,
                message.message_text,
                message.attempt_count,
                message.lease_token::text AS lease_token
    `, [leaseToken]);
    return result.rows[0] || null;
  }

  async function markSent(message, providerMessageId) {
    const result = await database.query(`
      UPDATE outbound_messages
      SET status = 'SENT',
          provider_message_id = $1,
          sent_at = now(),
          lease_token = NULL,
          lease_expires_at = NULL,
          last_error_code = NULL,
          updated_at = now()
      WHERE id = $2::uuid AND status = 'LEASED' AND lease_token = $3::uuid
      RETURNING id
    `, [providerMessageId, message.id, message.lease_token]);
    return result.rowCount > 0;
  }

  async function markFailed(message, errorCode, permanent) {
    const result = await database.query(`
      UPDATE outbound_messages
      SET status = CASE
            WHEN $1::boolean OR attempt_count >= $2::integer THEN 'DEAD'
            ELSE 'RETRY'
          END,
          next_attempt_at = now() + make_interval(secs =>
            LEAST(3600, (5 * power(2, LEAST(attempt_count - 1, 9)))::integer)
          ),
          lease_token = NULL,
          lease_expires_at = NULL,
          last_error_code = $3,
          updated_at = now()
      WHERE id = $4::uuid AND status = 'LEASED' AND lease_token = $5::uuid
      RETURNING status
    `, [permanent, maxAttempts, safeErrorCode(errorCode), message.id, message.lease_token]);
    return result.rows[0]?.status || null;
  }

  async function requestSend(message) {
    if (typeof message.message_text !== 'string' || !message.message_text.trim()
        || message.message_text.length > MAX_MESSAGE_LENGTH) {
      return { ok: false, code: 'INVALID_OUTBOX_MESSAGE', permanent: true };
    }
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { apikey: apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ number: message.destination_e164.slice(1), text: message.message_text }),
        signal: AbortSignal.timeout(requestTimeoutMs),
      });
    } catch (error) {
      return { ok: false, code: safeErrorCode(error?.name, 'EVOLUTION_NETWORK_ERROR'), permanent: false };
    }

    let providerResponse = null;
    try { providerResponse = await response.json(); } catch { /* An accepted non-JSON response still has no provider ID. */ }
    if (!response.ok) {
      const code = `EVOLUTION_HTTP_${response.status}`;
      const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
      return { ok: false, code, permanent: PERMANENT_HTTP_STATUSES.has(response.status) || !retryable };
    }
    const providerMessageId = providerResponse && providerResponse.key && typeof providerResponse.key.id === 'string'
      ? providerResponse.key.id.slice(0, 200)
      : null;
    return { ok: true, providerMessageId };
  }

  return Object.freeze({
    async processNext() {
      if (!enabled) return Object.freeze({ processed: false, disabled: true });
      if (busy) return Object.freeze({ processed: false, busy: true });
      busy = true;
      try {
        const message = await claimOne();
        if (!message) return Object.freeze({ processed: false, idle: true });

        const outcome = await requestSend(message);
        if (outcome.ok) {
          const sent = await markSent(message, outcome.providerMessageId);
          return Object.freeze({ processed: true, sent, messageId: message.id });
        }
        const status = await markFailed(message, outcome.code, outcome.permanent);
        return Object.freeze({ processed: true, retrying: status === 'RETRY', dead: status === 'DEAD', messageId: message.id });
      } finally {
        busy = false;
      }
    },
  });
}

module.exports = { createEvolutionOutboxService, safeErrorCode };
