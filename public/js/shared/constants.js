// @ts-check
// Constantes del dominio. Lógica pura: sin DOM ni APIs de Workers (la usan servidor y cliente).

export const TOTAL_BALLS = 75;
export const GRID_SIZE = 5;
export const FREE_CELL = 0; // valor de la casilla libre central
export const LETTERS = /** @type {const} */ (['B', 'I', 'N', 'G', 'O']);

/** Rango [min, max] de cada columna: B 1-15, I 16-30, N 31-45, G 46-60, O 61-75. */
export const COLUMN_RANGES = Object.freeze(
  LETTERS.map((_, col) => Object.freeze([col * 15 + 1, col * 15 + 15]))
);

/**
 * Letra de una bola (1-75).
 * @param {number} ball
 * @returns {string}
 */
export function letterFor(ball) {
  if (!Number.isInteger(ball) || ball < 1 || ball > TOTAL_BALLS) {
    throw new RangeError(`Bola fuera de rango: ${ball}`);
  }
  return LETTERS[Math.floor((ball - 1) / 15)];
}

/** Fila y columna de la casilla libre. */
export const CENTER = 2;
/** Cartones por jugador: valor por defecto y tope del ajuste del anfitrión. */
export const DEFAULT_MAX_CARDS = 4;
export const MAX_CARDS_LIMIT = 10;
/** Segundos que se ve la bola grande: defecto y rango del ajuste. */
export const DEFAULT_BALL_SECONDS = 6;
export const MIN_BALL_SECONDS = 3;
export const MAX_BALL_SECONDS = 15;
/** Duración del giro del bombo antes de revelar la bola (igual en todos los clientes). */
export const SPIN_MS = 2500;
/** Separación mínima entre dos sorteos (evita el doble clic). */
export const MIN_DRAW_GAP_MS = 3000;

/** Etapas (premios intermedios) por ronda: p. ej. columna G y después cartón lleno. */
export const MAX_STAGES = 3;

/** Reacciones que se pueden mandar (el mensaje lleva el índice). */
export const REACTIONS = Object.freeze(['🎉', '👏', '🔥', '😂', '❤️', '🎄']); // 6: caben en una fila en el móvil

/** Bola comodín del bombo: se envía como bola 0 (no es un número del cartón). */
export const WILD_BALL = 0;
/** Bolas comodín por ronda: tope del ajuste del anfitrión. */
export const MAX_WILD_BALLS = 3;
