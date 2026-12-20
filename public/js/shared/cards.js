// @ts-check
// Cartones 5×5 B-I-N-G-O. Lógica pura: sin DOM, sin APIs de Workers y sin fuente de azar propia
// (el servidor inyecta su generador seguro; los tests, uno determinista).
// Representación: grid[fila][columna]; 0 = casilla libre central; null = casilla vacía (solo en parciales).
import { CENTER, COLUMN_RANGES, FREE_CELL, GRID_SIZE } from './constants.js';
import { ERR } from './protocol.js';

/** @typedef {number[][]} Grid */
/** @typedef {(number | null)[][]} PartialGrid */
/** @typedef {(max: number) => number} RandInt entero uniforme en [0, max) */
/** @typedef {{ row: number, col: number }} Cell */
/** @typedef {{ ok: false, code: string, cell?: Cell }} CardError */

/** @param {number} row @param {number} col */
export const isCenter = (row, col) => row === CENTER && col === CENTER;

/** @param {number} n @param {number} col */
export const inColumnRange = (n, col) => n >= COLUMN_RANGES[col][0] && n <= COLUMN_RANGES[col][1];

/** @returns {PartialGrid} */
export function emptyPartial() {
  return Array.from({ length: GRID_SIZE }, (_, r) =>
    Array.from({ length: GRID_SIZE }, (_, c) => (isCenter(r, c) ? FREE_CELL : null))
  );
}

/**
 * Valida un cartón completo o parcial y lo devuelve normalizado (copia).
 * - Forma 5×5 de enteros (o null en parciales).
 * - Centro libre (0; en parciales también se acepta null).
 * - Cada número en el rango de su columna y sin repetir dentro de ella.
 * @param {unknown} input
 * @param {{ partial?: boolean }} [opts]
 * @returns {{ ok: true, grid: PartialGrid } | CardError}
 */
export function checkGrid(input, { partial = false } = {}) {
  if (!Array.isArray(input) || input.length !== GRID_SIZE) return { ok: false, code: ERR.CARD_SHAPE };
  /** @type {PartialGrid} */
  const grid = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    const row = input[r];
    if (!Array.isArray(row) || row.length !== GRID_SIZE) return { ok: false, code: ERR.CARD_SHAPE };
    grid.push([]);
    for (let c = 0; c < GRID_SIZE; c++) {
      const v = row[c];
      if (isCenter(r, c)) {
        if (v !== FREE_CELL && !(partial && v === null)) return { ok: false, code: ERR.CARD_CENTER, cell: { row: r, col: c } };
        grid[r].push(FREE_CELL);
        continue;
      }
      if (v === null) {
        if (!partial) return { ok: false, code: ERR.CARD_INCOMPLETE, cell: { row: r, col: c } };
        grid[r].push(null);
        continue;
      }
      if (!Number.isInteger(v)) return { ok: false, code: ERR.CARD_SHAPE, cell: { row: r, col: c } };
      if (!inColumnRange(/** @type {number} */ (v), c)) return { ok: false, code: ERR.CARD_OUT_OF_RANGE, cell: { row: r, col: c } };
      grid[r].push(/** @type {number} */ (v));
    }
  }
  for (let c = 0; c < GRID_SIZE; c++) {
    const seen = new Set();
    for (let r = 0; r < GRID_SIZE; r++) {
      const v = grid[r][c];
      if (v === null || v === FREE_CELL) continue;
      if (seen.has(v)) return { ok: false, code: ERR.CARD_REPEATED, cell: { row: r, col: c } };
      seen.add(v);
    }
  }
  return { ok: true, grid };
}

/**
 * Rellena las casillas vacías al azar respetando columnas y sin repetir.
 * @param {PartialGrid} partial ya validado con checkGrid(..., { partial: true })
 * @param {RandInt} randInt
 * @returns {Grid}
 */
export function completeCard(partial, randInt) {
  const grid = partial.map((row) => [...row]);
  for (let c = 0; c < GRID_SIZE; c++) {
    const used = new Set(grid.map((row) => row[c]));
    const [min, max] = COLUMN_RANGES[c];
    const pool = [];
    for (let n = min; n <= max; n++) if (!used.has(n)) pool.push(n);
    for (let r = 0; r < GRID_SIZE; r++) {
      if (grid[r][c] !== null) continue;
      // Extracción sin reemplazo: se saca un índice al azar y se tapa con el último.
      const i = randInt(pool.length);
      grid[r][c] = pool[i];
      pool[i] = pool[pool.length - 1];
      pool.pop();
    }
  }
  return /** @type {Grid} */ (grid);
}

/** @param {RandInt} randInt */
export const randomCard = (randInt) => completeCard(emptyPartial(), randInt);

/** ¿Tiene casillas vacías? @param {PartialGrid} grid */
export const hasEmptyCells = (grid) => grid.some((row) => row.some((v) => v === null));

/** Clave para detectar cartones idénticos (mismos números en las mismas casillas). @param {Grid} grid */
export const cardKey = (grid) => grid.map((row) => row.join(',')).join('|');
