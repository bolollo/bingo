import { describe, it, expect } from 'vitest';
import { RATE_CAPACITY, RATE_PER_SECOND, REACT_LIMITS, newBucket, takeToken } from '../src/rate-limit.js';

describe('takeToken', () => {
  it('admite una ráfaga de hasta RATE_CAPACITY mensajes y luego frena', () => {
    const b = newBucket(0);
    for (let i = 0; i < RATE_CAPACITY; i++) expect(takeToken(b, 0)).toBe(true);
    expect(takeToken(b, 0)).toBe(false);
  });

  it('recupera RATE_PER_SECOND fichas por segundo sin pasar del máximo', () => {
    const b = newBucket(0);
    for (let i = 0; i < RATE_CAPACITY; i++) takeToken(b, 0);
    let ok = 0;
    for (let i = 0; i < RATE_PER_SECOND + 5; i++) if (takeToken(b, 1000)) ok++;
    expect(ok).toBe(RATE_PER_SECOND);
    const later = newBucket(0);
    takeToken(later, 3_600_000);
    expect(later.tokens).toBe(RATE_CAPACITY - 1);
  });

  it('un ritmo normal de juego nunca se frena', () => {
    const b = newBucket(0);
    // marcar 3 números por segundo durante 5 minutos
    for (let t = 0; t < 300_000; t += 333) expect(takeToken(b, t)).toBe(true);
  });

  it('un reloj que retrocede no regala fichas', () => {
    const b = newBucket(10_000);
    for (let i = 0; i < RATE_CAPACITY; i++) takeToken(b, 10_000);
    expect(takeToken(b, 5_000)).toBe(false);
  });
});

describe('límite de reacciones de la sala', () => {
  it('admite una ráfaga y luego el ritmo sostenido', () => {
    let b = newBucket(0, REACT_LIMITS.capacity);
    let accepted = 0;
    for (let i = 0; i < 50; i++) if (takeToken(b, 0, REACT_LIMITS)) accepted++;
    expect(accepted).toBe(REACT_LIMITS.capacity);
    accepted = 0;
    for (let ms = 100; ms <= 10_000; ms += 100) if (takeToken(b, ms, REACT_LIMITS)) accepted++;
    expect(accepted).toBe(REACT_LIMITS.perSecond * 10);
  });
});
