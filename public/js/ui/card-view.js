// @ts-check
// Dibuja un cartón B-I-N-G-O. Reutilizable: vista, editor (casillas pulsables) y, más adelante, marcado.
import { CENTER, GRID_SIZE, LETTERS } from '../shared/constants.js';
import { es } from '../i18n/es.js';

/**
 * @typedef {Object} CardViewOptions
 * @property {string} [label]                         nombre accesible del cartón
 * @property {(row: number, col: number) => void} [onCellClick]  si existe, las casillas son botones
 * @property {{ row: number, col: number } | null} [selected]
 * @property {{ row: number, col: number } | null} [errorCell]
 * @property {number[]} [marks]                       modo marcado: números marcados
 * @property {(row: number, col: number, on: boolean) => void} [onMark] modo marcado: al tocar una casilla
 */

/**
 * @param {(number | null)[][]} grid  0 = libre; null = vacía (editor)
 * @param {CardViewOptions} [opts]
 */
export function renderCard(grid, { label, onCellClick, selected = null, errorCell = null, marks, onMark } = {}) {
  const marked = new Set(marks ?? []);
  const clickable = Boolean(onCellClick || onMark);
  const card = document.createElement('div');
  card.className = 'bingo-card';
  card.setAttribute('role', 'group');
  if (label) card.setAttribute('aria-label', label);

  for (const letter of LETTERS) {
    const h = document.createElement('span');
    h.className = 'bingo-card__letter';
    h.textContent = letter;
    h.setAttribute('aria-hidden', 'true');
    card.append(h);
  }

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const free = r === CENTER && c === CENTER;
      const v = grid[r][c];
      const cell = document.createElement(clickable && !free ? 'button' : 'span');
      cell.className = 'bingo-card__cell';
      if (free) {
        cell.classList.add('bingo-card__cell--free');
        cell.textContent = '★';
        cell.setAttribute('aria-label', es.cards.freeCell);
        if (marks) cell.classList.add('is-marked');
      } else {
        cell.textContent = v === null ? '' : String(v);
        if (v === null) cell.classList.add('bingo-card__cell--empty');
        cell.setAttribute('aria-label', es.cards.cellLabel(LETTERS[c], r + 1, v));
      }
      if (selected && selected.row === r && selected.col === c) cell.classList.add('is-selected');
      if (errorCell && errorCell.row === r && errorCell.col === c) cell.classList.add('is-error');
      const isMarked = v !== null && marked.has(v);
      if (isMarked) cell.classList.add('is-marked');
      cell.dataset.row = String(r);
      cell.dataset.col = String(c);
      if (cell instanceof HTMLButtonElement) {
        cell.type = 'button';
        if (onMark) cell.setAttribute('aria-pressed', String(isMarked));
        cell.addEventListener('click', () => (onMark ? onMark(r, c, !isMarked) : onCellClick?.(r, c)));
      }
      card.append(cell);
    }
  }
  return card;
}
