// @ts-check
// Protocolo WebSocket: mensajes JSON { t: "tipo", ...datos }. Documentado en AGENT.md §10.
// Vive en shared/ porque lo usan servidor y cliente; src/protocol.js lo reexporta.

/** Mensajes cliente → servidor. */
export const C2S = Object.freeze({
  HELLO: 'hello',
  LEAVE: 'leave',
  CARDS_RANDOM: 'cards.random',
  CARDS_MIXED: 'cards.mixed',
  CARDS_MANUAL: 'cards.manual',
  CARDS_REMOVE: 'cards.remove',
  CARDS_REGENERATE: 'cards.regenerate',
  MARK: 'mark',
  PREFS: 'prefs',
  BINGO_CLAIM: 'bingo.claim',
  WILDCARD_USE: 'wildcard.use',
  REACT: 'react',
  // Admin
  PLAYER_KICK: 'player.kick',
  HOST_PLAY: 'host.play',
  SETTINGS_UPDATE: 'settings.update',
  ROUND_START: 'round.start',
  ROUND_CANCEL: 'round.cancel',
  BALL_DRAW: 'ball.draw',
  BALL_UNDO: 'ball.undo',
  PATTERN_SET: 'pattern.set',
  PRIZE_SET: 'prize.set',
  STAGES_SET: 'stages.set',
  CLAIM_RESOLVE: 'claim.resolve',
  STAGE_CLOSE: 'stage.close',
  ROUND_PAUSE: 'round.pause',
  ROUND_RESUME: 'round.resume',
  ROUND_NEXT: 'round.next',
  ROOM_RESET: 'room.reset',
});

/** Mensajes servidor → cliente. */
export const S2C = Object.freeze({
  WELCOME: 'welcome',
  STATE: 'state',
  PLAYERS: 'players',
  CARDS: 'cards',
  BALL_DRAWN: 'ball.drawn',
  BALL_UNDONE: 'ball.undone',
  CLAIM_NEW: 'claim.new',
  CLAIM_RESOLVED: 'claim.resolved',
  STAGE_WON: 'stage.won',
  REACTION: 'reaction',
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
  FORBIDDEN: 'forbidden',
  HOST_NOT_PLAYING: 'host_not_playing',
  AUTH_FAILED: 'auth_failed',
  AUTH_EXPIRED: 'auth_expired',
  KICKED: 'kicked',
  PLAYER_NOT_FOUND: 'player_not_found',
  // Cartones
  CARD_LIMIT: 'card_limit',
  CARDS_LOCKED: 'cards_locked',
  CARD_NOT_FOUND: 'card_not_found',
  CARD_SHAPE: 'card_shape',
  CARD_CENTER: 'card_center',
  CARD_OUT_OF_RANGE: 'card_out_of_range',
  CARD_REPEATED: 'card_repeated',
  CARD_INCOMPLETE: 'card_incomplete',
  CARD_DUPLICATE: 'card_duplicate',
  // Ronda y sorteo
  ROUND_RUNNING: 'round_running',
  ROUND_NOT_RUNNING: 'round_not_running',
  TOO_SOON: 'too_soon',
  NO_BALLS_LEFT: 'no_balls_left',
  NOTHING_TO_UNDO: 'nothing_to_undo',
  NOT_CALLED: 'not_called',
  // Figura y premio
  BAD_PATTERN: 'bad_pattern',
  BAD_PRIZE: 'bad_prize',
  PRIZE_TEXT_INVALID: 'prize_text_invalid',
  AUTO_MARK_OFF: 'auto_mark_off',
  BAD_STAGE: 'bad_stage',
  ROUND_PAUSED: 'round_paused',
  ROUND_NOT_OVER: 'round_not_over',
  CLAIM_EXISTS: 'claim_exists',
  CLAIM_NOT_FOUND: 'claim_not_found',
  CLAIM_NOT_PENDING: 'claim_not_pending',
  CLAIM_AUTO: 'claim_auto',
  CLAIMS_PENDING: 'claims_pending',
  STAGE_WON: 'stage_won',
  NO_WINNER: 'no_winner',
  DISQUALIFIED: 'disqualified',
  TOO_MANY_CLAIMS: 'too_many_claims',
  RATE_LIMITED: 'rate_limited',
  // Comodines (Fase 10)
  NO_WILDCARD: 'no_wildcard',
  WILD_NOT_NEEDED: 'wild_not_needed',
});

/** Ping/pong de mantenimiento: texto plano, lo contesta el runtime sin despertar a la sala. */
export const PING = 'ping';
export const PONG = 'pong';

/**
 * Códigos de cierre propios (4000-4999). El cliente NO reintenta la conexión con ellos.
 */
export const CLOSE = Object.freeze({
  LEFT: 4000,
  SESSION_REPLACED: 4001,
  KICKED: 4002,
  ROOM_NOT_FOUND: 4004,
  AUTH: 4005, // token de admin inválido o caducado
});

export const MAX_MESSAGE_CHARS = 2048;
