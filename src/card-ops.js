// @ts-check
// Operaciones sobre los cartones de una sala: límite por jugador, bloqueo durante la ronda
// y cartones idénticos. Funciones puras que MUTAN el `store` recibido (sin APIs de Workers).
import { ERR } from './protocol.js';
import { cardKey, checkGrid, completeCard, hasEmptyCells, randomCard } from '../public/js/shared/cards.js';

/** @typedef {import('../public/js/shared/cards.js').Grid} Grid */
/** @typedef {import('../public/js/shared/cards.js').CardError} CardError */

/**
 * @typedef {Object} CardRecord
 * @property {string} id
 * @property {string} ownerId
 * @property {Grid} grid
 * @property {number} seq   orden de creación (para mostrarlos siempre en el mismo orden)
 * @property {number[]} marks números marcados en la ronda actual (el centro libre no se guarda)
 * @property {import('./wildcards.js').WildUse[]} [wild] comodines usados en la ronda actual
 * @property {number} [wildTokens] comodines de la bola comodín aún sin usar (solo esta ronda)
 */

/**
 * @typedef {Object} CardStore
 * @property {Record<string, CardRecord>} cards
 * @property {number} cardSeq
 * @property {string} status
 * @property {{ maxCardsPerPlayer: number }} settings
 */

/**
 * @typedef {Object} CardCtx
 * @property {(max: number) => number} randInt
 * @property {() => string} newId
 */

/** @typedef {{ ok: true, ids: string[] } | CardError} CardResult */

// Con 5 columnas de 15 números hay ~5,5·10²⁶ cartones posibles: repetir uno al azar es
// prácticamente imposible, pero se reintenta por si acaso.
const MAX_TRIES = 20;

/** Los cartones solo se cambian entre rondas. @param {string} status */
export const canEditCards = (status) => status === 'lobby';

/** @param {CardStore} store @param {string} ownerId */
export function cardsOf(store, ownerId) {
  return Object.values(store.cards)
    .filter((c) => c.ownerId === ownerId)
    .sort((a, b) => a.seq - b.seq);
}

/** Lo que ve el dueño de sus cartones. @param {CardStore} store @param {string} ownerId */
export function publicCards(store, ownerId) {
  return cardsOf(store, ownerId).map((c) => ({
    id: c.id,
    grid: c.grid,
    marks: c.marks,
    wild: (c.wild ?? []).map((w) => w.n),
    wildTokens: c.wildTokens ?? 0,
  }));
}

/** @param {CardStore} store @returns {Map<string, number>} */
export function cardCounts(store) {
  const counts = new Map();
  for (const c of Object.values(store.cards)) counts.set(c.ownerId, (counts.get(c.ownerId) ?? 0) + 1);
  return counts;
}

/** @param {CardStore} store @param {string} [exceptId] */
function usedKeys(store, exceptId) {
  const keys = new Set();
  for (const c of Object.values(store.cards)) if (c.id !== exceptId) keys.add(cardKey(c.grid));
  return keys;
}

/**
 * @param {CardStore} store @param {string} ownerId @param {number} adding
 * @returns {CardError | null}
 */
function precheck(store, ownerId, adding) {
  if (!canEditCards(store.status)) return { ok: false, code: ERR.CARDS_LOCKED };
  if (cardsOf(store, ownerId).length + adding > store.settings.maxCardsPerPlayer) return { ok: false, code: ERR.CARD_LIMIT };
  return null;
}

/** @param {CardStore} store @param {string} ownerId @param {Grid} grid @param {CardCtx} ctx */
function insert(store, ownerId, grid, ctx) {
  let id;
  do id = ctx.newId();
  while (store.cards[id]);
  store.cards[id] = { id, ownerId, grid, seq: ++store.cardSeq, marks: [] };
  return id;
}

/**
 * Genera un cartón que no esté ya en la sala.
 * @param {() => Grid} make @param {Set<string>} used
 * @returns {Grid | null}
 */
function uniqueGrid(make, used) {
  for (let i = 0; i < MAX_TRIES; i++) {
    const g = make();
    if (!used.has(cardKey(g))) return g;
  }
  return null;
}

/**
 * @param {CardStore} store @param {string} ownerId @param {number} count @param {CardCtx} ctx
 * @returns {CardResult}
 */
export function addRandomCards(store, ownerId, count, ctx) {
  const err = precheck(store, ownerId, count);
  if (err) return err;
  const used = usedKeys(store);
  /** @type {Grid[]} */
  const grids = [];
  for (let i = 0; i < count; i++) {
    const g = uniqueGrid(() => randomCard(ctx.randInt), used);
    if (!g) return { ok: false, code: ERR.CARD_DUPLICATE };
    used.add(cardKey(g));
    grids.push(g);
  }
  return { ok: true, ids: grids.map((g) => insert(store, ownerId, g, ctx)) };
}

/**
 * Mixto: el jugador fija algunos números y el resto sale al azar.
 * @param {CardStore} store @param {string} ownerId @param {unknown} fixed @param {CardCtx} ctx
 * @returns {CardResult}
 */
export function addMixedCard(store, ownerId, fixed, ctx) {
  const err = precheck(store, ownerId, 1);
  if (err) return err;
  const check = checkGrid(fixed, { partial: true });
  if (!check.ok) return check;
  const used = usedKeys(store);
  const partial = check.grid;
  const g = hasEmptyCells(partial)
    ? uniqueGrid(() => completeCard(partial, ctx.randInt), used)
    : used.has(cardKey(/** @type {Grid} */ (partial)))
      ? null
      : /** @type {Grid} */ (partial);
  if (!g) return { ok: false, code: ERR.CARD_DUPLICATE };
  return { ok: true, ids: [insert(store, ownerId, g, ctx)] };
}

/**
 * Manual: el jugador pone las 24 casillas.
 * @param {CardStore} store @param {string} ownerId @param {unknown} grid @param {CardCtx} ctx
 * @returns {CardResult}
 */
export function addManualCard(store, ownerId, grid, ctx) {
  const err = precheck(store, ownerId, 1);
  if (err) return err;
  const check = checkGrid(grid);
  if (!check.ok) return check;
  const g = /** @type {Grid} */ (check.grid);
  if (usedKeys(store).has(cardKey(g))) return { ok: false, code: ERR.CARD_DUPLICATE };
  return { ok: true, ids: [insert(store, ownerId, g, ctx)] };
}

/**
 * @param {CardStore} store @param {string} ownerId @param {string} cardId
 * @returns {CardResult}
 */
export function removeCard(store, ownerId, cardId) {
  if (!canEditCards(store.status)) return { ok: false, code: ERR.CARDS_LOCKED };
  const card = store.cards[cardId];
  if (!card || card.ownerId !== ownerId) return { ok: false, code: ERR.CARD_NOT_FOUND };
  delete store.cards[cardId];
  return { ok: true, ids: [cardId] };
}

/**
 * Cambia un cartón por otro al azar, en el mismo lugar.
 * @param {CardStore} store @param {string} ownerId @param {string} cardId @param {CardCtx} ctx
 * @returns {CardResult}
 */
export function regenerateCard(store, ownerId, cardId, ctx) {
  if (!canEditCards(store.status)) return { ok: false, code: ERR.CARDS_LOCKED };
  const card = store.cards[cardId];
  if (!card || card.ownerId !== ownerId) return { ok: false, code: ERR.CARD_NOT_FOUND };
  const used = usedKeys(store);
  const g = uniqueGrid(() => randomCard(ctx.randInt), used);
  if (!g) return { ok: false, code: ERR.CARD_DUPLICATE };
  card.grid = g;
  card.marks = [];
  return { ok: true, ids: [cardId] };
}

/**
 * Borra todos los cartones de un jugador (al salir, ser expulsado o dejar de jugar el anfitrión).
 * @param {CardStore} store @param {string} ownerId
 */
export function removePlayerCards(store, ownerId) {
  for (const c of Object.values(store.cards)) if (c.ownerId === ownerId) delete store.cards[c.id];
}
