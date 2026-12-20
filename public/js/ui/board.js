// @ts-check
// Tablero 1-75 del anfitrión: una fila por letra, con las bolas cantadas resaltadas y la última destacada.
import { COLUMN_RANGES, LETTERS } from '../shared/constants.js';
import { es } from '../i18n/es.js';

/** @param {HTMLElement} container */
export function createBoard(container) {
  const board = document.createElement('div');
  board.className = 'board';
  board.setAttribute('role', 'table');
  board.setAttribute('aria-label', es.game.boardLabel);
  /** @type {Map<number, HTMLElement>} */
  const cells = new Map();
  LETTERS.forEach((letter, col) => {
    const row = document.createElement('div');
    row.className = 'board__row';
    row.setAttribute('role', 'row');
    const head = document.createElement('span');
    head.className = 'board__letter';
    head.setAttribute('role', 'rowheader');
    head.textContent = letter;
    row.append(head);
    const [min, max] = COLUMN_RANGES[col];
    for (let n = min; n <= max; n++) {
      const c = document.createElement('span');
      c.className = 'board__cell';
      c.setAttribute('role', 'cell');
      c.textContent = String(n);
      cells.set(n, c);
      row.append(c);
    }
    board.append(row);
  });
  container.replaceChildren(board);

  return {
    /** @param {number[]} history bolas en orden */
    update(history) {
      const called = new Set(history);
      const last = history.at(-1);
      for (const [n, c] of cells) {
        c.classList.toggle('is-called', called.has(n));
        c.classList.toggle('is-last', n === last);
        c.setAttribute('aria-label', called.has(n) ? es.game.boardCalled(n) : String(n));
      }
    },
  };
}
