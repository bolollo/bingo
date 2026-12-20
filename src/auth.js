// @ts-check
// Autenticación del anfitrión: comprobación de credenciales en tiempo constante
// y tokens firmados con HMAC-SHA256 que caducan. Solo usa Web Crypto (sirve en Workers y en Node).

export const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // una noche larga de parranda
export const MIN_SECRET_LENGTH = 32;
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const enc = new TextEncoder();

/**
 * @typedef {{ ADMIN_USER?: string, ADMIN_PASS?: string, SESSION_SECRET?: string }} AuthEnv
 */

/** ¿Están configurados los secretos? @param {AuthEnv} env */
export function adminConfigured(env) {
  return Boolean(env.ADMIN_USER && env.ADMIN_PASS && env.SESSION_SECRET && env.SESSION_SECRET.length >= MIN_SECRET_LENGTH);
}

/** @type {Map<string, Promise<CryptoKey>>} */
const keyCache = new Map();

/** @param {string} secret */
function hmacKey(secret) {
  let key = keyCache.get(secret);
  if (!key) {
    key = crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    keyCache.set(secret, key);
  }
  return key;
}

/** @param {string} secret @param {string} data */
async function hmac(secret, data) {
  return new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(data)));
}

/**
 * Compara dos arrays sin salir antes de tiempo (el tiempo no depende de dónde difieren).
 * @param {Uint8Array} a @param {Uint8Array} b
 */
export function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** @param {Uint8Array} bytes */
function toBase64Url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** @param {string} s */
function fromBase64Url(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/**
 * Comprueba usuario y contraseña. Se comparan los HMAC (misma longitud siempre) y se evalúan
 * los dos campos sin cortocircuito, para no filtrar por tiempo cuál falló ni cuánto coincide.
 * @param {AuthEnv} env
 * @param {string} user
 * @param {string} pass
 */
export async function checkCredentials(env, user, pass) {
  if (!adminConfigured(env)) return false;
  const secret = /** @type {string} */ (env.SESSION_SECRET);
  const [u1, u2, p1, p2] = await Promise.all([
    hmac(secret, 'user:' + user),
    hmac(secret, 'user:' + env.ADMIN_USER),
    hmac(secret, 'pass:' + pass),
    hmac(secret, 'pass:' + env.ADMIN_PASS),
  ]);
  const okUser = constantTimeEqual(u1, u2);
  const okPass = constantTimeEqual(p1, p2);
  return okUser && okPass;
}

/**
 * @param {string} secret
 * @param {number} now
 * @returns {Promise<{ token: string, exp: number }>}
 */
export async function createAdminToken(secret, now) {
  const exp = now + TOKEN_TTL_MS;
  const payload = toBase64Url(enc.encode(JSON.stringify({ sub: 'admin', iat: now, exp })));
  const body = `v1.${payload}`;
  const sig = toBase64Url(await hmac(secret, 'token:' + body));
  return { token: `${body}.${sig}`, exp };
}

/**
 * @param {string | undefined} secret
 * @param {unknown} token
 * @param {number} now
 * @returns {Promise<{ ok: true, exp: number } | { ok: false, reason: 'malformed' | 'signature' | 'expired' | 'config' }>}
 */
export async function verifyAdminToken(secret, token, now) {
  if (!secret || secret.length < MIN_SECRET_LENGTH) return { ok: false, reason: 'config' };
  if (typeof token !== 'string' || token.length > 1024) return { ok: false, reason: 'malformed' };
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return { ok: false, reason: 'malformed' };
  let given;
  try {
    given = fromBase64Url(parts[2]);
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  const expected = await hmac(secret, `token:v1.${parts[1]}`);
  if (!constantTimeEqual(given, expected)) return { ok: false, reason: 'signature' };
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1])));
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (payload?.sub !== 'admin' || !Number.isFinite(payload.exp) || !Number.isFinite(payload.iat)) {
    return { ok: false, reason: 'malformed' };
  }
  if (payload.iat > now + CLOCK_SKEW_MS || payload.exp <= now) return { ok: false, reason: 'expired' };
  return { ok: true, exp: payload.exp };
}

/**
 * Extrae el token de la cabecera Authorization: Bearer <token>.
 * @param {Request} request
 */
export function bearerToken(request) {
  const h = request.headers.get('Authorization') ?? '';
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  return m ? m[1] : null;
}
