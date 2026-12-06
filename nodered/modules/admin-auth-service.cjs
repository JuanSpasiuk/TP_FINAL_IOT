'use strict';

const net = require('node:net');
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const SESSION_COOKIE_NAME = 'gp_admin_session';
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,64}$/;

class AdminAuthError extends Error {
  constructor(code, message, status, retryAfterSeconds = null) {
    super(message);
    this.name = 'AdminAuthError';
    this.code = code;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function createAdminAuthService(database, {
  bcrypt = require('bcryptjs'),
  crypto = require('node:crypto'),
  now = Date.now,
  sessionTtlSeconds = SESSION_TTL_SECONDS,
  windowMs = 15 * 60 * 1000,
  maxUsernameAttempts = 10,
  maxAddressAttempts = 60,
} = {}) {
  if (!database || typeof database.query !== 'function') throw new TypeError('Se requiere un cliente con query()');
  if (typeof bcrypt?.compare !== 'function' || typeof bcrypt?.hashSync !== 'function') throw new TypeError('Se requiere bcryptjs');
  if (typeof crypto?.randomBytes !== 'function' || typeof crypto?.createHash !== 'function') throw new TypeError('Se requiere crypto');
  if (!Number.isSafeInteger(sessionTtlSeconds) || sessionTtlSeconds < 60 || sessionTtlSeconds > 24 * 60 * 60) {
    throw new RangeError('La duración de sesión debe estar entre 60 segundos y 24 horas.');
  }

  const dummyHash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 12);
  const attemptWindows = new Map();

  function consumeAttempt(key, limit) {
    const timestamp = now();
    let entry = attemptWindows.get(key);
    if (!entry || entry.resetAt <= timestamp) {
      entry = { count: 0, resetAt: timestamp + windowMs };
      attemptWindows.set(key, entry);
    }
    if (entry.count >= limit) {
      throw new AdminAuthError(
        'RATE_LIMITED',
        'Demasiados intentos. Espera antes de volver a intentar.',
        429,
        Math.max(1, Math.ceil((entry.resetAt - timestamp) / 1000)),
      );
    }
    entry.count += 1;

    if (attemptWindows.size > 10000) {
      for (const [bucket, value] of attemptWindows) {
        if (value.resetAt <= timestamp) attemptWindows.delete(bucket);
      }
      while (attemptWindows.size > 10000) attemptWindows.delete(attemptWindows.keys().next().value);
    }
  }

  function sessionTokenHash(token) {
    return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
  }

  return Object.freeze({
    async login({ username, password, remoteAddress = '' }) {
      const candidateUsername = typeof username === 'string' ? username.trim().toLowerCase() : '';
      const usernameValid = USERNAME_PATTERN.test(candidateUsername);
      const bucketUsername = usernameValid ? candidateUsername : '<invalid>';
      const address = typeof remoteAddress === 'string' && net.isIP(remoteAddress) ? remoteAddress : '<unknown>';

      consumeAttempt(`address:${address}`, maxAddressAttempts);
      consumeAttempt(`username:${bucketUsername}`, maxUsernameAttempts);

      const suppliedPassword = typeof password === 'string' ? password : '';
      const passwordValid = Buffer.byteLength(suppliedPassword, 'utf8') > 0
        && Buffer.byteLength(suppliedPassword, 'utf8') <= 72;
      const passwordForComparison = passwordValid ? suppliedPassword : '';

      let account = null;
      if (usernameValid) {
        const result = await database.query(`
          SELECT id::text AS id, username, role, password_hash
          FROM admin_users
          WHERE lower(username) = $1 AND active = true
          LIMIT 1
        `, [candidateUsername]);
        account = result.rows[0] || null;
      }

      const validPassword = await bcrypt.compare(passwordForComparison, account?.password_hash || dummyHash);
      if (!account || !passwordValid || !validPassword) {
        throw new AdminAuthError('INVALID_CREDENTIALS', 'Usuario o contraseña incorrectos.', 401);
      }

      const token = crypto.randomBytes(32).toString('base64url');
      const tokenHash = sessionTokenHash(token);
      const result = await database.query(`
        INSERT INTO admin_sessions(admin_user_id, token_hash, expires_at)
        VALUES ($1::uuid, $2, now() + ($3::integer * interval '1 second'))
        RETURNING expires_at
      `, [account.id, tokenHash, sessionTtlSeconds]);

      attemptWindows.delete(`username:${bucketUsername}`);
      return Object.freeze({
        token,
        expiresAt: result.rows[0].expires_at,
        user: Object.freeze({ id: account.id, username: account.username, role: account.role }),
      });
    },

    async getSession(token) {
      if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) return null;
      const result = await database.query(`
        SELECT u.id::text AS id, u.username, u.role, s.expires_at
        FROM admin_sessions AS s
        JOIN admin_users AS u ON u.id = s.admin_user_id
        WHERE s.token_hash = $1
          AND s.revoked_at IS NULL
          AND s.expires_at > now()
          AND u.active = true
        LIMIT 1
      `, [sessionTokenHash(token)]);
      const session = result.rows[0];
      if (!session) return null;
      return Object.freeze({
        user: Object.freeze({ id: session.id, username: session.username, role: session.role }),
        expiresAt: session.expires_at,
      });
    },

    async revokeSession(token) {
      if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) return false;
      const result = await database.query(`
        UPDATE admin_sessions SET revoked_at = now()
        WHERE token_hash = $1 AND revoked_at IS NULL
      `, [sessionTokenHash(token)]);
      return result.rowCount > 0;
    },
  });
}

function readSessionCookie(header) {
  if (typeof header !== 'string') return null;
  const matches = header.split(';').map((part) => part.trim())
    .filter((part) => part.startsWith(`${SESSION_COOKIE_NAME}=`));
  if (matches.length !== 1) return null;
  const token = matches[0].slice(SESSION_COOKIE_NAME.length + 1);
  return TOKEN_PATTERN.test(token) ? token : null;
}

function createAdminAuthHelpers({ secureCookie = false, authService = null } = {}) {
  const roleLevel = Object.freeze({ READ_ONLY: 1, OPERATOR: 2, ADMIN: 3, OWNER: 4 });

  return Object.freeze({
    readSessionCookie,

    sessionCookie(token, { clear = false } = {}) {
      const value = clear ? '' : token;
      const maxAge = clear ? 0 : SESSION_TTL_SECONDS;
      const secure = secureCookie ? '; Secure' : '';
      return `${SESSION_COOKIE_NAME}=${value}; Path=/api/v1/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
    },

    hasJsonContentType(headers = {}) {
      return typeof headers['content-type'] === 'string'
        && /^application\/json(?:\s*;|\s*$)/i.test(headers['content-type']);
    },

    isSameOrigin(headers = {}) {
      const origin = headers.origin;
      if (origin === undefined) return true;
      if (typeof origin !== 'string' || origin === 'null' || typeof headers.host !== 'string') return false;
      try {
        const parsed = new URL(origin);
        const forwardedProtocol = typeof headers['x-forwarded-proto'] === 'string'
          ? headers['x-forwarded-proto'].split(',')[0].trim().toLowerCase()
          : '';
        const expectedProtocol = forwardedProtocol === 'https' ? 'https' : 'http';
        return (parsed.protocol === 'http:' || parsed.protocol === 'https:')
          && parsed.protocol === `${expectedProtocol}:`
          && parsed.host.toLowerCase() === headers.host.toLowerCase();
      } catch {
        return false;
      }
    },

    async resolveAdmin(headers = {}) {
      if (!authService || typeof authService.getSession !== 'function') throw new TypeError('Servicio de sesión no configurado.');
      const token = readSessionCookie(headers.cookie);
      return token ? authService.getSession(token) : null;
    },

    hasMinimumRole(user, minimumRole) {
      return Boolean(user && roleLevel[user.role] && roleLevel[minimumRole]
        && roleLevel[user.role] >= roleLevel[minimumRole]);
    },
  });
}

module.exports = {
  createAdminAuthService,
  createAdminAuthHelpers,
  AdminAuthError,
  SESSION_TTL_SECONDS,
};
