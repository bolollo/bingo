// @ts-check
// Estadísticas de la sesión (Fase 10): se acumulan al resolver bingos y al terminar rondas, y se borran con
// "Reiniciar sala". Funciones puras que MUTAN `stats`. Solo cuentan las rondas terminadas (no las anuladas).

/**
 * @typedef {Object} PlayerStats
 * @property {string} name     último nombre conocido (se conserva aunque salga de la sala)
 * @property {boolean} isHost
 * @property {number} wins     etapas ganadas
 * @property {number} falses   bingos falsos
 */

/**
 * @typedef {Object} SessionStats
 * @property {number} rounds    rondas terminadas
 * @property {number} balls     bolas cantadas en esas rondas
 * @property {number} wildUsed  comodines usados en esas rondas
 * @property {Record<string, number>} ballFreq  veces que salió cada número
 * @property {Record<string, PlayerStats>} players  por id de jugador
 * @property {{ name: string, isHost: boolean, balls: number, round: number } | null} fastest  bingo válido con menos bolas
 */

/** @returns {SessionStats} */
export const newStats = () => ({ rounds: 0, balls: 0, wildUsed: 0, ballFreq: {}, players: {}, fastest: null });

/** @param {SessionStats} stats @param {{ playerId: string, name: string, isHost: boolean }} who */
function entry(stats, who) {
  const p = (stats.players[who.playerId] ??= { name: who.name, isHost: who.isHost, wins: 0, falses: 0 });
  p.name = who.name;
  return p;
}

/**
 * Un bingo resuelto como falso.
 * @param {SessionStats} stats
 * @param {{ playerId: string, name: string, isHost: boolean, status: string }} claim
 */
export function recordFalse(stats, claim) {
  if (claim.status === 'false') entry(stats, claim).falses += 1;
}

/**
 * Una etapa cerrada con sus ganadores.
 * @param {SessionStats} stats
 * @param {{ round: number, winners: { playerId: string, name: string, isHost: boolean }[] }} hallEntry
 * @param {{ playerId: string, name: string, isHost: boolean, status: string, completedAt: number | null }[]} claims de esa etapa
 */
export function recordStageWin(stats, hallEntry, claims) {
  for (const w of hallEntry.winners) entry(stats, w).wins += 1;
  for (const c of claims) {
    if (c.status !== 'valid' || c.completedAt === null || c.completedAt < 1) continue;
    if (!stats.fastest || c.completedAt < stats.fastest.balls) {
      stats.fastest = { name: c.name, isHost: c.isHost, balls: c.completedAt, round: hallEntry.round };
    }
  }
}

/**
 * Una ronda terminada (última etapa cerrada).
 * @param {SessionStats} stats
 * @param {number[]} balls bolas cantadas en la ronda
 * @param {{ wild?: unknown[] }[]} cards cartones de la sala (con los comodines usados en la ronda)
 */
export function recordRoundEnd(stats, balls, cards) {
  stats.rounds += 1;
  stats.balls += balls.length;
  for (const b of balls) stats.ballFreq[b] = (stats.ballFreq[b] ?? 0) + 1;
  for (const c of cards) stats.wildUsed += c.wild?.length ?? 0;
}

const TOP = 3;

/**
 * Lo que se enseña a todos: resúmenes, no los datos en bruto.
 * @param {SessionStats} stats
 */
export function statsView(stats) {
  const players = Object.values(stats.players);
  /** @param {'wins' | 'falses'} key */
  const top = (key) =>
    players
      .filter((p) => p[key] > 0)
      .sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name, 'es'))
      .slice(0, TOP)
      .map((p) => ({ name: p.name, isHost: p.isHost, n: p[key] }));
  let hot = null;
  for (const [ball, times] of Object.entries(stats.ballFreq)) {
    if (!hot || times > hot.times) hot = { balls: [Number(ball)], times };
    else if (times === hot.times) hot.balls.push(Number(ball));
  }
  // Si todas salieron igual (p. ej. tras una sola ronda), no hay "bola consentida".
  if (hot && hot.times < 2) hot = null;
  if (hot) hot.balls = hot.balls.sort((a, b) => a - b).slice(0, 5);
  return {
    rounds: stats.rounds,
    balls: stats.balls,
    wildUsed: stats.wildUsed,
    topWinners: top('wins'),
    topFalses: top('falses'),
    fastest: stats.fastest,
    hot,
  };
}
