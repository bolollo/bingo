// @ts-check
// Punto de entrada del Worker: API, WebSocket (Fase 1) y archivos estáticos.

export { BingoRoom } from './room.js';

/**
 * @typedef {Object} Env
 * @property {{ fetch: (req: Request) => Promise<Response> }} ASSETS
 * @property {DurableObjectNamespace} ROOMS
 * @property {string} [ADMIN_USER]
 * @property {string} [ADMIN_PASS]
 * @property {string} [SESSION_SECRET]
 */

/** @param {unknown} data @param {number} [status] */
function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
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

    if (url.pathname.startsWith('/api/') || url.pathname === '/ws') {
      return json({ ok: false, error: 'not_found' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
