// @ts-check
// Aleatoriedad segura del servidor (crypto.getRandomValues, sin sesgo de módulo).
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '../public/js/shared/validate.js';

/**
 * Entero uniforme en [0, max).
 * @param {number} max entero entre 1 y 2^32
 */
export function randomInt(max) {
  if (!Number.isInteger(max) || max < 1 || max > 2 ** 32) throw new RangeError(`max inválido: ${max}`);
  // Rechazo: se descartan los valores del último tramo incompleto para que no haya sesgo.
  const limit = 2 ** 32 - (2 ** 32 % max);
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % max;
  }
}

/** @param {number} bytes */
export function randomHex(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomRoomCode() {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  return code;
}

/** Token secreto de jugador (128 bits). */
export const newPlayerToken = () => randomHex(16);
/** Identificador público de jugador (64 bits). */
export const newPlayerId = () => randomHex(8);
/** Identificador de cartón (32 bits; único dentro de la sala). */
export const newCardId = () => randomHex(4);
