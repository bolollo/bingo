import { describe, it, expect, beforeEach } from 'vitest';
import { joinPlayer, publicPlayerList, findByToken, addHostPlayer } from '../src/players.js';
import { ERR } from '../public/js/shared/protocol.js';

let n;
let players;
const ctx = (over = {}) => ({
  connectedIds: new Set(),
  maxPlayers: 100,
  now: 1000,
  newId: () => `id${++n}`,
  newToken: () => `tok${++n}`,
  ...over,
});

beforeEach(() => {
  n = 0;
  players = {};
});

describe('joinPlayer', () => {
  it('crea un jugador nuevo con nombre normalizado', () => {
    const r = joinPlayer(players, { name: '  Ana  ' }, ctx());
    expect(r.ok).toBe(true);
    expect(r.kind).toBe('new');
    expect(r.player.name).toBe('Ana');
    expect(players[r.player.id]).toBe(r.player);
    expect(r.player.isHost).toBe(false);
  });

  it('reanuda la sesión con el token y conserva el nombre original', () => {
    const a = joinPlayer(players, { name: 'Ana' }, ctx());
    const r = joinPlayer(players, { playerToken: a.player.token, name: 'Otro' }, ctx());
    expect(r).toMatchObject({ ok: true, kind: 'resume' });
    expect(r.player.id).toBe(a.player.id);
    expect(r.player.name).toBe('Ana');
    expect(Object.keys(players)).toHaveLength(1);
  });

  it('token desconocido sin nombre → unknown_player; con nombre → entra como nuevo', () => {
    expect(joinPlayer(players, { playerToken: 'f'.repeat(32) }, ctx())).toEqual({ ok: false, code: ERR.UNKNOWN_PLAYER });
    expect(joinPlayer(players, { playerToken: 'f'.repeat(32), name: 'Ana' }, ctx())).toMatchObject({ ok: true, kind: 'new' });
  });

  it('rechaza un nombre en uso por alguien conectado (sin distinguir mayúsculas)', () => {
    const a = joinPlayer(players, { name: 'María' }, ctx());
    const r = joinPlayer(players, { name: 'MARÍA' }, ctx({ connectedIds: new Set([a.player.id]) }));
    expect(r).toEqual({ ok: false, code: ERR.NAME_TAKEN });
  });

  it('permite retomar el nombre de alguien desconectado y le cambia el token', () => {
    const a = joinPlayer(players, { name: 'María' }, ctx());
    const oldToken = a.player.token;
    const r = joinPlayer(players, { name: 'maría' }, ctx());
    expect(r).toMatchObject({ ok: true, kind: 'takeover' });
    expect(r.player.id).toBe(a.player.id);
    expect(r.player.token).not.toBe(oldToken);
    expect(findByToken(players, oldToken)).toBeUndefined();
  });

  it('nunca permite retomar el nombre del anfitrión', () => {
    const a = joinPlayer(players, { name: 'Anfitrión' }, ctx());
    a.player.isHost = true;
    expect(joinPlayer(players, { name: 'anfitrión' }, ctx())).toEqual({ ok: false, code: ERR.NAME_TAKEN });
  });

  it('propaga los errores de validación del nombre', () => {
    expect(joinPlayer(players, { name: '' }, ctx())).toEqual({ ok: false, code: ERR.NAME_EMPTY });
    expect(joinPlayer(players, { name: '<script>' }, ctx())).toEqual({ ok: false, code: ERR.NAME_INVALID });
    expect(Object.keys(players)).toHaveLength(0);
  });

  it('respeta el aforo, pero deja reconectar a quien ya estaba', () => {
    const a = joinPlayer(players, { name: 'Ana' }, ctx({ maxPlayers: 2 }));
    joinPlayer(players, { name: 'Beto' }, ctx({ maxPlayers: 2 }));
    expect(joinPlayer(players, { name: 'Carla' }, ctx({ maxPlayers: 2 }))).toEqual({ ok: false, code: ERR.ROOM_FULL });
    expect(joinPlayer(players, { playerToken: a.player.token }, ctx({ maxPlayers: 2 })).ok).toBe(true);
  });
});

describe('publicPlayerList', () => {
  it('no expone tokens, marca conectados y ordena por nombre', () => {
    const z = joinPlayer(players, { name: 'Zoe' }, ctx()).player;
    joinPlayer(players, { name: 'álvaro' }, ctx());
    const list = publicPlayerList(players, new Set([z.id]), new Map([[z.id, 3]]));
    expect(list.find((p) => p.name === 'Zoe').cardCount).toBe(3);
    expect(list.find((p) => p.name === 'álvaro').cardCount).toBe(0);
    expect(list.map((p) => p.name)).toEqual(['álvaro', 'Zoe']);
    expect(list.find((p) => p.name === 'Zoe').connected).toBe(true);
    expect(JSON.stringify(list)).not.toContain('tok');
    expect(Object.keys(list[0]).sort()).toEqual(['cardCount', 'connected', 'id', 'isHost', 'name']);
  });
});

describe('addHostPlayer', () => {
  it('crea el registro del anfitrión sin token de jugador', () => {
    const r = addHostPlayer(players, 'Tía Carmen', ctx());
    expect(r.ok).toBe(true);
    expect(r.player).toMatchObject({ name: 'Tía Carmen', isHost: true, token: '' });
    expect(findByToken(players, '')).toBeUndefined(); // un token vacío no da acceso a nadie
  });

  it('no puede usar el nombre de ningún jugador, ni siquiera desconectado', () => {
    joinPlayer(players, { name: 'Ana' }, ctx());
    expect(addHostPlayer(players, 'ANA', ctx())).toEqual({ ok: false, code: ERR.NAME_TAKEN });
  });

  it('valida el nombre igual que a los jugadores', () => {
    expect(addHostPlayer(players, '', ctx())).toEqual({ ok: false, code: ERR.NAME_EMPTY });
    expect(addHostPlayer(players, '<i>', ctx())).toEqual({ ok: false, code: ERR.NAME_INVALID });
  });

  it('un jugador no puede tomar el nombre del anfitrión', () => {
    addHostPlayer(players, 'Anfitrión', ctx());
    expect(joinPlayer(players, { name: 'anfitrión' }, ctx())).toEqual({ ok: false, code: ERR.NAME_TAKEN });
  });
});
