// @ts-check
// Tamaño de letra y alto contraste: preferencia de cada dispositivo (localStorage), aplicada a <html>.
import { es } from '../i18n/es.js';

const KEY = 'bingoLlatas.display';
const SIZES = /** @type {const} */ (['normal', 'large', 'xl']);

/** @returns {{ size: 'normal' | 'large' | 'xl', contrast: boolean }} */
function load() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return { size: SIZES.includes(v?.size) ? v.size : 'normal', contrast: v?.contrast === true };
  } catch {
    return { size: 'normal', contrast: false };
  }
}

/** @param {{ size: string, contrast: boolean }} p */
function apply(p) {
  const html = document.documentElement;
  if (p.size === 'normal') delete html.dataset.textSize;
  else html.dataset.textSize = p.size;
  if (p.contrast) html.dataset.contrast = 'high';
  else delete html.dataset.contrast;
}

/** Aplica lo guardado (llamar lo antes posible al cargar la página). */
export function applyDisplayPrefs() {
  apply(load());
}

/**
 * Dibuja los controles en `container`: tres tamaños de letra y el interruptor de alto contraste.
 * @param {HTMLElement} container
 */
export function mountDisplayPrefs(container) {
  const prefs = load();
  const save = () => {
    apply(prefs);
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      // sin almacenamiento: vale para esta visita
    }
  };

  const sizes = document.createElement('fieldset');
  sizes.className = 'display-prefs__group';
  const legend = document.createElement('legend');
  legend.textContent = es.display.size;
  sizes.append(legend);
  SIZES.forEach((size, i) => {
    const label = document.createElement('label');
    label.className = 'display-prefs__opt';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'text-size';
    input.value = size;
    input.checked = prefs.size === size;
    input.setAttribute('aria-label', es.display.sizes[size]);
    input.addEventListener('change', () => {
      prefs.size = size;
      save();
    });
    const span = document.createElement('span');
    span.className = `display-prefs__size-${i + 1}`;
    span.textContent = 'A';
    span.setAttribute('aria-hidden', 'true');
    label.append(input, span);
    sizes.append(label);
  });

  const contrast = document.createElement('label');
  contrast.className = 'switch';
  const box = document.createElement('input');
  box.type = 'checkbox';
  box.checked = prefs.contrast;
  box.addEventListener('change', () => {
    prefs.contrast = box.checked;
    save();
  });
  const text = document.createElement('span');
  text.textContent = es.display.contrast;
  contrast.append(box, text);

  const wrap = document.createElement('div');
  wrap.className = 'display-prefs';
  wrap.append(sizes, contrast);
  container.replaceChildren(wrap);
}
