import { describe, it, expect } from 'vitest';
import {
  checkGrid, completeCard, randomCard, emptyPartial, cardKey, hasEmptyCells, inColumnRange, isCenter,
} from '../public/js/shared/cards.js';
import { COLUMN_RANGES, CENTER } from '../public/js/shared/constants.js';
import { ERR } from '../public/js/shared/protocol.js';
import { randomInt } from '../src/random.js';

/** Generador determinista (LCG) para tests reproducibles. */
function seeded(seed = 1) {
  let s = seed >>> 0;
  return (max) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s % max;
  };
}

/** Cartón válido conocido: B 1-5, I 16-20, N 31,32,_,34,35, G 46-50, O 61-65 (por filas). */
const VALID = [
  [1, 16, 31, 46, 61],
  [2, 17, 32, 47, 62],
  [3, 18, 0, 48, 63],
  [4, 19, 34, 49, 64],
  [5, 20, 35, 50, 65],
];
const clone = (g) => g.map((r) => [...r]);

/** Comprueba todas las reglas de un cartón completo. */
function expectValidCard(g) {
  expect(g).toHaveLength(5);
  for (let c = 0; c < 5; c++) {
    const col = g.map((row) => row[c]);
    const nums = col.filter((_, r) => !isCenter(r, c));
    expect(new Set(nums).size, `columna ${c} sin repetidos`).toBe(nums.length);
    for (const n of nums) expect(inColumnRange(n, c), `${n} en columna ${c}`).toBe(true);
  }
  expect(g[CENTER][CENTER]).toBe(0);
  expect(checkGrid(g).ok).toBe(true);
}

describe('checkGrid (completo)', () => {
  it('acepta un cartón válido y devuelve una copia', () => {
    const r = checkGrid(VALID);
    expect(r.ok).toBe(true);
    expect(r.grid).toEqual(VALID);
    expect(r.grid).not.toBe(VALID);
  });

  it('rechaza formas incorrectas', () => {
    for (const bad of [null, [], VALID.slice(0, 4), [...VALID, VALID[0]], VALID.map((r) => r.slice(0, 4)), 'x']) {
      expect(checkGrid(bad).code).toBe(ERR.CARD_SHAPE);
    }
    const dec = clone(VALID);
    dec[0][0] = 1.5;
    expect(checkGrid(dec)).toEqual({ ok: false, code: ERR.CARD_SHAPE, cell: { row: 0, col: 0 } });
  });

  it('exige el centro libre', () => {
    const g = clone(VALID);
    g[2][2] = 33;
    expect(checkGrid(g)).toEqual({ ok: false, code: ERR.CARD_CENTER, cell: { row: 2, col: 2 } });
    g[2][2] = null;
    expect(checkGrid(g).code).toBe(ERR.CARD_CENTER); // null solo vale en parciales
  });

  it('cada columna respeta su rango, en los bordes', () => {
    for (let c = 0; c < 5; c++) {
      const [min, max] = COLUMN_RANGES[c];
      const row = c === 2 ? 0 : 2; // evitar el centro
      for (const [v, ok] of [[min, true], [max, true], [min - 1, false], [max + 1, false]]) {
        const g = clone(VALID);
        // poner v en una casilla de la columna c y apartar el valor que pudiera repetirse
        g[row][c] = v;
        const r = checkGrid(g);
        if (ok) expect(r.code === undefined || r.code === ERR.CARD_REPEATED, `${v} en col ${c}`).toBe(true);
        else expect(r, `${v} en col ${c}`).toEqual({ ok: false, code: ERR.CARD_OUT_OF_RANGE, cell: { row, col: c } });
      }
    }
  });

  it('rechaza 0 fuera del centro y números de otra columna', () => {
    const g = clone(VALID);
    g[0][0] = 0;
    expect(checkGrid(g).code).toBe(ERR.CARD_OUT_OF_RANGE);
    const h = clone(VALID);
    h[0][0] = 16; // es de la I
    expect(checkGrid(h).code).toBe(ERR.CARD_OUT_OF_RANGE);
  });

  it('rechaza repetidos dentro de una columna e indica la casilla', () => {
    const g = clone(VALID);
    g[4][3] = 46;
    expect(checkGrid(g)).toEqual({ ok: false, code: ERR.CARD_REPEATED, cell: { row: 4, col: 3 } });
  });

  it('rechaza casillas vacías en un cartón completo', () => {
    const g = clone(VALID);
    g[1][1] = null;
    expect(checkGrid(g)).toEqual({ ok: false, code: ERR.CARD_INCOMPLETE, cell: { row: 1, col: 1 } });
  });
});

describe('checkGrid (parcial)', () => {
  it('acepta vacíos y normaliza el centro a 0', () => {
    const p = emptyPartial();
    p[2][2] = null;
    p[0][0] = 7;
    const r = checkGrid(p, { partial: true });
    expect(r.ok).toBe(true);
    expect(r.grid[2][2]).toBe(0);
    expect(r.grid[0][0]).toBe(7);
    expect(hasEmptyCells(r.grid)).toBe(true);
  });

  it('sigue validando rangos y repetidos', () => {
    const p = emptyPartial();
    p[0][0] = 7;
    p[3][0] = 7;
    expect(checkGrid(p, { partial: true }).code).toBe(ERR.CARD_REPEATED);
    const q = emptyPartial();
    q[1][4] = 60;
    expect(checkGrid(q, { partial: true }).code).toBe(ERR.CARD_OUT_OF_RANGE);
  });
});

describe('completeCard / randomCard', () => {
  it('genera cartones válidos (1000 cartones con generador seguro)', () => {
    for (let i = 0; i < 1000; i++) expectValidCard(randomCard(randomInt));
  });

  it('es reproducible con el mismo generador', () => {
    expect(randomCard(seeded(42))).toEqual(randomCard(seeded(42)));
    expect(randomCard(seeded(42))).not.toEqual(randomCard(seeded(43)));
  });

  it('respeta los números fijados y no los repite', () => {
    const p = emptyPartial();
    p[0][0] = 15;
    p[4][4] = 61;
    p[1][2] = 45;
    for (let i = 0; i < 300; i++) {
      const g = completeCard(p, randomInt);
      expectValidCard(g);
      expect(g[0][0]).toBe(15);
      expect(g[4][4]).toBe(61);
      expect(g[1][2]).toBe(45);
    }
    expect(p[0][1]).toBeNull(); // no muta el parcial
  });

  it('con un cartón casi lleno solo completa lo que falta', () => {
    const p = clone(VALID);
    p[3][1] = null;
    const g = completeCard(p, randomInt);
    expectValidCard(g);
    expect([16, 17, 18, 20]).not.toContain(g[3][1]);
    expect(g.map((r, i) => (i === 3 ? null : r))).toEqual(VALID.map((r, i) => (i === 3 ? null : r)));
  });

  it('cubre todos los números de cada columna', () => {
    const seen = Array.from({ length: 5 }, () => new Set());
    for (let i = 0; i < 400; i++) {
      const g = randomCard(randomInt);
      g.forEach((row) => row.forEach((v, c) => v && seen[c].add(v)));
    }
    seen.forEach((s) => expect(s.size).toBe(15));
  });
});

describe('cardKey', () => {
  it('distingue posiciones, no solo números', () => {
    const swapped = clone(VALID);
    [swapped[0][0], swapped[1][0]] = [swapped[1][0], swapped[0][0]];
    expect(cardKey(VALID)).toBe(cardKey(clone(VALID)));
    expect(cardKey(VALID)).not.toBe(cardKey(swapped));
  });
});
