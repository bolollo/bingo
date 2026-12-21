// @ts-check
// Límite de mensajes por socket (cubeta de fichas): frena a quien inunde la sala de mensajes, sin molestar
// a quien juega normal (marcar varios números seguidos cabe de sobra). Función pura, con tests.

/** @typedef {{ tokens: number, at: number, warned?: boolean }} Bucket */

export const RATE_CAPACITY = 30; // ráfaga máxima
export const RATE_PER_SECOND = 10; // ritmo sostenido

/** Reacciones de toda la sala: con 100 personas, cada una se reenvía a todos; más allá de esto se descartan. */
export const REACT_LIMITS = Object.freeze({ capacity: 12, perSecond: 6 });
/** Separación mínima entre dos reacciones de un mismo socket. */
export const REACT_GAP_MS = 700;

/**
 * Gasta una ficha si hay. Modifica `bucket`.
 * @param {Bucket} bucket
 * @param {number} now
 * @param {{ capacity: number, perSecond: number }} [limits]
 * @returns {boolean} true si el mensaje se acepta
 */
export function takeToken(bucket, now, { capacity, perSecond } = { capacity: RATE_CAPACITY, perSecond: RATE_PER_SECOND }) {
  const elapsed = Math.max(0, now - bucket.at) / 1000;
  bucket.tokens = Math.min(capacity, bucket.tokens + elapsed * perSecond);
  bucket.at = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

/** @param {number} now @param {number} [capacity] @returns {Bucket} */
export const newBucket = (now, capacity = RATE_CAPACITY) => ({ tokens: capacity, at: now });
