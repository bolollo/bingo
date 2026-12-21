// @ts-check
// Cantar bingo, validarlo y cerrar etapas y rondas. Funciones puras que MUTAN la sala recibida.
//
// Flujo (PLAN §3.4): un jugador canta → la partida se pausa → el servidor calcula si es válido →
// el anfitrión decide (salvo si quien canta es el propio anfitrión: lo resuelve el servidor) →
// con al menos un bingo válido, el anfitrión cierra la etapa y se anuncian los ganadores; si todos
// eran falsos, la partida sigue sola. Con varias etapas, la ronda continúa con las mismas bolas.
import { ERR } from './protocol.js';
import { completedAt, resolvePattern } from '../public/js/shared/patterns.js';

/**
 * @typedef {Object} Claim
 * @property {string} id
 * @property {string} playerId
 * @property {string} name          nombre en el momento de cantar (por si luego sale de la sala)
 * @property {boolean} isHost
 * @property {string} cardId
 * @property {number[][]} grid      copia del cartón (por si luego se borra)
 * @property {{ n: number, at: number }[]} [wild]  comodines usados en ese cartón al cantar
 * @property {number} stage         etapa (0 = la primera)
 * @property {number} ballCount     bolas que habían salido al cantar ("actual #Y")
 * @property {number | null} completedAt  bola con la que se completó ("completado en #X"), o null
 * @property {'pending' | 'valid' | 'false'} status
 * @property {boolean} auto         lo resolvió el servidor (bingo del anfitrión)
 * @property {boolean} [disqualified]
 */

/**
 * @typedef {Object} HallEntry
 * @property {number} round
 * @property {number} stage
 * @property {number} stages
 * @property {import('./round-setup.js').PatternRef} pattern
 * @property {import('./round-setup.js').Prize} prize
 * @property {{ playerId: string, name: string, isHost: boolean }[]} winners
 */

/**
 * @typedef {Object} ClaimStore
 * @property {'lobby' | 'playing' | 'paused' | 'round_over'} status
 * @property {number} round
 * @property {number[]} balls
 * @property {Record<string, { name: string, isHost?: boolean }>} players
 * @property {Record<string, { id: string, ownerId: string, grid: number[][], marks: number[] }>} cards
 * @property {import('./round-setup.js').Stage[]} stages
 * @property {number} stageIndex
 * @property {Claim[]} claims
 * @property {string[]} disqualified   jugadores fuera de esta ronda por bingo falso
 * @property {boolean} manualPause     la pausa la pidió el anfitrión (no se reanuda sola)
 * @property {number} lockedBalls      bolas de etapas ya cerradas (no se pueden deshacer)
 * @property {HallEntry[]} hall        Salón de la Fama de la sesión
 */

/** @typedef {{ ok: false, code: string }} ClaimError */

/** Tope defensivo de reclamaciones por ronda (un cliente modificado no puede llenar la memoria). */
export const MAX_CLAIMS_PER_ROUND = 300;
/** Entradas del Salón de la Fama que se conservan. */
export const MAX_HALL = 100;

const isRunning = (/** @type {string} */ status) => status === 'playing' || status === 'paused';

/** Reclamaciones de la etapa en curso. @param {ClaimStore} room */
export const stageClaims = (room) => room.claims.filter((c) => c.stage === room.stageIndex);
/** @param {ClaimStore} room */
export const hasPending = (room) => stageClaims(room).some((c) => c.status === 'pending');
/** ¿Hay algún bingo válido en la etapa en curso (aún sin anunciar)? @param {ClaimStore} room */
export const hasWinner = (room) => stageClaims(room).some((c) => c.status === 'valid');

/**
 * Tras resolver: si no queda nada pendiente ni ningún ganador por anunciar, y la pausa no la pidió
 * el anfitrión, la partida sigue sola.
 * @param {ClaimStore} room
 */
function settle(room) {
  if (room.status === 'paused' && !room.manualPause && !hasPending(room) && !hasWinner(room)) room.status = 'playing';
}

/** Vacía todo lo de la ronda (bolas, marcas, reclamaciones, etapa). @param {ClaimStore} room */
export function clearRoundData(room) {
  room.balls = [];
  room.claims = [];
  room.disqualified = [];
  room.stageIndex = 0;
  room.manualPause = false;
  room.lockedBalls = 0;
  /** @type {any} */ (room).drawSeq = 0;
  /** @type {any} */ (room).wildPlan = [];
  /** @type {any} */ (room).lastWild = false;
  for (const c of Object.values(room.cards)) {
    c.marks = [];
    // Comodines usados y los de la bola comodín: son de la ronda.
    /** @type {any} */ (c).wild = [];
    /** @type {any} */ (c).wildTokens = 0;
  }
}

/**
 * Un jugador (o el anfitrión que juega) canta bingo con uno de sus cartones.
 * @param {ClaimStore} room
 * @param {string} playerId
 * @param {string} cardId
 * @param {() => string} newId
 * @param {boolean} disqualifyOnFalse
 * @returns {{ ok: true, claim: Claim } | ClaimError}
 */
export function claimBingo(room, playerId, cardId, newId, disqualifyOnFalse) {
  if (!isRunning(room.status)) return { ok: false, code: ERR.ROUND_NOT_RUNNING };
  const player = room.players[playerId];
  const card = room.cards[cardId];
  if (!player || !card || card.ownerId !== playerId) return { ok: false, code: ERR.CARD_NOT_FOUND };
  if (room.disqualified.includes(playerId)) return { ok: false, code: ERR.DISQUALIFIED };
  const mine = stageClaims(room).filter((c) => c.playerId === playerId);
  // Una reclamación pendiente por jugador, y no se repite un cartón que ya ganó esta etapa.
  if (mine.some((c) => c.status === 'pending' || (c.status === 'valid' && c.cardId === cardId))) {
    return { ok: false, code: ERR.CLAIM_EXISTS };
  }
  if (room.claims.length >= MAX_CLAIMS_PER_ROUND) return { ok: false, code: ERR.TOO_MANY_CLAIMS };

  const pattern = resolvePattern(room.stages[room.stageIndex].pattern);
  const wild = (/** @type {{ wild?: { n: number, at: number }[] }} */ (card).wild ?? []).map((w) => ({ n: w.n, at: w.at }));
  const at = pattern ? completedAt(pattern, card.grid, room.balls, wild) : null;
  const isHost = Boolean(player.isHost);
  /** @type {Claim} */
  const claim = {
    id: newId(),
    playerId,
    name: player.name,
    isHost,
    cardId,
    grid: card.grid.map((row) => [...row]),
    wild,
    stage: room.stageIndex,
    ballCount: room.balls.length,
    completedAt: at,
    // El bingo del anfitrión lo resuelve el servidor: él no puede validarse a sí mismo.
    status: isHost ? (at !== null ? 'valid' : 'false') : 'pending',
    auto: isHost,
  };
  room.claims.push(claim);
  if (claim.status === 'false') {
    // Bingo falso del anfitrión: mismas reglas que los demás, y la partida no llega a pararse.
    applyFalsePenalty(room, claim, disqualifyOnFalse);
    return { ok: true, claim };
  }
  room.status = 'paused';
  return { ok: true, claim };
}

/**
 * El anfitrión decide si una reclamación es válida o falsa.
 * @param {ClaimStore} room
 * @param {string} claimId
 * @param {boolean} valid
 * @param {boolean} disqualifyOnFalse
 * @returns {{ ok: true, claim: Claim } | ClaimError}
 */
export function resolveClaim(room, claimId, valid, disqualifyOnFalse) {
  const claim = stageClaims(room).find((c) => c.id === claimId);
  if (!claim || !isRunning(room.status)) return { ok: false, code: ERR.CLAIM_NOT_FOUND };
  if (claim.auto) return { ok: false, code: ERR.CLAIM_AUTO };
  if (claim.status !== 'pending') return { ok: false, code: ERR.CLAIM_NOT_PENDING };
  claim.status = valid ? 'valid' : 'false';
  if (!valid) applyFalsePenalty(room, claim, disqualifyOnFalse);
  settle(room);
  return { ok: true, claim };
}

/**
 * @param {ClaimStore} room
 * @param {Claim} claim
 * @param {boolean} disqualifyOnFalse
 */
export function applyFalsePenalty(room, claim, disqualifyOnFalse) {
  if (!disqualifyOnFalse) return;
  claim.disqualified = true;
  if (!room.disqualified.includes(claim.playerId)) room.disqualified.push(claim.playerId);
}

/**
 * Cierra la etapa en curso con sus ganadores (empate si hay varios) y los pasa al Salón de la Fama.
 * Si quedan etapas, la ronda sigue con las mismas bolas; si no, termina.
 * @param {ClaimStore} room
 * @returns {{ ok: true, entry: HallEntry, last: boolean } | ClaimError}
 */
export function closeStage(room) {
  if (!isRunning(room.status)) return { ok: false, code: ERR.ROUND_NOT_RUNNING };
  if (hasPending(room)) return { ok: false, code: ERR.CLAIMS_PENDING };
  if (!hasWinner(room)) return { ok: false, code: ERR.NO_WINNER };
  const seen = new Set();
  const winners = [];
  for (const c of stageClaims(room)) {
    if (c.status !== 'valid' || seen.has(c.playerId)) continue;
    seen.add(c.playerId);
    winners.push({ playerId: c.playerId, name: c.name, isHost: c.isHost });
  }
  const stage = room.stages[room.stageIndex];
  /** @type {HallEntry} */
  const entry = {
    round: room.round,
    stage: room.stageIndex,
    stages: room.stages.length,
    pattern: stage.pattern,
    prize: stage.prize,
    winners,
  };
  room.hall.push(entry);
  if (room.hall.length > MAX_HALL) room.hall.splice(0, room.hall.length - MAX_HALL);
  room.lockedBalls = room.balls.length;
  const last = room.stageIndex >= room.stages.length - 1;
  room.manualPause = false;
  if (last) {
    room.status = 'round_over';
  } else {
    room.stageIndex += 1;
    room.status = 'playing';
  }
  return { ok: true, entry, last };
}

/** Pausa pedida por el anfitrión (no se reanuda sola). @param {ClaimStore} room */
export function pauseRound(room) {
  if (!isRunning(room.status)) return /** @type {ClaimError} */ ({ ok: false, code: ERR.ROUND_NOT_RUNNING });
  room.status = 'paused';
  room.manualPause = true;
  return /** @type {{ ok: true }} */ ({ ok: true });
}

/** @param {ClaimStore} room @returns {{ ok: true } | ClaimError} */
export function resumeRound(room) {
  if (!isRunning(room.status)) return { ok: false, code: ERR.ROUND_NOT_RUNNING };
  if (hasPending(room)) return { ok: false, code: ERR.CLAIMS_PENDING };
  // Con un bingo válido sin anunciar no se sigue sacando bolas: primero se cierra la etapa.
  if (hasWinner(room)) return { ok: false, code: ERR.STAGE_WON };
  room.status = 'playing';
  room.manualPause = false;
  return { ok: true };
}

/** Tras terminar la ronda, vuelve a la sala de espera (los cartones se conservan y se desbloquean). @param {ClaimStore} room */
export function nextRound(room) {
  if (room.status !== 'round_over') return /** @type {ClaimError} */ ({ ok: false, code: ERR.ROUND_NOT_OVER });
  clearRoundData(room);
  room.status = 'lobby';
  return /** @type {{ ok: true }} */ ({ ok: true });
}

/** Reiniciar sala: sala de espera, ronda 0 y Salón de la Fama vacío. Jugadores y cartones se conservan. @param {ClaimStore} room */
export function resetRoom(room) {
  clearRoundData(room);
  room.status = 'lobby';
  room.round = 0;
  room.hall = [];
  return /** @type {{ ok: true }} */ ({ ok: true });
}

/**
 * Si un jugador sale o lo sacan, sus reclamaciones pendientes desaparecen (no hay a quién dar el premio).
 * Las ya resueltas se quedan (un ganador que se va sigue siendo ganador).
 * @param {ClaimStore} room
 * @param {string} playerId
 * @returns {boolean} si cambió algo
 */
export function dropPendingClaims(room, playerId) {
  const before = room.claims.length;
  room.claims = room.claims.filter((c) => !(c.playerId === playerId && c.status === 'pending'));
  if (room.claims.length === before) return false;
  settle(room);
  return true;
}
