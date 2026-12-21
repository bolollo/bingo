// @ts-check
// Panel "Mis cartones": carrusel, pedir cartones al azar y editor (mixto/manual).
// Lo usan la pantalla del jugador y la pestaña "Mis cartones" del anfitrión.
// El servidor valida todo; aquí solo se ayuda a no equivocarse.
import { es } from '../i18n/es.js';
import { C2S } from '../shared/protocol.js';
import { COLUMN_RANGES, LETTERS } from '../shared/constants.js';
import { checkGrid, emptyPartial, hasEmptyCells, isCenter } from '../shared/cards.js';
import { renderCard } from './card-view.js';
import { resolvePattern, targetCells } from '../shared/patterns.js';

/** @typedef {{ id: string, grid: number[][], marks?: number[], wild?: number[], wildTokens?: number }} PublicCard */

/** Fichas de marcado disponibles: valor e icono (sin icono = la clásica, verde). */
const FICHAS = /** @type {const} */ ([
  ['classic', ''],
  ['hallaca', '/img/deco/hallaca.svg'],
  ['pan', '/img/deco/pan-de-jamon.svg'],
  ['star', '/img/deco/star.svg'],
]);
const FICHA_KEY = 'bingoLlatas.ficha';

function loadFicha() {
  try {
    const v = localStorage.getItem(FICHA_KEY);
    return FICHAS.some(([f]) => f === v) ? /** @type {string} */ (v) : 'classic';
  } catch {
    return 'classic';
  }
}

/** @param {string} v */
function saveFicha(v) {
  try {
    localStorage.setItem(FICHA_KEY, v);
  } catch {
    // sin almacenamiento (modo privado estricto): solo dura esta visita
  }
}
/** @typedef {{ row: number, col: number }} Cell */

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 */
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** @param {string} text @param {string} [variant] */
function button(text, variant = '') {
  const b = /** @type {HTMLButtonElement} */ (el('button', `btn ${variant}`.trim(), text));
  b.type = 'button';
  return b;
}

/**
 * @param {HTMLElement} container
 * @param {{ send: (msg: object) => void }} io
 */
export function createCardsPanel(container, { send }) {
  /**
   * @type {{ cards: PublicCard[], maxCards: number, status: string, autoMark: boolean, allowAutoMark: boolean,
   *   pattern: { id: string, cells?: number[] } | null, bingo: 'open' | 'pending' | 'won' | 'disqualified',
   *   wildcards: { available: number, next: number } }}
   */
  const data = {
    cards: [], maxCards: 4, status: 'lobby', autoMark: false, allowAutoMark: false, pattern: null, bingo: 'open',
    wildcards: { available: 0, next: 0 },
  };
  /** Eligiendo casilla para un comodín: el siguiente toque en un cartón lo usa. */
  let pickingWild = false;
  const isLocked = () => data.status !== 'lobby';
  const isPlaying = () => data.status === 'playing' || data.status === 'paused';
  /** Estado del editor. */
  const ed = {
    open: false,
    /** @type {(number | null)[][]} */
    grid: emptyPartial(),
    /** @type {Cell | null} */
    selected: null,
    /** @type {Cell | null} */
    errorCell: null,
    pending: false,
  };
  let pendingAction = false;

  // ── Estructura ──
  const root = el('section', 'cards-panel');
  root.dataset.ficha = loadFicha();
  const head = el('div', 'cards-panel__head');
  const title = el('h3', 'cards-panel__title', es.cards.title);
  const count = el('span', 'cards-panel__count');
  head.append(title, count);

  const lockedNote = el('p', 'note cards-panel__locked', es.cards.locked);
  const autoLabel = /** @type {HTMLLabelElement} */ (el('label', 'switch'));
  const autoInput = /** @type {HTMLInputElement} */ (el('input'));
  autoInput.type = 'checkbox';
  autoLabel.append(autoInput, el('span', '', es.cards.autoMark));
  const autoHint = el('p', 'field__hint', es.cards.autoMarkHint);
  const emptyNote = el('p', 'note', es.cards.empty);

  // ¡BINGO! (solo con la ronda en marcha). Siempre se elige el cartón: también sirve de confirmación,
  // porque un toque sin querer pararía la partida de todos.
  const bingoZone = el('div', 'bingo-zone');
  const bingoBtn = button(es.bingo.button, 'btn--bingo btn--block');
  bingoBtn.id = 'bingo-btn';
  const bingoNote = el('p', 'note bingo-zone__note');
  const chooser = el('div', 'bingo-chooser');
  chooser.setAttribute('role', 'group');
  chooser.setAttribute('aria-label', es.bingo.chooseTitle);
  const chooserCards = el('div', 'row');
  const chooserCancel = button(es.bingo.cancel, 'btn--ghost');
  chooser.append(el('p', 'bingo-chooser__title', es.bingo.chooseTitle), el('p', 'field__hint', es.bingo.chooseHint), chooserCards, chooserCancel);
  chooser.hidden = true;
  bingoZone.append(bingoBtn, chooser, bingoNote);
  bingoBtn.addEventListener('click', () => {
    chooser.hidden = !chooser.hidden;
    if (!chooser.hidden) /** @type {HTMLElement | null} */ (chooserCards.firstElementChild)?.focus();
  });
  chooserCancel.addEventListener('click', () => (chooser.hidden = true));
  // Comodines (Fase 10): los de premio del jugador y los de la bola comodín de cada cartón.
  const wildZone = el('div', 'wild-zone');
  const wildBtn = button('', 'btn--wild');
  const wildPicking = el('p', 'note wild-zone__picking', es.wild.picking);
  const wildCancel = button(es.wild.cancel, 'btn--small btn--ghost');
  const wildPickRow = el('div', 'row wild-zone__pick');
  wildPickRow.append(wildPicking, wildCancel);
  const wildNote = el('p', 'note wild-zone__note');
  wildZone.append(wildBtn, wildPickRow, wildNote);
  wildBtn.addEventListener('click', () => {
    pickingWild = true;
    render();
  });
  wildCancel.addEventListener('click', () => {
    pickingWild = false;
    render();
  });
  const carousel = el('div', 'carousel');
  carousel.setAttribute('role', 'list');
  const error = el('p', 'form__error');
  error.setAttribute('role', 'alert');

  // Pedir al azar / abrir editor
  const addZone = el('div', 'cards-panel__add');
  const randomRow = el('div', 'row row--center');
  const randomLabel = /** @type {HTMLLabelElement} */ (el('label', 'inline-field'));
  const randomSelect = /** @type {HTMLSelectElement} */ (el('select', 'input input--small'));
  randomLabel.append(el('span', '', es.cards.randomLabel), randomSelect);
  const randomBtn = button(es.cards.randomGo, 'btn--primary');
  randomRow.append(randomLabel, randomBtn);
  const atLimit = el('p', 'note');
  const buildBtn = button(es.cards.build, 'btn--ghost');
  addZone.append(randomRow, atLimit, buildBtn);

  // Editor
  const editor = el('div', 'editor');
  const edTitle = el('h4', 'editor__title', es.cards.editorTitle);
  const edHint = el('p', 'field__hint', es.cards.editorHint);
  const edCard = el('div', 'editor__card');
  const picker = el('div', 'picker');
  const pickerTitle = el('p', 'picker__title');
  const pickerNums = el('div', 'picker__numbers');
  const clearCellBtn = button(es.cards.clearCell, 'btn--small btn--ghost');
  picker.append(pickerTitle, pickerNums, clearCellBtn);
  const edError = el('p', 'form__error');
  edError.setAttribute('role', 'alert');
  const edActions = el('div', 'row');
  const saveBtn = button('', 'btn--primary');
  const clearAllBtn = button(es.cards.clearAll, 'btn--ghost');
  const cancelBtn = button(es.cards.cancel, 'btn--ghost');
  edActions.append(saveBtn, clearAllBtn, cancelBtn);
  editor.append(edTitle, edHint, edCard, picker, edError, edActions);

  // Ficha con la que se marcan los números (solo estética; se guarda en este dispositivo).
  const fichaPicker = el('fieldset', 'ficha-picker');
  fichaPicker.append(el('legend', 'ficha-picker__label', es.cards.fichaLabel));
  const fichaGroup = `ficha-${Math.random().toString(36).slice(2, 8)}`; // panel del jugador y del anfitrión en la misma página
  for (const [value, icon] of FICHAS) {
    const opt = el('label', 'ficha-picker__opt');
    const input = /** @type {HTMLInputElement} */ (el('input'));
    input.type = 'radio';
    input.name = fichaGroup;
    input.value = value;
    input.checked = root.dataset.ficha === value;
    input.addEventListener('change', () => {
      root.dataset.ficha = value;
      saveFicha(value);
    });
    const face = el('span');
    if (icon) {
      const img = /** @type {HTMLImageElement} */ (el('img'));
      img.src = icon;
      img.alt = '';
      face.append(img);
    } else {
      face.append(el('i', 'ficha-dot'));
    }
    face.append(/** @type {Record<string, string>} */ (es.cards.fichas)[value]);
    opt.append(input, face);
    fichaPicker.append(opt);
  }

  root.append(head, bingoZone, wildZone, fichaPicker, autoLabel, autoHint, lockedNote, emptyNote, carousel, error, addZone, editor);
  container.replaceChildren(root);

  // ── Pintado ──
  function render() {
    const locked = isLocked();
    const playing = isPlaying();
    const n = data.cards.length;
    const room = Math.max(0, data.maxCards - n);
    count.textContent = es.cards.count(n, data.maxCards);
    lockedNote.hidden = !locked;
    lockedNote.textContent = data.status === 'round_over' ? es.cards.lockedOver : n > 0 ? es.cards.locked : es.cards.lockedNoCards;
    emptyNote.hidden = n > 0 || locked;
    autoInput.checked = data.autoMark;
    renderBingo(playing, n);
    const tokens = data.cards.reduce((sum, c) => sum + (c.wildTokens ?? 0), 0);
    const wildCount = data.wildcards.available + tokens;
    if (!playing || wildCount === 0) pickingWild = false;
    wildBtn.hidden = !playing || wildCount === 0 || pickingWild;
    wildBtn.textContent = es.wild.use(wildCount);
    wildPickRow.hidden = !pickingWild;
    // Avisos de comodines de premio: los que ya tiene y los ganados para la próxima ronda.
    const notes = [];
    if (data.wildcards.available && !playing) notes.push(es.wild.mine(data.wildcards.available));
    if (data.wildcards.next) notes.push(es.wild.next(data.wildcards.next));
    wildNote.textContent = notes.join(' ');
    wildNote.hidden = notes.length === 0;
    root.classList.toggle('is-picking-wild', pickingWild);
    fichaPicker.hidden = n === 0;
    // El interruptor solo aparece si el anfitrión permite el marcado automático.
    autoLabel.hidden = !data.allowAutoMark;
    autoHint.hidden = !data.allowAutoMark;

    // Conservar la posición del carrusel al volver a pintar (cada marca repinta).
    const scroll = carousel.scrollLeft;
    const pattern = data.pattern ? resolvePattern(data.pattern) : null;
    const target = pattern ? targetCells(pattern) : null;
    carousel.replaceChildren(
      ...data.cards.map((card, i) => {
        const item = el('figure', 'carousel__item');
        item.setAttribute('role', 'listitem');
        item.dataset.cardId = card.id;
        item.append(
          renderCard(card.grid, {
            label: es.cards.cardLabel(i + 1),
            highlight: target,
            wild: card.wild ?? [],
            ...(playing && pickingWild
              ? {
                  marks: card.marks ?? [],
                  onCellClick: (row, col) => {
                    error.textContent = '';
                    pickingWild = false;
                    send({ t: C2S.WILDCARD_USE, cardId: card.id, row, col });
                    render();
                  },
                }
              : playing
                ? {
                    marks: card.marks ?? [],
                    onMark: (row, col, on) => {
                      error.textContent = '';
                      send({ t: C2S.MARK, cardId: card.id, row, col, on });
                    },
                  }
                : data.status === 'round_over'
                  ? { marks: card.marks ?? [] } // la ronda terminó: las marcas se ven, pero ya no se tocan
                  : {}),
          })
        );
        const cap = el('figcaption', 'carousel__caption');
        cap.append(el('span', '', es.cards.cardLabel(i + 1)));
        if (playing && card.wildTokens) cap.append(el('span', 'carousel__wild', es.wild.cardTokens(card.wildTokens)));
        if (!locked) {
          const regen = button(es.cards.regenerate, 'btn--small');
          regen.setAttribute('aria-label', es.cards.regenerateLabel(i + 1));
          regen.addEventListener('click', () => act({ t: C2S.CARDS_REGENERATE, cardId: card.id }));
          const del = button(es.cards.remove, 'btn--small btn--ghost');
          del.setAttribute('aria-label', es.cards.removeLabel(i + 1));
          del.addEventListener('click', () => act({ t: C2S.CARDS_REMOVE, cardId: card.id }));
          cap.append(regen, del);
        }
        item.append(cap);
        return item;
      })
    );
    carousel.scrollLeft = scroll;

    addZone.hidden = locked || ed.open;
    randomRow.hidden = room === 0;
    atLimit.hidden = room > 0;
    atLimit.textContent = es.cards.atLimit(data.maxCards);
    buildBtn.hidden = room === 0;
    const prev = Number(randomSelect.value) || 1;
    randomSelect.replaceChildren(
      ...Array.from({ length: room }, (_, i) => {
        const o = /** @type {HTMLOptionElement} */ (el('option', '', String(i + 1)));
        o.value = String(i + 1);
        return o;
      })
    );
    randomSelect.value = String(Math.min(prev, room) || 1);

    // Si se llegó al límite o se bloqueó con el editor abierto, se cierra.
    if (ed.open && (locked || room === 0)) closeEditor();
    editor.hidden = !ed.open;
    if (ed.open) renderEditor();
  }

  /** @param {boolean} playing @param {number} n */
  function renderBingo(playing, n) {
    bingoZone.hidden = !playing || n === 0;
    const open = data.bingo === 'open';
    bingoBtn.disabled = !open;
    if (!open) chooser.hidden = true;
    bingoNote.hidden = open;
    bingoNote.textContent =
      data.bingo === 'pending' ? es.bingo.sent : data.bingo === 'won' ? es.bingo.alreadyWon : data.bingo === 'disqualified' ? es.bingo.disqualified : '';
    chooserCards.replaceChildren(
      ...data.cards.map((card, i) => {
        const b = button(es.cards.cardLabel(i + 1), 'btn--primary');
        b.addEventListener('click', () => {
          chooser.hidden = true;
          error.textContent = '';
          send({ t: C2S.BINGO_CLAIM, cardId: card.id });
        });
        return b;
      })
    );
  }

  function renderEditor() {
    edCard.replaceChildren(
      renderCard(ed.grid, {
        label: es.cards.editorTitle,
        selected: ed.selected,
        errorCell: ed.errorCell,
        onCellClick: (row, col) => {
          ed.selected = { row, col };
          ed.errorCell = null;
          renderEditor();
        },
      })
    );

    const sel = ed.selected;
    clearCellBtn.hidden = !sel;
    if (!sel) {
      pickerTitle.textContent = es.cards.pickerHint;
      pickerNums.replaceChildren();
    } else {
      const [min, max] = COLUMN_RANGES[sel.col];
      pickerTitle.textContent = es.cards.pickerTitle(LETTERS[sel.col], min, max);
      const usedInCol = new Set(ed.grid.map((row, r) => (r === sel.row ? null : row[sel.col])));
      const current = ed.grid[sel.row][sel.col];
      pickerNums.replaceChildren(
        ...Array.from({ length: max - min + 1 }, (_, i) => {
          const n = min + i;
          const b = button(String(n), 'btn--num');
          b.disabled = usedInCol.has(n);
          if (n === current) b.classList.add('is-selected');
          b.setAttribute('aria-pressed', String(n === current));
          b.addEventListener('click', () => setCell(sel, n));
          return b;
        })
      );
    }

    const full = !hasEmptyCells(ed.grid);
    saveBtn.textContent = ed.pending ? es.cards.saving : full ? es.cards.saveFull : es.cards.saveMixed;
    saveBtn.disabled = ed.pending;
  }

  /** @param {Cell} cell @param {number | null} value */
  function setCell(cell, value) {
    ed.grid[cell.row][cell.col] = value;
    ed.errorCell = null;
    edError.textContent = '';
    // Avanzar a la siguiente casilla vacía (por filas) para rellenar rápido.
    ed.selected = value === null ? cell : nextEmpty(cell) ?? cell;
    renderEditor();
  }

  /** @param {Cell} from */
  function nextEmpty(from) {
    for (let k = from.row * 5 + from.col + 1; k < 25; k++) {
      const r = Math.floor(k / 5);
      const c = k % 5;
      if (!isCenter(r, c) && ed.grid[r][c] === null) return { row: r, col: c };
    }
    return null;
  }

  function openEditor() {
    ed.open = true;
    ed.grid = emptyPartial();
    ed.selected = { row: 0, col: 0 };
    ed.errorCell = null;
    ed.pending = false;
    edError.textContent = '';
    error.textContent = '';
    render();
    editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function closeEditor() {
    ed.open = false;
    ed.pending = false;
    ed.selected = null;
  }

  /** Acción sobre la lista (pedir, cambiar, quitar). @param {object} msg */
  function act(msg) {
    error.textContent = '';
    pendingAction = true;
    send(msg);
  }

  /** Sacude la casilla que el servidor no dejó marcar. @param {string} cardId @param {Cell} cell */
  function flashCell(cardId, cell) {
    const item = carousel.querySelector(`[data-card-id="${CSS.escape(cardId)}"]`);
    const c = item?.querySelector(`[data-row="${cell.row}"][data-col="${cell.col}"]`);
    if (!c) return;
    c.classList.remove('is-denied');
    void (/** @type {HTMLElement} */ (c).offsetWidth); // reiniciar la animación
    c.classList.add('is-denied');
  }

  // ── Eventos ──
  autoInput.addEventListener('change', () => send({ t: C2S.PREFS, autoMark: autoInput.checked }));
  randomBtn.addEventListener('click', () => act({ t: C2S.CARDS_RANDOM, count: Number(randomSelect.value) || 1 }));
  buildBtn.addEventListener('click', openEditor);
  cancelBtn.addEventListener('click', () => {
    closeEditor();
    render();
  });
  clearAllBtn.addEventListener('click', () => {
    ed.grid = emptyPartial();
    ed.selected = { row: 0, col: 0 };
    ed.errorCell = null;
    edError.textContent = '';
    renderEditor();
  });
  clearCellBtn.addEventListener('click', () => ed.selected && setCell(ed.selected, null));

  saveBtn.addEventListener('click', () => {
    const full = !hasEmptyCells(ed.grid);
    // Comprobación previa en el cliente: mismo código que el servidor.
    const check = checkGrid(ed.grid, { partial: !full });
    if (!check.ok) return showEditorError(check.code, check.cell);
    ed.pending = true;
    renderEditor();
    send(full ? { t: C2S.CARDS_MANUAL, grid: ed.grid } : { t: C2S.CARDS_MIXED, fixed: ed.grid });
  });

  /** @param {string} code @param {Cell} [cell] */
  function showEditorError(code, cell) {
    ed.pending = false;
    ed.errorCell = cell ?? null;
    if (cell) ed.selected = cell;
    edError.textContent = /** @type {Record<string, string>} */ (es.errors)[code] ?? es.errors.generic;
    renderEditor();
  }

  render();

  return {
    /**
     * @param {{ cards?: PublicCard[], maxCards?: number, status?: string, autoMark?: boolean, allowAutoMark?: boolean, bingo?: 'open' | 'pending' | 'won' | 'disqualified', pattern?: { id: string, cells?: number[] }, wildcards?: { available: number, next: number } }} next
     */
    update(next) {
      const cardsChanged = next.cards !== undefined;
      Object.assign(data, Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)));
      if (cardsChanged) {
        if (ed.pending) closeEditor(); // el servidor aceptó el cartón del editor
        if (pendingAction) error.textContent = '';
        pendingAction = false;
      }
      render();
    },

    /** @param {string} code @param {Cell} [cell] @param {string} [cardId] */
    showError(code, cell, cardId) {
      pendingAction = false;
      if (cardId && cell) flashCell(cardId, cell);
      if (ed.open && ed.pending) return showEditorError(code, cell);
      error.textContent = /** @type {Record<string, string>} */ (es.errors)[code] ?? es.errors.generic;
    },
  };
}
