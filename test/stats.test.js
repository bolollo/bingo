import { describe, it, expect } from 'vitest';
import { newStats, recordFalse, recordStageWin, recordRoundEnd, statsView } from '../src/stats.js';

const ana = { playerId: 'ana', name: 'Ana', isHost: false };
const beto = { playerId: 'beto', name: 'Beto', isHost: false };
const tia = { playerId: 'tia', name: 'Tía Carmen', isHost: true };

describe('estadísticas de la sesión', () => {
  it('empiezan vacías', () => {
    expect(statsView(newStats())).toEqual({
      rounds: 0, balls: 0, wildUsed: 0, topWinners: [], topFalses: [], fastest: null, hot: null,
    });
  });

  it('cuentan ganadores, falsos y el bingo más rápido', () => {
    const s = newStats();
    recordFalse(s, { ...beto, status: 'false' });
    recordFalse(s, { ...beto, status: 'false' });
    recordFalse(s, { ...ana, status: 'valid' }); // no cuenta
    recordStageWin(s, { round: 1, winners: [ana, tia] }, [
      { ...ana, status: 'valid', completedAt: 12 },
      { ...tia, status: 'valid', completedAt: 9 },
      { ...beto, status: 'false', completedAt: null },
    ]);
    recordStageWin(s, { round: 2, winners: [ana] }, [{ ...ana, status: 'valid', completedAt: 20 }]);
    const v = statsView(s);
    expect(v.topWinners).toEqual([
      { name: 'Ana', isHost: false, n: 2 },
      { name: 'Tía Carmen', isHost: true, n: 1 },
    ]);
    expect(v.topFalses).toEqual([{ name: 'Beto', isHost: false, n: 2 }]);
    expect(v.fastest).toEqual({ name: 'Tía Carmen', isHost: true, balls: 9, round: 1 });
  });

  it('las rondas suman bolas, comodines y la bola que más sale', () => {
    const s = newStats();
    recordRoundEnd(s, [5, 7, 9], [{ wild: [{}] }, { wild: [] }, {}]);
    expect(statsView(s).hot).toBeNull(); // con una ronda, ninguna repite
    recordRoundEnd(s, [7, 9, 40], [{ wild: [{}, {}] }]);
    const v = statsView(s);
    expect(v).toMatchObject({ rounds: 2, balls: 6, wildUsed: 3 });
    expect(v.hot).toEqual({ balls: [7, 9], times: 2 });
  });

  it('se queda con el último nombre de cada jugador y solo enseña los 3 primeros', () => {
    const s = newStats();
    for (const [id, n] of [['a', 1], ['b', 2], ['c', 3], ['d', 4]]) {
      for (let i = 0; i < n; i++) recordFalse(s, { playerId: id, name: id.toUpperCase(), isHost: false, status: 'false' });
    }
    recordFalse(s, { playerId: 'd', name: 'Dani', isHost: false, status: 'false' });
    expect(statsView(s).topFalses.map((p) => p.name)).toEqual(['Dani', 'C', 'B']);
  });
});
