import { describe, it, expect } from 'vitest';
import { randomInt, randomHex, randomRoomCode, newPlayerToken } from '../src/random.js';
import { isValidRoomCode } from '../public/js/shared/validate.js';
import { PLAYER_TOKEN_RE } from '../public/js/shared/validate.js';

describe('random', () => {
  it('randomInt queda en rango y cubre todos los valores', () => {
    const seen = new Set();
    for (let i = 0; i < 5000; i++) {
      const v = randomInt(75);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(75);
      seen.add(v);
    }
    expect(seen.size).toBe(75);
    expect(randomInt(1)).toBe(0);
  });

  it('randomInt rechaza máximos inválidos', () => {
    for (const bad of [0, -1, 1.5, 2 ** 32 + 1, NaN]) expect(() => randomInt(bad)).toThrow(RangeError);
  });

  it('genera códigos de sala y tokens válidos', () => {
    for (let i = 0; i < 200; i++) expect(isValidRoomCode(randomRoomCode())).toBe(true);
    expect(newPlayerToken()).toMatch(PLAYER_TOKEN_RE);
    expect(randomHex(8)).toMatch(/^[0-9a-f]{16}$/);
  });
});
