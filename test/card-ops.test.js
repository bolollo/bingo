import { describe, it, expect, beforeEach } from 'vitest';
import {
  addRandomCards, addMixedCard, addManualCard, removeCard, regenerateCard, removePlayerCards,
  cardsOf, publicCards, cardCounts, canEditCards,
} from '../src/card-ops.js';
import { emptyPartial, checkGrid } from '../public/js/shared/cards.js';
import { ERR } from '../public/js/shared/protocol.js';
import { randomInt } from '../src/random.js';

const VALID = [
  [1, 16, 31, 46, 61],
  [2, 17, 32, 47, 62],
  [3, 18, 0, 48, 63],
  [4, 19, 34, 49, 64],
  [5, 20, 35, 50, 65],
];
const clone = (g) => g.map((r) => [...r]);

let store;
let n;
const ctx = { randInt: randomInt, newId: () => `c${++n}` };

beforeEach(() => {
  n = 0;
  store = { cards: {}, cardSeq: 0, status: 'lobby', settings: { maxCardsPerPlayer: 4 } };
});

describe('canEditCards', () => {
  it('solo en el lobby', () => {
    expect(canEditCards('lobby')).toBe(true);
    for (const s of ['playing', 'paused', 'round_over']) expect(canEditCards(s)).toBe(false);
  });
});

describe('aleatorios y límite', () => {
  it('añade N cartones válidos al jugador, en orden', () => {
    const r = addRandomCards(store, 'ana', 3, ctx);
    expect(r).toEqual({ ok: true, ids: ['c1', 'c2', 'c3'] });
    expect(cardsOf(store, 'ana').map((c) => c.id)).toEqual(['c1', 'c2', 'c3']);
    for (const c of cardsOf(store, 'ana')) expect(checkGrid(c.grid).ok).toBe(true);
  });

  it('respeta el máximo por jugador, sin añadir nada si se pasa', () => {
    addRandomCards(store, 'ana', 3, ctx);
    expect(addRandomCards(store, 'ana', 2, ctx)).toEqual({ ok: false, code: ERR.CARD_LIMIT });
    expect(cardsOf(store, 'ana')).toHaveLength(3);
    expect(addRandomCards(store, 'ana', 1, ctx).ok).toBe(true);
    expect(addManualCard(store, 'ana', VALID, ctx)).toEqual({ ok: false, code: ERR.CARD_LIMIT });
    expect(addMixedCard(store, 'ana', emptyPartial(), ctx)).toEqual({ ok: false, code: ERR.CARD_LIMIT });
    // el límite es por jugador
    expect(addRandomCards(store, 'beto', 4, ctx).ok).toBe(true);
  });

  it('cardCounts y publicCards no mezclan jugadores', () => {
    addRandomCards(store, 'ana', 2, ctx);
    addRandomCards(store, 'beto', 1, ctx);
    expect(cardCounts(store)).toEqual(new Map([['ana', 2], ['beto', 1]]));
    expect(publicCards(store, 'beto')).toHaveLength(1);
    expect(Object.keys(publicCards(store, 'beto')[0]).sort()).toEqual(['grid', 'id', 'marks', 'wild', 'wildTokens']); // sin ownerId ni el detalle de los comodines
  });
});

describe('manual', () => {
  it('acepta un cartón válido', () => {
    expect(addManualCard(store, 'ana', VALID, ctx)).toEqual({ ok: true, ids: ['c1'] });
    expect(store.cards.c1.grid).toEqual(VALID);
  });

  it('propaga el error y la casilla de un cartón inválido', () => {
    const g = clone(VALID);
    g[0][1] = 17;
    expect(addManualCard(store, 'ana', g, ctx)).toEqual({ ok: false, code: ERR.CARD_REPEATED, cell: { row: 1, col: 1 } });
    expect(Object.keys(store.cards)).toHaveLength(0);
  });

  it('rechaza un cartón idéntico a otro de la sala (aunque sea de otro jugador)', () => {
    addManualCard(store, 'ana', VALID, ctx);
    expect(addManualCard(store, 'beto', clone(VALID), ctx)).toEqual({ ok: false, code: ERR.CARD_DUPLICATE });
  });
});

describe('mixto', () => {
  it('completa respetando los números fijados', () => {
    const p = emptyPartial();
    p[0][0] = 9;
    p[4][2] = 44;
    const r = addMixedCard(store, 'ana', p, ctx);
    expect(r.ok).toBe(true);
    const g = store.cards[r.ids[0]].grid;
    expect(g[0][0]).toBe(9);
    expect(g[4][2]).toBe(44);
    expect(checkGrid(g).ok).toBe(true);
  });

  it('rechaza números fijados inválidos', () => {
    const p = emptyPartial();
    p[0][0] = 20;
    expect(addMixedCard(store, 'ana', p, ctx).code).toBe(ERR.CARD_OUT_OF_RANGE);
  });

  it('un mixto sin huecos que copia otro cartón → duplicado', () => {
    addManualCard(store, 'ana', VALID, ctx);
    expect(addMixedCard(store, 'beto', clone(VALID), ctx)).toEqual({ ok: false, code: ERR.CARD_DUPLICATE });
  });

  it('un mixto con un solo hueco cuyo único relleno libre duplicaría → se reintenta y acaba en otro', () => {
    addManualCard(store, 'ana', VALID, ctx);
    const p = clone(VALID);
    p[0][0] = null; // puede salir 1 (duplicado) o 6-15
    for (let i = 0; i < 30; i++) {
      const r = addMixedCard(store, `p${i}`, p, ctx);
      if (r.ok) expect(store.cards[r.ids[0]].grid[0][0]).not.toBe(1);
      else expect(r.code).toBe(ERR.CARD_DUPLICATE); // si se agotan las 10 variantes posibles
    }
  });
});

describe('quitar y regenerar', () => {
  it('solo el dueño puede quitar o regenerar su cartón', () => {
    addRandomCards(store, 'ana', 1, ctx);
    expect(removeCard(store, 'beto', 'c1')).toEqual({ ok: false, code: ERR.CARD_NOT_FOUND });
    expect(regenerateCard(store, 'beto', 'c1', ctx)).toEqual({ ok: false, code: ERR.CARD_NOT_FOUND });
    expect(removeCard(store, 'ana', 'nope')).toEqual({ ok: false, code: ERR.CARD_NOT_FOUND });
    expect(removeCard(store, 'ana', 'c1')).toEqual({ ok: true, ids: ['c1'] });
    expect(store.cards.c1).toBeUndefined();
  });

  it('regenerar cambia los números pero conserva id y posición', () => {
    addRandomCards(store, 'ana', 2, ctx);
    const before = clone(store.cards.c1.grid);
    expect(regenerateCard(store, 'ana', 'c1', ctx)).toEqual({ ok: true, ids: ['c1'] });
    expect(store.cards.c1.grid).not.toEqual(before);
    expect(cardsOf(store, 'ana').map((c) => c.id)).toEqual(['c1', 'c2']);
  });

  it('removePlayerCards borra solo los de ese jugador', () => {
    addRandomCards(store, 'ana', 2, ctx);
    addRandomCards(store, 'beto', 1, ctx);
    removePlayerCards(store, 'ana');
    expect(cardCounts(store)).toEqual(new Map([['beto', 1]]));
  });
});

describe('bloqueo durante la ronda', () => {
  it('ninguna operación de cartones funciona fuera del lobby', () => {
    addRandomCards(store, 'ana', 1, ctx);
    for (const status of ['playing', 'paused', 'round_over']) {
      store.status = status;
      const locked = { ok: false, code: ERR.CARDS_LOCKED };
      expect(addRandomCards(store, 'ana', 1, ctx)).toEqual(locked);
      expect(addManualCard(store, 'ana', VALID, ctx)).toEqual(locked);
      expect(addMixedCard(store, 'ana', emptyPartial(), ctx)).toEqual(locked);
      expect(removeCard(store, 'ana', 'c1')).toEqual(locked);
      expect(regenerateCard(store, 'ana', 'c1', ctx)).toEqual(locked);
    }
    expect(cardsOf(store, 'ana')).toHaveLength(1);
  });
});
