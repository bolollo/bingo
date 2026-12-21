import { describe, it, expect, beforeEach } from 'vitest';
import { stateBody, publicClaim, adminClaim } from '../src/room-view.js';
import { newRoomState } from '../src/room-state.js';

const GRID = [
  [1, 16, 31, 46, 61],
  [2, 17, 32, 47, 62],
  [3, 18, 0, 48, 63],
  [4, 19, 34, 49, 64],
  [5, 20, 35, 50, 65],
];

let room;
beforeEach(() => {
  room = newRoomState('BCDF', 0);
  room.players = {
    ana: { id: 'ana', name: 'Ana', token: 'a'.repeat(32) },
    beto: { id: 'beto', name: 'Beto', token: 'b'.repeat(32) },
  };
  room.cards = {
    c1: { id: 'c1', ownerId: 'ana', grid: GRID, marks: [] },
    c2: { id: 'c2', ownerId: 'beto', grid: GRID.map((r) => r.map((n) => (n ? n : 0))), marks: [] },
  };
  room.status = 'playing';
  room.round = 1;
  room.balls = [1, 16, 31];
  room.lastDrawAt = 10_000;
  room.stages = [
    { pattern: { id: 'row-1' }, prize: { kind: 'custom', text: 'Una hallaca' } },
    { pattern: { id: 'full' }, prize: { kind: 'catalog', id: 'feast-hallaca' } },
  ];
  room.claims = [
    { id: 'k1', playerId: 'ana', name: 'Ana', isHost: false, cardId: 'c1', grid: GRID, stage: 0, ballCount: 3, completedAt: null, status: 'pending', auto: false },
  ];
});

const json = (o) => JSON.stringify(o);

describe('stateBody para un jugador', () => {
  it('nunca incluye tokens, cartones ajenos, historial oculto ni datos de admin', () => {
    const body = stateBody(room, 'player', 'ana', [], 12_000);
    const text = json(body);
    expect(text).not.toContain('a'.repeat(32));
    expect(text).not.toContain('b'.repeat(32));
    expect(body.cards.map((c) => c.id)).toEqual(['c1']);
    expect(body.game).not.toHaveProperty('history');
    expect(body.game).not.toHaveProperty('lockedBalls');
    expect(Object.keys(body.settings).sort()).toEqual(['allowAutoMark', 'ballDisplaySeconds', 'maxCardsPerPlayer', 'showHistoryToPlayers', 'wildBallsPerRound']);
    // El bingo cantado sin el cartón ni el cálculo del servidor.
    expect(body.claims[0]).toEqual(publicClaim(room.claims[0]));
    expect(body.claims[0]).not.toHaveProperty('grid');
    expect(body.claims[0]).not.toHaveProperty('completedAt');
  });

  it('el premio sorpresa no sale del servidor hasta que esa etapa tiene ganador', () => {
    let body = stateBody(room, 'player', 'ana', [], 0);
    expect(body.setup.stages.map((s) => s.prize)).toEqual([{ kind: 'hidden' }, { kind: 'hidden' }]);
    expect(json(body)).not.toContain('Una hallaca');
    room.stageIndex = 1; // etapa 1 cerrada
    body = stateBody(room, 'player', 'ana', [], 0);
    expect(body.setup.stages[0].prize).toEqual({ kind: 'custom', text: 'Una hallaca' });
    expect(body.setup.stages[1].prize).toEqual({ kind: 'hidden' });
    room.status = 'round_over';
    expect(stateBody(room, 'player', 'ana', [], 0).setup.stages[1].prize).toEqual({ kind: 'catalog', id: 'feast-hallaca' });
  });

  it('con los ajustes activados ve el premio y el historial', () => {
    room.settings.showPrizeToPlayers = true;
    room.settings.showHistoryToPlayers = true;
    const body = stateBody(room, 'player', 'beto', [], 0);
    expect(body.setup.stages[0].prize).toEqual({ kind: 'custom', text: 'Una hallaca' });
    expect(body.game.history).toEqual([1, 16, 31]);
    expect(body.cards.map((c) => c.id)).toEqual(['c2']);
  });

  it('calcula cuánto hace de la última bola con el reloj del servidor', () => {
    expect(stateBody(room, 'player', 'ana', [], 12_500).game.last).toEqual({ ball: 31, agoMs: 2500 });
    expect(stateBody(room, 'player', 'ana', [], 5).game.last.agoMs).toBe(0);
    room.balls = [];
    expect(stateBody(room, 'player', 'ana', [], 5).game.last).toBeNull();
  });

  it('marca si ese jugador está descalificado', () => {
    room.disqualified = ['beto'];
    expect(stateBody(room, 'player', 'beto', [], 0).game.disqualified).toBe(true);
    expect(stateBody(room, 'player', 'ana', [], 0).game.disqualified).toBe(false);
  });
});

describe('stateBody para el admin', () => {
  it('ve todos los ajustes, el historial, los premios y el cálculo de cada bingo', () => {
    const body = stateBody(room, 'admin', null, [], 0);
    expect(body.settings).toEqual(room.settings);
    expect(body.game.history).toEqual([1, 16, 31]);
    expect(body.game.lockedBalls).toBe(0);
    expect(body.setup.stages[0].prize).toEqual({ kind: 'custom', text: 'Una hallaca' });
    expect(body.cards).toEqual([]); // no juega: ningún cartón
    expect(body.claims[0]).toMatchObject({ cardId: 'c1', ballCount: 3, completedAt: null, currentCount: 3 });
    expect(json(body)).not.toContain('a'.repeat(32));
  });

  it('adminClaim resalta las casillas ganadoras con las bolas cantadas', () => {
    room.balls = [1, 16, 31, 46, 61];
    const c = adminClaim(room, room.claims[0]);
    expect(c.cells).toEqual([0, 1, 2, 3, 4]);
  });
});
