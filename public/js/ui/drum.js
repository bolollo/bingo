// @ts-check
// Bombo: jaula SVG con bolas-adorno que gira y suelta la bola cantada.
// Todos los clientes reproducen la misma secuencia al recibir "ball.drawn": giro (spinMs) → bola grande (displayMs) → reposo.
import { es } from '../i18n/es.js';
import { letterFor } from '../shared/constants.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Colores de las bolitas de adorno dentro de la jaula (variables del tema). */
const ORNAMENTS = ['var(--color-red)', 'var(--color-gold)', 'var(--color-green)', 'var(--color-cream)'];

/** @param {string} tag @param {Record<string, string | number>} attrs */
function svg(tag, attrs) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

/** Jaula: aro, radios y bolitas dentro. */
function buildCage() {
  const root = svg('svg', { viewBox: '0 0 200 200', class: 'drum__svg', 'aria-hidden': 'true' });
  const stand = svg('path', { d: 'M60 190 L100 150 L140 190', class: 'drum__stand' });
  const cage = svg('g', { class: 'drum__cage' });
  cage.append(svg('circle', { cx: 100, cy: 100, r: 78, class: 'drum__ring' }));
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 6;
    cage.append(
      svg('line', {
        x1: 100 + 78 * Math.cos(a), y1: 100 + 78 * Math.sin(a),
        x2: 100 - 78 * Math.cos(a), y2: 100 - 78 * Math.sin(a),
        class: 'drum__spoke',
      })
    );
  }
  const balls = svg('g', { class: 'drum__balls' });
  // Posiciones fijas (no aleatorias) para que la jaula se vea igual en todos los dispositivos.
  const spots = [[70, 120], [95, 135], [122, 122], [82, 98], [110, 104], [135, 95], [60, 92], [100, 78], [128, 70], [76, 68]];
  spots.forEach(([x, y], i) => {
    balls.append(svg('circle', { cx: x, cy: y, r: 11, fill: ORNAMENTS[i % ORNAMENTS.length], class: 'drum__ornament' }));
  });
  cage.append(balls);
  const hub = svg('circle', { cx: 100, cy: 100, r: 7, class: 'drum__hub' });
  root.append(stand, cage, hub);
  return root;
}

/**
 * Bola-adorno con letra y número.
 * @param {number} ball
 * @param {'big' | 'small'} [size]
 */
export function renderBall(ball, size = 'big') {
  const el = document.createElement('div');
  el.className = `ball ball--${size}`;
  el.dataset.letter = letterFor(ball);
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', es.game.ballLabel(letterFor(ball), ball));
  const letter = document.createElement('span');
  letter.className = 'ball__letter';
  letter.textContent = letterFor(ball);
  const num = document.createElement('span');
  num.className = 'ball__number';
  num.textContent = String(ball);
  el.append(letter, num);
  return el;
}

/**
 * @param {HTMLElement} container
 * @param {{ onReveal?: (ball: number) => void }} [hooks]
 */
export function createDrum(container, { onReveal } = {}) {
  const stage = document.createElement('div');
  stage.className = 'drum';
  stage.dataset.state = 'idle';
  const cageWrap = document.createElement('div');
  cageWrap.className = 'drum__cage-wrap';
  cageWrap.append(buildCage());
  const slot = document.createElement('div');
  slot.className = 'drum__slot';
  // Anuncio para lectores de pantalla cuando se revela la bola.
  const live = document.createElement('p');
  live.className = 'visually-hidden';
  live.setAttribute('aria-live', 'assertive');
  stage.append(cageWrap, slot, live);
  container.replaceChildren(stage);

  /** @type {ReturnType<typeof setTimeout>[]} */
  let timers = [];
  const clear = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };

  /** @param {number} ball @param {number} displayMs @param {boolean} announce */
  function reveal(ball, displayMs, announce) {
    slot.replaceChildren(renderBall(ball));
    stage.dataset.state = 'reveal';
    if (announce) {
      live.textContent = es.game.ballLabel(letterFor(ball), ball);
      onReveal?.(ball);
    }
    timers.push(setTimeout(hide, displayMs));
  }

  function hide() {
    clear();
    stage.dataset.state = 'idle';
    slot.replaceChildren();
  }

  return {
    /**
     * Secuencia completa al cantar una bola.
     * @param {number} ball @param {number} spinMs @param {number} displayMs
     */
    spin(ball, spinMs, displayMs) {
      clear();
      slot.replaceChildren();
      if (reducedMotion()) return reveal(ball, displayMs, true);
      stage.dataset.state = 'spinning';
      timers.push(setTimeout(() => reveal(ball, displayMs, true), spinMs));
    },

    /**
     * Al entrar o reconectar a mitad de la secuencia: retomarla donde va (sin repetir el anuncio de voz).
     * @param {number} ball @param {number} agoMs @param {number} spinMs @param {number} displayMs
     */
    resume(ball, agoMs, spinMs, displayMs) {
      clear();
      if (agoMs < spinMs && !reducedMotion()) {
        stage.dataset.state = 'spinning';
        timers.push(setTimeout(() => reveal(ball, displayMs, true), spinMs - agoMs));
      } else if (agoMs < spinMs + displayMs) {
        reveal(ball, spinMs + displayMs - agoMs, false);
      } else {
        hide();
      }
    },

    hide,
  };
}
