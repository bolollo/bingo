// @ts-check
// Límite de mensajes por socket (cubeta de fichas): frena a quien inunde la sala de mensajes, sin molestar
// a quien juega normal (marcar varios números seguidos cabe de sobra). Función pura, con tests.

/** @typedef {{ tokens: number, at: number, warned?: boolean }} Bucket */

export const RATE_CAPACITY = 30; // ráfaga máxima
export const RATE_PER_SECOND = 10; // ritmo sostenido

/**
 * Gasta una ficha si hay. Modifica `bucket`.
 * @param {Bucket} bucket
 * @param {number} now
 * @returns {boolean} true si el mensaje se acepta
 */
export function takeToken(bucket, now) {
  const elapsed = Math.max(0, now - bucket.at) / 1000;
  bucket.tokens = Math.min(RATE_CAPACITY, bucket.tokens + elapsed * RATE_PER_SECOND);
  bucket.at = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

/** @param {number} now @returns {Bucket} */
export const newBucket = (now) => ({ tokens: RATE_CAPACITY, at: now });
