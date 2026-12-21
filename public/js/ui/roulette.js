// @ts-check
// Ruleta del premio sorpresa (Fase 10). Solo es espectáculo: el premio ya lo decidió el servidor y llega en
// "stage.won"; la ruleta gira y se para siempre en él. Las demás casillas son premios del catálogo al azar.
import { es } from '../i18n/es.js';
import { PRIZES } from '../shared/prizes.js';
import { prizeText } from './pattern-view.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SLICES = 8;
const SPIN_MS = 4200;
const HOLD_MS = 1300;
const COLORS = ['var(--color-red)', 'var(--color-green)', 'var(--color-gold)', 'var(--color-night)'];
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** @param {string} tag @param {Record<string, string | number>} attrs */
function svg(tag, attrs) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

/** Punto del borde a `deg` grados desde arriba, en el sentido de las agujas del reloj. @param {number} deg @param {number} r */
const at = (deg, r) => {
  const rad = ((deg - 90) * Math.PI) / 180;
  return [100 + r * Math.cos(rad), 100 + r * Math.sin(rad)];
};

/**
 * Casillas: el premio real en una posición al azar y el resto, otros premios del catálogo.
 * @param {import('./pattern-view.js').Prize} prize
 * @returns {{ slices: { emoji: string, text: string }[], win: number }}
 */
export function buildSlices(prize) {
  const realId = prize?.kind === 'catalog' ? prize.id : null;
  const others = PRIZES.filter((p) => p.id !== realId).sort(() => Math.random() - 0.5).slice(0, SLICES - 1);
  const slices = others.map((p) => ({ emoji: p.emoji, text: prizeText({ kind: 'catalog', id: p.id }) }));
  const real = realId ? PRIZES.find((p) => p.id === realId) : null;
  const win = Math.floor(Math.random() * SLICES);
  slices.splice(win, 0, { emoji: real?.emoji ?? '🎁', text: prizeText(prize) });
  return { slices, win };
}

/**
 * Muestra la ruleta a pantalla completa y llama a `onDone` al terminar (o al tocarla para saltarla).
 * @param {import('./pattern-view.js').Prize} prize premio real (ya revelado por el servidor)
 * @param {{ onDone: () => void, sound?: { spin: (ms: number) => void } }} opts
 */
export function showRoulette(prize, { onDone, sound }) {
  const { slices, win } = buildSlices(prize);
  const step = 360 / SLICES;

  const overlay = document.createElement('div');
  overlay.className = 'roulette';
  const card = document.createElement('div');
  card.className = 'roulette__card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', es.roulette.label);
  const title = document.createElement('p');
  title.className = 'roulette__title';
  title.textContent = es.roulette.title;

  const root = svg('svg', { viewBox: '0 0 200 200', class: 'roulette__svg', 'aria-hidden': 'true' });
  const wheel = svg('g', {});
  slices.forEach((s, i) => {
    const [x1, y1] = at(i * step, 92);
    const [x2, y2] = at((i + 1) * step, 92);
    wheel.append(svg('path', { d: `M100 100 L${x1} ${y1} A92 92 0 0 1 ${x2} ${y2} Z`, fill: COLORS[i % COLORS.length], class: 'roulette__slice' }));
    const [tx, ty] = at((i + 0.5) * step, 64);
    const label = svg('text', { x: tx, y: ty, class: 'roulette__emoji', 'text-anchor': 'middle', 'dominant-baseline': 'central' });
    label.textContent = s.emoji;
    wheel.append(label);
  });
  wheel.append(svg('circle', { cx: 100, cy: 100, r: 92, class: 'roulette__rim' }));
  root.append(wheel, svg('circle', { cx: 100, cy: 100, r: 10, class: 'roulette__hub' }), svg('path', { d: 'M100 22 L90 2 L110 2 Z', class: 'roulette__pointer' }));

  const text = document.createElement('p');
  text.className = 'roulette__text';
  text.setAttribute('aria-live', 'polite');
  card.append(title, root, text);
  overlay.append(card);
  document.body.append(overlay);

  // Giro final: varias vueltas y la casilla ganadora bajo la flecha (arriba).
  const target = 360 * 5 - (win + 0.5) * step;
  const start = performance.now();
  let raf = 0;
  let finished = false;
  /** @param {number} rot */
  const setRotation = (rot) => {
    wheel.setAttribute('transform', `rotate(${rot} 100 100)`);
    const under = Math.floor((((360 - (rot % 360)) % 360) / step)) % SLICES;
    text.textContent = slices[under].text;
  };

  function finish() {
    if (finished) return;
    finished = true;
    cancelAnimationFrame(raf);
    setRotation(target);
    text.textContent = es.roulette.result(slices[win].text);
    text.classList.add('is-win');
    setTimeout(() => {
      overlay.remove();
      onDone();
    }, HOLD_MS);
  }

  if (reducedMotion()) {
    finish();
  } else {
    sound?.spin(SPIN_MS - 300);
    /** @param {number} now */
    const frame = (now) => {
      const p = Math.min(1, (now - start) / SPIN_MS);
      setRotation(target * (1 - Math.pow(1 - p, 3))); // frena poco a poco
      if (p < 1) raf = requestAnimationFrame(frame);
      else finish();
    };
    raf = requestAnimationFrame(frame);
  }
  overlay.addEventListener('click', finish);
}
