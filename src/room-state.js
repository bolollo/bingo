// @ts-check
// Estado de una sala: forma, valores por defecto, migración de guardados antiguos y caducidad por inactividad.
// Funciones puras (con tests); el Durable Object solo las llama.
import { DEFAULT_BALL_SECONDS, DEFAULT_MAX_CARDS } from '../public/js/shared/constants.js';
import { defaultStages } from './round-setup.js';
import { newStats } from './stats.js';

/**
 * @typedef {Object} RoomSettings
 * @property {number} maxPlayers
 * @property {boolean} hostPlays
 * @property {number} maxCardsPerPlayer
 * @property {number} ballDisplaySeconds    segundos que se ve la bola grande
 * @property {boolean} showHistoryToPlayers si los jugadores reciben el historial de bolas
 * @property {boolean} allowAutoMark        si los jugadores pueden activar el marcado automático
 * @property {boolean} showPrizeToPlayers   si los jugadores ven el premio antes de que haya ganador
 * @property {boolean} disqualifyOnFalseBingo quien canta un bingo falso queda fuera de esa ronda
 * @property {number} wildBallsPerRound     bolas comodín del bombo por ronda (0-3)
 */

/**
 * @typedef {Object} RoomState
 * @property {string} code
 * @property {number} createdAt
 * @property {number} lastActivity
 * @property {'lobby' | 'playing' | 'paused' | 'round_over'} status
 * @property {RoomSettings} settings
 * @property {string | null} hostPlayerId registro de jugador del anfitrión cuando juega
 * @property {import('./players.js').Players} players
 * @property {Record<string, import('./card-ops.js').CardRecord>} cards
 * @property {number} cardSeq
 * @property {number} round       número de ronda
 * @property {number[]} balls     bolas cantadas en orden (las que quedan se deducen; nunca se envían)
 * @property {number} lastDrawAt
 * @property {import('./round-setup.js').Stage[]} stages  etapas de la ronda (figura y premio de cada una)
 * @property {number} stageIndex          etapa en juego
 * @property {import('./claims.js').Claim[]} claims  bingos cantados en esta ronda
 * @property {string[]} disqualified      fuera de esta ronda por bingo falso
 * @property {boolean} manualPause        la pausa la pidió el anfitrión
 * @property {number} lockedBalls         bolas de etapas ya cerradas
 * @property {import('./claims.js').HallEntry[]} hall  Salón de la Fama de la sesión
 * @property {number} drawSeq             sorteos de la ronda, contando las bolas comodín
 * @property {number[]} wildPlan          en qué sorteos sale una bola comodín (nunca sale del servidor)
 * @property {boolean} lastWild           el último sorteo fue una bola comodín
 * @property {import('./stats.js').SessionStats} stats  estadísticas de la sesión
 */

/** @type {Readonly<RoomSettings>} */
export const DEFAULT_SETTINGS = Object.freeze({
  maxPlayers: 100,
  hostPlays: false,
  maxCardsPerPlayer: DEFAULT_MAX_CARDS,
  ballDisplaySeconds: DEFAULT_BALL_SECONDS,
  showHistoryToPlayers: false,
  allowAutoMark: false,
  showPrizeToPlayers: false,
  disqualifyOnFalseBingo: false,
  wildBallsPerRound: 0,
});

/** Una sala sin actividad durante este tiempo se borra (alarma del Durable Object). */
export const DEFAULT_IDLE_MS = 24 * 60 * 60 * 1000;

/**
 * @param {string} code
 * @param {number} now
 * @returns {RoomState}
 */
export function newRoomState(code, now) {
  return {
    code,
    createdAt: now,
    lastActivity: now,
    status: 'lobby',
    settings: { ...DEFAULT_SETTINGS },
    hostPlayerId: null,
    players: {},
    cards: {},
    cardSeq: 0,
    round: 0,
    balls: [],
    lastDrawAt: 0,
    stages: defaultStages(),
    stageIndex: 0,
    claims: [],
    disqualified: [],
    manualPause: false,
    lockedBalls: 0,
    hall: [],
    drawSeq: 0,
    wildPlan: [],
    lastWild: false,
    stats: newStats(),
  };
}

/**
 * Completa los campos que faltan en salas guardadas por versiones anteriores. Modifica y devuelve `saved`.
 * @param {any} saved
 * @returns {RoomState}
 */
export function migrateRoom(saved) {
  saved.settings = { ...DEFAULT_SETTINGS, ...saved.settings };
  saved.lastActivity ??= saved.createdAt ?? 0;
  saved.hostPlayerId ??= null;
  saved.cards ??= {};
  saved.cardSeq ??= 0;
  saved.round ??= 0;
  saved.balls ??= [];
  saved.lastDrawAt ??= 0;
  // Fase 5 guardaba una sola figura y un premio; desde la Fase 6 son etapas.
  if (!saved.stages) {
    saved.stages = defaultStages();
    if (saved.pattern) saved.stages[0].pattern = saved.pattern;
    if (saved.prize !== undefined) saved.stages[0].prize = saved.prize;
  }
  delete saved.pattern;
  delete saved.prize;
  saved.stageIndex ??= 0;
  saved.claims ??= [];
  saved.disqualified ??= [];
  saved.manualPause ??= false;
  saved.lockedBalls ??= 0;
  saved.hall ??= [];
  // Fase 10: comodines y estadísticas.
  saved.drawSeq ??= 0;
  saved.wildPlan ??= [];
  saved.lastWild ??= false;
  saved.stats ??= newStats();
  for (const c of Object.values(saved.cards)) {
    /** @type {any} */ (c).marks ??= [];
    /** @type {any} */ (c).wild ??= [];
    /** @type {any} */ (c).wildTokens ??= 0;
  }
  return saved;
}

/**
 * Minutos de inactividad configurados (variable ROOM_IDLE_MINUTES, útil para probar la limpieza en local).
 * Valores no válidos → 24 h.
 * @param {string | undefined} minutes
 */
export function idleMsFrom(minutes) {
  const n = Number(minutes);
  return Number.isFinite(n) && n >= 1 && n <= 60 * 24 * 30 ? Math.round(n * 60_000) : DEFAULT_IDLE_MS;
}

/**
 * Qué hacer cuando suena la alarma: borrar la sala o volver a programarla.
 * La actividad no mueve la alarma (sería una escritura más por mensaje): si suena antes de tiempo,
 * se reprograma para `lastActivity + idleMs`.
 * @param {number} lastActivity
 * @param {number} now
 * @param {number} idleMs
 * @returns {{ expired: true } | { expired: false, nextAt: number }}
 */
export function checkIdle(lastActivity, now, idleMs) {
  const dueAt = lastActivity + idleMs;
  return now >= dueAt ? { expired: true } : { expired: false, nextAt: dueAt };
}
