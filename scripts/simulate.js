#!/usr/bin/env node
// @ts-check
// Partida simulada con bots por WebSocket: crean sala, entran, piden cartones, marcan, cantan bingo (también
// alguno falso), se desconectan y vuelven, y un anfitrión-bot saca bolas, valida y anuncia ganadores.
// Al final comprueba que todo cuadra y sale con código 1 si algo falla.
//
//   npm run simulate                       20 bots contra http://localhost:8787
//   npm run simulate -- --bots 100         100 bots
//   npm run simulate -- --etapas 2         línea y después cartón lleno (más larga: unas 75 bolas × 3 s)
//
// Opciones: --bots N (1-100) · --url URL · --etapas 1|2 · --falsos N (bingos falsos, 2 por defecto)
//           --cortes N (bots que pierden la conexión y vuelven, 5 por defecto) · --cartones N (máx. por bot, 3)
//           --comodines N (bolas comodín por ronda, 0-3; 0 por defecto) · --reacciones (los bots mandan emojis)
//
// Credenciales del anfitrión: variables BINGO_ADMIN_USER y BINGO_ADMIN_PASS o, si no están, las de .dev.vars
// (ADMIN_USER / ADMIN_PASS). Nunca se imprimen.
// Requiere Node 22 o superior (WebSocket incluido en Node; sin dependencias).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { C2S, S2C } from '../public/js/shared/protocol.js';
import { isPatternComplete, resolvePattern } from '../public/js/shared/patterns.js';
import { MIN_DRAW_GAP_MS, REACTIONS, WILD_BALL } from '../public/js/shared/constants.js';

// ───────────── Opciones ─────────────

/** @param {string} name @param {string} fallback */
function opt(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const clamp = (/** @type {number} */ n, /** @type {number} */ lo, /** @type {number} */ hi) =>
  Math.min(hi, Math.max(lo, Number.isFinite(n) ? Math.round(n) : lo));

const BASE = opt('url', 'http://localhost:8787').replace(/\/$/, '');
const BOTS = clamp(Number(opt('bots', '20')), 1, 100);
const STAGES = clamp(Number(opt('etapas', '1')), 1, 2);
const FALSE_CLAIMS = clamp(Number(opt('falsos', '2')), 0, 20);
const DROPS = clamp(Number(opt('cortes', '5')), 0, BOTS);
const MAX_CARDS = clamp(Number(opt('cartones', '3')), 1, 10);
const WILD_BALLS = clamp(Number(opt('comodines', '0')), 0, 3);
const REACT = process.argv.includes('--reacciones');
const WS_BASE = BASE.replace(/^http/, 'ws');

if (typeof WebSocket === 'undefined') {
  console.error('Este script necesita Node 22 o superior (WebSocket incluido).');
  process.exit(1);
}

// ───────────── Utilidades ─────────────

const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const rand = (/** @type {number} */ a, /** @type {number} */ b) => a + Math.floor(Math.random() * (b - a + 1));
const t0 = Date.now();
const log = (/** @type {string} */ s) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)} s] ${s}`);

/** Lee ADMIN_USER y ADMIN_PASS de .dev.vars sin imprimirlos. */
function credentials() {
  if (process.env.BINGO_ADMIN_USER && process.env.BINGO_ADMIN_PASS) {
    return { user: process.env.BINGO_ADMIN_USER, pass: process.env.BINGO_ADMIN_PASS };
  }
  try {
    const file = readFileSync(fileURLToPath(new URL('../.dev.vars', import.meta.url)), 'utf8');
    /** @type {Record<string, string>} */
    const vars = {};
    for (const line of file.split('\n')) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*"?(.*?)"?\s*$/);
      if (m) vars[m[1]] = m[2];
    }
    if (vars.ADMIN_USER && vars.ADMIN_PASS) return { user: vars.ADMIN_USER, pass: vars.ADMIN_PASS };
  } catch {
    // sin .dev.vars
  }
  console.error('Faltan las credenciales: define BINGO_ADMIN_USER y BINGO_ADMIN_PASS, o créalas en .dev.vars.');
  process.exit(1);
}

/** Problemas encontrados (hacen fallar la simulación). */
const problems = /** @type {string[]} */ ([]);
/** Errores esperables por carreras normales (p. ej. marcar justo cuando acaba la ronda). */
const benign = /** @type {Record<string, number>} */ ({});
const problem = (/** @type {string} */ s) => {
  problems.push(s);
  log(`✘ ${s}`);
};

/**
 * Conexión de prueba: guarda los mensajes y permite esperar uno concreto.
 */
class Conn {
  /** @param {string} code @param {(msg: any) => void} onMessage */
  constructor(code, onMessage) {
    this.code = code;
    this.onMessage = onMessage;
    /** @type {WebSocket | null} */
    this.ws = null;
    /** @type {{ test: (m: any) => boolean, resolve: (m: any) => void }[]} */
    this.waiters = [];
  }

  open() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${WS_BASE}/ws?sala=${this.code}`);
      this.ws = ws;
      ws.onopen = () => resolve(undefined);
      ws.onerror = () => reject(new Error('no se pudo conectar'));
      ws.onmessage = (ev) => {
        if (ev.data === 'pong') return;
        const msg = JSON.parse(String(ev.data));
        this.onMessage(msg);
        this.waiters = this.waiters.filter((w) => (w.test(msg) ? (w.resolve(msg), false) : true));
      };
    });
  }

  /** @param {object} msg */
  send(msg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  /** @param {(m: any) => boolean} test @param {number} [ms] */
  wait(test, ms = 10000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('tiempo de espera agotado')), ms);
      this.waiters.push({ test, resolve: (m) => (clearTimeout(timer), resolve(m)) });
    });
  }

  close() {
    this.ws?.close();
    this.ws = null;
  }
}

// ───────────── Bots jugadores ─────────────

class Bot {
  /** @param {string} code @param {number} n */
  constructor(code, n) {
    this.name = `Bot ${String(n).padStart(3, '0')}`;
    this.conn = new Conn(code, (m) => this.onMessage(m));
    this.token = '';
    this.id = '';
    /** @type {{ id: string, grid: number[][], marks: number[], wild?: number[], wildTokens?: number }[]} */
    this.cards = [];
    this.autoMark = false;
    /** Bolas que este bot ha visto (o recuperado del historial al reconectar). */
    this.called = new Set();
    this.status = 'lobby';
    /** @type {any} */
    this.pattern = null;
    this.stage = 0;
    this.claimedStage = -1;
    /** Acaba de volver tras un corte: marcar lo que se perdió con el primer estado. */
    this.catchUp = false;
    /** Bola a partir de la cual cantará un bingo falso (0 = nunca). */
    this.falseAtBall = 0;
  }

  async join() {
    await this.conn.open();
    this.conn.send({ t: C2S.HELLO, role: 'player', name: this.name });
    const w = await this.conn.wait((m) => m.t === S2C.WELCOME || m.t === S2C.ERROR);
    if (w.t === S2C.ERROR) throw new Error(`${this.name} no pudo entrar: ${w.code}`);
  }

  /** Vuelve con su token tras perder la conexión. */
  async rejoin() {
    const before = this.cards.map((c) => c.id).join();
    this.conn = new Conn(this.conn.code, (m) => this.onMessage(m));
    await this.conn.open();
    this.catchUp = true;
    this.conn.send({ t: C2S.HELLO, role: 'player', playerToken: this.token });
    await this.conn.wait((m) => m.t === S2C.STATE);
    const after = this.cards.map((c) => c.id).join();
    if (before !== after) problem(`${this.name} volvió con otros cartones`);
  }

  /** @param {number} count */
  async takeCards(count) {
    // Algunos arman un cartón mixto (con una casilla fija y el resto al azar) para probar ese camino.
    if (Math.random() < 0.1) {
      const fixed = Array.from({ length: 5 }, () => Array(5).fill(null));
      fixed[2][2] = 0;
      fixed[0][0] = rand(1, 15);
      this.conn.send({ t: C2S.CARDS_MIXED, fixed });
      await this.conn.wait((m) => m.t === S2C.CARDS || m.t === S2C.ERROR);
      count--;
    }
    if (count > 0) {
      this.conn.send({ t: C2S.CARDS_RANDOM, count });
      await this.conn.wait((m) => m.t === S2C.CARDS || m.t === S2C.ERROR);
    }
  }

  /** @param {any} m */
  onMessage(m) {
    switch (m.t) {
      case S2C.WELCOME:
        this.token = m.playerToken;
        this.id = m.you.id;
        break;
      case S2C.STATE:
        this.cards = m.cards;
        this.status = m.room.status;
        this.stage = m.setup.current;
        this.pattern = resolvePattern(m.setup.stages[m.setup.current].pattern);
        // Al reconectar: recuperar las bolas que se perdió (el historial está activado en la simulación).
        if (this.catchUp && m.game.history) {
          this.catchUp = false;
          for (const b of m.game.history) this.called.add(b);
          if (m.room.status === 'playing' || m.room.status === 'paused') this.markAll();
        }
        break;
      case S2C.CARDS:
        this.cards = m.cards;
        break;
      case S2C.BALL_DRAWN:
        latencies.push(Date.now() - lastDrawSentAt);
        if (REACT && Math.random() < 0.15) setTimeout(() => this.conn.send({ t: C2S.REACT, e: rand(0, REACTIONS.length - 1) }), rand(0, 2000));
        if (m.ball === WILD_BALL) {
          // Bola comodín: cada cartón gana uno; el bot lo gasta en una casilla que aún no ha salido.
          setTimeout(() => this.useWildTokens(), rand(300, 1500));
          break;
        }
        this.called.add(m.ball);
        // Como una persona: tarda un poco en marcar y en darse cuenta de que tiene bingo.
        setTimeout(() => this.onBall(m.ball), rand(100, 900));
        break;
      case S2C.STAGE_WON:
        if (!m.last) this.stage = m.stage + 1;
        break;
      case S2C.CLAIM_RESOLVED:
        // Tras un bingo falso puede volver a cantar en esta etapa (no hay descalificación en la simulación).
        if (m.claim.playerId === this.id && m.claim.status === 'false') this.claimedStage = -1;
        break;
      case S2C.ERROR:
        if (['not_called', 'round_not_running', 'cards_locked', 'claim_exists', 'wild_not_needed', 'no_wildcard'].includes(m.code)) {
          benign[m.code] = (benign[m.code] ?? 0) + 1;
        } else problem(`${this.name} recibió el error ${m.code}`);
        break;
    }
  }

  /** @param {number} ball */
  onBall(ball) {
    if (!this.autoMark) this.markBall(ball);
    this.maybeClaim();
  }

  /** @param {number} ball */
  markBall(ball) {
    for (const card of this.cards) {
      for (let r = 0; r < 5; r++) {
        const c = card.grid[r].indexOf(ball);
        if (c >= 0) this.conn.send({ t: C2S.MARK, cardId: card.id, row: r, col: c, on: true });
      }
    }
  }

  /** Al volver, marca lo que se perdió poco a poco (como una persona; y sin pasar del límite de mensajes). */
  async markAll() {
    if (this.autoMark) return;
    for (const ball of [...this.called]) {
      this.markBall(ball);
      await sleep(150);
    }
  }

  /** Gasta los comodines de cada cartón en casillas cuyo número aún no ha salido. */
  useWildTokens() {
    if (this.status !== 'playing' && this.status !== 'paused') return;
    for (const card of this.cards) {
      const free = card.grid.flatMap((row, r) => row.map((n, c) => ({ n, r, c }))).filter(({ n }) => n && !this.called.has(n) && !(card.wild ?? []).includes(n));
      for (let i = 0; i < (card.wildTokens ?? 0) && free.length; i++) {
        const { r, c } = free.splice(rand(0, free.length - 1), 1)[0];
        wildUses++;
        this.conn.send({ t: C2S.WILDCARD_USE, cardId: card.id, row: r, col: c });
      }
    }
    setTimeout(() => this.maybeClaim(), 300);
  }

  maybeClaim() {
    if (this.status !== 'playing' && this.status !== 'paused') return;
    if (this.claimedStage === this.stage || !this.pattern) return;
    const winner = this.cards.find((c) => isPatternComplete(this.pattern, c.grid, new Set([...this.called, ...(c.wild ?? [])])));
    const lying = !winner && this.falseAtBall > 0 && this.called.size >= this.falseAtBall;
    const card = winner ?? (lying ? this.cards[0] : null);
    if (!card) return;
    if (lying) this.falseAtBall = 0;
    this.claimedStage = this.stage;
    claimsSent.push({ bot: this.name, valid: Boolean(winner) });
    this.conn.send({ t: C2S.BINGO_CLAIM, cardId: card.id });
  }
}

// ───────────── Anfitrión-bot ─────────────

/** Cuándo pidió el anfitrión la última bola (para medir cuánto tarda en llegar a cada bot). */
let lastDrawSentAt = Date.now();
const latencies = /** @type {number[]} */ ([]);
const claimsSent = /** @type {{ bot: string, valid: boolean }[]} */ ([]);
let wildDraws = 0;
let wildUses = 0;
let reactionsSeen = 0;

async function main() {
  log(`Simulación: ${BOTS} bots, ${STAGES} etapa(s), ${FALSE_CLAIMS} bingo(s) falso(s), ${DROPS} corte(s) · ${BASE}`);
  const login = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(credentials()),
  });
  if (!login.ok) throw new Error(`login del anfitrión: HTTP ${login.status}`);
  const { token } = await login.json();
  const created = await fetch(`${BASE}/api/admin/room`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } });
  if (!created.ok) throw new Error(`crear sala: HTTP ${created.status}`);
  const { code } = await created.json();
  log(`Sala ${code} creada`);

  // Estado que ve el anfitrión.
  const host = { status: 'lobby', claims: /** @type {any[]} */ ([]), balls: 0, stageWins: /** @type {any[]} */ ([]), over: false };
  /** @param {any} m */
  const onHost = (m) => {
    if (m.t === S2C.STATE) {
      host.status = m.room.status;
      host.claims = m.claims;
      host.balls = m.game.count;
    } else if (m.t === S2C.REACTION) {
      reactionsSeen++;
    } else if (m.t === S2C.BALL_DRAWN && m.ball === WILD_BALL) {
      wildDraws++;
    } else if (m.t === S2C.STAGE_WON) {
      host.stageWins.push(m);
      if (m.last) host.over = true;
    } else if (m.t === S2C.ERROR) {
      if (['round_paused', 'claims_pending', 'too_soon', 'round_not_running'].includes(m.code)) benign[`anfitrión ${m.code}`] = (benign[`anfitrión ${m.code}`] ?? 0) + 1;
      else problem(`el anfitrión recibió el error ${m.code}`);
    }
  };
  let admin = new Conn(code, onHost);
  const adminHello = async () => {
    await admin.open();
    admin.send({ t: C2S.HELLO, role: 'admin', adminToken: token });
    await admin.wait((m) => m.t === S2C.STATE);
  };
  await adminHello();

  admin.send({ t: C2S.SETTINGS_UPDATE, maxCardsPerPlayer: MAX_CARDS, allowAutoMark: true, showHistoryToPlayers: true, ballDisplaySeconds: 3, wildBallsPerRound: WILD_BALLS });
  if (STAGES === 2) {
    admin.send({ t: C2S.STAGES_SET, count: 2 });
    admin.send({ t: C2S.PATTERN_SET, stage: 0, id: 'any-line' });
    admin.send({ t: C2S.PATTERN_SET, stage: 1, id: 'full' });
    admin.send({ t: C2S.PRIZE_SET, stage: 1, surprise: true });
  } else {
    admin.send({ t: C2S.PATTERN_SET, id: 'any-line' });
  }
  admin.send({ t: C2S.PRIZE_SET, stage: 0, surprise: true });
  await sleep(500);

  // Entrada por tandas, como llega la familia a la llamada.
  const bots = Array.from({ length: BOTS }, (_, i) => new Bot(code, i + 1));
  const joinStart = Date.now();
  for (let i = 0; i < bots.length; i += 10) {
    await Promise.all(bots.slice(i, i + 10).map((b) => b.join()));
  }
  log(`${BOTS} bots dentro en ${Date.now() - joinStart} ms`);

  await Promise.all(bots.map((b) => b.takeCards(rand(1, MAX_CARDS))));
  const totalCards = bots.reduce((n, b) => n + b.cards.length, 0);
  log(`${totalCards} cartones repartidos`);
  // Un tercio usa el marcado automático.
  for (const b of bots.filter((_, i) => i % 3 === 0)) {
    b.autoMark = true;
    b.conn.send({ t: C2S.PREFS, autoMark: true });
  }
  // Quienes cantarán un bingo falso en algún momento.
  for (const b of FALSE_CLAIMS ? bots.slice(-FALSE_CLAIMS) : []) b.falseAtBall = rand(3, 8);
  await sleep(500);

  admin.send({ t: C2S.ROUND_START });
  await admin.wait((m) => m.t === S2C.STATE && m.room.status === 'playing');
  log('Ronda en marcha');

  // Cortes de conexión repartidos durante la partida.
  const dropAtBall = new Map(bots.slice(0, DROPS).map((b) => [b, rand(2, 10)]));
  let adminDropped = false;
  let lastDraw = 0;
  const deadline = Date.now() + (STAGES === 2 ? 8 : 4) * 60_000;

  while (!host.over) {
    if (Date.now() > deadline) throw new Error('la partida no terminó a tiempo');
    const pending = host.claims.filter((c) => c.status === 'pending');
    const valid = host.claims.filter((c) => c.status === 'valid');

    if (pending.length) {
      // Una vez, el anfitrión pierde la conexión justo cuando hay un bingo por revisar.
      if (!adminDropped && DROPS > 0) {
        adminDropped = true;
        log('El anfitrión pierde la conexión con un bingo pendiente…');
        admin.close();
        await sleep(1000);
        admin = new Conn(code, onHost);
        await adminHello();
        log(`…y vuelve: ve ${host.claims.filter((c) => c.status === 'pending').length} bingo(s) pendiente(s)`);
        continue;
      }
      await sleep(400); // "revisando el cartón"
      for (const c of pending) {
        const ok = c.completedAt !== null;
        admin.send({ t: C2S.CLAIM_RESOLVE, claimId: c.id, valid: ok });
        log(`Bingo de ${c.name}: ${ok ? `válido (completo en la bola #${c.completedAt})` : 'falso'}`);
      }
      // Si mientras tanto alguien más cantó, el siguiente paso del bucle lo revisa.
      await admin.wait((m) => m.t === S2C.STATE && !m.claims.some((/** @type {any} */ c) => c.status === 'pending'), 3000).catch(() => {});
      continue;
    }

    if (valid.length) {
      await sleep(300);
      admin.send({ t: C2S.STAGE_CLOSE });
      const won = await admin.wait((m) => m.t === S2C.STAGE_WON || m.t === S2C.ERROR);
      if (won.t === S2C.STAGE_WON) {
        log(`🏆 Etapa ${won.stage + 1}: ${won.winners.map((/** @type {any} */ w) => w.name).join(', ')} en la bola ${host.balls}`);
        await admin.wait((m) => m.t === S2C.STATE);
      }
      continue;
    }

    if (host.status === 'playing' && Date.now() - lastDraw >= MIN_DRAW_GAP_MS + 100) {
      lastDraw = Date.now();
      lastDrawSentAt = lastDraw;
      admin.send({ t: C2S.BALL_DRAW });
      const drawn = await admin.wait((m) => m.t === S2C.BALL_DRAWN || m.t === S2C.ERROR);
      if (drawn.t === S2C.BALL_DRAWN) {
        // Bots que pierden la conexión ahora y vuelven en 1-3 s.
        for (const [b, at] of dropAtBall) {
          if (at !== drawn.count) continue;
          dropAtBall.delete(b);
          b.conn.close();
          setTimeout(() => b.rejoin().catch((e) => problem(`${b.name} no pudo volver: ${e.message}`)), rand(1000, 3000));
        }
      }
    }
    await sleep(100);
  }

  await sleep(1500); // que lleguen las últimas marcas
  // ───────────── Comprobaciones finales ─────────────
  const state = await (async () => {
    admin.send({ t: C2S.SETTINGS_UPDATE, ballDisplaySeconds: 3 }); // provoca un estado nuevo
    return admin.wait((m) => m.t === S2C.STATE);
  })();
  const called = new Set(state.game.history);
  if (state.room.status !== 'round_over') problem(`la ronda acabó en estado ${state.room.status}`);
  if (state.hall.length !== STAGES) problem(`el Salón de la Fama tiene ${state.hall.length} entradas (esperadas ${STAGES})`);

  // Cada bot debe tener marcadas en el servidor exactamente las bolas cantadas que hay en sus cartones.
  // La última bola no cuenta para quien marca a mano: la ronda puede acabar antes de que llegue a marcarla.
  const lastBall = state.game.history.at(-1);
  let wrongMarks = 0;
  for (const b of bots) {
    for (const card of b.cards) {
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 5; c++) {
          const n = card.grid[r][c];
          if (n === 0 || (n === lastBall && !b.autoMark)) continue;
          const marked = card.marks.includes(n);
          if (marked !== called.has(n)) wrongMarks++;
        }
      }
    }
  }
  if (wrongMarks) problem(`${wrongMarks} casillas con la marca equivocada al final`);
  if (state.stats.rounds !== 1) problem(`las estadísticas cuentan ${state.stats.rounds} rondas (esperada 1)`);
  if (state.stats.balls !== called.size) problem(`las estadísticas cuentan ${state.stats.balls} bolas (salieron ${called.size})`);
  if (WILD_BALLS && wildUses && (state.stats.wildUsed < 1 || state.stats.wildUsed > wildUses)) {
    problem(`comodines usados: ${state.stats.wildUsed} en las estadísticas, ${wildUses} enviados`);
  }

  const sorted = [...latencies].sort((a, b) => a - b);
  const pct = (/** @type {number} */ p) => sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] ?? 0;
  console.log('\n──────── Resumen ────────');
  console.log(`Bots: ${BOTS} · cartones: ${totalCards} · bolas: ${called.size} · etapas: ${state.hall.length}`);
  console.log(`Bingos cantados: ${claimsSent.length} (${claimsSent.filter((c) => !c.valid).length} falsos a propósito)`);
  console.log(`Ganadores: ${state.hall.map((/** @type {any} */ h) => `etapa ${h.stage + 1}: ${h.winners.map((/** @type {any} */ w) => w.name).join(', ')}`).join(' · ')}`);
  console.log(`Tiempo hasta que la bola llega a los bots (desde que el anfitrión la pide): mediana ${pct(50)} ms · p95 ${pct(95)} ms · máx. ${pct(100)} ms`);
  if (WILD_BALLS) console.log(`Bolas comodín: ${wildDraws} · comodines usados por los bots: ${wildUses} · en las estadísticas: ${state.stats.wildUsed}`);
  if (REACT) console.log(`Reacciones que llegaron al anfitrión: ${reactionsSeen}`);
  console.log(`Cortes de conexión simulados: ${DROPS} bots${adminDropped ? ' + el anfitrión' : ''}`);
  if (Object.keys(benign).length) console.log(`Carreras normales (no cuentan como fallo): ${JSON.stringify(benign)}`);
  console.log(problems.length ? `\n✘ ${problems.length} problema(s):\n- ${problems.join('\n- ')}` : '\n✔ Todo en orden');

  admin.close();
  for (const b of bots) b.conn.close();
  process.exit(problems.length ? 1 : 0);
}

main().catch((e) => {
  console.error(`\n✘ La simulación se detuvo: ${e.message}`);
  process.exit(1);
});
