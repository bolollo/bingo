// @ts-check
// Bingos cantados en la etapa en curso, para que el anfitrión los valide: el cartón con los números
// ya cantados marcados y las casillas ganadoras resaltadas, el cálculo del servidor y Válido / Falso.
import { es } from '../i18n/es.js';
import { C2S } from '../shared/protocol.js';
import { renderCard } from '../ui/card-view.js';
import { ballText } from '../ui/drum.js';
import { resolvePattern, targetCells } from '../shared/patterns.js';

/**
 * @typedef {import('../ui/game-events.js').PublicClaim & { cardId: string, grid: number[][], ballCount: number,
 *   completedAt: number | null, currentCount: number, cells: number[] | null, wild?: number[] }} AdminClaim
 */

/** @param {string} tag @param {string} [className] @param {string} [text] */
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * @param {HTMLElement} container
 * @param {{ send: (msg: object) => void }} io
 */
export function createClaimsView(container, { send }) {
  const box = el('section', 'claims');
  box.setAttribute('aria-live', 'polite');
  const title = el('h4', 'claims__title', es.admin.claimsTitle);
  const list = el('div', 'claims__list');
  const closeBtn = /** @type {HTMLButtonElement} */ (el('button', 'btn btn--primary btn--block btn--big'));
  closeBtn.type = 'button';
  closeBtn.id = 'close-stage-btn';
  closeBtn.addEventListener('click', () => {
    closeBtn.disabled = true; // evita el doble anuncio; el siguiente estado lo vuelve a pintar
    send({ t: C2S.STAGE_CLOSE });
  });
  box.append(title, list, closeBtn);
  container.replaceChildren(box);
  box.hidden = true;

  return {
    /**
     * @param {AdminClaim[]} claims
     * @param {{ history: number[], pattern: import('../ui/pattern-view.js').PatternRef, lastStage: boolean, running: boolean }} ctx
     */
    update(claims, { history, pattern, lastStage, running }) {
      box.hidden = !running || claims.length === 0;
      const called = new Set(history);
      const p = resolvePattern(pattern);
      const fallback = p ? targetCells(p) : null;
      list.replaceChildren(
        // Las pendientes primero (por orden de llegada); después, las resueltas.
        ...[...claims.filter((c) => c.status === 'pending'), ...claims.filter((c) => c.status !== 'pending')].map((c) => {
          const item = el('article', `claim claim--${c.status}`);
          item.dataset.claimId = c.id;
          const head = el('p', 'claim__head');
          head.append(el('strong', '', es.admin.claimBy(c.isHost ? `👑 ${c.name}` : c.name)));
          if (c.status !== 'pending') {
            head.append(' ', el('span', 'claim__badge', c.status === 'valid' ? es.admin.claimStatusValid : es.admin.claimStatusFalse));
          }
          const ok = c.completedAt !== null;
          const verdict = el(
            'p',
            `claim__verdict ${ok ? 'is-ok' : 'is-bad'}`,
            ok ? es.admin.claimComplete(/** @type {number} */ (c.completedAt), c.ballCount) : es.admin.claimIncomplete
          );
          item.append(head, verdict);
          // Lo cantó varias bolas después de completarlo: dato para ser justos con el retraso de la llamada.
          if (ok && c.ballCount - /** @type {number} */ (c.completedAt) >= 2) item.append(el('p', 'field__hint', es.admin.claimLate));
          const marks = c.grid.flat().filter((n) => n && called.has(n));
          const wild = c.wild ?? [];
          // Casillas con comodín: el anfitrión las ve con estrella y en texto.
          if (wild.length) item.append(el('p', 'note claim__wild', es.wild.claimUsed(wild.map(ballText).join(', '))));
          item.append(renderCard(c.grid, { label: es.admin.claimCardLabel(c.name), marks, wild, highlight: c.cells ?? fallback }));
          if (c.auto) {
            item.append(el('p', 'note', es.admin.claimHost));
          } else if (c.status === 'pending') {
            const row = el('div', 'row');
            const yes = /** @type {HTMLButtonElement} */ (el('button', 'btn btn--ok', es.admin.claimValid));
            const no = /** @type {HTMLButtonElement} */ (el('button', 'btn btn--bad', es.admin.claimFalse));
            yes.type = no.type = 'button';
            yes.addEventListener('click', () => send({ t: C2S.CLAIM_RESOLVE, claimId: c.id, valid: true }));
            no.addEventListener('click', () => send({ t: C2S.CLAIM_RESOLVE, claimId: c.id, valid: false }));
            row.append(yes, no);
            item.append(row);
          }
          return item;
        })
      );
      const pending = claims.some((c) => c.status === 'pending');
      const winner = claims.some((c) => c.status === 'valid');
      closeBtn.hidden = !winner;
      closeBtn.disabled = pending;
      closeBtn.textContent = es.admin.closeStage(lastStage);
    },
  };
}
