// @ts-check
// Quién puede enviar cada mensaje. Función pura: se prueba sin Workers.
import { C2S, ERR } from './protocol.js';

/**
 * Nivel de acceso de cada tipo de mensaje:
 * - any:          cualquier socket (también sin identificar)
 * - player:       solo jugadores normales (no el anfitrión)
 * - playerOrHost: jugadores y el anfitrión si tiene activado "Jugar yo también"
 * - admin:        solo el socket del anfitrión autenticado
 * - joined:       cualquier socket identificado (jugadores y anfitrión, juegue o no)
 * @typedef {'any' | 'player' | 'playerOrHost' | 'admin' | 'joined'} Access
 */

/** @type {Readonly<Record<string, Access>>} */
export const ACCESS = Object.freeze({
  [C2S.HELLO]: 'any',
  [C2S.LEAVE]: 'player', // el anfitrión deja de jugar con host.play, no con leave
  [C2S.CARDS_RANDOM]: 'playerOrHost',
  [C2S.CARDS_MIXED]: 'playerOrHost',
  [C2S.CARDS_MANUAL]: 'playerOrHost',
  [C2S.CARDS_REMOVE]: 'playerOrHost',
  [C2S.BINGO_CLAIM]: 'playerOrHost',
  [C2S.CARDS_REGENERATE]: 'playerOrHost',
  [C2S.MARK]: 'playerOrHost',
  [C2S.PREFS]: 'playerOrHost',
  [C2S.WILDCARD_USE]: 'playerOrHost',
  [C2S.REACT]: 'joined',
  [C2S.PLAYER_KICK]: 'admin',
  [C2S.HOST_PLAY]: 'admin',
  [C2S.SETTINGS_UPDATE]: 'admin',
  [C2S.ROUND_START]: 'admin',
  [C2S.ROUND_CANCEL]: 'admin',
  [C2S.BALL_DRAW]: 'admin',
  [C2S.BALL_UNDO]: 'admin',
  [C2S.STAGES_SET]: 'admin',
  [C2S.CLAIM_RESOLVE]: 'admin',
  [C2S.STAGE_CLOSE]: 'admin',
  [C2S.ROUND_PAUSE]: 'admin',
  [C2S.ROUND_RESUME]: 'admin',
  [C2S.ROUND_NEXT]: 'admin',
  [C2S.ROOM_RESET]: 'admin',
  [C2S.PATTERN_SET]: 'admin',
  [C2S.PRIZE_SET]: 'admin',
});

/**
 * @typedef {{ role: 'player' | 'admin' | null, playerId: string | null }} SenderInfo
 */

/**
 * @param {Access | undefined} access
 * @param {SenderInfo} sender
 * @param {boolean} hostPlays
 * @returns {string | null} código de error, o null si está permitido
 */
export function checkAccess(access, sender, hostPlays) {
  if (!access) return ERR.UNKNOWN_TYPE;
  if (access === 'any') return null;
  if (!sender.role) return ERR.NOT_JOINED;
  switch (access) {
    case 'joined':
      return null;
    case 'admin':
      return sender.role === 'admin' ? null : ERR.FORBIDDEN;
    case 'player':
      return sender.role === 'player' ? null : ERR.FORBIDDEN;
    case 'playerOrHost':
      if (sender.role === 'player') return null;
      return hostPlays && sender.playerId ? null : ERR.HOST_NOT_PLAYING;
    default:
      return ERR.FORBIDDEN;
  }
}
