// @ts-check
// Punto de entrada del Worker: API, WebSocket y archivos estáticos.
import { isValidRoomCode, normalizeRoomCode } from '../public/js/shared/validate.js';
import { randomRoomCode } from './random.js';

export { BingoRoom } from './room.js';

/**
 * @typedef {Object} Env
 * @property {{ fetch: (req: Request) => Promise<Response> }} ASSETS
 * @property {DurableObjectNamespace} ROOMS
 * @property {string} [ADMIN_USER]
 * @property {string} [ADMIN_PASS]
 * @property {string} [SESSION_SECRET]
 * @property {string} [DEV_ROOMS] "1" activa la creación provisional de salas (solo local, Fase 1)
 */

/** @param {unknown} data @param {number} [status] */
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/**
 * Evita que otra web abra sockets en nombre del navegador del jugador.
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

/** @param {Env} env @param {string} code */
const roomStub = (env, code) => env.ROOMS.get(env.ROOMS.idFromName(code));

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

    // PROVISIONAL (Fase 1): crear sala sin login, solo si DEV_ROOMS=1 en .dev.vars.
    // En la Fase 2 se sustituye por POST /api/admin/room con token de admin.
    if (url.pathname === '/api/dev/room' && request.method === 'POST') {
      if (env.DEV_ROOMS !== '1') return json({ ok: false, error: 'not_found' }, 404);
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

    if (url.pathname.startsWith('/api/')) {
      return json({ ok: false, error: 'not_found' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
