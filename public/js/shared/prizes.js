// @ts-check
// Catálogo de premios virtuales (PLAN §3.7). Aquí solo la estructura; los textos están en i18n/es.js
// (prizes.items[id]). Los de la categoría "titles" pasan al Salón de la Fama (Fase 6).

/** @typedef {{ id: string, category: string, emoji: string }} PrizeItem */

/** Categorías en el orden en que se muestran. */
export const PRIZE_CATEGORIES = ['titles', 'powers', 'challenges', 'feast', 'coupons'];

/** @type {PrizeItem[]} */
export const PRIZES = [
  // Títulos honoríficos
  { id: 'title-hallaca', category: 'titles', emoji: '👑' },
  { id: 'title-pan-de-jamon', category: 'titles', emoji: '🥖' },
  { id: 'title-parrandero', category: 'titles', emoji: '🎉' },
  { id: 'title-ponche', category: 'titles', emoji: '🥛' },
  { id: 'title-aguinaldo', category: 'titles', emoji: '⭐' },
  { id: 'title-cuatrista', category: 'titles', emoji: '🪕' },
  { id: 'title-gaita', category: 'titles', emoji: '🥁' },
  // Poderes del ganador
  { id: 'power-pattern', category: 'powers', emoji: '🎯' },
  { id: 'power-music', category: 'powers', emoji: '🎶' },
  { id: 'power-caller', category: 'powers', emoji: '🎤' },
  { id: 'power-photo', category: 'powers', emoji: '📸' },
  { id: 'power-toast', category: 'powers', emoji: '🥂' },
  { id: 'power-wildcard', category: 'powers', emoji: '🌟' }, // Fase 10: comodín para la próxima ronda (src/wildcards.js)
  // Retos suaves
  { id: 'challenge-sing', category: 'challenges', emoji: '🎵' },
  { id: 'challenge-dedication', category: 'challenges', emoji: '💌' },
  { id: 'challenge-story', category: 'challenges', emoji: '📖' },
  { id: 'challenge-dance', category: 'challenges', emoji: '💃' },
  { id: 'challenge-host', category: 'challenges', emoji: '😜' },
  { id: 'challenge-imitate', category: 'challenges', emoji: '🎭' },
  // Banquete virtual
  { id: 'feast-hallaca', category: 'feast', emoji: '🫔' },
  { id: 'feast-pernil', category: 'feast', emoji: '🍖' },
  { id: 'feast-pan-de-jamon', category: 'feast', emoji: '🥖' },
  { id: 'feast-torta-negra', category: 'feast', emoji: '🎂' },
  { id: 'feast-dulce-lechosa', category: 'feast', emoji: '🍬' },
  { id: 'feast-ponche', category: 'feast', emoji: '🥛' },
  { id: 'feast-estreno', category: 'feast', emoji: '👗' },
  { id: 'feast-abrazo', category: 'feast', emoji: '🤗' },
  // Cupones familiares
  { id: 'coupon-recipe', category: 'coupons', emoji: '📜' },
  { id: 'coupon-call', category: 'coupons', emoji: '📞' },
];

const BY_ID = new Map(PRIZES.map((p) => [p.id, p]));

/** @param {string} id */
export const getPrize = (id) => BY_ID.get(id);

/** ¿Es un título (va al Salón de la Fama)? @param {{ kind: string, id?: string } | null} prize */
export const isTitle = (prize) => prize?.kind === 'catalog' && getPrize(prize.id ?? '')?.category === 'titles';

export const PRIZE_TEXT_MAX = 80;
