import { describe, it, expect, beforeEach } from 'vitest';
import { startRound, cancelRound, drawBall, undoBall, markCell, setAutoMark, remainingBalls, catchUpAutoMark } from '../src/game-ops.js';
import { ballPool } from '../public/js/shared/patterns.js';
import { ERR } from '../public/js/shared/protocol.js';
import { MIN_DRAW_GAP_MS } from '../public/js/shared/constants.js';
import { randomInt } from '../src/random.js';

const G = [
  [1, 16, 31, 46, 61],
  [2, 17, 32, 47, 62],
  [3, 18, 0, 48, 63],
  [4, 19, 34, 49, 64],
  [5, 20, 35, 50, 65],
];
/** Generador que siempre elige la posición dada entre las bolas restantes (ordenadas). */
const pick = (index) => () => index;

let g;
let t;
/** Saca la bola concreta `n` (si está en el bombo). */
const drawExact = (n) => {
  t += MIN_DRAW_GAP_MS;
  return drawBall(g, t, () => remainingBalls(g).indexOf(n));
};

beforeEach(() => {
  t = 1_000_000;
  g = {
    status: 'lobby',
    round: 0,
    balls: [],
    lastDrawAt: 0,
    cards: {
      a1: { id: 'a1', ownerId: 'ana', grid: G, marks: [] },
      b1: { id: 'b1', ownerId: 'beto', grid: G.map((r) => r.map((v) => (v === 1 ? 6 : v))), marks: [] },
    },
    players: { ana: {}, beto: { autoMark: true } },
    settings: { allowAutoMark: true },
  };
});

describe('ronda', () => {
  it('empezar: solo desde el lobby, limpia bolas y marcas y numera la ronda', () => {
    g.balls = [5];
    g.cards.a1.marks = [5];
    expect(startRound(g)).toEqual({ ok: true });
    expect(g).toMatchObject({ status: 'playing', round: 1, balls: [] });
    expect(g.cards.a1.marks).toEqual([]);
    expect(startRound(g)).toEqual({ ok: false, code: ERR.ROUND_RUNNING });
  });

  it('anular: vuelve al lobby, limpia, conserva cartones; en el lobby no hace nada', () => {
    expect(cancelRound(g)).toEqual({ ok: false, code: ERR.ROUND_NOT_RUNNING });
    startRound(g);
    drawExact(1);
    expect(cancelRound(g)).toEqual({ ok: true });
    expect(g.status).toBe('lobby');
    expect(g.balls).toEqual([]);
    expect(Object.keys(g.cards)).toEqual(['a1', 'b1']);
    expect(g.cards.b1.marks).toEqual([]);
  });
});

describe('drawBall', () => {
  it('no saca bolas fuera de una ronda', () => {
    expect(drawBall(g, t, randomInt)).toEqual({ ok: false, code: ERR.ROUND_NOT_RUNNING });
  });

  it('elige entre las que quedan en el momento de sacar', () => {
    startRound(g);
    expect(drawBall(g, t, pick(0))).toMatchObject({ ok: true, ball: 1 });
    expect(drawBall(g, t + MIN_DRAW_GAP_MS, pick(0))).toMatchObject({ ok: true, ball: 2 });
    expect(remainingBalls(g)).toHaveLength(73);
    expect(remainingBalls(g)).not.toContain(1);
  });

  it('exige una separación mínima entre sorteos (doble clic)', () => {
    startRound(g);
    drawBall(g, t, randomInt);
    expect(drawBall(g, t + MIN_DRAW_GAP_MS - 1, randomInt)).toEqual({ ok: false, code: ERR.TOO_SOON });
    expect(drawBall(g, t + MIN_DRAW_GAP_MS, randomInt).ok).toBe(true);
  });

  it('saca las 75 sin repetir y luego avisa de que no quedan', () => {
    startRound(g);
    for (let i = 0; i < 75; i++) expect(drawBall(g, t + i * MIN_DRAW_GAP_MS, randomInt).ok).toBe(true);
    expect(new Set(g.balls).size).toBe(75);
    expect(drawBall(g, t + 1e9, randomInt)).toEqual({ ok: false, code: ERR.NO_BALLS_LEFT });
  });

  it('marca solo a quien tiene el marcado automático', () => {
    startRound(g);
    const r = drawExact(16);
    expect([...r.changedOwners]).toEqual(['beto']);
    expect(g.cards.b1.marks).toEqual([16]);
    expect(g.cards.a1.marks).toEqual([]);
    expect(drawExact(70).changedOwners.size).toBe(0); // no está en su cartón
  });
});

describe('undoBall', () => {
  it('devuelve la bola al bombo y la quita de todas las marcas', () => {
    startRound(g);
    drawExact(17);
    markCell(g, 'ana', { cardId: 'a1', row: 1, col: 1, on: true });
    const r = undoBall(g);
    expect(r).toMatchObject({ ok: true, ball: 17 });
    expect([...r.changedOwners].sort()).toEqual(['ana', 'beto']);
    expect(g.cards.a1.marks).toEqual([]);
    expect(g.cards.b1.marks).toEqual([]);
    expect(remainingBalls(g)).toContain(17);
    expect(drawBall(g, t, randomInt).ok).toBe(true); // se puede volver a sacar enseguida
  });

  it('sin bolas o fuera de ronda → error', () => {
    expect(undoBall(g)).toEqual({ ok: false, code: ERR.ROUND_NOT_RUNNING });
    startRound(g);
    expect(undoBall(g)).toEqual({ ok: false, code: ERR.NOTHING_TO_UNDO });
  });
});

describe('markCell', () => {
  beforeEach(() => startRound(g));

  it('solo marca números ya cantados', () => {
    expect(markCell(g, 'ana', { cardId: 'a1', row: 0, col: 0, on: true })).toEqual({ ok: false, code: ERR.NOT_CALLED });
    drawExact(1);
    expect(markCell(g, 'ana', { cardId: 'a1', row: 0, col: 0, on: true })).toEqual({ ok: true, changed: true });
    expect(g.cards.a1.marks).toEqual([1]);
    expect(markCell(g, 'ana', { cardId: 'a1', row: 0, col: 0, on: true })).toEqual({ ok: true, changed: false });
  });

  it('desmarcar siempre se puede', () => {
    drawExact(2);
    markCell(g, 'ana', { cardId: 'a1', row: 1, col: 0, on: true });
    expect(markCell(g, 'ana', { cardId: 'a1', row: 1, col: 0, on: false })).toEqual({ ok: true, changed: true });
    expect(g.cards.a1.marks).toEqual([]);
    expect(markCell(g, 'ana', { cardId: 'a1', row: 1, col: 0, on: false })).toEqual({ ok: true, changed: false });
  });

  it('el centro libre no se guarda', () => {
    expect(markCell(g, 'ana', { cardId: 'a1', row: 2, col: 2, on: true })).toEqual({ ok: true, changed: false });
    expect(g.cards.a1.marks).toEqual([]);
  });

  it('solo en los propios cartones y con la ronda en marcha (o en pausa)', () => {
    drawExact(1);
    expect(markCell(g, 'beto', { cardId: 'a1', row: 0, col: 0, on: true }).code).toBe(ERR.CARD_NOT_FOUND);
    g.status = 'paused';
    expect(markCell(g, 'ana', { cardId: 'a1', row: 0, col: 0, on: true }).ok).toBe(true);
    g.status = 'lobby';
    expect(markCell(g, 'ana', { cardId: 'a1', row: 0, col: 0, on: false }).code).toBe(ERR.ROUND_NOT_RUNNING);
  });
});

describe('setAutoMark', () => {
  it('al activarlo a mitad de ronda marca lo ya cantado de sus cartones', () => {
    startRound(g);
    drawExact(1);
    drawExact(70);
    drawExact(65);
    expect(setAutoMark(g, 'ana', true)).toEqual({ ok: true, cardsChanged: true });
    expect(g.cards.a1.marks.sort((a, b) => a - b)).toEqual([1, 65]);
    expect(g.players.ana.autoMark).toBe(true);
    expect(g.cards.b1.marks).toEqual([65]); // beto ya lo tenía; no se toca de más
  });

  it('desactivarlo no borra marcas; en el lobby solo guarda la preferencia', () => {
    expect(setAutoMark(g, 'ana', true)).toEqual({ ok: true, cardsChanged: false });
    startRound(g);
    drawExact(1);
    setAutoMark(g, 'ana', false);
    expect(g.cards.a1.marks).toEqual([1]);
    expect(setAutoMark(g, 'nadie', true)).toEqual({ ok: true, cardsChanged: false });
  });
});

describe('marcado automático según el anfitrión', () => {
  it('si no lo permite: no se puede activar y quien lo tenía no marca solo', () => {
    g.settings.allowAutoMark = false;
    expect(setAutoMark(g, 'ana', true)).toEqual({ ok: false, code: ERR.AUTO_MARK_OFF });
    expect(g.players.ana.autoMark).toBeUndefined();
    expect(setAutoMark(g, 'beto', false).ok).toBe(true); // desactivar siempre se puede
    g.players.beto.autoMark = true;
    startRound(g);
    drawExact(65);
    expect(g.cards.b1.marks).toEqual([]);
  });

  it('al permitirlo a mitad de ronda se ponen al día quienes lo tenían activado', () => {
    g.settings.allowAutoMark = false;
    startRound(g);
    drawExact(65);
    drawExact(70);
    g.settings.allowAutoMark = true;
    expect([...catchUpAutoMark(g)]).toEqual(['beto']);
    expect(g.cards.b1.marks).toEqual([65]);
    expect(g.cards.a1.marks).toEqual([]);
  });
});

describe('jugada rápida (solo bolas de una letra)', () => {
  it('ballPool: solo en figuras de una columna con fast', () => {
    expect(ballPool({ id: 'col-g', fast: true })).toEqual(Array.from({ length: 15 }, (_, i) => 46 + i));
    expect(ballPool({ id: 'col-b', fast: true })?.at(-1)).toBe(15);
    expect(ballPool({ id: 'col-g', fast: false })).toBeNull();
    expect(ballPool({ id: 'col-g' })).toBeNull();
    expect(ballPool({ id: 'tree', fast: true })).toBeNull();
  });

  it('solo salen bolas de la G y se acaban a las 15', () => {
    startRound(g);
    const pool = ballPool({ id: 'col-g', fast: true });
    for (let i = 0; i < 15; i++) {
      const r = drawBall(g, t, randomInt, pool);
      t += 3000;
      expect(r.ok).toBe(true);
      expect(r.ball >= 46 && r.ball <= 60).toBe(true);
    }
    expect(new Set(g.balls).size).toBe(15);
    expect(drawBall(g, t, randomInt, pool)).toEqual({ ok: false, code: ERR.NO_BALLS_LEFT });
  });
});

