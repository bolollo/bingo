import { describe, it, expect } from 'vitest';
import {
  PATTERNS, CATEGORIES, getPattern, resolvePattern, normalizeCustomCells, isPatternComplete, completedAt,
  previewFrames, targetCells, LINES, FREE_INDEX, DEFAULT_PATTERN_ID, winningCells,
} from '../public/js/shared/patterns.js';
import { randomCard } from '../public/js/shared/cards.js';
import { randomInt } from '../src/random.js';

const G = [
  [1, 16, 31, 46, 61],
  [2, 17, 32, 47, 62],
  [3, 18, 0, 48, 63],
  [4, 19, 34, 49, 64],
  [5, 20, 35, 50, 65],
];
const at = (i) => G[Math.floor(i / 5)][i % 5];
/** Bolas que cubren esas casillas (sin el centro). */
const ballsFor = (cells) => cells.filter((i) => i !== FREE_INDEX).map(at);
/** Dibujo de 5 filas de texto: X = casilla de la figura. */
const drawing = (cells) =>
  [0, 1, 2, 3, 4].map((r) => [0, 1, 2, 3, 4].map((c) => (cells.includes(r * 5 + c) ? 'X' : '.')).join(''));

describe('catálogo', () => {
  it('ids únicos, categorías conocidas y figura por defecto existente', () => {
    const ids = PATTERNS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PATTERNS) expect(CATEGORIES, p.id).toContain(p.category);
    expect(getPattern(DEFAULT_PATTERN_ID)).toBeDefined();
  });

  it('incluye todas las figuras de PLAN §3.6', () => {
    const want = [
      'any-line', 'any-row', 'row-1', 'row-2', 'row-3', 'row-4', 'row-5', 'any-col', 'any-diagonal', 'double-line',
      'col-b', 'col-i', 'col-n', 'col-g', 'col-o',
      'four-corners', 'x', 'cross', 'frame', 'diamond', 'stamp',
      'letter-t', 'letter-l', 'letter-h', 'letter-z', 'letter-n', 'letter-u', 'letter-c',
      'tree', 'star', 'heart', 'full',
    ];
    expect(PATTERNS.map((p) => p.id).sort()).toEqual(want.sort());
  });

  it('hay 12 líneas posibles', () => expect(LINES).toHaveLength(12));
});

describe('dibujo de cada figura fija', () => {
  const expected = {
    'row-1': ['XXXXX', '.....', '.....', '.....', '.....'],
    'row-3': ['.....', '.....', 'XXXXX', '.....', '.....'],
    'col-b': ['X....', 'X....', 'X....', 'X....', 'X....'],
    'col-n': ['..X..', '..X..', '..X..', '..X..', '..X..'],
    'col-o': ['....X', '....X', '....X', '....X', '....X'],
    'four-corners': ['X...X', '.....', '.....', '.....', 'X...X'],
    x: ['X...X', '.X.X.', '..X..', '.X.X.', 'X...X'],
    cross: ['..X..', '..X..', 'XXXXX', '..X..', '..X..'],
    frame: ['XXXXX', 'X...X', 'X...X', 'X...X', 'XXXXX'],
    diamond: ['..X..', '.X.X.', 'X...X', '.X.X.', '..X..'],
    'letter-t': ['XXXXX', '..X..', '..X..', '..X..', '..X..'],
    'letter-l': ['X....', 'X....', 'X....', 'X....', 'XXXXX'],
    'letter-h': ['X...X', 'X...X', 'XXXXX', 'X...X', 'X...X'],
    'letter-z': ['XXXXX', '...X.', '..X..', '.X...', 'XXXXX'],
    'letter-n': ['X...X', 'XX..X', 'X.X.X', 'X..XX', 'X...X'],
    'letter-u': ['X...X', 'X...X', 'X...X', 'X...X', 'XXXXX'],
    'letter-c': ['XXXXX', 'X....', 'X....', 'X....', 'XXXXX'],
    tree: ['..X..', '.XXX.', 'XXXXX', '..X..', '.XXX.'],
    star: ['..X..', 'XXXXX', '.XXX.', '.X.X.', 'X...X'],
    heart: ['.X.X.', 'XXXXX', 'XXXXX', '.XXX.', '..X..'],
    full: ['XXXXX', 'XXXXX', 'XXXXX', 'XXXXX', 'XXXXX'],
  };
  for (const [id, rows] of Object.entries(expected)) {
    it(id, () => expect(drawing(getPattern(id).cells)).toEqual(rows));
  }

  it('el sello postal son los cuatro cuadrados de 2×2 de las esquinas', () => {
    expect(getPattern('stamp').shapes.map(drawing)).toEqual([
      ['XX...', 'XX...', '.....', '.....', '.....'],
      ['...XX', '...XX', '.....', '.....', '.....'],
      ['.....', '.....', '.....', 'XX...', 'XX...'],
      ['.....', '.....', '.....', '...XX', '...XX'],
    ]);
  });
});

describe('isPatternComplete: cada figura del catálogo', () => {
  for (const p of PATTERNS.filter((x) => x.kind === 'shape')) {
    it(`${p.id}: completa con sus bolas; incompleta si falta cualquiera`, () => {
      const balls = ballsFor(p.cells);
      expect(isPatternComplete(p, G, new Set(balls))).toBe(true);
      for (const b of balls) expect(isPatternComplete(p, G, new Set(balls.filter((x) => x !== b))), `sin ${b}`).toBe(false);
    });
  }

  for (const p of PATTERNS.filter((x) => x.kind === 'anyOf')) {
    it(`${p.id}: cualquiera de sus opciones gana; ninguna a medias`, () => {
      for (const shape of p.shapes) {
        const balls = ballsFor(shape);
        expect(isPatternComplete(p, G, new Set(balls))).toBe(true);
        if (balls.length > 1) expect(isPatternComplete(p, G, new Set(balls.slice(1)))).toBe(false);
      }
    });
  }

  it('cualquier línea: no basta con bolas sueltas de varias líneas', () => {
    const p = getPattern('any-line');
    expect(isPatternComplete(p, G, new Set([1, 17, 49, 65]))).toBe(true); // diagonal (con el centro libre)
    expect(isPatternComplete(p, G, new Set([1, 17, 49]))).toBe(false);
    expect(isPatternComplete(p, G, new Set([1, 2, 3, 4, 16, 17, 18, 19]))).toBe(false);
  });

  it('la fila y la columna del centro solo necesitan 4 bolas', () => {
    expect(isPatternComplete(getPattern('row-3'), G, new Set([3, 18, 48, 63]))).toBe(true);
    expect(isPatternComplete(getPattern('col-n'), G, new Set([31, 32, 34, 35]))).toBe(true);
  });

  it('doble línea: dos líneas sí, una no (pueden compartir casilla)', () => {
    const p = getPattern('double-line');
    expect(isPatternComplete(p, G, new Set([1, 16, 31, 46, 61]))).toBe(false);
    expect(isPatternComplete(p, G, new Set([1, 16, 31, 46, 61, 5, 20, 35, 50, 65]))).toBe(true);
    // fila 1 + columna B (comparten el 1)
    expect(isPatternComplete(p, G, new Set([1, 16, 31, 46, 61, 2, 3, 4, 5]))).toBe(true);
    // fila del centro + columna N: 8 bolas
    expect(isPatternComplete(p, G, new Set([3, 18, 48, 63, 31, 32, 34, 35]))).toBe(true);
  });

  it('se evalúa con números reales en cartones aleatorios', () => {
    for (let i = 0; i < 200; i++) {
      const g = randomCard(randomInt);
      const p = getPattern('x');
      const balls = p.cells.filter((c) => c !== FREE_INDEX).map((c) => g[Math.floor(c / 5)][c % 5]);
      expect(isPatternComplete(p, g, new Set(balls))).toBe(true);
      expect(isPatternComplete(p, g, new Set(balls.slice(1)))).toBe(false);
    }
  });

  it('cartón lleno no se completa sin el 100 % de sus números', () => {
    const all = G.flat().filter(Boolean);
    expect(isPatternComplete(getPattern('full'), G, new Set(all))).toBe(true);
    expect(isPatternComplete(getPattern('full'), G, new Set(all.slice(0, -1)))).toBe(false);
  });
});

describe('completedAt', () => {
  it('indica la bola exacta con la que se completó', () => {
    const p = getPattern('four-corners');
    expect(completedAt(p, G, [70, 1, 61, 22, 5, 9, 65, 33])).toBe(7);
    expect(completedAt(p, G, [1, 61, 5])).toBeNull();
    expect(completedAt(p, G, [])).toBeNull();
  });

  it('una figura personalizada de solo el centro no se acepta (sería bingo en la bola 0)', () => {
    expect(normalizeCustomCells([FREE_INDEX])).toBeNull();
  });
});

describe('figura personalizada', () => {
  it('normaliza y valida las casillas', () => {
    expect(normalizeCustomCells([24, 0, 12])).toEqual([0, 12, 24]);
    for (const bad of [[], [0, 0], [25], [-1], [1.5], 'x', null, Array.from({ length: 26 }, (_, i) => i)]) {
      expect(normalizeCustomCells(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('resolvePattern la convierte en una figura fija que se evalúa igual', () => {
    const p = resolvePattern({ id: 'custom', cells: [0, 6, 18, 24] });
    expect(p).toEqual({ id: 'custom', category: 'free', kind: 'shape', cells: [0, 6, 18, 24] });
    expect(isPatternComplete(p, G, new Set([1, 17, 49, 65]))).toBe(true);
    expect(resolvePattern({ id: 'custom' })).toBeNull();
    expect(resolvePattern({ id: 'no-existe' })).toBeNull();
    expect(resolvePattern({ id: 'tree' })).toBe(getPattern('tree'));
  });
});

describe('vistas previas y casillas objetivo', () => {
  it('fijas: un cuadro y casillas a resaltar; variables: varios cuadros y sin resaltado fijo', () => {
    expect(previewFrames(getPattern('tree'))).toHaveLength(1);
    expect(targetCells(getPattern('tree'))).toEqual(getPattern('tree').cells);
    expect(previewFrames(getPattern('any-line'))).toHaveLength(12);
    expect(targetCells(getPattern('any-line'))).toBeNull();
    const dbl = previewFrames(getPattern('double-line'));
    expect(dbl.length).toBeGreaterThan(1);
    // cada ejemplo de doble línea es de verdad una doble línea
    for (const cells of dbl) expect(isPatternComplete(getPattern('double-line'), G, new Set(ballsFor(cells)))).toBe(true);
  });
});

describe('winningCells (lo que ve el anfitrión al validar)', () => {
  it('devuelve las casillas con las que se completó, o null', () => {
    expect(winningCells(getPattern('row-1'), G, new Set([1, 16, 31, 46, 61]))).toEqual([0, 1, 2, 3, 4]);
    expect(winningCells(getPattern('any-line'), G, new Set([16, 17, 18, 19, 20]))).toEqual([1, 6, 11, 16, 21]);
    expect(winningCells(getPattern('any-line'), G, new Set([16, 17]))).toBeNull();
    const dbl = winningCells(getPattern('double-line'), G, new Set([1, 16, 31, 46, 61, 5, 20, 35, 50, 65]));
    expect(dbl).toEqual([0, 1, 2, 3, 4, 20, 21, 22, 23, 24]);
  });
});

