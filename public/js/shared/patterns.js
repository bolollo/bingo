// @ts-check
// Catálogo de figuras y su evaluación. Lógica pura (servidor y cliente).
// Casillas como índice 0-24 (fila * 5 + columna). El centro (12) es libre: cuenta siempre como marcado.
// Los nombres visibles están en i18n/es.js (patterns.names[id]).
import { CENTER, COLUMN_RANGES, GRID_SIZE } from './constants.js';

/** @typedef {number[]} Cells */
/**
 * @typedef {{ id: string, category: string, kind: 'shape', cells: Cells }
 *   | { id: string, category: string, kind: 'anyOf', shapes: Cells[] }
 *   | { id: string, category: string, kind: 'lines', count: number }} Pattern
 */

export const FREE_INDEX = CENTER * GRID_SIZE + CENTER;
const N = GRID_SIZE;
const idx = (/** @type {number} */ r, /** @type {number} */ c) => r * N + c;
const range = (/** @type {number} */ n) => Array.from({ length: n }, (_, i) => i);
/** @param {...Cells} parts */
const union = (...parts) => [...new Set(parts.flat())].sort((a, b) => a - b);
/** Figura dibujada como texto (X = casilla que cuenta). @param {string[]} rows */
const draw = (rows) => rows.flatMap((row, r) => [...row.replace(/\s/g, '')].flatMap((ch, c) => (ch === 'X' ? [idx(r, c)] : [])));

export const ROWS = range(N).map((r) => range(N).map((c) => idx(r, c)));
export const COLS = range(N).map((c) => range(N).map((r) => idx(r, c)));
export const DIAGONALS = [range(N).map((i) => idx(i, i)), range(N).map((i) => idx(i, N - 1 - i))];
export const LINES = [...ROWS, ...COLS, ...DIAGONALS];
const ALL = range(N * N);

/** Categorías en el orden en que se muestran. */
export const CATEGORIES = ['lines', 'letterColumns', 'shapes', 'letters', 'christmas', 'big', 'free'];

/** @type {Pattern[]} */
export const PATTERNS = [
  // Líneas
  { id: 'any-line', category: 'lines', kind: 'anyOf', shapes: LINES },
  { id: 'any-row', category: 'lines', kind: 'anyOf', shapes: ROWS },
  ...ROWS.map((cells, i) => /** @type {Pattern} */ ({ id: `row-${i + 1}`, category: 'lines', kind: 'shape', cells })),
  { id: 'any-col', category: 'lines', kind: 'anyOf', shapes: COLS },
  { id: 'any-diagonal', category: 'lines', kind: 'anyOf', shapes: DIAGONALS },
  { id: 'double-line', category: 'lines', kind: 'lines', count: 2 },
  // Una letra (columna concreta = vertical concreta)
  ...['b', 'i', 'n', 'g', 'o'].map((l, c) => /** @type {Pattern} */ ({ id: `col-${l}`, category: 'letterColumns', kind: 'shape', cells: COLS[c] })),
  // Figuras
  { id: 'four-corners', category: 'shapes', kind: 'shape', cells: [idx(0, 0), idx(0, 4), idx(4, 0), idx(4, 4)] },
  { id: 'x', category: 'shapes', kind: 'shape', cells: union(...DIAGONALS) },
  { id: 'cross', category: 'shapes', kind: 'shape', cells: union(ROWS[2], COLS[2]) },
  { id: 'frame', category: 'shapes', kind: 'shape', cells: union(ROWS[0], ROWS[4], COLS[0], COLS[4]) },
  { id: 'diamond', category: 'shapes', kind: 'shape', cells: draw(['..X..', '.X.X.', 'X...X', '.X.X.', '..X..']) },
  {
    id: 'stamp', // sello postal: cuadrado de 2×2 en cualquier esquina
    category: 'shapes',
    kind: 'anyOf',
    shapes: [
      [idx(0, 0), idx(0, 1), idx(1, 0), idx(1, 1)],
      [idx(0, 3), idx(0, 4), idx(1, 3), idx(1, 4)],
      [idx(3, 0), idx(3, 1), idx(4, 0), idx(4, 1)],
      [idx(3, 3), idx(3, 4), idx(4, 3), idx(4, 4)],
    ],
  },
  // Letras
  { id: 'letter-t', category: 'letters', kind: 'shape', cells: union(ROWS[0], COLS[2]) },
  { id: 'letter-l', category: 'letters', kind: 'shape', cells: union(COLS[0], ROWS[4]) },
  { id: 'letter-h', category: 'letters', kind: 'shape', cells: union(COLS[0], COLS[4], ROWS[2]) },
  { id: 'letter-z', category: 'letters', kind: 'shape', cells: union(ROWS[0], DIAGONALS[1], ROWS[4]) },
  { id: 'letter-n', category: 'letters', kind: 'shape', cells: union(COLS[0], COLS[4], DIAGONALS[0]) },
  { id: 'letter-u', category: 'letters', kind: 'shape', cells: union(COLS[0], COLS[4], ROWS[4]) },
  { id: 'letter-c', category: 'letters', kind: 'shape', cells: union(ROWS[0], COLS[0], ROWS[4]) },
  // Navideñas
  { id: 'tree', category: 'christmas', kind: 'shape', cells: draw(['..X..', '.XXX.', 'XXXXX', '..X..', '.XXX.']) },
  { id: 'star', category: 'christmas', kind: 'shape', cells: draw(['..X..', 'XXXXX', '.XXX.', '.X.X.', 'X...X']) },
  { id: 'heart', category: 'christmas', kind: 'shape', cells: draw(['.X.X.', 'XXXXX', 'XXXXX', '.XXX.', '..X..']) },
  // Grande
  { id: 'full', category: 'big', kind: 'shape', cells: ALL },
];

export const DEFAULT_PATTERN_ID = 'any-line';
export const CUSTOM_ID = 'custom';
const BY_ID = new Map(PATTERNS.map((p) => [p.id, p]));

/** @param {string} id */
export const getPattern = (id) => BY_ID.get(id);

/**
 * Valida las casillas de una figura personalizada y las normaliza (ordenadas, sin repetir).
 * Debe tener al menos una casilla además del centro (si no, sería bingo sin sacar bolas).
 * @param {unknown} cells
 * @returns {Cells | null}
 */
export function normalizeCustomCells(cells) {
  if (!Array.isArray(cells) || cells.length > N * N) return null;
  if (!cells.every((c) => Number.isInteger(c) && c >= 0 && c < N * N)) return null;
  const out = union(/** @type {number[]} */ (cells));
  if (out.length !== cells.length) return null;
  if (!out.some((c) => c !== FREE_INDEX)) return null;
  return out;
}

/**
 * Figura de la ronda tal como se guarda: del catálogo (solo id) o personalizada (id + casillas).
 * @param {{ id: string, cells?: Cells, fast?: boolean }} ref
 * @returns {Pattern | null}
 */
export function resolvePattern(ref) {
  if (ref.id === CUSTOM_ID) {
    const cells = normalizeCustomCells(ref.cells);
    return cells ? { id: CUSTOM_ID, category: 'free', kind: 'shape', cells } : null;
  }
  return getPattern(ref.id) ?? null;
}

/**
 * @param {number[][]} grid
 * @param {Set<number>} called
 * @returns {(i: number) => boolean}
 */
const coveredFn = (grid, called) => (i) => i === FREE_INDEX || called.has(grid[Math.floor(i / N)][i % N]);

/**
 * ¿Está completa la figura en este cartón con estas bolas cantadas?
 * Se evalúa contra las bolas cantadas, no contra las marcas del jugador.
 * @param {Pattern} pattern
 * @param {number[][]} grid
 * @param {Set<number>} called
 */
export function isPatternComplete(pattern, grid, called) {
  const covered = coveredFn(grid, called);
  switch (pattern.kind) {
    case 'shape':
      return pattern.cells.every(covered);
    case 'anyOf':
      return pattern.shapes.some((s) => s.every(covered));
    case 'lines':
      return LINES.filter((l) => l.every(covered)).length >= pattern.count;
  }
}

/**
 * Número de bola (1 = la primera) con la que la figura quedó completa, o null si no lo está.
 * Sirve para ser justos con el retraso de la videollamada ("completado en la bola #X, actual #Y").
 * Las casillas de comodín cuentan desde el momento en que se usaron (`at`: bolas que habían salido).
 * @param {Pattern} pattern
 * @param {number[][]} grid
 * @param {number[]} balls bolas en orden
 * @param {{ n: number, at: number }[]} [wild] comodines usados en este cartón
 */
export function completedAt(pattern, grid, balls, wild = []) {
  const called = new Set();
  // Un comodín usado "después" de bolas que luego se deshicieron cuenta desde la última que queda.
  const wildAt = (/** @type {number} */ i) => wild.filter((w) => Math.min(w.at, balls.length) === i).forEach((w) => called.add(w.n));
  wildAt(0);
  if (isPatternComplete(pattern, grid, called)) return 0;
  for (let i = 0; i < balls.length; i++) {
    called.add(balls[i]);
    wildAt(i + 1);
    if (isPatternComplete(pattern, grid, called)) return i + 1;
  }
  return null;
}

/**
 * Casillas con las que la figura está completa en este cartón (para enseñárselas al anfitrión al
 * validar un bingo), o null si no lo está.
 * @param {Pattern} pattern
 * @param {number[][]} grid
 * @param {Set<number>} called
 * @returns {Cells | null}
 */
export function winningCells(pattern, grid, called) {
  const covered = coveredFn(grid, called);
  switch (pattern.kind) {
    case 'shape':
      return pattern.cells.every(covered) ? pattern.cells : null;
    case 'anyOf':
      return pattern.shapes.find((s) => s.every(covered)) ?? null;
    case 'lines': {
      const done = LINES.filter((l) => l.every(covered));
      return done.length >= pattern.count ? union(...done) : null;
    }
  }
}

/**
 * Casillas fijas que cuentan (para resaltarlas en los cartones). Solo existen en las figuras `shape`.
 * @param {Pattern} pattern
 * @returns {Cells | null}
 */
export const targetCells = (pattern) => (pattern.kind === 'shape' ? pattern.cells : null);

/**
 * Ejemplos para la mini-vista previa: una figura fija es un solo cuadro; "cualquiera de" alterna
 * entre sus opciones; "N líneas" alterna combinaciones de ejemplo.
 * @param {Pattern} pattern
 * @returns {Cells[]}
 */
export function previewFrames(pattern) {
  switch (pattern.kind) {
    case 'shape':
      return [pattern.cells];
    case 'anyOf':
      return pattern.shapes;
    case 'lines': {
      const examples = [[ROWS[0], ROWS[3]], [COLS[1], COLS[4]], [DIAGONALS[0], ROWS[4]], [COLS[2], DIAGONALS[1]]];
      return examples.map((ls) => union(...ls.slice(0, pattern.count)));
    }
  }
}

/** Figuras de una sola columna (col-b … col-o): admiten "jugada rápida". */
const COLUMN_IDS = ['col-b', 'col-i', 'col-n', 'col-g', 'col-o'];

/**
 * Columna (0-4) de una figura de una letra, o null si no lo es.
 * @param {string} id
 */
export const columnOf = (id) => {
  const i = COLUMN_IDS.indexOf(id);
  return i < 0 ? null : i;
};

/**
 * Bolas que pueden salir con esta figura: solo las de su letra si es una jugada rápida;
 * si no, null (las 75).
 * @param {{ id: string, fast?: boolean } | null | undefined} ref
 * @returns {number[] | null}
 */
export function ballPool(ref) {
  const col = ref?.fast ? columnOf(ref.id) : null;
  if (col === null) return null;
  const [lo, hi] = COLUMN_RANGES[col];
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
}

