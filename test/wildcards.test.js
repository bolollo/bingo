import { describe, it, expect, beforeEach } from 'vitest';
import {
  planWildDraws, activateWildcards, refundWildcards, awardWildPrize, giveWildTokens, useWildcard, wildcardsOf,
  WILD_FIRST_DRAW, WILD_LAST_DRAW, WILD_PRIZE_ID,
} from '../src/wildcards.js';
import { startRound, cancelRound, drawBall, undoBall, remainingBalls } from '../src/game-ops.js';
import { claimBingo, closeStage, resolveClaim } from '../src/claims.js';
import { stateBody, adminClaim } from '../src/room-view.js';
import { newRoomState } from '../src/room-state.js';
import { completedAt, resolvePattern } from '../public/js/shared/patterns.js';
import { ERR } from '../public/js/shared/protocol.js';
import { MIN_DRAW_GAP_MS, WILD_BALL } from '../public/js/shared/constants.js';
import { randomInt } from '../src/random.js';

const GRID = [
  [1, 16, 31, 46, 61],
  [2, 17, 32, 47, 62],
  [3, 18, 0, 48, 63],
  [4, 19, 34, 49, 64],
  [5, 20, 35, 50, 65],
];

let room;
let t;
let ids;
const newId = () => `k${++ids}`.padEnd(8, '0');
/** Saca la bola concreta `n`. */
const drawExact = (n) => {
  t += MIN_DRAW_GAP_MS;
  return drawBall(room, t, () => remainingBalls(room).indexOf(n));
};
/** Saca la siguiente bola (la primera que quede). */
const drawNext = () => {
  t += MIN_DRAW_GAP_MS;
  return drawBall(room, t, () => 0);
};

beforeEach(() => {
  t = 1_000_000;
  ids = 0;
  room = newRoomState('BCDF', 0);
  room.players = {
    ana: { id: 'ana', name: 'Ana', isHost: false },
    beto: { id: 'beto', name: 'Beto', isHost: false },
  };
  room.cards = {
    c1: { id: 'c1', ownerId: 'ana', grid: GRID, marks: [] },
    c2: { id: 'c2', ownerId: 'beto', grid: GRID.map((r) => r.map((v) => (v === 1 ? 6 : v))), marks: [] },
  };
});

describe('planWildDraws', () => {
  it('elige sorteos distintos dentro de la ventana, ordenados', () => {
    for (let i = 0; i < 200; i++) {
      const plan = planWildDraws(3, randomInt);
      expect(plan).toHaveLength(3);
      expect(new Set(plan).size).toBe(3);
      expect([...plan].sort((a, b) => a - b)).toEqual(plan);
      for (const d of plan) expect(d >= WILD_FIRST_DRAW && d <= WILD_LAST_DRAW).toBe(true);
    }
    expect(planWildDraws(0, randomInt)).toEqual([]);
  });
});

describe('bola comodín del bombo', () => {
  it('sale en el sorteo planeado, no gasta un número y da un comodín a cada cartón', () => {
    room.settings.wildBallsPerRound = 1;
    startRound(room, () => 0); // primer hueco posible
    expect(room.wildPlan).toEqual([WILD_FIRST_DRAW]);
    for (let i = 1; i < WILD_FIRST_DRAW; i++) expect(drawNext().wild).toBe(false);
    const r = drawNext();
    expect(r).toMatchObject({ ok: true, ball: WILD_BALL, wild: true });
    expect([...r.changedOwners].sort()).toEqual(['ana', 'beto']);
    expect(room.balls).toHaveLength(WILD_FIRST_DRAW - 1);
    expect(room.cards.c1.wildTokens).toBe(1);
    expect(room.lastWild).toBe(true);
    // El siguiente vuelve a ser un número
    expect(drawNext().wild).toBe(false);
    expect(room.lastWild).toBe(false);
  });

  it('el plan es secreto: nunca va en el estado de nadie', () => {
    room.settings.wildBallsPerRound = 3;
    startRound(room, randomInt);
    const plan = room.wildPlan;
    for (const role of ['player', 'admin']) {
      const body = stateBody(room, role, 'ana', [], 0);
      expect(JSON.stringify(body)).not.toContain('wildPlan');
      expect(JSON.stringify(body)).not.toContain(JSON.stringify(plan));
    }
  });

  it('con la bola comodín como última, el estado la retoma como bola 0', () => {
    room.settings.wildBallsPerRound = 1;
    startRound(room, () => 0);
    for (let i = 0; i < WILD_FIRST_DRAW; i++) drawNext();
    expect(stateBody(room, 'player', 'ana', [], t).game.last).toEqual({ ball: WILD_BALL, agoMs: 0 });
  });

  it('deshacer quita el último número, nunca la bola comodín', () => {
    room.settings.wildBallsPerRound = 1;
    startRound(room, () => 0);
    for (let i = 0; i < WILD_FIRST_DRAW; i++) drawNext();
    const last = room.balls.at(-1);
    expect(undoBall(room)).toMatchObject({ ok: true, ball: last });
    expect(room.cards.c1.wildTokens).toBe(1);
    expect(room.lastWild).toBe(false);
  });
});

describe('useWildcard', () => {
  beforeEach(() => {
    startRound(room);
    drawExact(1);
  });

  it('sin comodines → no_wildcard', () => {
    expect(useWildcard(room, 'ana', { cardId: 'c1', row: 0, col: 1 })).toEqual({ ok: false, code: ERR.NO_WILDCARD });
  });

  it('gasta primero el del cartón y luego el del jugador', () => {
    giveWildTokens(room);
    room.players.ana.wildcards = 1;
    const a = useWildcard(room, 'ana', { cardId: 'c1', row: 0, col: 1 });
    expect(a).toEqual({ ok: true, use: { n: 16, at: 1, src: 'card' } });
    expect(room.cards.c1.wildTokens).toBe(0);
    expect(room.players.ana.wildcards).toBe(1);
    const b = useWildcard(room, 'ana', { cardId: 'c1', row: 0, col: 2 });
    expect(b).toMatchObject({ ok: true, use: { n: 31, src: 'player' } });
    expect(room.players.ana.wildcards).toBe(0);
  });

  it('no se gasta en la casilla libre, en un número ya cantado ni dos veces en la misma casilla', () => {
    room.players.ana.wildcards = 5;
    expect(useWildcard(room, 'ana', { cardId: 'c1', row: 2, col: 2 }).code).toBe(ERR.WILD_NOT_NEEDED);
    expect(useWildcard(room, 'ana', { cardId: 'c1', row: 0, col: 0 }).code).toBe(ERR.WILD_NOT_NEEDED); // el 1 ya salió
    expect(useWildcard(room, 'ana', { cardId: 'c1', row: 1, col: 0 }).ok).toBe(true);
    expect(useWildcard(room, 'ana', { cardId: 'c1', row: 1, col: 0 }).code).toBe(ERR.WILD_NOT_NEEDED);
    expect(room.players.ana.wildcards).toBe(4);
  });

  it('solo en cartones propios y con la ronda en marcha', () => {
    room.players.ana.wildcards = 1;
    expect(useWildcard(room, 'ana', { cardId: 'c2', row: 0, col: 1 }).code).toBe(ERR.CARD_NOT_FOUND);
    room.status = 'round_over';
    expect(useWildcard(room, 'ana', { cardId: 'c1', row: 0, col: 1 }).code).toBe(ERR.ROUND_NOT_RUNNING);
  });
});

describe('comodín y validez del bingo', () => {
  it('la casilla con comodín cuenta desde que se usó ("completado en #X")', () => {
    room.stages = [{ pattern: { id: 'row-1' }, prize: null }];
    startRound(room);
    for (const n of [1, 31, 46, 61]) drawExact(n); // falta el 16
    drawExact(70);
    room.players.ana.wildcards = 1;
    useWildcard(room, 'ana', { cardId: 'c1', row: 0, col: 1 });
    drawExact(71);
    const r = claimBingo(room, 'ana', 'c1', newId, false);
    expect(r.ok && r.claim.completedAt).toBe(5); // al usar el comodín habían salido 5 bolas
    const view = adminClaim(room, r.claim);
    expect(view.wild).toEqual([16]);
    expect(view.cells).toEqual([0, 1, 2, 3, 4]);
  });

  it('completedAt sin comodines no cambia y con comodines previos a toda bola es 0', () => {
    const pattern = resolvePattern({ id: 'row-1' });
    expect(completedAt(pattern, GRID, [1, 16, 31, 46, 61])).toBe(5);
    expect(completedAt(pattern, GRID, [1, 16, 31, 46], [{ n: 61, at: 0 }])).toBe(4);
    expect(completedAt(pattern, GRID, [], [1, 16, 31, 46, 61].map((n) => ({ n, at: 0 })))).toBe(0);
    // Comodín usado tras bolas que luego se deshicieron: cuenta desde la última que queda.
    expect(completedAt(pattern, GRID, [1, 16, 31, 46], [{ n: 61, at: 9 }])).toBe(4);
  });
});

describe('premio "Bola comodín"', () => {
  it('cada ganador recibe un comodín que puede usar desde la ronda siguiente', () => {
    room.stages = [{ pattern: { id: 'row-1' }, prize: { kind: 'catalog', id: WILD_PRIZE_ID } }];
    startRound(room);
    for (const n of [1, 16, 31, 46, 61]) drawExact(n);
    const c = claimBingo(room, 'ana', 'c1', newId, false);
    resolveClaim(room, c.claim.id, true, false);
    const closed = closeStage(room);
    expect(awardWildPrize(room, closed.entry)).toBe(true);
    expect(wildcardsOf(room, 'ana')).toEqual({ available: 0, next: 1 });
    room.status = 'lobby';
    startRound(room);
    expect(wildcardsOf(room, 'ana')).toEqual({ available: 1, next: 0 });
    expect(stateBody(room, 'player', 'ana', [], 0).prefs.wildcards).toEqual({ available: 1, next: 0 });
  });

  it('otro premio no reparte comodines', () => {
    expect(awardWildPrize(room, { prize: { kind: 'catalog', id: 'feast-hallaca' }, winners: [{ playerId: 'ana' }] })).toBe(false);
    expect(awardWildPrize(room, { prize: null, winners: [{ playerId: 'ana' }] })).toBe(false);
    expect(wildcardsOf(room, 'ana')).toEqual({ available: 0, next: 0 });
  });

  it('activateWildcards suma los pendientes', () => {
    room.players.ana.wildcards = 2;
    room.players.ana.wildcardsNext = 1;
    activateWildcards(room);
    expect(wildcardsOf(room, 'ana')).toEqual({ available: 3, next: 0 });
  });
});

describe('anular la ronda', () => {
  it('devuelve los comodines de premio gastados; los de la bola comodín se pierden', () => {
    startRound(room);
    giveWildTokens(room);
    room.players.ana.wildcards = 1;
    useWildcard(room, 'ana', { cardId: 'c1', row: 0, col: 1 }); // del cartón
    useWildcard(room, 'ana', { cardId: 'c1', row: 0, col: 2 }); // del jugador
    expect(cancelRound(room).ok).toBe(true);
    expect(room.players.ana.wildcards).toBe(1);
    expect(room.cards.c1.wild).toEqual([]);
    expect(room.cards.c1.wildTokens).toBe(0);
  });

  it('refundWildcards ignora jugadores que ya no están', () => {
    room.cards.c1.wild = [{ n: 16, at: 0, src: 'player' }];
    delete room.players.ana;
    expect(() => refundWildcards(room)).not.toThrow();
  });
});
