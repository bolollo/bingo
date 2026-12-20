// @ts-check
// Preparación de la ronda: figura y premio. Funciones puras que MUTAN la sala recibida.
import { ERR } from './protocol.js';
import { CUSTOM_ID, columnOf, resolvePattern } from '../public/js/shared/patterns.js';
import { PRIZES, getPrize } from '../public/js/shared/prizes.js';
import { validatePrizeText } from '../public/js/shared/validate.js';

/** @typedef {{ id: string, cells?: number[], fast?: boolean }} PatternRef */
/** @typedef {{ kind: 'catalog', id: string } | { kind: 'custom', text: string } | null} Prize */
/** @typedef {{ status: string, pattern: PatternRef, prize: Prize }} SetupStore */

/** La figura solo se cambia entre rondas: cambiarla en plena partida sería injusto. @param {string} status */
export const canChangePattern = (status) => status === 'lobby' || status === 'round_over';

/**
 * @param {SetupStore} room
 * Las figuras de una columna llevan `fast` ("jugada rápida": solo salen bolas de esa letra),
 * activado salvo que se pida `fast: false`. Las demás figuras no lo admiten.
 * @param {{ id: string, cells?: unknown, fast?: boolean }} msg
 * @returns {{ ok: true } | { ok: false, code: string }}
 */
export function setPattern(room, msg) {
  if (!canChangePattern(room.status)) return { ok: false, code: ERR.ROUND_RUNNING };
  const p = resolvePattern(/** @type {PatternRef} */ (msg));
  if (!p) return { ok: false, code: ERR.BAD_PATTERN };
  const isColumn = columnOf(p.id) !== null;
  if (msg.fast !== undefined && !isColumn) return { ok: false, code: ERR.BAD_PATTERN };
  if (p.id === CUSTOM_ID && p.kind === 'shape') room.pattern = { id: CUSTOM_ID, cells: p.cells };
  else if (isColumn) room.pattern = { id: p.id, fast: msg.fast !== false };
  else room.pattern = { id: p.id };
  return { ok: true };
}

/**
 * El premio se puede cambiar en cualquier momento (por si al anfitrión se le olvidó ponerlo antes).
 * @param {SetupStore} room
 * @param {{ id?: string, text?: string, surprise?: boolean, clear?: boolean }} msg
 * @param {(max: number) => number} randInt
 * @returns {{ ok: true } | { ok: false, code: string }}
 */
export function setPrize(room, msg, randInt) {
  if (msg.clear) {
    room.prize = null;
  } else if (msg.surprise) {
    room.prize = { kind: 'catalog', id: PRIZES[randInt(PRIZES.length)].id };
  } else if (msg.id !== undefined) {
    if (!getPrize(msg.id)) return { ok: false, code: ERR.BAD_PRIZE };
    room.prize = { kind: 'catalog', id: msg.id };
  } else {
    const v = validatePrizeText(msg.text);
    if (!v.ok) return v;
    room.prize = { kind: 'custom', text: v.text };
  }
  return { ok: true };
}
