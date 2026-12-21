// @ts-check
// Bombo: jaula SVG con bolas-adorno que gira y suelta la bola cantada.
// Todos los clientes reproducen la misma secuencia al recibir "ball.drawn": giro (spinMs) → bola grande (displayMs) → reposo.
import { es } from '../i18n/es.js';
import { WILD_BALL, letterFor } from '../shared/constants.js';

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

/** Texto accesible de una bola (también la comodín). @param {number} ball */
export const ballText = (ball) => (ball === WILD_BALL ? es.wild.ballLabel : es.game.ballLabel(letterFor(ball), ball));

/**
 * Bola-adorno con letra y número. La bola comodín (0) es dorada, con una estrella.
 * @param {number} ball
 * @param {'big' | 'small'} [size]
 */
export function renderBall(ball, size = 'big') {
  const el = document.createElement('div');
  el.className = `ball ball--${size}`;
  if (ball === WILD_BALL) {
    el.classList.add('ball--wild');
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', es.wild.ballLabel);
    const star = document.createElement('span');
    star.className = 'ball__number';
    star.textContent = '★';
    const word = document.createElement('span');
    word.className = 'ball__letter';
    word.textContent = es.wild.ballWord;
    el.append(star, word);
    return el;
  }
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

/** Escenario del bombo (jaula + hueco para la bola). @returns {{ stage: HTMLElement, slot: HTMLElement }} */
function buildStage() {
  const stage = document.createElement('div');
  stage.className = 'drum';
  stage.dataset.state = 'idle';
  const cageWrap = document.createElement('div');
  cageWrap.className = 'drum__cage-wrap';
  cageWrap.append(buildCage());
  const slot = document.createElement('div');
  slot.className = 'drum__slot';
  stage.append(cageWrap, slot);
  return { stage, slot };
}

/**
 * Tarjeta flotante en el centro de la pantalla: muestra el giro y la bola aunque se esté mirando el cartón.
 * No bloquea el resto de la página; se cierra sola o al tocarla.
 */
function buildPopup() {
  const overlay = document.createElement('div');
  overlay.className = 'drum-popup';
  overlay.hidden = true;
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'drum-popup__card';
  const view = buildStage();
  const hint = document.createElement('span');
  hint.className = 'drum-popup__hint';
  hint.textContent = es.game.ballPopupClose;
  card.append(view.stage, hint);
  overlay.append(card);
  document.body.append(overlay);
  return { overlay, card, ...view };
}

/**
 * @param {HTMLElement} container
 * @param {{ onReveal?: (ball: number) => void, popup?: () => boolean }} [hooks]
 *   popup: si devuelve true al empezar una bola, la secuencia se ve en la tarjeta flotante en vez de en el bombo de la página.
 */
export function createDrum(container, { onReveal, popup } = {}) {
  const inline = buildStage();
  // Anuncio para lectores de pantalla cuando se revela la bola.
  const live = document.createElement('p');
  live.className = 'visually-hidden';
  live.setAttribute('aria-live', 'assertive');
  inline.stage.append(live);
  container.replaceChildren(inline.stage);

  /** @type {ReturnType<typeof buildPopup> | null} */
  let pop = null;
  /** Escenario activo de la bola en curso. */
  let view = inline;

  /** Elige dónde se ve esta bola (la tarjeta se crea la primera vez que hace falta). */
  function pickView() {
    if (!popup?.()) return (view = inline);
    if (!pop) {
      pop = buildPopup();
      pop.card.addEventListener('click', hide);
      document.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape' && pop && !pop.overlay.hidden) hide();
      });
    }
    return (view = pop);
  }

  /** @param {string} state */
  function setState(state) {
    view.stage.dataset.state = state;
    if (pop && view === pop) pop.overlay.hidden = state === 'idle';
  }

  /** @type {ReturnType<typeof setTimeout>[]} */
  let timers = [];
  const clear = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };

  /** @param {number} ball @param {number} displayMs @param {boolean} announce */
  function reveal(ball, displayMs, announce) {
    view.slot.replaceChildren(renderBall(ball));
    setState('reveal');
    if (announce) {
      live.textContent = ballText(ball);
      onReveal?.(ball);
    }
    timers.push(setTimeout(hide, displayMs));
  }

  function hide() {
    clear();
    for (const v of pop ? [inline, pop] : [inline]) {
      v.stage.dataset.state = 'idle';
      v.slot.replaceChildren();
    }
    if (pop) pop.overlay.hidden = true;
  }

  return {
    /**
     * Secuencia completa al cantar una bola.
     * @param {number} ball @param {number} spinMs @param {number} displayMs
     */
    spin(ball, spinMs, displayMs) {
      hide();
      pickView();
      if (reducedMotion()) return reveal(ball, displayMs, true);
      setState('spinning');
      timers.push(setTimeout(() => reveal(ball, displayMs, true), spinMs));
    },

    /**
     * Al entrar o reconectar a mitad de la secuencia: retomarla donde va (sin repetir el anuncio de voz).
     * @param {number} ball @param {number} agoMs @param {number} spinMs @param {number} displayMs
     */
    resume(ball, agoMs, spinMs, displayMs) {
      hide();
      if (agoMs >= spinMs + displayMs) return;
      pickView();
      if (agoMs < spinMs && !reducedMotion()) {
        setState('spinning');
        timers.push(setTimeout(() => reveal(ball, displayMs, true), spinMs - agoMs));
      } else {
        reveal(ball, spinMs + displayMs - agoMs, false);
      }
    },

    hide,
  };
}
