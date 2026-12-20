// @ts-check
// Punto de entrada del Worker: API, WebSocket y archivos estáticos.
import { isValidRoomCode, normalizeRoomCode } from '../public/js/shared/validate.js';
import { adminConfigured, bearerToken, checkCredentials, createAdminToken, verifyAdminToken } from './auth.js';
import { randomInt, randomRoomCode } from './random.js';

export { BingoRoom } from './room.js';

/**
 * @typedef {Object} Env
 * @property {{ fetch: (req: Request) => Promise<Response> }} ASSETS
 * @property {DurableObjectNamespace} ROOMS
 * @property {string} [ADMIN_USER]
 * @property {string} [ADMIN_PASS]
 * @property {string} [SESSION_SECRET]
 */

const MAX_LOGIN_BODY = 1024;
const MAX_CREDENTIAL_LENGTH = 128;

/** @param {unknown} data @param {number} [status] */
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/** @param {number} ms */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Evita que otra web use el navegador de alguien contra esta API (sockets y login).
 * Sin cabecera Origin (scripts, bots de prueba) se permite.
 * @param {Request} request
 * @param {URL} url
 */
function sameOrigin(request, url) {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === url.host;
  } catch {
    return false;
  }
}

/**
 * Lee un cuerpo JSON pequeño. Devuelve null si es demasiado grande o no es JSON.
 * @param {Request} request
 * @param {number} maxBytes
 */
async function readSmallJson(request, maxBytes) {
  const len = Number(request.headers.get('Content-Length') ?? '0');
  if (len > maxBytes || !request.body) return null;
  // Se lee por trozos y se corta al pasarse: sin Content-Length (envío por trozos) no se carga entero en memoria.
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    buf.set(c, at);
    at += c.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(buf));
  } catch {
    return null;
  }
}

/** @param {Env} env @param {string} code */
const roomStub = (env, code) => env.ROOMS.get(env.ROOMS.idFromName(code));

/**
 * POST /api/admin/login  { user, pass } → { ok, token, exp }
 * @param {Request} request
 * @param {Env} env
 */
async function handleLogin(request, env) {
  if (!adminConfigured(env)) return json({ ok: false, error: 'admin_not_configured' }, 503);
  const body = await readSmallJson(request, MAX_LOGIN_BODY);
  const user = body?.user;
  const pass = body?.pass;
  const wellFormed =
    typeof user === 'string' &&
    typeof pass === 'string' &&
    user.length <= MAX_CREDENTIAL_LENGTH &&
    pass.length <= MAX_CREDENTIAL_LENGTH;

  if (!wellFormed || !(await checkCredentials(env, user, pass))) {
    // Retraso en los fallos (con variación) para frenar los intentos a ciegas.
    await sleep(1000 + randomInt(500));
    return json({ ok: false, error: 'bad_credentials' }, 401);
  }
  const { token, exp } = await createAdminToken(/** @type {string} */ (env.SESSION_SECRET), Date.now());
  return json({ ok: true, token, exp });
}

/**
 * POST /api/admin/room  (Authorization: Bearer <token>) → { ok, code }
 * @param {Request} request
 * @param {Env} env
 */
async function handleCreateRoom(request, env) {
  const v = await verifyAdminToken(env.SESSION_SECRET, bearerToken(request), Date.now());
  if (!v.ok) return json({ ok: false, error: v.reason === 'expired' ? 'auth_expired' : 'auth_failed' }, 401);
  for (let i = 0; i < 10; i++) {
    const code = randomRoomCode();
    const res = await roomStub(env, code).fetch('https://room/init', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
    if (res.status === 201) return json({ ok: true, code }, 201);
  }
  return json({ ok: false, error: 'no_free_code' }, 503);
}

export default {
  /**
   * @param {Request} request
   * @param {Env} env
   */
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return json({ ok: true, name: 'Bingo Familia Llatas Plus' });
    }

    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return json({ ok: false, error: 'upgrade_required' }, 426);
      if (!sameOrigin(request, url)) return json({ ok: false, error: 'forbidden' }, 403);
      const code = normalizeRoomCode(url.searchParams.get('sala'));
      if (!isValidRoomCode(code)) return json({ ok: false, error: 'bad_room_code' }, 400);
      return roomStub(env, code).fetch(request);
    }

    if (url.pathname === '/api/admin/login' || url.pathname === '/api/admin/room') {
      if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);
      if (!sameOrigin(request, url)) return json({ ok: false, error: 'forbidden' }, 403);
      return url.pathname === '/api/admin/login' ? handleLogin(request, env) : handleCreateRoom(request, env);
    }

    if (url.pathname.startsWith('/api/')) {
      return json({ ok: false, error: 'not_found' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
