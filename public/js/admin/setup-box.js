// @ts-check
// Caja "Figura y premio" del anfitrión: selector de figura (con vista previa y editor de figura
// personalizada) y selector de premio (catálogo, propio, sorpresa o ninguno). El servidor valida todo.
import { es } from '../i18n/es.js';
import { C2S } from '../shared/protocol.js';
import { GRID_SIZE, LETTERS } from '../shared/constants.js';
import { CATEGORIES, CUSTOM_ID, FREE_INDEX, PATTERNS, columnOf } from '../shared/patterns.js';
import { PRIZES, PRIZE_CATEGORIES, PRIZE_TEXT_MAX } from '../shared/prizes.js';
import { createPatternPreview } from '../ui/pattern-view.js';

const PRIZE_NONE = '';
const PRIZE_OWN = '__own';

/** @param {string} tag @param {string} [className] @param {string} [text] */
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** @param {string} value @param {string} text */
function option(value, text) {
  const o = /** @type {HTMLOptionElement} */ (el('option', '', text));
  o.value = value;
  return o;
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
export function createSetupBox(container, { send }) {
  /** @type {{ pattern: import('../ui/pattern-view.js').PatternRef, prize: import('../ui/pattern-view.js').Prize }} */
  let server = { pattern: { id: 'any-line' }, prize: null };
  let status = 'lobby';
  /** Casillas del editor de figura personalizada. */
  let custom = new Set();
  /** El anfitrión eligió "personalizada" o "propio" y todavía no lo ha guardado. */
  const draft = { pattern: false, prize: false };

  const box = el('section', 'box setup-box');
  const title = el('h3', 'box__title', es.admin.setupTitle);
  const hint = el('p', 'field__hint', es.admin.setupLocked);

  // ── Figura ──
  const patternField = el('label', 'field');
  const patternSelect = /** @type {HTMLSelectElement} */ (el('select', 'input'));
  patternSelect.id = 'pattern-select';
  for (const cat of CATEGORIES) {
    const group = /** @type {HTMLOptGroupElement} */ (el('optgroup'));
    group.label = /** @type {Record<string, string>} */ (es.patterns.categories)[cat];
    for (const p of PATTERNS.filter((x) => x.category === cat)) {
      group.append(option(p.id, /** @type {Record<string, string>} */ (es.patterns.names)[p.id]));
    }
    if (cat === 'free') group.append(option(CUSTOM_ID, es.patterns.names.custom));
    patternSelect.append(group);
  }
  patternField.append(el('span', 'field__label', es.admin.patternSelectLabel), patternSelect);
  const previewBox = el('div', 'setup-box__preview');
  const preview = createPatternPreview(previewBox);

  // Jugada rápida: solo en figuras de una letra (columna B, I, N, G u O). Marcada por defecto.
  const fastLabel = /** @type {HTMLLabelElement} */ (el('label', 'switch switch--small'));
  const fastInput = /** @type {HTMLInputElement} */ (el('input'));
  fastInput.type = 'checkbox';
  fastInput.id = 'fast-play';
  const fastText = el('span');
  fastLabel.append(fastInput, fastText);

  const editor = el('div', 'pattern-editor');
  editor.id = 'pattern-editor';
  const edGrid = el('div', 'pattern-editor__grid');
  edGrid.setAttribute('role', 'group');
  edGrid.setAttribute('aria-label', es.admin.customEditTitle);
  const edCells = Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, i) => {
    const free = i === FREE_INDEX;
    const b = /** @type {HTMLButtonElement} */ (el('button', 'pattern-editor__cell', free ? '★' : ''));
    b.type = 'button';
    b.setAttribute('aria-label', free ? es.cards.freeCell : es.admin.customCellLabel(Math.floor(i / GRID_SIZE) + 1, (i % GRID_SIZE) + 1));
    if (free) {
      b.disabled = true;
      b.classList.add('pattern-editor__cell--free');
    } else {
      b.addEventListener('click', () => {
        if (custom.has(i)) custom.delete(i);
        else custom.add(i);
        renderEditor();
      });
    }
    return b;
  });
  edGrid.append(...edCells);
  const applyBtn = button(es.admin.customApply, 'btn--primary');
  const clearBtn = button(es.admin.customClear, 'btn--ghost');
  const edActions = el('div', 'row');
  edActions.append(applyBtn, clearBtn);
  editor.append(el('h4', 'pattern-editor__title', es.admin.customEditTitle), el('p', 'field__hint', es.admin.customEditHint), edGrid, edActions);

  // ── Premio ──
  const prizeField = el('label', 'field');
  const prizeSelect = /** @type {HTMLSelectElement} */ (el('select', 'input'));
  prizeSelect.id = 'prize-select';
  prizeSelect.append(option(PRIZE_NONE, es.admin.prizeNone));
  for (const cat of PRIZE_CATEGORIES) {
    const group = /** @type {HTMLOptGroupElement} */ (el('optgroup'));
    group.label = /** @type {Record<string, string>} */ (es.prizes.categories)[cat];
    for (const p of PRIZES.filter((x) => x.category === cat)) {
      group.append(option(p.id, `${p.emoji} ${/** @type {Record<string, string>} */ (es.prizes.items)[p.id]}`));
    }
    prizeSelect.append(group);
  }
  prizeSelect.append(option(PRIZE_OWN, es.admin.prizeCustomOption));
  prizeField.append(el('span', 'field__label', es.admin.prizeSelectLabel), prizeSelect);

  const ownForm = /** @type {HTMLFormElement} */ (el('form', 'prize-own'));
  const ownLabel = el('label', 'field');
  const ownInput = /** @type {HTMLInputElement} */ (el('input', 'input'));
  ownInput.id = 'prize-own';
  ownInput.maxLength = PRIZE_TEXT_MAX;
  ownInput.placeholder = es.admin.prizeCustomPlaceholder;
  ownInput.autocomplete = 'off';
  ownLabel.append(el('span', 'field__label', es.admin.prizeCustomLabel), ownInput);
  const ownSave = button(es.admin.prizeCustomApply, 'btn--primary');
  ownSave.type = 'submit';
  ownForm.append(ownLabel, ownSave);

  const surpriseBtn = button(es.admin.prizeSurprise);
  surpriseBtn.id = 'prize-surprise';
  const error = el('p', 'form__error');
  error.setAttribute('role', 'alert');

  const patternRow = el('div', 'setup-box__pattern');
  patternRow.append(patternField, previewBox);
  box.append(title, hint, patternRow, fastLabel, editor, prizeField, ownForm, surpriseBtn, error);
  container.replaceChildren(box);

  // ── Pintado ──
  const locked = () => status === 'playing' || status === 'paused';

  function renderEditor() {
    edCells.forEach((b, i) => {
      if (i === FREE_INDEX) return;
      b.classList.toggle('is-on', custom.has(i));
      b.setAttribute('aria-pressed', String(custom.has(i)));
      b.disabled = locked();
    });
    applyBtn.disabled = locked() || custom.size === 0;
    clearBtn.disabled = locked() || custom.size === 0;
    if (patternSelect.value === CUSTOM_ID) preview.set({ id: CUSTOM_ID, cells: [...custom] });
  }

  function render() {
    patternSelect.disabled = locked();
    if (!draft.pattern) {
      patternSelect.value = server.pattern.id;
      if (server.pattern.id === CUSTOM_ID) custom = new Set(server.pattern.cells ?? []);
    }
    preview.set(patternSelect.value === CUSTOM_ID ? { id: CUSTOM_ID, cells: [...custom] } : { id: patternSelect.value });
    editor.hidden = patternSelect.value !== CUSTOM_ID || locked();
    renderEditor();

    const col = columnOf(patternSelect.value);
    fastLabel.hidden = col === null;
    if (col !== null) {
      fastText.textContent = es.admin.fastPlayLabel(LETTERS[col]);
      fastInput.checked = server.pattern.id === patternSelect.value ? server.pattern.fast !== false : true;
    }
    fastInput.disabled = locked();

    if (!draft.prize) {
      const p = server.prize;
      prizeSelect.value = !p ? PRIZE_NONE : p.kind === 'catalog' ? p.id : PRIZE_OWN;
      if (p?.kind === 'custom') ownInput.value = p.text;
    }
    ownForm.hidden = prizeSelect.value !== PRIZE_OWN;
  }

  /** @param {object} msg */
  function act(msg) {
    error.textContent = '';
    send(msg);
  }

  patternSelect.addEventListener('change', () => {
    if (patternSelect.value === CUSTOM_ID) {
      draft.pattern = true;
      if (server.pattern.id !== CUSTOM_ID) custom = new Set();
      render();
      return;
    }
    draft.pattern = false;
    act({ t: C2S.PATTERN_SET, id: patternSelect.value });
  });
  fastInput.addEventListener('change', () => {
    act({ t: C2S.PATTERN_SET, id: patternSelect.value, fast: fastInput.checked });
  });
  applyBtn.addEventListener('click', () => {
    draft.pattern = false;
    act({ t: C2S.PATTERN_SET, id: CUSTOM_ID, cells: [...custom].sort((a, b) => a - b) });
  });
  clearBtn.addEventListener('click', () => {
    custom.clear();
    draft.pattern = true;
    renderEditor();
  });

  prizeSelect.addEventListener('change', () => {
    if (prizeSelect.value === PRIZE_OWN) {
      draft.prize = true;
      render();
      ownInput.focus();
      return;
    }
    draft.prize = false;
    act(prizeSelect.value === PRIZE_NONE ? { t: C2S.PRIZE_SET, clear: true } : { t: C2S.PRIZE_SET, id: prizeSelect.value });
  });
  ownForm.addEventListener('submit', (e) => {
    e.preventDefault();
    draft.prize = false;
    act({ t: C2S.PRIZE_SET, text: ownInput.value });
  });
  surpriseBtn.addEventListener('click', () => {
    draft.prize = false;
    act({ t: C2S.PRIZE_SET, surprise: true });
  });

  render();

  return {
    /** @param {typeof server} setup @param {string} roomStatus */
    update(setup, roomStatus) {
      server = setup;
      status = roomStatus;
      if (locked()) draft.pattern = false;
      render();
    },
    /** @param {string} code */
    showError(code) {
      error.textContent = /** @type {Record<string, string>} */ (es.errors)[code] ?? es.errors.generic;
      // El servidor no aceptó: se queda el borrador para corregirlo.
      if (code === 'bad_pattern' && patternSelect.value === CUSTOM_ID) draft.pattern = true;
      if (code === 'prize_text_invalid') draft.prize = true;
      render();
    },
  };
}
