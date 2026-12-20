// @ts-check
// Protocolo WebSocket: mensajes JSON { t: "tipo", ...datos }. Documentado en AGENT.md §10.
// Vive en shared/ porque lo usan servidor y cliente; src/protocol.js lo reexporta.

/** Mensajes cliente → servidor. */
export const C2S = Object.freeze({
  HELLO: 'hello',
  LEAVE: 'leave',
});

/** Mensajes servidor → cliente. */
export const S2C = Object.freeze({
  WELCOME: 'welcome',
  STATE: 'state',
  PLAYERS: 'players',
  ERROR: 'error',
});

/** Códigos de error. El texto visible de cada uno está en i18n/es.js (errors). */
export const ERR = Object.freeze({
  BAD_MESSAGE: 'bad_message',
  MESSAGE_TOO_LARGE: 'message_too_large',
  UNKNOWN_TYPE: 'unknown_type',
  ROOM_NOT_FOUND: 'room_not_found',
  ROOM_FULL: 'room_full',
  NAME_EMPTY: 'name_empty',
  NAME_TOO_LONG: 'name_too_long',
  NAME_INVALID: 'name_invalid',
  NAME_TAKEN: 'name_taken',
  UNKNOWN_PLAYER: 'unknown_player',
  NOT_JOINED: 'not_joined',
  ALREADY_JOINED: 'already_joined',
  SESSION_REPLACED: 'session_replaced',
});

/** Ping/pong de mantenimiento: texto plano, lo contesta el runtime sin despertar a la sala. */
export const PING = 'ping';
export const PONG = 'pong';

/**
 * Códigos de cierre propios (4000-4999). El cliente NO reintenta la conexión con ellos.
 */
export const CLOSE = Object.freeze({
  ROOM_NOT_FOUND: 4004,
  SESSION_REPLACED: 4001,
  LEFT: 4000,
});

export const MAX_MESSAGE_CHARS = 2048;
