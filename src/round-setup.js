// @ts-check
// Preparación de la ronda: etapas (premios intermedios), y figura y premio de cada una.
// Funciones puras que MUTAN la sala recibida.
import { ERR } from './protocol.js';
import { CUSTOM_ID, DEFAULT_PATTERN_ID, columnOf, resolvePattern } from '../public/js/shared/patterns.js';
import { PRIZES, getPrize } from '../public/js/shared/prizes.js';
import { validatePrizeText } from '../public/js/shared/validate.js';
import { MAX_STAGES } from '../public/js/shared/constants.js';

/** @typedef {{ id: string, cells?: number[], fast?: boolean }} PatternRef */
/** @typedef {{ kind: 'catalog', id: string } | { kind: 'custom', text: string } | null} Prize */
/** @typedef {{ pattern: PatternRef, prize: Prize }} Stage */
/** @typedef {{ status: string, stages: Stage[] }} SetupStore */

/** Figura que se propone al añadir una etapa: lo habitual es terminar con cartón lleno. */
const NEW_STAGE_PATTERN = 'full';

/** @returns {Stage[]} */
export const defaultStages = () => [{ pattern: { id: DEFAULT_PATTERN_ID }, prize: null }];

/** Las figuras y las etapas solo se cambian entre rondas: cambiarlas en plena partida sería injusto. @param {string} status */
export const canChangePattern = (status) => status === 'lobby' || status === 'round_over';

/**
 * @param {SetupStore} room
 * @param {number | undefined} stage
 * @returns {Stage | null}
 */
const stageAt = (room, stage) => room.stages[stage ?? 0] ?? null;

/**
 * Número de etapas (1-3). Al añadir, la nueva es "cartón lleno" sin premio; al quitar, se quitan las últimas.
 * Con más de una etapa no hay jugada rápida (la siguiente etapa necesita bolas de todas las letras).
 * @param {SetupStore} room
 * @param {number} count
 * @returns {{ ok: true } | { ok: false, code: string }}
 */
export function setStageCount(room, count) {
  if (!canChangePattern(room.status)) return { ok: false, code: ERR.ROUND_RUNNING };
  if (!Number.isInteger(count) || count < 1 || count > MAX_STAGES) return { ok: false, code: ERR.BAD_STAGE };
  while (room.stages.length < count) room.stages.push({ pattern: { id: NEW_STAGE_PATTERN }, prize: null });
  room.stages.length = count;
  if (count > 1) for (const s of room.stages) if (s.pattern.fast) s.pattern = { ...s.pattern, fast: false };
  return { ok: true };
}

/**
 * Las figuras de una columna llevan `fast` ("jugada rápida": solo salen bolas de esa letra),
 * activado salvo que se pida `fast: false`, y solo si la ronda tiene una única etapa.
 * @param {SetupStore} room
 * @param {{ stage?: number, id: string, cells?: unknown, fast?: boolean }} msg
 * @returns {{ ok: true } | { ok: false, code: string }}
 */
export function setPattern(room, msg) {
  if (!canChangePattern(room.status)) return { ok: false, code: ERR.ROUND_RUNNING };
  const stage = stageAt(room, msg.stage);
  if (!stage) return { ok: false, code: ERR.BAD_STAGE };
  const p = resolvePattern(/** @type {PatternRef} */ (msg));
  if (!p) return { ok: false, code: ERR.BAD_PATTERN };
  const isColumn = columnOf(p.id) !== null;
  const single = room.stages.length === 1;
  if (msg.fast !== undefined && (!isColumn || (msg.fast && !single))) return { ok: false, code: ERR.BAD_PATTERN };
  if (p.id === CUSTOM_ID && p.kind === 'shape') stage.pattern = { id: CUSTOM_ID, cells: p.cells };
  else if (isColumn) stage.pattern = { id: p.id, fast: single && msg.fast !== false };
  else stage.pattern = { id: p.id };
  return { ok: true };
}

/**
 * El premio se puede cambiar en cualquier momento (por si al anfitrión se le olvidó ponerlo antes).
 * @param {SetupStore} room
 * @param {{ stage?: number, id?: string, text?: string, surprise?: boolean, clear?: boolean }} msg
 * @param {(max: number) => number} randInt
 * @returns {{ ok: true } | { ok: false, code: string }}
 */
export function setPrize(room, msg, randInt) {
  const stage = stageAt(room, msg.stage);
  if (!stage) return { ok: false, code: ERR.BAD_STAGE };
  if (msg.clear) {
    stage.prize = null;
  } else if (msg.surprise) {
    stage.prize = { kind: 'catalog', id: PRIZES[randInt(PRIZES.length)].id };
  } else if (msg.id !== undefined) {
    if (!getPrize(msg.id)) return { ok: false, code: ERR.BAD_PRIZE };
    stage.prize = { kind: 'catalog', id: msg.id };
  } else {
    const v = validatePrizeText(msg.text);
    if (!v.ok) return v;
    stage.prize = { kind: 'custom', text: v.text };
  }
  return { ok: true };
}
