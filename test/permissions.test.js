import { describe, it, expect } from 'vitest';
import { ACCESS, checkAccess } from '../src/permissions.js';
import { C2S, ERR } from '../public/js/shared/protocol.js';

const anon = { role: null, playerId: null };
const player = { role: 'player', playerId: 'p1' };
const admin = { role: 'admin', playerId: null };
const hostPlaying = { role: 'admin', playerId: 'h1' };

describe('ACCESS', () => {
  it('todo tipo de mensaje del cliente tiene nivel de acceso', () => {
    for (const t of Object.values(C2S)) expect(ACCESS[t], t).toBeDefined();
  });
});

describe('checkAccess', () => {
  it('hello lo puede enviar cualquiera', () => {
    for (const s of [anon, player, admin]) expect(checkAccess(ACCESS[C2S.HELLO], s, false)).toBeNull();
  });

  it('sin identificarse solo se puede enviar hello', () => {
    expect(checkAccess(ACCESS[C2S.LEAVE], anon, false)).toBe(ERR.NOT_JOINED);
    expect(checkAccess(ACCESS[C2S.PLAYER_KICK], anon, false)).toBe(ERR.NOT_JOINED);
  });

  it('un jugador NO puede enviar mensajes de admin', () => {
    expect(checkAccess(ACCESS[C2S.PLAYER_KICK], player, false)).toBe(ERR.FORBIDDEN);
    expect(checkAccess(ACCESS[C2S.HOST_PLAY], player, true)).toBe(ERR.FORBIDDEN);
  });

  it('el admin sí puede enviar mensajes de admin', () => {
    expect(checkAccess(ACCESS[C2S.PLAYER_KICK], admin, false)).toBeNull();
    expect(checkAccess(ACCESS[C2S.HOST_PLAY], hostPlaying, true)).toBeNull();
  });

  it('el anfitrión no usa leave (deja de jugar con host.play)', () => {
    expect(checkAccess(ACCESS[C2S.LEAVE], hostPlaying, true)).toBe(ERR.FORBIDDEN);
    expect(checkAccess(ACCESS[C2S.LEAVE], player, false)).toBeNull();
  });

  it('mensajes de jugador del anfitrión: solo con "Jugar yo también" activo', () => {
    expect(checkAccess('playerOrHost', player, false)).toBeNull();
    expect(checkAccess('playerOrHost', admin, false)).toBe(ERR.HOST_NOT_PLAYING);
    expect(checkAccess('playerOrHost', admin, true)).toBe(ERR.HOST_NOT_PLAYING); // sin registro de jugador
    expect(checkAccess('playerOrHost', hostPlaying, false)).toBe(ERR.HOST_NOT_PLAYING);
    expect(checkAccess('playerOrHost', hostPlaying, true)).toBeNull();
  });

  it('los cartones: jugadores sí, anfitrión solo si juega', () => {
    for (const t of [C2S.CARDS_RANDOM, C2S.CARDS_MIXED, C2S.CARDS_MANUAL, C2S.CARDS_REMOVE, C2S.CARDS_REGENERATE]) {
      expect(checkAccess(ACCESS[t], player, false), t).toBeNull();
      expect(checkAccess(ACCESS[t], admin, false), t).toBe(ERR.HOST_NOT_PLAYING);
      expect(checkAccess(ACCESS[t], hostPlaying, true), t).toBeNull();
      expect(checkAccess(ACCESS[t], anon, true), t).toBe(ERR.NOT_JOINED);
    }
  });

  it('sorteo y ronda solo admin; marcar y prefs como los cartones', () => {
    for (const t of [C2S.ROUND_START, C2S.ROUND_CANCEL, C2S.BALL_DRAW, C2S.BALL_UNDO, C2S.PATTERN_SET, C2S.PRIZE_SET, C2S.STAGES_SET, C2S.CLAIM_RESOLVE, C2S.STAGE_CLOSE, C2S.ROUND_PAUSE, C2S.ROUND_RESUME, C2S.ROUND_NEXT, C2S.ROOM_RESET]) {
      expect(checkAccess(ACCESS[t], player, false), t).toBe(ERR.FORBIDDEN);
      expect(checkAccess(ACCESS[t], admin, false), t).toBeNull();
    }
    for (const t of [C2S.MARK, C2S.PREFS]) {
      expect(checkAccess(ACCESS[t], player, false), t).toBeNull();
      expect(checkAccess(ACCESS[t], admin, false), t).toBe(ERR.HOST_NOT_PLAYING);
      expect(checkAccess(ACCESS[t], hostPlaying, true), t).toBeNull();
    }
  });

  it('settings.update es solo de admin', () => {
    expect(checkAccess(ACCESS[C2S.SETTINGS_UPDATE], player, false)).toBe(ERR.FORBIDDEN);
    expect(checkAccess(ACCESS[C2S.SETTINGS_UPDATE], admin, false)).toBeNull();
  });

  it('tipo desconocido → unknown_type', () => {
    expect(checkAccess(undefined, admin, true)).toBe(ERR.UNKNOWN_TYPE);
  });
});

describe('Fase 10', () => {
  it('reaccionar: cualquiera identificado (también el anfitrión que no juega)', () => {
    expect(checkAccess(ACCESS[C2S.REACT], anon, false)).toBe(ERR.NOT_JOINED);
    for (const s of [player, admin, hostPlaying]) expect(checkAccess(ACCESS[C2S.REACT], s, false)).toBeNull();
  });
  it('usar comodín: como marcar (jugadores y anfitrión que juega)', () => {
    expect(checkAccess(ACCESS[C2S.WILDCARD_USE], player, false)).toBeNull();
    expect(checkAccess(ACCESS[C2S.WILDCARD_USE], admin, false)).toBe(ERR.HOST_NOT_PLAYING);
    expect(checkAccess(ACCESS[C2S.WILDCARD_USE], hostPlaying, true)).toBeNull();
  });
});
