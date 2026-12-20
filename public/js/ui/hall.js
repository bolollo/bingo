// @ts-check
// Salón de la Fama de la sesión: ganadores de cada ronda (y etapa), con su premio.
import { es } from '../i18n/es.js';
import { isTitle } from '../shared/prizes.js';
import { patternName, prizeText } from './pattern-view.js';

/**
 * @typedef {{ round: number, stage: number, stages: number, pattern: import('./pattern-view.js').PatternRef,
 *   prize: import('./pattern-view.js').Prize, winners: { name: string, isHost: boolean }[] }} HallEntry
 */

/**
 * @param {HTMLElement} container
 * @param {HallEntry[]} hall
 */
export function renderHall(container, hall) {
  const title = document.createElement('h3');
  title.className = 'hall__title';
  title.textContent = es.hall.title;
  if (!hall.length) {
    const p = document.createElement('p');
    p.className = 'field__hint';
    p.textContent = es.hall.empty;
    container.replaceChildren(title, p);
    return;
  }
  const list = document.createElement('ol');
  list.className = 'hall__list';
  for (const h of [...hall].reverse()) {
    const li = document.createElement('li');
    li.className = 'hall__item';
    if (isTitle(h.prize)) li.classList.add('hall__item--title');
    const meta = document.createElement('span');
    meta.className = 'hall__meta';
    meta.textContent = `${es.hall.entry(h.round, h.stage, h.stages)} · ${patternName(h.pattern)}`;
    const who = document.createElement('strong');
    who.className = 'hall__who';
    who.textContent = h.winners.map((w) => (w.isHost ? `👑 ${w.name}` : w.name)).join(es.hall.and);
    const prize = document.createElement('span');
    prize.className = 'hall__prize';
    prize.textContent = prizeText(h.prize);
    li.append(meta, who, prize);
    list.append(li);
  }
  container.replaceChildren(title, list);
}
