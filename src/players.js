// @ts-check
// Registro de jugadores de una sala. Funciones puras sobre el objeto `players`
// (sin APIs de Workers) para poder probarlas con Vitest.
import { ERR } from '../public/js/shared/protocol.js';
import { nameKey, validateName } from '../public/js/shared/validate.js';

/**
 * @typedef {Object} PlayerRecord
 * @property {string} id      identificador público (se envía a todos)
 * @property {string} name
 * @property {string} key     nombre normalizado para comparar
 * @property {string} token   secreto para reconectar (solo lo conoce ese jugador)
 * @property {boolean} isHost
 * @property {number} joinedAt
 * @property {boolean} [autoMark] marcado automático (preferencia del jugador, se guarda en el servidor)
 */

/** @typedef {Record<string, PlayerRecord>} Players */

/**
 * @typedef {Object} JoinContext
 * @property {Set<string>} connectedIds jugadores con un socket abierto ahora mismo
 * @property {number} maxPlayers
 * @property {number} now
 * @property {() => string} newId
 * @property {() => string} newToken
 */

/**
 * @typedef {{ ok: true, player: PlayerRecord, kind: 'new' | 'resume' | 'takeover' } | { ok: false, code: string }} JoinResult
 */

/** @param {Players} players @param {string} token */
export function findByToken(players, token) {
  if (!token) return undefined; // el anfitrión no tiene token de jugador
  return Object.values(players).find((p) => p.token === token);
}

/** @param {Players} players @param {string} key */
export function findByNameKey(players, key) {
  return Object.values(players).find((p) => p.key === key);
}

/**
 * Une a alguien a la sala. MUTA `players` si crea o reasigna un jugador.
 * - Con token conocido: reanuda la sesión (el nombre enviado se ignora).
 * - Con un nombre de alguien desconectado: toma su lugar (p. ej. cambió de móvil) y se le da un token nuevo,
 *   de modo que el dispositivo anterior pierde la sesión.
 * - Con un nombre de alguien conectado: error "nombre en uso".
 * @param {Players} players
 * @param {{ name?: string, playerToken?: string }} hello
 * @param {JoinContext} ctx
 * @returns {JoinResult}
 */
export function joinPlayer(players, hello, ctx) {
  if (hello.playerToken) {
    const p = findByToken(players, hello.playerToken);
    if (p) return { ok: true, player: p, kind: 'resume' };
    if (hello.name === undefined) return { ok: false, code: ERR.UNKNOWN_PLAYER };
  }

  const v = validateName(hello.name);
  if (!v.ok) return v;
  const key = nameKey(v.name);

  const existing = findByNameKey(players, key);
  if (existing) {
    if (existing.isHost || ctx.connectedIds.has(existing.id)) return { ok: false, code: ERR.NAME_TAKEN };
    existing.token = ctx.newToken();
    return { ok: true, player: existing, kind: 'takeover' };
  }

  if (Object.keys(players).length >= ctx.maxPlayers) return { ok: false, code: ERR.ROOM_FULL };

  /** @type {PlayerRecord} */
  const player = { id: ctx.newId(), name: v.name, key, token: ctx.newToken(), isHost: false, joinedAt: ctx.now };
  players[player.id] = player;
  return { ok: true, player, kind: 'new' };
}

/**
 * Lista pública (sin tokens), ordenada por nombre.
 * @param {Players} players
 * @param {Set<string>} connectedIds
 * @param {Map<string, number>} [cardCounts] cuántos cartones tiene cada uno (sin los números)
 */
export function publicPlayerList(players, connectedIds, cardCounts = new Map()) {
  return Object.values(players)
    .map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.isHost,
      connected: connectedIds.has(p.id),
      cardCount: cardCounts.get(p.id) ?? 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
}

/**
 * Crea el registro de jugador del anfitrión ("Jugar yo también"). MUTA `players`.
 * El nombre no puede coincidir con el de NINGÚN jugador (conectado o no): el anfitrión
 * nunca ocupa el lugar de otro.
 * @param {Players} players
 * @param {unknown} rawName
 * @param {Pick<JoinContext, 'now' | 'newId'>} ctx
 * @returns {{ ok: true, player: PlayerRecord } | { ok: false, code: string }}
 */
export function addHostPlayer(players, rawName, ctx) {
  const v = validateName(rawName);
  if (!v.ok) return v;
  const key = nameKey(v.name);
  if (findByNameKey(players, key)) return { ok: false, code: ERR.NAME_TAKEN };
  // Sin token: el anfitrión se identifica con su token de admin, no con uno de jugador.
  /** @type {PlayerRecord} */
  const player = { id: ctx.newId(), name: v.name, key, token: '', isHost: true, joinedAt: ctx.now };
  players[player.id] = player;
  return { ok: true, player };
}
