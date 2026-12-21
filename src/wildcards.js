// @ts-check
// Comodines (Fase 10). Funciones puras que MUTAN la sala recibida (sin APIs de Workers).
//
// Dos fuentes:
// - Premio "Bola comodín": cada ganador recibe un comodín del jugador, que se puede usar desde la ronda
//   SIGUIENTE (se guarda en `wildcardsNext` y pasa a `wildcards` al empezar la ronda). No caduca.
// - Bola comodín del bombo: con el ajuste `wildBallsPerRound`, en algunos sorteos sale una bola ★ en vez
//   de un número y cada cartón gana un comodín para esa ronda (`wildTokens` del cartón).
// Usar un comodín marca una casilla cuyo número aún no ha salido; cuenta para el bingo desde ese momento.
import { ERR } from './protocol.js';
import { CENTER } from '../public/js/shared/constants.js';

/** Premio del catálogo que da un comodín. */
export const WILD_PRIZE_ID = 'power-wildcard';
/** Las bolas comodín del bombo salen entre estos sorteos (contando también las propias bolas comodín). */
export const WILD_FIRST_DRAW = 4;
export const WILD_LAST_DRAW = 30;

/**
 * @typedef {Object} WildUse
 * @property {number} n    número de la casilla marcada con comodín
 * @property {number} at   bolas que habían salido al usarlo
 * @property {'card' | 'player'} src  de dónde salió: bola comodín del cartón o premio del jugador
 */

/**
 * @typedef {Object} WildStore
 * @property {'lobby' | 'playing' | 'paused' | 'round_over'} status
 * @property {number[]} balls
 * @property {Record<string, { name?: string, wildcards?: number, wildcardsNext?: number }>} players
 * @property {Record<string, { ownerId: string, grid: number[][], marks: number[], wild?: WildUse[], wildTokens?: number }>} cards
 */

/** @typedef {{ ok: false, code: string }} WildError */

const canMark = (/** @type {string} */ status) => status === 'playing' || status === 'paused';

/**
 * En qué sorteos de la ronda saldrá una bola comodín. Se decide al empezar la ronda y nunca sale del servidor.
 * @param {number} count 0-3
 * @param {(max: number) => number} randInt
 * @returns {number[]} números de sorteo (1 = el primero), ordenados
 */
export function planWildDraws(count, randInt) {
  const slots = [];
  for (let d = WILD_FIRST_DRAW; d <= WILD_LAST_DRAW; d++) slots.push(d);
  const plan = [];
  for (let i = 0; i < count && slots.length; i++) plan.push(slots.splice(randInt(slots.length), 1)[0]);
  return plan.sort((a, b) => a - b);
}

/** Comodines que tiene un jugador ahora (premio) y los que podrá usar desde la próxima ronda. @param {WildStore} room @param {string | null} playerId */
export function wildcardsOf(room, playerId) {
  const p = playerId ? room.players[playerId] : undefined;
  return { available: p?.wildcards ?? 0, next: p?.wildcardsNext ?? 0 };
}

/**
 * Al empezar una ronda, los comodines ganados en la anterior ya se pueden usar.
 * @param {WildStore} room
 */
export function activateWildcards(room) {
  for (const p of Object.values(room.players)) {
    if (!p.wildcardsNext) continue;
    p.wildcards = (p.wildcards ?? 0) + p.wildcardsNext;
    p.wildcardsNext = 0;
  }
}

/**
 * Si se anula la ronda, se devuelven los comodines de premio gastados en ella (los de la bola comodín eran de esa ronda).
 * @param {WildStore} room
 */
export function refundWildcards(room) {
  for (const c of Object.values(room.cards)) {
    const p = room.players[c.ownerId];
    if (!p) continue;
    const used = (c.wild ?? []).filter((w) => w.src === 'player').length;
    if (used) p.wildcards = (p.wildcards ?? 0) + used;
  }
}

/**
 * Premio "Bola comodín": un comodín para cada ganador, utilizable desde la próxima ronda.
 * @param {WildStore} room
 * @param {{ prize: { kind: string, id?: string } | null, winners: { playerId: string }[] }} entry etapa recién cerrada
 * @returns {boolean} si se repartió alguno
 */
export function awardWildPrize(room, entry) {
  if (entry.prize?.kind !== 'catalog' || entry.prize.id !== WILD_PRIZE_ID) return false;
  let any = false;
  for (const w of entry.winners) {
    const p = room.players[w.playerId];
    if (!p) continue; // se fue de la sala
    p.wildcardsNext = (p.wildcardsNext ?? 0) + 1;
    any = true;
  }
  return any;
}

/**
 * Bola comodín del bombo: cada cartón gana un comodín para esta ronda.
 * @param {WildStore} room
 * @returns {Set<string>} dueños de cartones (para enviarles sus cartones)
 */
export function giveWildTokens(room) {
  const owners = new Set();
  for (const c of Object.values(room.cards)) {
    c.wildTokens = (c.wildTokens ?? 0) + 1;
    owners.add(c.ownerId);
  }
  return owners;
}

/**
 * Usa un comodín en una casilla. Primero se gasta el del cartón (bola comodín, caduca con la ronda) y,
 * si no hay, uno de premio del jugador.
 * @param {WildStore} room
 * @param {string} ownerId
 * @param {{ cardId: string, row: number, col: number }} m
 * @returns {{ ok: true, use: WildUse } | WildError}
 */
export function useWildcard(room, ownerId, { cardId, row, col }) {
  const card = room.cards[cardId];
  if (!card || card.ownerId !== ownerId) return { ok: false, code: ERR.CARD_NOT_FOUND };
  if (!canMark(room.status)) return { ok: false, code: ERR.ROUND_NOT_RUNNING };
  const n = card.grid[row][col];
  card.wild ??= [];
  // La casilla libre, un número ya cantado o una casilla que ya tiene comodín no lo necesitan.
  if ((row === CENTER && col === CENTER) || room.balls.includes(n) || card.wild.some((w) => w.n === n)) {
    return { ok: false, code: ERR.WILD_NOT_NEEDED };
  }
  const player = room.players[ownerId];
  /** @type {'card' | 'player'} */
  let src;
  if ((card.wildTokens ?? 0) > 0) {
    card.wildTokens = /** @type {number} */ (card.wildTokens) - 1;
    src = 'card';
  } else if ((player?.wildcards ?? 0) > 0) {
    /** @type {any} */ (player).wildcards -= 1;
    src = 'player';
  } else {
    return { ok: false, code: ERR.NO_WILDCARD };
  }
  /** @type {WildUse} */
  const use = { n, at: room.balls.length, src };
  card.wild.push(use);
  return { ok: true, use };
}

/** Números con comodín de un cartón. @param {{ wild?: WildUse[] }} card */
export const wildNumbers = (card) => (card.wild ?? []).map((w) => w.n);
