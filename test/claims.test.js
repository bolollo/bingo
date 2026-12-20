import { describe, it, expect, beforeEach } from 'vitest';
import {
  claimBingo, resolveClaim, closeStage, pauseRound, resumeRound, nextRound, resetRoom, dropPendingClaims,
  stageClaims, MAX_CLAIMS_PER_ROUND,
} from '../src/claims.js';
import { startRound, drawBall, undoBall, cancelRound } from '../src/game-ops.js';
import { ERR } from '../public/js/shared/protocol.js';

// Cartones: Ana completa la fila 1 con 1,16,31,46,61. Beto tiene la misma fila 1 (empate posible).
const GA = [
  [1, 16, 31, 46, 61],
  [2, 17, 32, 47, 62],
  [3, 18, 0, 48, 63],
  [4, 19, 34, 49, 64],
  [5, 20, 35, 50, 65],
];
const GB2 = [
  [1, 16, 31, 46, 61],
  [6, 21, 36, 51, 66],
  [7, 22, 0, 52, 67],
  [8, 23, 37, 53, 68],
  [9, 24, 38, 54, 69],
];

let room;
let seq;
const newId = () => (++seq).toString(16).padStart(8, '0');
let t;
/** Saca exactamente esa bola (inyectando el azar). */
function draw(ball) {
  const left = Array.from({ length: 75 }, (_, i) => i + 1).filter((n) => !room.balls.includes(n));
  t += 5000;
  return drawBall(room, t, () => left.indexOf(ball));
}

beforeEach(() => {
  seq = 0;
  t = 1_000_000;
  room = {
    status: 'lobby',
    round: 0,
    balls: [],
    lastDrawAt: 0,
    players: {
      ana: { name: 'Ana' },
      beto: { name: 'Beto' },
      host: { name: 'Tía Rosa', isHost: true },
    },
    cards: {
      a1: { id: 'a1', ownerId: 'ana', grid: GA, marks: [] },
      a2: { id: 'a2', ownerId: 'ana', grid: GB2, marks: [] },
      b1: { id: 'b1', ownerId: 'beto', grid: GB2, marks: [] },
      h1: { id: 'h1', ownerId: 'host', grid: GA, marks: [] },
    },
    stages: [{ pattern: { id: 'row-1' }, prize: { kind: 'catalog', id: 'feast-hallaca' } }],
    stageIndex: 0,
    claims: [],
    disqualified: [],
    manualPause: false,
    lockedBalls: 0,
    hall: [],
    settings: {},
  };
  startRound(room);
});

const fillRow1 = () => [1, 16, 31, 46, 61].forEach(draw);

describe('cantar bingo', () => {
  it('pausa la partida y calcula "completado en la bola #X, actual #Y"', () => {
    draw(70);
    fillRow1();
    draw(75);
    const r = claimBingo(room, 'ana', 'a1', newId, false);
    expect(r.ok).toBe(true);
    expect(r.claim).toMatchObject({ playerId: 'ana', name: 'Ana', status: 'pending', completedAt: 6, ballCount: 7, auto: false });
    expect(room.status).toBe('paused');
    expect(draw(2)).toEqual({ ok: false, code: ERR.ROUND_PAUSED });
  });

  it('un bingo incompleto también se registra (lo decide el anfitrión) con completedAt null', () => {
    draw(1);
    const r = claimBingo(room, 'ana', 'a1', newId, false);
    expect(r.claim.completedAt).toBeNull();
  });

  it('errores: fuera de ronda, cartón ajeno, reclamación repetida', () => {
    const lobby = { ...room, status: 'lobby' };
    expect(claimBingo(lobby, 'ana', 'a1', newId, false)).toEqual({ ok: false, code: ERR.ROUND_NOT_RUNNING });
    expect(claimBingo(room, 'ana', 'b1', newId, false)).toEqual({ ok: false, code: ERR.CARD_NOT_FOUND });
    expect(claimBingo(room, 'nadie', 'a1', newId, false)).toEqual({ ok: false, code: ERR.CARD_NOT_FOUND });
    claimBingo(room, 'ana', 'a1', newId, false);
    expect(claimBingo(room, 'ana', 'a2', newId, false)).toEqual({ ok: false, code: ERR.CLAIM_EXISTS });
  });

  it('tope de reclamaciones por ronda', () => {
    room.claims = Array.from({ length: MAX_CLAIMS_PER_ROUND }, (_, i) => ({ id: String(i), playerId: 'x', stage: 5, status: 'false' }));
    expect(claimBingo(room, 'ana', 'a1', newId, false)).toEqual({ ok: false, code: ERR.TOO_MANY_CLAIMS });
  });
});

describe('resolver', () => {
  it('falso: la partida sigue sola; sin descalificar puede volver a cantar', () => {
    draw(1);
    const { claim } = claimBingo(room, 'ana', 'a1', newId, false);
    expect(resolveClaim(room, claim.id, false, false).ok).toBe(true);
    expect(room.status).toBe('playing');
    expect(claimBingo(room, 'ana', 'a1', newId, false).ok).toBe(true);
  });

  it('falso con descalificación: no puede volver a cantar en esta ronda (sí en la siguiente)', () => {
    draw(1);
    const { claim } = claimBingo(room, 'ana', 'a1', newId, false);
    resolveClaim(room, claim.id, false, true);
    expect(claim.disqualified).toBe(true);
    expect(claimBingo(room, 'ana', 'a1', newId, true)).toEqual({ ok: false, code: ERR.DISQUALIFIED });
    cancelRound(room);
    startRound(room);
    expect(room.disqualified).toEqual([]);
  });

  it('no se resuelve dos veces ni una que no existe', () => {
    draw(1);
    const { claim } = claimBingo(room, 'ana', 'a1', newId, false);
    resolveClaim(room, claim.id, true, false);
    expect(resolveClaim(room, claim.id, false, false)).toEqual({ ok: false, code: ERR.CLAIM_NOT_PENDING });
    expect(resolveClaim(room, 'ffffffff', true, false)).toEqual({ ok: false, code: ERR.CLAIM_NOT_FOUND });
  });

  it('válido: sigue en pausa hasta que el anfitrión cierra la etapa; no se puede reanudar ni deshacer', () => {
    fillRow1();
    const { claim } = claimBingo(room, 'ana', 'a1', newId, false);
    resolveClaim(room, claim.id, true, false);
    expect(room.status).toBe('paused');
    expect(resumeRound(room)).toEqual({ ok: false, code: ERR.STAGE_WON });
    expect(undoBall(room)).toEqual({ ok: false, code: ERR.CLAIMS_PENDING });
  });
});

describe('reclamaciones concurrentes y empates', () => {
  it('dos a la vez: se revisan por orden; cerrar exige que no quede ninguna pendiente', () => {
    fillRow1();
    const c1 = claimBingo(room, 'ana', 'a1', newId, false).claim;
    const c2 = claimBingo(room, 'beto', 'b1', newId, false).claim;
    expect(stageClaims(room).map((c) => c.id)).toEqual([c1.id, c2.id]);
    resolveClaim(room, c1.id, true, false);
    expect(closeStage(room)).toEqual({ ok: false, code: ERR.CLAIMS_PENDING });
    resolveClaim(room, c2.id, true, false);
    const r = closeStage(room);
    expect(r.ok).toBe(true);
    expect(r.entry.winners.map((w) => w.name)).toEqual(['Ana', 'Beto']); // empate: premio compartido
    expect(r.last).toBe(true);
    expect(room.status).toBe('round_over');
    expect(room.hall).toHaveLength(1);
  });

  it('un jugador con dos cartones ganadores cuenta una vez', () => {
    fillRow1();
    const c1 = claimBingo(room, 'ana', 'a1', newId, false).claim;
    resolveClaim(room, c1.id, true, false);
    const c2 = claimBingo(room, 'ana', 'a2', newId, false).claim;
    resolveClaim(room, c2.id, true, false);
    expect(closeStage(room).entry.winners).toHaveLength(1);
  });

  it('una falsa y otra válida: hay ganador', () => {
    fillRow1();
    const c1 = claimBingo(room, 'ana', 'a1', newId, false).claim;
    const c2 = claimBingo(room, 'beto', 'b1', newId, false).claim;
    resolveClaim(room, c1.id, false, false);
    expect(room.status).toBe('paused');
    resolveClaim(room, c2.id, true, false);
    expect(closeStage(room).entry.winners.map((w) => w.name)).toEqual(['Beto']);
  });

  it('cerrar sin ningún válido → no_winner', () => {
    draw(1);
    expect(closeStage(room)).toEqual({ ok: false, code: ERR.NO_WINNER });
  });
});

describe('bingo del anfitrión', () => {
  it('válido: lo resuelve el servidor y el anfitrión no puede tocarlo', () => {
    fillRow1();
    const { claim } = claimBingo(room, 'host', 'h1', newId, false);
    expect(claim).toMatchObject({ status: 'valid', auto: true, isHost: true });
    expect(room.status).toBe('paused');
    expect(resolveClaim(room, claim.id, false, false)).toEqual({ ok: false, code: ERR.CLAIM_AUTO });
  });

  it('falso: se anuncia y la partida ni se para; con descalificación, queda fuera', () => {
    draw(1);
    const { claim } = claimBingo(room, 'host', 'h1', newId, true);
    expect(claim.status).toBe('false');
    expect(room.status).toBe('playing');
    expect(room.disqualified).toEqual(['host']);
  });

  it('empate anfitrión + jugador', () => {
    fillRow1();
    claimBingo(room, 'host', 'h1', newId, false);
    const c = claimBingo(room, 'ana', 'a1', newId, false).claim;
    resolveClaim(room, c.id, true, false);
    expect(closeStage(room).entry.winners.map((w) => w.name)).toEqual(['Tía Rosa', 'Ana']);
  });
});

describe('etapas (premios intermedios)', () => {
  beforeEach(() => {
    room.stages = [
      { pattern: { id: 'row-1' }, prize: { kind: 'catalog', id: 'feast-hallaca' } },
      { pattern: { id: 'full' }, prize: { kind: 'catalog', id: 'title-hallaca' } },
    ];
  });

  it('cerrar la etapa 1 sigue con las mismas bolas en la etapa 2', () => {
    fillRow1();
    const c = claimBingo(room, 'ana', 'a1', newId, false).claim;
    resolveClaim(room, c.id, true, false);
    const r = closeStage(room);
    expect(r).toMatchObject({ ok: true, last: false });
    expect(room).toMatchObject({ status: 'playing', stageIndex: 1, lockedBalls: 5 });
    expect(room.balls).toHaveLength(5);
    // Las bolas de la etapa cerrada no se deshacen.
    expect(undoBall(room)).toEqual({ ok: false, code: ERR.NOTHING_TO_UNDO });
    draw(70);
    expect(undoBall(room).ok).toBe(true);
    // En la etapa 2, el bingo de la fila ya no vale (la figura es cartón lleno).
    const c2 = claimBingo(room, 'ana', 'a1', newId, false).claim;
    expect(c2).toMatchObject({ stage: 1, completedAt: null });
  });

  it('la ronda termina al cerrar la última etapa; luego, nueva ronda', () => {
    fillRow1();
    resolveClaim(room, claimBingo(room, 'ana', 'a1', newId, false).claim.id, true, false);
    closeStage(room);
    for (const n of GA.flat().filter((n) => n && !room.balls.includes(n))) draw(n);
    const c = claimBingo(room, 'beto', 'b1', newId, false); // Beto aún no tiene cartón lleno
    resolveClaim(room, c.claim.id, false, false);
    resolveClaim(room, claimBingo(room, 'ana', 'a1', newId, false).claim.id, true, false);
    const r = closeStage(room);
    expect(r).toMatchObject({ ok: true, last: true });
    expect(room.status).toBe('round_over');
    expect(room.hall.map((h) => [h.stage, h.winners[0].name, h.prize.id])).toEqual([[0, 'Ana', 'feast-hallaca'], [1, 'Ana', 'title-hallaca']]);
    expect(claimBingo(room, 'ana', 'a1', newId, false)).toEqual({ ok: false, code: ERR.ROUND_NOT_RUNNING });
    expect(cancelRound(room)).toEqual({ ok: false, code: ERR.ROUND_NOT_RUNNING });
    expect(nextRound(room).ok).toBe(true);
    expect(room).toMatchObject({ status: 'lobby', stageIndex: 0, balls: [], claims: [] });
    expect(room.hall).toHaveLength(2); // el Salón de la Fama se conserva
  });
});

describe('estados de la sala', () => {
  it('pausa manual: no se reanuda sola al resolver un bingo falso', () => {
    draw(1);
    pauseRound(room);
    const { claim } = claimBingo(room, 'ana', 'a1', newId, false);
    resolveClaim(room, claim.id, false, false);
    expect(room.status).toBe('paused');
    expect(resumeRound(room).ok).toBe(true);
    expect(room.status).toBe('playing');
  });

  it('reanudar con un bingo pendiente → claims_pending; pausar fuera de ronda → round_not_running', () => {
    draw(1);
    claimBingo(room, 'ana', 'a1', newId, false);
    expect(resumeRound(room)).toEqual({ ok: false, code: ERR.CLAIMS_PENDING });
    expect(undoBall(room)).toEqual({ ok: false, code: ERR.CLAIMS_PENDING });
    expect(pauseRound({ ...room, status: 'lobby' })).toEqual({ ok: false, code: ERR.ROUND_NOT_RUNNING });
    expect(nextRound(room)).toEqual({ ok: false, code: ERR.ROUND_NOT_OVER });
  });

  it('si quien cantó sale de la sala, su reclamación desaparece y la partida sigue', () => {
    draw(1);
    claimBingo(room, 'ana', 'a1', newId, false);
    expect(dropPendingClaims(room, 'ana')).toBe(true);
    expect(room.status).toBe('playing');
    expect(dropPendingClaims(room, 'ana')).toBe(false);
  });

  it('reiniciar sala: ronda 0, sin Salón de la Fama, cartones intactos', () => {
    fillRow1();
    resolveClaim(room, claimBingo(room, 'ana', 'a1', newId, false).claim.id, true, false);
    closeStage(room);
    resetRoom(room);
    expect(room).toMatchObject({ status: 'lobby', round: 0, hall: [], balls: [], claims: [] });
    expect(Object.keys(room.cards)).toHaveLength(4);
  });
});
