import { describe, it, expect } from 'vitest';
import { COLUMN_RANGES, LETTERS, TOTAL_BALLS, letterFor } from '../public/js/shared/constants.js';

describe('constantes del dominio', () => {
  it('75 bolas en 5 columnas de 15', () => {
    expect(TOTAL_BALLS).toBe(75);
    expect(LETTERS).toEqual(['B', 'I', 'N', 'G', 'O']);
    expect(COLUMN_RANGES).toEqual([[1, 15], [16, 30], [31, 45], [46, 60], [61, 75]]);
  });

  it('letterFor asigna la letra correcta en los bordes', () => {
    expect(letterFor(1)).toBe('B');
    expect(letterFor(15)).toBe('B');
    expect(letterFor(16)).toBe('I');
    expect(letterFor(45)).toBe('N');
    expect(letterFor(46)).toBe('G');
    expect(letterFor(75)).toBe('O');
  });

  it('letterFor rechaza valores fuera de rango', () => {
    for (const bad of [0, 76, -1, 1.5, NaN]) expect(() => letterFor(bad)).toThrow(RangeError);
  });
});
