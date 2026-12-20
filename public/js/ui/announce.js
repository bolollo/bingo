// @ts-check
// Avisos grandes para todos: "¡María cantó BINGO!", "Bingo falso", "¡Tenemos ganador!".
// Un aviso nuevo sustituye al anterior. Los de ganador se quedan hasta que se cierran.
import { es } from '../i18n/es.js';
import { launchConfetti } from './confetti.js';

/** @typedef {{ title: string, lines?: string[], tone?: 'info' | 'ok' | 'bad' | 'win', sticky?: boolean, confetti?: boolean }} Notice */

const AUTO_HIDE_MS = 7000;

export function createAnnouncer() {
  const box = document.createElement('div');
  box.className = 'announce';
  box.hidden = true;
  box.setAttribute('role', 'status');
  box.setAttribute('aria-live', 'assertive');
  const card = document.createElement('div');
  card.className = 'announce__card';
  const title = document.createElement('p');
  title.className = 'announce__title';
  const body = document.createElement('div');
  body.className = 'announce__body';
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.className = 'btn btn--primary';
  ok.textContent = es.bingo.ok;
  card.append(title, body, ok);
  box.append(card);
  document.body.append(box);

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const hide = () => {
    clearTimeout(timer);
    box.hidden = true;
  };
  ok.addEventListener('click', hide);

  return {
    /** @param {Notice} n */
    show(n) {
      clearTimeout(timer);
      card.dataset.tone = n.tone ?? 'info';
      title.textContent = n.title;
      body.replaceChildren(
        ...(n.lines ?? []).filter(Boolean).map((text) => {
          const p = document.createElement('p');
          p.textContent = text; // pueden llevar nombres o premios escritos por usuarios
          return p;
        })
      );
      box.hidden = false;
      if (n.confetti) launchConfetti();
      if (n.sticky) ok.focus({ preventScroll: true });
      else timer = setTimeout(hide, AUTO_HIDE_MS);
    },
    hide,
  };
}
