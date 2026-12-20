// @ts-check
// Mini-cuadrícula de la figura de la ronda y caja "Esta ronda" (figura + premio).
import { GRID_SIZE, LETTERS } from '../shared/constants.js';
import { FREE_INDEX, columnOf, previewFrames, resolvePattern } from '../shared/patterns.js';
import { getPrize } from '../shared/prizes.js';
import { es } from '../i18n/es.js';

/** @typedef {{ id: string, cells?: number[], fast?: boolean }} PatternRef */
/** @typedef {{ kind: 'catalog', id: string } | { kind: 'custom', text: string } | { kind: 'hidden' } | null} Prize */
/** @typedef {{ pattern: PatternRef, prize: Prize }} RoundSetup */

const FRAME_MS = 1100;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** @param {PatternRef | null | undefined} ref */
export const patternName = (ref) =>
  /** @type {Record<string, string>} */ (es.patterns.names)[ref?.id ?? ''] ?? es.patterns.names['any-line'];

/** Texto del premio (con emoji si es del catálogo). Se pinta siempre con textContent. @param {Prize} prize */
export function prizeText(prize) {
  if (!prize) return es.round.noPrize;
  if (prize.kind === 'hidden') return es.round.prizeHidden;
  if (prize.kind === 'custom') return prize.text;
  const item = getPrize(prize.id);
  const text = /** @type {Record<string, string>} */ (es.prizes.items)[prize.id];
  return item && text ? `${item.emoji} ${text}` : es.round.noPrize;
}

/**
 * Mini-cuadrícula 5×5. Las figuras con varias opciones ("cualquier línea") van alternando;
 * con movimiento reducido se queda en la primera. Se detiene sola si sale del documento.
 * @param {HTMLElement} container
 */
export function createPatternPreview(container) {
  const grid = document.createElement('div');
  grid.className = 'pattern-mini';
  grid.setAttribute('role', 'img');
  const cells = Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, i) => {
    const c = document.createElement('span');
    c.className = 'pattern-mini__cell';
    if (i === FREE_INDEX) c.classList.add('pattern-mini__cell--free');
    return c;
  });
  grid.append(...cells);
  container.replaceChildren(grid);

  /** @type {number[][]} */
  let frames = [];
  let frame = 0;
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let timer;

  function paint() {
    const on = new Set(frames[frame] ?? []);
    cells.forEach((c, i) => c.classList.toggle('is-on', on.has(i)));
  }

  function stop() {
    clearInterval(timer);
    timer = undefined;
  }

  function tick() {
    if (!grid.isConnected) return stop();
    if (document.hidden) return; // pestaña en segundo plano: no gastar batería
    frame = (frame + 1) % frames.length;
    paint();
  }

  return {
    /** @param {PatternRef | null | undefined} ref */
    set(ref) {
      const pattern = ref ? resolvePattern(ref) : null;
      frames = pattern ? previewFrames(pattern) : [];
      frame = 0;
      grid.setAttribute('aria-label', es.round.previewLabel(patternName(ref)));
      paint();
      stop();
      if (frames.length > 1 && !reducedMotion()) timer = setInterval(tick, FRAME_MS);
    },
    stop,
  };
}

/** @typedef {{ pattern: PatternRef, prize: Prize }} Stage */
/** @typedef {{ stages: Stage[], current: number }} RoundSetup */

/**
 * Caja "Esta ronda": vista previa de la figura en juego, su nombre y su premio; con varias etapas,
 * la lista de etapas (las ya ganadas, la que se juega y las siguientes).
 * @param {HTMLElement} container
 */
export function createRoundInfo(container) {
  const box = document.createElement('section');
  box.className = 'round-info';
  const preview = document.createElement('div');
  preview.className = 'round-info__preview';
  const text = document.createElement('div');
  text.className = 'round-info__text';
  const title = document.createElement('h3');
  title.className = 'round-info__title';
  const pattern = document.createElement('p');
  pattern.className = 'round-info__pattern';
  const fast = document.createElement('p');
  fast.className = 'round-info__fast';
  const prize = document.createElement('p');
  prize.className = 'round-info__prize';
  const stages = document.createElement('ol');
  stages.className = 'round-info__stages';
  text.append(title, pattern, fast, prize);
  box.append(preview, text, stages);
  container.replaceChildren(box);
  const mini = createPatternPreview(preview);

  return {
    /** @param {RoundSetup} setup @param {string} [status] */
    update(setup, status = 'lobby') {
      const n = setup.stages.length;
      const i = Math.min(setup.current, n - 1);
      const stage = setup.stages[i];
      mini.set(stage.pattern);
      title.textContent = n > 1 ? `${es.round.title} · ${es.round.stageLabel(i, n)}` : es.round.title;
      pattern.textContent = `${es.round.patternLabel}: ${patternName(stage.pattern)}`;
      const col = stage.pattern.fast ? columnOf(stage.pattern.id) : null;
      fast.hidden = col === null;
      fast.textContent = col === null ? '' : es.round.fastPlay(LETTERS[col]);
      prize.textContent = `${es.round.prizeLabel}: ${prizeText(stage.prize)}`;
      stages.hidden = n < 2;
      stages.replaceChildren(
        ...(n < 2
          ? []
          : setup.stages.map((st, k) => {
              const li = document.createElement('li');
              const done = k < i || (status === 'round_over' && k <= i);
              const now = k === i && (status === 'playing' || status === 'paused');
              li.className = 'round-info__stage';
              if (done) li.classList.add('is-done');
              if (now) li.classList.add('is-now');
              const state = done ? ` (${es.round.stageDone})` : now ? ` (${es.round.stageNow})` : '';
              const short = st.prize?.kind === 'hidden' ? es.round.prizeHiddenShort : prizeText(st.prize);
              li.textContent = `${es.round.stageLabel(k, n)}: ${patternName(st.pattern)} — ${short}${state}`;
              return li;
            })),
      );
    },
  };
}
