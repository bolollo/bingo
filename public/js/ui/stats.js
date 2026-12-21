// @ts-check
// Estadísticas de la sesión (Fase 10): las calcula el servidor (src/stats.js); aquí solo se pintan.
import { es } from '../i18n/es.js';
import { ballText } from './drum.js';

/**
 * @typedef {{ name: string, isHost: boolean, n: number }} Ranked
 * @typedef {{ rounds: number, balls: number, wildUsed: number, topWinners: Ranked[], topFalses: Ranked[],
 *   fastest: { name: string, isHost: boolean, balls: number, round: number } | null,
 *   hot: { balls: number[], times: number } | null }} StatsView
 */

/** @param {string} tag @param {string} [className] @param {string} [text] */
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

const who = (/** @type {{ name: string, isHost: boolean }} */ p) => (p.isHost ? `👑 ${p.name}` : p.name);

/**
 * @param {HTMLElement} container
 * @param {StatsView | undefined} stats
 */
export function renderStats(container, stats) {
  const title = el('h3', 'stats__title', es.stats.title);
  if (!stats || stats.rounds === 0) {
    container.replaceChildren(title, el('p', 'field__hint', es.stats.empty));
    return;
  }
  const parts = [title, el('p', 'stats__summary', es.stats.summary(stats.rounds, stats.balls))];
  if (stats.wildUsed) parts.push(el('p', 'stats__line', es.stats.wildUsed(stats.wildUsed)));
  if (stats.fastest) parts.push(el('p', 'stats__line', es.stats.fastest(who(stats.fastest), stats.fastest.balls, stats.fastest.round)));
  if (stats.hot) parts.push(el('p', 'stats__line', es.stats.hot(stats.hot.balls.map(ballText).join(', '), stats.hot.times)));
  for (const [label, list] of /** @type {[string, Ranked[]][]} */ ([[es.stats.topWinners, stats.topWinners], [es.stats.topFalses, stats.topFalses]])) {
    if (!list.length) continue;
    parts.push(el('h4', 'stats__subtitle', label));
    const ol = el('ol', 'stats__list');
    for (const p of list) {
      const li = el('li', 'stats__item');
      li.append(el('span', 'stats__name', who(p)), el('span', 'stats__count', es.stats.times(p.n)));
      ol.append(li);
    }
    parts.push(ol);
  }
  container.replaceChildren(...parts);
}
