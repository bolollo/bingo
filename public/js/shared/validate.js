// @ts-check
// Validación pura de datos de entrada (nombres, códigos de sala, mensajes).
// La usa el servidor (autoridad) y el cliente (para avisar antes de enviar).
import { C2S, ERR, MAX_MESSAGE_CHARS } from './protocol.js';
import {
  GRID_SIZE, MAX_BALL_SECONDS, MAX_CARDS_LIMIT, MAX_STAGES, MAX_WILD_BALLS, MIN_BALL_SECONDS, REACTIONS, TOTAL_BALLS,
} from './constants.js';
import { PRIZE_TEXT_MAX } from './prizes.js';

export const NAME_MAX = 24;

/** Letras de los códigos de sala: solo consonantes sin ambigüedad (sin vocales → no forman palabras). */
export const ROOM_CODE_ALPHABET = 'BCDFGHJKMNPRSTVWXZ';
export const ROOM_CODE_LENGTH = 4;
const ROOM_CODE_RE = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

/** Token de jugador: 128 bits en hexadecimal. */
export const PLAYER_TOKEN_RE = /^[0-9a-f]{32}$/;
/** Identificador público de jugador: 64 bits en hexadecimal. */
export const PLAYER_ID_RE = /^[0-9a-f]{16}$/;
/** Identificador de cartón: 32 bits en hexadecimal. */
export const CARD_ID_RE = /^[0-9a-f]{8}$/;
/** Token de admin: v1.<payload>.<firma>, ambos en base64url. */
export const ADMIN_TOKEN_RE = /^v1\.[A-Za-z0-9_-]{1,512}\.[A-Za-z0-9_-]{43}$/;

// Caracteres prohibidos en nombres: controles, formato (salvo ZWJ, usado en emojis),
// privados, sin asignar, sustitutos sueltos, separadores de línea y < >.
const NAME_FORBIDDEN_RE = /[\p{Cc}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}<>]|(?!\u200D)\p{Cf}/u;

/**
 * Normaliza y valida un nombre de jugador.
 * @param {unknown} raw
 * @returns {{ ok: true, name: string } | { ok: false, code: string }}
 */
export function validateName(raw) {
  if (typeof raw !== 'string') return { ok: false, code: ERR.NAME_EMPTY };
  if (raw.length > NAME_MAX * 8) return { ok: false, code: ERR.NAME_TOO_LONG };
  const name = raw.normalize('NFC').replace(/\s+/gu, ' ').trim();
  if (name.length === 0) return { ok: false, code: ERR.NAME_EMPTY };
  if (NAME_FORBIDDEN_RE.test(name)) return { ok: false, code: ERR.NAME_INVALID };
  if (Array.from(name).length > NAME_MAX) return { ok: false, code: ERR.NAME_TOO_LONG };
  return { ok: true, name };
}

/**
 * Normaliza y valida el texto de un premio propio (mismas reglas que los nombres, hasta 80 caracteres).
 * @param {unknown} raw
 * @returns {{ ok: true, text: string } | { ok: false, code: string }}
 */
export function validatePrizeText(raw) {
  if (typeof raw !== 'string' || raw.length > PRIZE_TEXT_MAX * 8) return { ok: false, code: ERR.PRIZE_TEXT_INVALID };
  const text = raw.normalize('NFC').replace(/\s+/gu, ' ').trim();
  if (!text || NAME_FORBIDDEN_RE.test(text) || Array.from(text).length > PRIZE_TEXT_MAX) {
    return { ok: false, code: ERR.PRIZE_TEXT_INVALID };
  }
  return { ok: true, text };
}

/**
 * Clave para comparar nombres sin distinguir mayúsculas.
 * @param {string} name nombre ya validado
 */
export function nameKey(name) {
  return name.normalize('NFC').toLocaleLowerCase('es');
}

/**
 * @param {unknown} raw
 * @returns {string} código en mayúsculas sin espacios (puede ser inválido)
 */
export function normalizeRoomCode(raw) {
  return typeof raw === 'string' ? raw.replace(/\s+/g, '').toUpperCase().slice(0, 16) : '';
}

/** @param {unknown} code */
export function isValidRoomCode(code) {
  return typeof code === 'string' && ROOM_CODE_RE.test(code);
}

/** @param {unknown} v */
const isPlainObject = (v) =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;

/**
 * Comprueba que el objeto solo tenga campos permitidos.
 * @param {Record<string, unknown>} obj
 * @param {string[]} allowed
 */
const onlyFields = (obj, allowed) => Object.keys(obj).every((k) => allowed.includes(k));

/** Campo de nombre: texto de tamaño razonable (el contenido se valida con validateName). @param {unknown} v */
const isNameField = (v) => typeof v === 'string' && v.length <= NAME_MAX * 8;

/**
 * Forma de una cuadrícula 5×5 de enteros 0-75 (o null si se permite). Las reglas del bingo
 * (rangos por columna, repetidos, centro) las comprueba shared/cards.js.
 * @param {unknown} g
 * @param {boolean} allowNull
 */
const isGridShape = (g, allowNull) =>
  Array.isArray(g) &&
  g.length === GRID_SIZE &&
  g.every(
    (row) =>
      Array.isArray(row) &&
      row.length === GRID_SIZE &&
      row.every((v) => (allowNull && v === null) || (Number.isInteger(v) && v >= 0 && v <= TOTAL_BALLS))
  );

/** @param {unknown} v @param {number} min @param {number} max */
const isIntIn = (v, min, max) => Number.isInteger(v) && /** @type {number} */ (v) >= min && /** @type {number} */ (v) <= max;

/** @param {unknown} v */
const isCardId = (v) => typeof v === 'string' && CARD_ID_RE.test(v);

/** @type {Record<string, (m: Record<string, unknown>) => boolean>} */
const VALIDATORS = {
  [C2S.HELLO]: (m) =>
    m.role === 'admin'
      ? onlyFields(m, ['t', 'role', 'adminToken']) && typeof m.adminToken === 'string' && ADMIN_TOKEN_RE.test(m.adminToken)
      : onlyFields(m, ['t', 'role', 'name', 'playerToken']) &&
        m.role === 'player' &&
        (m.name === undefined || isNameField(m.name)) &&
        (m.playerToken === undefined || (typeof m.playerToken === 'string' && PLAYER_TOKEN_RE.test(m.playerToken))) &&
        (m.name !== undefined || m.playerToken !== undefined),
  [C2S.LEAVE]: (m) => onlyFields(m, ['t']),
  [C2S.CARDS_RANDOM]: (m) => onlyFields(m, ['t', 'count']) && isIntIn(m.count, 1, MAX_CARDS_LIMIT),
  [C2S.CARDS_MIXED]: (m) => onlyFields(m, ['t', 'fixed']) && isGridShape(m.fixed, true),
  [C2S.CARDS_MANUAL]: (m) => onlyFields(m, ['t', 'grid']) && isGridShape(m.grid, false),
  [C2S.CARDS_REMOVE]: (m) => onlyFields(m, ['t', 'cardId']) && isCardId(m.cardId),
  [C2S.BINGO_CLAIM]: (m) => onlyFields(m, ['t', 'cardId']) && isCardId(m.cardId),
  [C2S.CARDS_REGENERATE]: (m) => onlyFields(m, ['t', 'cardId']) && isCardId(m.cardId),
  [C2S.MARK]: (m) =>
    onlyFields(m, ['t', 'cardId', 'row', 'col', 'on']) &&
    isCardId(m.cardId) &&
    isIntIn(m.row, 0, GRID_SIZE - 1) &&
    isIntIn(m.col, 0, GRID_SIZE - 1) &&
    typeof m.on === 'boolean',
  [C2S.WILDCARD_USE]: (m) =>
    onlyFields(m, ['t', 'cardId', 'row', 'col']) &&
    isCardId(m.cardId) &&
    isIntIn(m.row, 0, GRID_SIZE - 1) &&
    isIntIn(m.col, 0, GRID_SIZE - 1),
  [C2S.REACT]: (m) => onlyFields(m, ['t', 'e']) && isIntIn(m.e, 0, REACTIONS.length - 1),
  [C2S.PREFS]: (m) => onlyFields(m, ['t', 'autoMark']) && typeof m.autoMark === 'boolean',
  [C2S.SETTINGS_UPDATE]: (m) =>
    onlyFields(m, ['t', 'maxCardsPerPlayer', 'ballDisplaySeconds', 'showHistoryToPlayers', 'allowAutoMark', 'showPrizeToPlayers', 'disqualifyOnFalseBingo', 'wildBallsPerRound']) &&
    Object.keys(m).length > 1 &&
    (m.maxCardsPerPlayer === undefined || isIntIn(m.maxCardsPerPlayer, 1, MAX_CARDS_LIMIT)) &&
    (m.ballDisplaySeconds === undefined || isIntIn(m.ballDisplaySeconds, MIN_BALL_SECONDS, MAX_BALL_SECONDS)) &&
    (m.showHistoryToPlayers === undefined || typeof m.showHistoryToPlayers === 'boolean') &&
    (m.allowAutoMark === undefined || typeof m.allowAutoMark === 'boolean') &&
    (m.showPrizeToPlayers === undefined || typeof m.showPrizeToPlayers === 'boolean') &&
    (m.disqualifyOnFalseBingo === undefined || typeof m.disqualifyOnFalseBingo === 'boolean') &&
    (m.wildBallsPerRound === undefined || isIntIn(m.wildBallsPerRound, 0, MAX_WILD_BALLS)),
  [C2S.PATTERN_SET]: (m) =>
    onlyFields(m, ['t', 'stage', 'id', 'cells', 'fast']) &&
    (m.stage === undefined || isIntIn(m.stage, 0, MAX_STAGES - 1)) &&
    typeof m.id === 'string' &&
    (m.fast === undefined || typeof m.fast === 'boolean') &&
    m.id.length <= 32 &&
    (m.id === 'custom'
      ? Array.isArray(m.cells) && m.cells.length <= GRID_SIZE * GRID_SIZE
      : m.cells === undefined),
  // Exactamente una forma: del catálogo, texto propio, sorpresa o quitarlo.
  [C2S.PRIZE_SET]: (m) =>
    onlyFields(m, ['t', 'stage', 'id', 'text', 'surprise', 'clear']) &&
    (m.stage === undefined || isIntIn(m.stage, 0, MAX_STAGES - 1)) &&
    Object.keys(m).filter((k) => k !== 'stage').length === 2 &&
    ((typeof m.id === 'string' && m.id.length <= 32) ||
      (typeof m.text === 'string' && m.text.length <= PRIZE_TEXT_MAX * 8) ||
      m.surprise === true ||
      m.clear === true),
  [C2S.ROUND_START]: (m) => onlyFields(m, ['t']),
  [C2S.ROUND_CANCEL]: (m) => onlyFields(m, ['t']),
  [C2S.BALL_DRAW]: (m) => onlyFields(m, ['t']),
  [C2S.BALL_UNDO]: (m) => onlyFields(m, ['t']),
  [C2S.STAGES_SET]: (m) => onlyFields(m, ['t', 'count']) && isIntIn(m.count, 1, MAX_STAGES),
  [C2S.CLAIM_RESOLVE]: (m) => onlyFields(m, ['t', 'claimId', 'valid']) && isCardId(m.claimId) && typeof m.valid === 'boolean',
  [C2S.STAGE_CLOSE]: (m) => onlyFields(m, ['t']),
  [C2S.ROUND_PAUSE]: (m) => onlyFields(m, ['t']),
  [C2S.ROUND_RESUME]: (m) => onlyFields(m, ['t']),
  [C2S.ROUND_NEXT]: (m) => onlyFields(m, ['t']),
  [C2S.ROOM_RESET]: (m) => onlyFields(m, ['t']),
  [C2S.PLAYER_KICK]: (m) =>
    onlyFields(m, ['t', 'playerId']) && typeof m.playerId === 'string' && PLAYER_ID_RE.test(m.playerId),
  [C2S.HOST_PLAY]: (m) =>
    onlyFields(m, ['t', 'enabled', 'name']) &&
    typeof m.enabled === 'boolean' &&
    (m.enabled ? isNameField(m.name) : m.name === undefined || isNameField(m.name)),
};

/**
 * Analiza y valida un mensaje entrante del cliente.
 * @param {unknown} raw texto recibido por el WebSocket
 * @returns {{ ok: true, msg: Record<string, unknown> & { t: string } } | { ok: false, code: string }}
 */
export function parseClientMessage(raw) {
  if (typeof raw !== 'string') return { ok: false, code: ERR.BAD_MESSAGE };
  if (raw.length > MAX_MESSAGE_CHARS) return { ok: false, code: ERR.MESSAGE_TOO_LARGE };
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return { ok: false, code: ERR.BAD_MESSAGE };
  }
  if (!isPlainObject(msg) || typeof msg.t !== 'string') return { ok: false, code: ERR.BAD_MESSAGE };
  const check = Object.hasOwn(VALIDATORS, msg.t) ? VALIDATORS[msg.t] : undefined;
  if (!check) return { ok: false, code: ERR.UNKNOWN_TYPE };
  if (!check(msg)) return { ok: false, code: ERR.BAD_MESSAGE };
  return { ok: true, msg };
}
