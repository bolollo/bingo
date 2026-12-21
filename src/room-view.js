// @ts-check
// Qué ve cada uno del estado de la sala. Funciones puras (con tests): aquí se decide qué NO sale del servidor
// (tokens, cartones ajenos, bolas pendientes, premios sorpresa, historial oculto, datos de admin).
import { resolvePattern, winningCells } from '../public/js/shared/patterns.js';
import { publicCards } from './card-ops.js';
import { stageClaims } from './claims.js';
import { statsView } from './stats.js';
import { wildcardsOf } from './wildcards.js';
import { WILD_BALL } from '../public/js/shared/constants.js';

/**
 * Lo que todos pueden saber de un bingo cantado (sin el cartón).
 * @param {import('./claims.js').Claim} c
 */
export function publicClaim(c) {
  return {
    id: c.id,
    playerId: c.playerId,
    name: c.name,
    isHost: c.isHost,
    status: c.status,
    auto: c.auto,
    disqualified: Boolean(c.disqualified),
  };
}

/**
 * Lo que ve el anfitrión de un bingo cantado: el cartón, el cálculo del servidor y las casillas ganadoras.
 * @param {import('./room-state.js').RoomState} room
 * @param {import('./claims.js').Claim} c
 */
export function adminClaim(room, c) {
  const pattern = resolvePattern(room.stages[c.stage].pattern);
  const wild = (c.wild ?? []).map((w) => w.n);
  return {
    ...publicClaim(c),
    cardId: c.cardId,
    grid: c.grid,
    wild, // casillas marcadas con comodín (el anfitrión las ve señaladas)
    ballCount: c.ballCount,
    completedAt: c.completedAt,
    currentCount: room.balls.length,
    cells: pattern ? winningCells(pattern, c.grid, new Set([...room.balls, ...wild])) : null,
  };
}

/**
 * Instantánea según el rol. Nunca incluye tokens ni cartones ajenos.
 * @param {import('./room-state.js').RoomState} room
 * @param {'player' | 'admin'} role
 * @param {string | null} playerId cuyos cartones se incluyen (el anfitrión, si juega)
 * @param {object[]} players lista pública de jugadores (ya calculada por quien llama)
 * @param {number} now
 */
export function stateBody(room, role, playerId, players, now) {
  const isAdmin = role === 'admin';
  const s = room.settings;
  const lastBall = room.balls.at(-1);
  return {
    room: { code: room.code, status: room.status, round: room.round },
    players,
    settings: isAdmin
      ? { ...s }
      : {
          maxCardsPerPlayer: s.maxCardsPerPlayer,
          ballDisplaySeconds: s.ballDisplaySeconds,
          showHistoryToPlayers: s.showHistoryToPlayers,
          allowAutoMark: s.allowAutoMark,
          wildBallsPerRound: s.wildBallsPerRound,
        },
    cards: playerId ? publicCards(room, playerId) : [],
    prefs: { autoMark: Boolean(playerId && room.players[playerId]?.autoMark), wildcards: wildcardsOf(room, playerId) },
    // Las figuras las ven todos. Cada premio, solo el admin, si el admin lo permite o si esa etapa
    // ya tiene ganador: si no, al jugador solo le llega que hay un premio sorpresa (el texto no sale del servidor).
    setup: {
      stages: room.stages.map((st, i) => ({
        pattern: st.pattern,
        prize:
          isAdmin || s.showPrizeToPlayers || !st.prize || i < room.stageIndex || room.status === 'round_over'
            ? st.prize
            : { kind: 'hidden' },
      })),
      current: room.stageIndex,
    },
    // Bingos de la etapa en curso. El jugador solo ve quién cantó y cómo va; el admin, el cartón y el cálculo.
    claims: isAdmin ? stageClaims(room).map((c) => adminClaim(room, c)) : stageClaims(room).map(publicClaim),
    hall: room.hall.map((h) => ({ ...h, winners: h.winners.map(({ name, isHost }) => ({ name, isHost })) })),
    stats: statsView(room.stats),
    game: {
      count: room.balls.length,
      // Cuánto hace de la última bola (calculado aquí para no depender del reloj del cliente).
      // Si lo último fue una bola comodín, se retoma esa (bola 0).
      last:
        room.lastWild || lastBall
          ? { ball: room.lastWild ? WILD_BALL : /** @type {number} */ (lastBall), agoMs: Math.max(0, now - room.lastDrawAt) }
          : null,
      // El historial solo va al admin o si el admin lo permite.
      ...(isAdmin || s.showHistoryToPlayers ? { history: [...room.balls] } : {}),
      disqualified: Boolean(playerId && room.disqualified.includes(playerId)),
      manualPause: room.manualPause,
      ...(isAdmin ? { lockedBalls: room.lockedBalls } : {}),
    },
  };
}
