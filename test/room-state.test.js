import { describe, it, expect } from 'vitest';
import { DEFAULT_IDLE_MS, DEFAULT_SETTINGS, checkIdle, idleMsFrom, migrateRoom, newRoomState } from '../src/room-state.js';

describe('newRoomState', () => {
  it('crea una sala vacía en el lobby con los ajustes por defecto', () => {
    const r = newRoomState('BCDF', 1000);
    expect(r).toMatchObject({ code: 'BCDF', createdAt: 1000, lastActivity: 1000, status: 'lobby', round: 0, hostPlayerId: null });
    expect(r.settings).toEqual(DEFAULT_SETTINGS);
    expect(r.settings).not.toBe(DEFAULT_SETTINGS);
    expect(r.stages).toHaveLength(1);
    expect(r.balls).toEqual([]);
    expect(r.hall).toEqual([]);
  });
});

describe('migrateRoom', () => {
  it('completa los campos que faltan en una sala de la Fase 2', () => {
    const r = migrateRoom({ code: 'BCDF', createdAt: 5, status: 'lobby', settings: { maxPlayers: 100, hostPlays: false }, players: {} });
    expect(r.settings).toEqual({ ...DEFAULT_SETTINGS });
    expect(r.lastActivity).toBe(5);
    expect(r).toMatchObject({ cards: {}, cardSeq: 0, round: 0, balls: [], stageIndex: 0, claims: [], hall: [], lockedBalls: 0 });
    expect(r.stages).toHaveLength(1);
  });

  it('convierte la figura y el premio únicos de la Fase 5 en la etapa 1', () => {
    const r = migrateRoom({
      code: 'BCDF',
      settings: {},
      players: {},
      cards: { c1: { id: 'c1', ownerId: 'p', grid: [] } },
      pattern: { id: 'col-g', fast: true },
      prize: { kind: 'custom', text: 'Un abrazo' },
    });
    expect(r.stages).toEqual([{ pattern: { id: 'col-g', fast: true }, prize: { kind: 'custom', text: 'Un abrazo' } }]);
    expect(r).not.toHaveProperty('pattern');
    expect(r).not.toHaveProperty('prize');
    expect(r.cards.c1.marks).toEqual([]);
  });

  it('no toca una sala actual', () => {
    const cur = newRoomState('BCDF', 1);
    cur.settings.allowAutoMark = true;
    const copy = structuredClone(cur);
    expect(migrateRoom(cur)).toEqual(copy);
  });
});

describe('limpieza por inactividad', () => {
  it('idleMsFrom acepta minutos razonables y si no usa 24 h', () => {
    expect(idleMsFrom(undefined)).toBe(DEFAULT_IDLE_MS);
    expect(idleMsFrom('')).toBe(DEFAULT_IDLE_MS);
    expect(idleMsFrom('abc')).toBe(DEFAULT_IDLE_MS);
    expect(idleMsFrom('0')).toBe(DEFAULT_IDLE_MS);
    expect(idleMsFrom('2')).toBe(120_000);
    expect(idleMsFrom('99999999')).toBe(DEFAULT_IDLE_MS);
  });

  it('checkIdle borra solo tras el periodo completo y si no reprograma', () => {
    expect(checkIdle(1000, 1000 + DEFAULT_IDLE_MS, DEFAULT_IDLE_MS)).toEqual({ expired: true });
    expect(checkIdle(1000, 1000 + DEFAULT_IDLE_MS - 1, DEFAULT_IDLE_MS)).toEqual({ expired: false, nextAt: 1000 + DEFAULT_IDLE_MS });
    // Hubo actividad después de programar la alarma: se aplaza hasta 24 h después de esa actividad.
    expect(checkIdle(50_000, 60_000, 100_000)).toEqual({ expired: false, nextAt: 150_000 });
  });
});
