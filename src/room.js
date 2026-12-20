// @ts-check
// Durable Object de una sala de bingo. En la Fase 0 es solo un esqueleto para
// que el binding exista; la lógica (Hibernation API, estado, reglas) llega en la Fase 1.
import { DurableObject } from 'cloudflare:workers';

export class BingoRoom extends DurableObject {
  /** @param {Request} _request */
  async fetch(_request) {
    return new Response('BingoRoom: pendiente (Fase 1)', { status: 501 });
  }
}
