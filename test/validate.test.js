import { describe, it, expect } from 'vitest';
import {
  validateName, nameKey, normalizeRoomCode, isValidRoomCode, parseClientMessage, NAME_MAX, ROOM_CODE_ALPHABET,
} from '../public/js/shared/validate.js';
import { ERR, MAX_MESSAGE_CHARS } from '../public/js/shared/protocol.js';

describe('validateName', () => {
  it('acepta nombres normales y los normaliza', () => {
    expect(validateName('María')).toEqual({ ok: true, name: 'María' });
    expect(validateName('  Tío   Pepe  ')).toEqual({ ok: true, name: 'Tío Pepe' });
    expect(validateName('Abuela 🎄')).toEqual({ ok: true, name: 'Abuela 🎄' });
    expect(validateName('Familia 👨‍👩‍👧').ok).toBe(true); // emoji con ZWJ
  });

  it('convierte saltos y separadores de línea en espacios', () => {
    expect(validateName('Ana\nMaría')).toEqual({ ok: true, name: 'Ana María' });
    expect(validateName('a\u2028b')).toEqual({ ok: true, name: 'a b' });
  });

  it('unifica formas Unicode equivalentes (NFC)', () => {
    const decomposed = 'Mari\u0301a'; // i + acento combinante
    const r = validateName(decomposed);
    expect(r.ok && r.name).toBe('María');
  });

  it('rechaza vacíos o que no son texto', () => {
    for (const bad of ['', '   ', '\n\t', undefined, null, 42, {}]) {
      expect(validateName(bad)).toEqual({ ok: false, code: ERR.NAME_EMPTY });
    }
  });

  it('respeta el máximo de 24 caracteres (contando emojis como uno)', () => {
    expect(validateName('a'.repeat(NAME_MAX)).ok).toBe(true);
    expect(validateName('a'.repeat(NAME_MAX + 1))).toEqual({ ok: false, code: ERR.NAME_TOO_LONG });
    expect(validateName('🎄'.repeat(NAME_MAX)).ok).toBe(true);
    expect(validateName('x'.repeat(10_000))).toEqual({ ok: false, code: ERR.NAME_TOO_LONG });
  });

  it('rechaza HTML y caracteres de control o de dirección', () => {
    for (const bad of ['<b>Ana</b>', 'Ana<', 'a>b', 'Ana\u0000', 'Ana\u202Eloco', 'Ana\u200B', 'Ana\uE000']) {
      expect(validateName(bad)).toEqual({ ok: false, code: ERR.NAME_INVALID });
    }
  });
});

describe('nameKey', () => {
  it('compara sin distinguir mayúsculas', () => {
    expect(nameKey('MARÍA')).toBe(nameKey('maría'));
    expect(nameKey('María')).not.toBe(nameKey('Maria'));
  });
});

describe('códigos de sala', () => {
  it('normaliza a mayúsculas y quita espacios', () => {
    expect(normalizeRoomCode(' bk tr ')).toBe('BKTR');
    expect(normalizeRoomCode(null)).toBe('');
  });

  it('solo acepta 4 consonantes del alfabeto', () => {
    expect(isValidRoomCode('BKTR')).toBe(true);
    for (const bad of ['BKT', 'BKTRS', 'bktr', 'BKTA', 'BKTO', 'BKTI', 'BKTL', 'BKT1', '', null]) {
      expect(isValidRoomCode(bad)).toBe(false);
    }
  });

  it('el alfabeto no tiene vocales ni letras ambiguas', () => {
    expect(ROOM_CODE_ALPHABET).not.toMatch(/[AEIOUILQ0-9]/);
    expect(new Set(ROOM_CODE_ALPHABET).size).toBe(ROOM_CODE_ALPHABET.length);
  });
});

describe('parseClientMessage', () => {
  const token = 'a'.repeat(32);
  const ok = (o) => parseClientMessage(JSON.stringify(o));

  it('acepta hello válidos', () => {
    expect(ok({ t: 'hello', role: 'player', name: 'Ana' }).ok).toBe(true);
    expect(ok({ t: 'hello', role: 'player', playerToken: token }).ok).toBe(true);
    expect(ok({ t: 'hello', role: 'player', name: 'Ana', playerToken: token }).ok).toBe(true);
    expect(ok({ t: 'leave' }).ok).toBe(true);
  });

  it('rechaza mensajes mal formados', () => {
    expect(parseClientMessage('no json')).toEqual({ ok: false, code: ERR.BAD_MESSAGE });
    expect(parseClientMessage(new ArrayBuffer(4))).toEqual({ ok: false, code: ERR.BAD_MESSAGE });
    for (const bad of [null, [], 'x', 1, {}, { t: 1 }]) {
      expect(ok(bad)).toEqual({ ok: false, code: ERR.BAD_MESSAGE });
    }
  });

  it('rechaza tipos desconocidos, incluidos nombres heredados de Object', () => {
    expect(ok({ t: 'bingo.fake' })).toEqual({ ok: false, code: ERR.UNKNOWN_TYPE });
    expect(ok({ t: 'toString' })).toEqual({ ok: false, code: ERR.UNKNOWN_TYPE });
    expect(ok({ t: '__proto__' })).toEqual({ ok: false, code: ERR.UNKNOWN_TYPE });
  });

  it('rechaza campos de más, roles no permitidos y tokens raros', () => {
    const bad = { ok: false, code: ERR.BAD_MESSAGE };
    expect(ok({ t: 'hello', role: 'admin', name: 'Ana' })).toEqual(bad);
    expect(ok({ t: 'hello', role: 'player' })).toEqual(bad); // ni nombre ni token
    expect(ok({ t: 'hello', role: 'player', name: 'Ana', extra: 1 })).toEqual(bad);
    expect(ok({ t: 'hello', role: 'player', playerToken: 'ABC' })).toEqual(bad);
    expect(ok({ t: 'hello', role: 'player', name: 5 })).toEqual(bad);
    expect(ok({ t: 'leave', x: 1 })).toEqual(bad);
  });

  it('rechaza mensajes demasiado grandes', () => {
    const big = JSON.stringify({ t: 'hello', role: 'player', name: 'a'.repeat(MAX_MESSAGE_CHARS) });
    expect(parseClientMessage(big)).toEqual({ ok: false, code: ERR.MESSAGE_TOO_LARGE });
  });

  it('valida los mensajes de admin', () => {
    const tok = 'v1.' + 'a'.repeat(40) + '.' + 'b'.repeat(43);
    expect(ok({ t: 'hello', role: 'admin', adminToken: tok }).ok).toBe(true);
    expect(ok({ t: 'hello', role: 'admin', adminToken: 'x' }).ok).toBe(false);
    expect(ok({ t: 'hello', role: 'admin', adminToken: tok, name: 'Ana' }).ok).toBe(false);
    expect(ok({ t: 'hello', role: 'player', name: 'Ana', adminToken: tok }).ok).toBe(false);

    expect(ok({ t: 'player.kick', playerId: '0123456789abcdef' }).ok).toBe(true);
    expect(ok({ t: 'player.kick', playerId: 'nope' }).ok).toBe(false);
    expect(ok({ t: 'player.kick' }).ok).toBe(false);

    expect(ok({ t: 'host.play', enabled: true, name: 'Tía Carmen' }).ok).toBe(true);
    expect(ok({ t: 'host.play', enabled: true }).ok).toBe(false); // activar exige nombre
    expect(ok({ t: 'host.play', enabled: false }).ok).toBe(true);
    expect(ok({ t: 'host.play', enabled: 'sí', name: 'x' }).ok).toBe(false);
  });

  it('valida la forma de los mensajes de cartones', () => {
    const G = [[1, 16, 31, 46, 61], [2, 17, 32, 47, 62], [3, 18, 0, 48, 63], [4, 19, 34, 49, 64], [5, 20, 35, 50, 65]];
    const P = G.map((r) => r.map((v, i) => (i % 2 ? null : v)));
    expect(ok({ t: 'cards.random', count: 1 }).ok).toBe(true);
    expect(ok({ t: 'cards.random', count: 10 }).ok).toBe(true);
    for (const count of [0, 11, 1.5, '2', undefined]) expect(ok({ t: 'cards.random', count }).ok).toBe(false);

    expect(ok({ t: 'cards.manual', grid: G }).ok).toBe(true);
    expect(ok({ t: 'cards.manual', grid: P }).ok).toBe(false); // manual no admite vacíos
    expect(ok({ t: 'cards.manual', grid: G.slice(0, 4) }).ok).toBe(false);
    expect(ok({ t: 'cards.manual', grid: G.map((r) => r.map((v) => v + 100)) }).ok).toBe(false);
    expect(ok({ t: 'cards.manual', grid: G.map((r) => r.map(String)) }).ok).toBe(false);

    expect(ok({ t: 'cards.mixed', fixed: P }).ok).toBe(true);
    expect(ok({ t: 'cards.mixed', fixed: [[null]] }).ok).toBe(false);

    expect(ok({ t: 'cards.remove', cardId: '0a1b2c3d' }).ok).toBe(true);
    expect(ok({ t: 'cards.regenerate', cardId: '0a1b2c3d' }).ok).toBe(true);
    expect(ok({ t: 'cards.remove', cardId: '../x' }).ok).toBe(false);
  });

  it('valida settings.update', () => {
    expect(ok({ t: 'settings.update', maxCardsPerPlayer: 6 }).ok).toBe(true);
    expect(ok({ t: 'settings.update' }).ok).toBe(false); // vacío
    expect(ok({ t: 'settings.update', maxCardsPerPlayer: 0 }).ok).toBe(false);
    expect(ok({ t: 'settings.update', maxCardsPerPlayer: 11 }).ok).toBe(false);
    expect(ok({ t: 'settings.update', hostPlays: true }).ok).toBe(false); // solo vía host.play
  });

  it('valida marcado, preferencias y mensajes de ronda', () => {
    expect(ok({ t: 'mark', cardId: '0a1b2c3d', row: 0, col: 4, on: true }).ok).toBe(true);
    expect(ok({ t: 'mark', cardId: '0a1b2c3d', row: 5, col: 0, on: true }).ok).toBe(false);
    expect(ok({ t: 'mark', cardId: '0a1b2c3d', row: 0, col: 0 }).ok).toBe(false);
    expect(ok({ t: 'prefs', autoMark: true }).ok).toBe(true);
    expect(ok({ t: 'prefs', autoMark: 1 }).ok).toBe(false);
    for (const t of ['round.start', 'round.cancel', 'ball.draw', 'ball.undo']) {
      expect(ok({ t }).ok, t).toBe(true);
      expect(ok({ t, ball: 7 }).ok, t).toBe(false); // nadie elige la bola
    }
    expect(ok({ t: 'settings.update', ballDisplaySeconds: 3 }).ok).toBe(true);
    expect(ok({ t: 'settings.update', ballDisplaySeconds: 16 }).ok).toBe(false);
    expect(ok({ t: 'settings.update', showHistoryToPlayers: true }).ok).toBe(true);
    expect(ok({ t: 'settings.update', showHistoryToPlayers: 'sí' }).ok).toBe(false);
  });

  it('valida pattern.set y prize.set', () => {
    expect(ok({ t: 'pattern.set', id: 'tree' }).ok).toBe(true);
    expect(ok({ t: 'pattern.set', id: 'custom', cells: [0, 1] }).ok).toBe(true);
    expect(ok({ t: 'pattern.set', id: 'custom' }).ok).toBe(false);
    expect(ok({ t: 'pattern.set', id: 'tree', cells: [0] }).ok).toBe(false);
    expect(ok({ t: 'pattern.set', id: 'x'.repeat(40) }).ok).toBe(false);
    expect(ok({ t: 'prize.set', id: 'feast-hallaca' }).ok).toBe(true);
    expect(ok({ t: 'prize.set', text: 'Un abrazo' }).ok).toBe(true);
    expect(ok({ t: 'prize.set', surprise: true }).ok).toBe(true);
    expect(ok({ t: 'prize.set', clear: true }).ok).toBe(true);
    expect(ok({ t: 'prize.set' }).ok).toBe(false);
    expect(ok({ t: 'prize.set', id: 'a', text: 'b' }).ok).toBe(false); // solo una forma
    expect(ok({ t: 'prize.set', surprise: false }).ok).toBe(false);
  });

  it('settings.update acepta allowAutoMark y showPrizeToPlayers; pattern.set acepta fast', () => {
    expect(ok({ t: 'settings.update', allowAutoMark: true }).ok).toBe(true);
    expect(ok({ t: 'settings.update', showPrizeToPlayers: false }).ok).toBe(true);
    expect(ok({ t: 'settings.update', allowAutoMark: 'si' }).ok).toBe(false);
    expect(ok({ t: 'pattern.set', id: 'col-g', fast: false }).ok).toBe(true);
    expect(ok({ t: 'pattern.set', id: 'col-g', fast: 1 }).ok).toBe(false);
  });

  it('mensajes de la Fase 6', () => {
    expect(ok({ t: 'bingo.claim', cardId: 'abcd1234' }).ok).toBe(true);
    expect(ok({ t: 'bingo.claim', cardId: 'x' }).ok).toBe(false);
    expect(ok({ t: 'claim.resolve', claimId: 'abcd1234', valid: true }).ok).toBe(true);
    expect(ok({ t: 'claim.resolve', claimId: 'abcd1234' }).ok).toBe(false);
    expect(ok({ t: 'stages.set', count: 3 }).ok).toBe(true);
    expect(ok({ t: 'stages.set', count: 4 }).ok).toBe(false);
    expect(ok({ t: 'pattern.set', stage: 2, id: 'full' }).ok).toBe(true);
    expect(ok({ t: 'pattern.set', stage: 3, id: 'full' }).ok).toBe(false);
    expect(ok({ t: 'prize.set', stage: 1, clear: true }).ok).toBe(true);
    expect(ok({ t: 'prize.set', stage: 1 }).ok).toBe(false);
    for (const t of ['stage.close', 'round.pause', 'round.resume', 'round.next', 'room.reset']) {
      expect(ok({ t }).ok, t).toBe(true);
      expect(ok({ t, x: 1 }).ok, t).toBe(false);
    }
    expect(ok({ t: 'settings.update', disqualifyOnFalseBingo: true }).ok).toBe(true);
  });
});

describe('mensajes de la Fase 10', () => {
  const ok = (m) => parseClientMessage(JSON.stringify(m)).ok;
  it('react: solo el índice de una reacción conocida', () => {
    expect(ok({ t: 'react', e: 0 })).toBe(true);
    expect(ok({ t: 'react', e: 5 })).toBe(true);
    expect(ok({ t: 'react', e: 6 })).toBe(false);
    expect(ok({ t: 'react', e: '🎉' })).toBe(false);
    expect(ok({ t: 'react', e: 0, name: 'x' })).toBe(false);
  });
  it('wildcard.use: cartón y casilla', () => {
    expect(ok({ t: 'wildcard.use', cardId: 'abcd1234', row: 0, col: 4 })).toBe(true);
    expect(ok({ t: 'wildcard.use', cardId: 'abcd1234', row: 5, col: 0 })).toBe(false);
    expect(ok({ t: 'wildcard.use', cardId: 'abcd1234', row: 0, col: 0, on: true })).toBe(false);
  });
  it('settings.update: bolas comodín 0-3', () => {
    expect(ok({ t: 'settings.update', wildBallsPerRound: 0 })).toBe(true);
    expect(ok({ t: 'settings.update', wildBallsPerRound: 3 })).toBe(true);
    expect(ok({ t: 'settings.update', wildBallsPerRound: 4 })).toBe(false);
  });
});
