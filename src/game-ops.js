// @ts-check
// Ronda, sorteo y marcado. Funciones puras que MUTAN el `game` recibido (sin APIs de Workers).
import { ERR } from './protocol.js';
import { CENTER, MIN_DRAW_GAP_MS, TOTAL_BALLS, WILD_BALL } from '../public/js/shared/constants.js';
import { clearRoundData, hasPending, hasWinner } from './claims.js';
import { activateWildcards, giveWildTokens, planWildDraws, refundWildcards } from './wildcards.js';

/**
 * @typedef {Object} GameStore
 * @property {'lobby' | 'playing' | 'paused' | 'round_over'} status
 * @property {number} round         número de ronda (empieza en 0; la primera es la 1)
 * @property {number[]} balls       bolas cantadas en orden
 * @property {number} lastDrawAt    momento del último sorteo (ms)
 * @property {Record<string, { id: string, ownerId: string, grid: number[][], marks: number[], wild?: import('./wildcards.js').WildUse[], wildTokens?: number }>} cards
 * @property {Record<string, { autoMark?: boolean, wildcards?: number, wildcardsNext?: number }>} players
 * @property {{ allowAutoMark?: boolean, wildBallsPerRound?: number }} [settings]  el marcado automático solo funciona si el anfitrión lo permite
 * @property {number} [drawSeq]     sorteos de la ronda, contando las bolas comodín (no baja al deshacer)
 * @property {number[]} [wildPlan]  sorteos en los que saldrá una bola comodín (secreto)
 * @property {boolean} [lastWild]   el último sorteo fue una bola comodín
 * @property {import('./claims.js').Claim[]} [claims]
 * @property {number} [stageIndex]
 * @property {number} [lockedBalls]  bolas de etapas ya cerradas: no se pueden deshacer
 */

/** @typedef {{ ok: false, code: string }} GameError */

/** ¿Se puede marcar? En pausa también (Fase 6), para no perder un número cantado justo antes. */
const canMark = (/** @type {string} */ status) => status === 'playing' || status === 'paused';

/** ¿Permite el anfitrión el marcado automático? @param {GameStore} g */
export const autoMarkAllowed = (g) => Boolean(g.settings?.allowAutoMark);

/**
 * Bolas que quedan en el bombo, en orden. Nunca se envían a los clientes.
 * @param {GameStore} g
 * @param {number[] | null} [pool] bolas posibles en esta ronda (jugada rápida); null = las 75
 */
export function remainingBalls(g, pool = null) {
  const called = new Set(g.balls);
  const all = pool ?? Array.from({ length: TOTAL_BALLS }, (_, i) => i + 1);
  return all.filter((n) => !called.has(n));
}

/** @param {GameStore} g */
function clearRound(g) {
  clearRoundData(/** @type {any} */ (g));
  g.lastDrawAt = 0;
}

/** ¿Hay bingos por resolver o por anunciar en la etapa en curso? @param {GameStore} g */
const claimsOpen = (g) => Boolean(g.claims) && (hasPending(/** @type {any} */ (g)) || hasWinner(/** @type {any} */ (g)));

/**
 * @param {GameStore} g
 * @param {(max: number) => number} [randInt] para decidir en qué sorteos salen las bolas comodín
 * @returns {{ ok: true } | GameError}
 */
export function startRound(g, randInt) {
  if (g.status !== 'lobby') return { ok: false, code: ERR.ROUND_RUNNING };
  clearRound(g);
  g.round += 1;
  g.status = 'playing';
  activateWildcards(/** @type {any} */ (g));
  const wilds = g.settings?.wildBallsPerRound ?? 0;
  g.wildPlan = wilds && randInt ? planWildDraws(wilds, randInt) : [];
  return { ok: true };
}

/**
 * Anula la ronda en curso y vuelve a la sala de espera (sin ganadores). Los cartones se conservan.
 * @param {GameStore} g
 * @returns {{ ok: true } | GameError}
 */
export function cancelRound(g) {
  if (!canMark(g.status)) return { ok: false, code: ERR.ROUND_NOT_RUNNING };
  refundWildcards(/** @type {any} */ (g));
  clearRound(g);
  g.status = 'lobby';
  return { ok: true };
}

/**
 * Marca un número en los cartones de quienes tienen el marcado automático.
 * @param {GameStore} g
 * @param {number} ball
 * @param {(ownerId: string) => boolean} [only] limitar a ciertos dueños
 * @returns {Set<string>} dueños con algún cartón cambiado
 */
function autoMarkBall(g, ball, only) {
  const changed = new Set();
  if (!autoMarkAllowed(g)) return changed;
  for (const c of Object.values(g.cards)) {
    if (!g.players[c.ownerId]?.autoMark || (only && !only(c.ownerId))) continue;
    if (c.marks.includes(ball) || !c.grid.some((row) => row.includes(ball))) continue;
    c.marks.push(ball);
    changed.add(c.ownerId);
  }
  return changed;
}

/**
 * Saca una bola al azar entre las que quedan, en el momento de sacarla.
 * @param {GameStore} g
 * @param {number} now
 * @param {(max: number) => number} randInt
 * @param {number[] | null} [pool] solo estas bolas (jugada rápida de una letra); null = las 75
 * @returns {{ ok: true, ball: number, wild: boolean, changedOwners: Set<string> } | GameError}
 *   con `wild`, salió una bola comodín (ball = WILD_BALL): cada cartón gana un comodín
 */
export function drawBall(g, now, randInt, pool = null) {
  if (g.status === 'paused') return { ok: false, code: ERR.ROUND_PAUSED };
  if (g.status !== 'playing') return { ok: false, code: ERR.ROUND_NOT_RUNNING };
  if (now - g.lastDrawAt < MIN_DRAW_GAP_MS) return { ok: false, code: ERR.TOO_SOON };
  const left = remainingBalls(g, pool);
  if (left.length === 0) return { ok: false, code: ERR.NO_BALLS_LEFT };
  g.drawSeq = (g.drawSeq ?? 0) + 1;
  g.lastDrawAt = now;
  const plan = g.wildPlan ?? [];
  if (plan.includes(g.drawSeq)) {
    g.wildPlan = plan.filter((d) => d !== g.drawSeq);
    g.lastWild = true;
    return { ok: true, ball: WILD_BALL, wild: true, changedOwners: giveWildTokens(/** @type {any} */ (g)) };
  }
  const ball = left[randInt(left.length)];
  g.balls.push(ball);
  g.lastWild = false;
  return { ok: true, ball, wild: false, changedOwners: autoMarkBall(g, ball) };
}

/**
 * Devuelve la última bola al bombo y la quita de todas las marcas.
 * @param {GameStore} g
 * @returns {{ ok: true, ball: number, changedOwners: Set<string> } | GameError}
 */
export function undoBall(g) {
  if (!canMark(g.status)) return { ok: false, code: ERR.ROUND_NOT_RUNNING };
  // Con un bingo en revisión, deshacer cambiaría la validez: primero se resuelve.
  if (claimsOpen(g)) return { ok: false, code: ERR.CLAIMS_PENDING };
  // Las bolas de una etapa ya cerrada (con ganador anunciado) no se devuelven.
  if (g.balls.length <= (g.lockedBalls ?? 0)) return { ok: false, code: ERR.NOTHING_TO_UNDO };
  const ball = /** @type {number} */ (g.balls.pop());
  const changedOwners = new Set();
  for (const c of Object.values(g.cards)) {
    const i = c.marks.indexOf(ball);
    if (i >= 0) {
      c.marks.splice(i, 1);
      changedOwners.add(c.ownerId);
    }
  }
  // Se permite sacar otra enseguida: deshacer no cuenta como sorteo. Las bolas comodín no se deshacen.
  g.lastDrawAt = 0;
  g.lastWild = false;
  return { ok: true, ball, changedOwners };
}

/**
 * Marca o desmarca una casilla. Solo se marcan números ya cantados; desmarcar siempre se puede.
 * @param {GameStore} g
 * @param {string} ownerId
 * @param {{ cardId: string, row: number, col: number, on: boolean }} m
 * @returns {{ ok: true, changed: boolean } | GameError}
 */
export function markCell(g, ownerId, { cardId, row, col, on }) {
  const card = g.cards[cardId];
  if (!card || card.ownerId !== ownerId) return { ok: false, code: ERR.CARD_NOT_FOUND };
  if (!canMark(g.status)) return { ok: false, code: ERR.ROUND_NOT_RUNNING };
  if (row === CENTER && col === CENTER) return { ok: true, changed: false }; // libre: siempre marcada
  const n = card.grid[row][col];
  const i = card.marks.indexOf(n);
  if (on) {
    if (!g.balls.includes(n)) return { ok: false, code: ERR.NOT_CALLED };
    if (i >= 0) return { ok: true, changed: false };
    card.marks.push(n);
  } else {
    if (i < 0) return { ok: true, changed: false };
    card.marks.splice(i, 1);
  }
  return { ok: true, changed: true };
}

/**
 * Activa o desactiva el marcado automático de un jugador. Al activarlo con la ronda en curso,
 * se marcan de golpe los números ya cantados que tenga. Activarlo exige que el anfitrión lo permita;
 * desactivarlo siempre se puede.
 * @param {GameStore} g
 * @param {string} playerId
 * @param {boolean} on
 * @returns {{ ok: true, cardsChanged: boolean } | GameError}
 */
export function setAutoMark(g, playerId, on) {
  const p = g.players[playerId];
  if (!p) return { ok: true, cardsChanged: false };
  if (on && !autoMarkAllowed(g)) return { ok: false, code: ERR.AUTO_MARK_OFF };
  p.autoMark = on;
  if (!on || !canMark(g.status)) return { ok: true, cardsChanged: false };
  let changed = false;
  for (const ball of g.balls) if (autoMarkBall(g, ball, (id) => id === playerId).size) changed = true;
  return { ok: true, cardsChanged: changed };
}

/**
 * Cuando el anfitrión permite el marcado automático con la ronda en curso, se ponen al día
 * los cartones de quienes ya lo tenían activado.
 * @param {GameStore} g
 * @returns {Set<string>} dueños con algún cartón cambiado
 */
export function catchUpAutoMark(g) {
  const changed = new Set();
  if (!canMark(g.status)) return changed;
  for (const ball of g.balls) for (const id of autoMarkBall(g, ball)) changed.add(id);
  return changed;
}
