// @ts-check
// Reacciones con emoji (Fase 10): una fila de botones para mandarlas y emojis que suben flotando en todas las
// pantallas con el nombre de quien la mandó. No se guardan; el servidor limita cuántas se reenvían.
import { C2S } from '../shared/protocol.js';
import { REACTIONS } from '../shared/constants.js';
import { es } from '../i18n/es.js';

/** Tiempo mínimo entre dos reacciones propias (el servidor descarta las que lleguen antes). */
const COOLDOWN_MS = 800;
/** Emojis en pantalla a la vez: más allá, los nuevos no se pintan (con 100 personas sería un muro). */
const MAX_ON_SCREEN = 24;
const FLOAT_MS = 3200;

let layer = /** @type {HTMLElement | null} */ (null);

function ensureLayer() {
  if (layer) return layer;
  layer = document.createElement('div');
  layer.className = 'reactions-layer';
  layer.setAttribute('aria-hidden', 'true'); // decorativo: sería ruido para el lector de pantalla
  document.body.append(layer);
  return layer;
}

/**
 * Pinta una reacción que llega del servidor.
 * @param {{ e: number, name: string | null, isHost?: boolean }} msg
 */
export function showReaction({ e, name, isHost }) {
  const emoji = REACTIONS[e];
  if (!emoji) return;
  const box = ensureLayer();
  if (box.childElementCount >= MAX_ON_SCREEN) return;
  const item = document.createElement('div');
  item.className = 'reaction';
  // Posición horizontal al azar (solo decorativo) y una ligera variación de velocidad.
  item.style.setProperty('--x', `${8 + Math.random() * 84}%`);
  item.style.setProperty('--dur', `${FLOAT_MS + Math.random() * 800}ms`);
  const face = document.createElement('span');
  face.className = 'reaction__emoji';
  face.textContent = emoji;
  const who = document.createElement('span');
  who.className = 'reaction__name';
  who.textContent = name ?? (isHost ? es.reactions.host : '');
  item.append(face, who);
  box.append(item);
  item.addEventListener('animationend', () => item.remove());
  // Por si la animación no corre (pestaña en segundo plano), se quita igualmente.
  setTimeout(() => item.remove(), FLOAT_MS + 1500);
}

/**
 * Fila de botones de reacción.
 * @param {HTMLElement} container
 * @param {{ send: (msg: object) => void }} io
 */
export function mountReactionBar(container, { send }) {
  const bar = document.createElement('div');
  bar.className = 'reaction-bar';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', es.reactions.title);
  /** @type {HTMLButtonElement[]} */
  const buttons = REACTIONS.map((emoji, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'reaction-bar__btn';
    b.textContent = emoji;
    b.setAttribute('aria-label', es.reactions.label(emoji));
    b.addEventListener('click', () => {
      send({ t: C2S.REACT, e: i });
      for (const x of buttons) x.disabled = true;
      setTimeout(() => buttons.forEach((x) => (x.disabled = false)), COOLDOWN_MS);
    });
    return b;
  });
  bar.append(...buttons);
  container.replaceChildren(bar);
}
