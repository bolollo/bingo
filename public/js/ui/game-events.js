// @ts-check
// Traducción de los mensajes de bingo del servidor a avisos y textos de estado.
// Lo usan la pantalla del jugador y el panel del anfitrión.
import { es } from '../i18n/es.js';
import { patternName, prizeText } from './pattern-view.js';
import { showRoulette } from './roulette.js';

/** @typedef {{ id: string, playerId: string, name: string, isHost: boolean, status: 'pending' | 'valid' | 'false', auto: boolean, disqualified: boolean }} PublicClaim */

/**
 * Estado del botón "¡BINGO!" para este jugador.
 * @param {{ claims: PublicClaim[], game: { disqualified?: boolean } }} state
 * @param {string | null | undefined} meId
 * @returns {'open' | 'pending' | 'won' | 'disqualified'}
 */
export function bingoStateFor(state, meId) {
  if (state.game.disqualified) return 'disqualified';
  const mine = state.claims.filter((c) => c.playerId === meId);
  if (mine.some((c) => c.status === 'pending')) return 'pending';
  if (mine.some((c) => c.status === 'valid')) return 'won';
  return 'open';
}

/**
 * Texto de estado con la partida en pausa.
 * @param {number} round
 * @param {PublicClaim[]} claims
 */
export function pausedText(round, claims) {
  const pending = claims.filter((c) => c.status === 'pending');
  if (pending.length) return es.game.statusVerifying(pending.map((c) => c.name).join(es.hall.and));
  if (claims.some((c) => c.status === 'valid')) return es.game.statusWinnerPending;
  return es.game.statusPaused(round);
}

/**
 * @param {ReturnType<typeof import('./announce.js').createAnnouncer>} announcer
 * @param {string | null | undefined} meId
 * @param {ReturnType<typeof import('./sound.js').createSound>} [sound]
 */
export function createGameEvents(announcer, meId, sound) {
  let me = meId;
  return {
    /** @param {string | null | undefined} id */
    setMe(id) {
      me = id;
    },

    /** @param {{ claim: PublicClaim }} msg */
    claimNew({ claim }) {
      sound?.bingo();
      if (claim.auto) return; // el del anfitrión llega resuelto enseguida (claimResolved)
      announcer.show({
        title: claim.playerId === me ? es.bingo.claimedYou : es.bingo.claimed(claim.name),
        lines: [es.bingo.verifying],
        tone: 'info',
      });
    },

    /** @param {{ claim: PublicClaim }} msg */
    claimResolved({ claim }) {
      const ok = claim.status === 'valid';
      // Un bingo válido se celebra con la fanfarria al anunciar el ganador; aquí, solo un aviso corto.
      setTimeout(() => (ok ? sound?.valid() : sound?.falso()), claim.auto ? 1200 : 0);
      const title = claim.auto
        ? ok
          ? es.bingo.hostValid(claim.name)
          : es.bingo.hostFalse(claim.name)
        : ok
          ? es.bingo.valid(claim.name)
          : es.bingo.falseBingo(claim.name);
      announcer.show({ title, lines: !ok && claim.disqualified ? [es.bingo.falseOut(claim.name)] : [], tone: ok ? 'ok' : 'bad' });
    },

    /**
     * @param {{ stage: number, stages: number, last: boolean, winners: { name: string }[], prize: import('./pattern-view.js').Prize,
     *   next: { pattern: import('./pattern-view.js').PatternRef } | null }} msg
     * @param {string} [meName]
     * @param {{ roulette?: boolean }} [opts] roulette: el premio era sorpresa para esta pantalla → antes, la ruleta
     */
    stageWon(msg, meName, { roulette = false } = {}) {
      const names = msg.winners.map((w) => w.name);
      const iWon = meName !== undefined && names.includes(meName);
      const announce = () => {
        sound?.fanfare();
        announcer.show({
          title: es.bingo.stageWonTitle(msg.stage, msg.stages),
          lines: [
            iWon ? es.bingo.youWon : '',
            names.length > 1 ? es.bingo.winnersTie(names.join(es.hall.and)) : es.bingo.winnersOne(names[0] ?? ''),
            `${es.round.prizeLabel}: ${prizeText(msg.prize)}`,
            msg.next ? es.bingo.nextStage(patternName(msg.next.pattern)) : es.bingo.roundEnd,
          ],
          tone: 'win',
          sticky: true,
          confetti: true,
        });
      };
      if (roulette && msg.prize) showRoulette(msg.prize, { onDone: announce, sound });
      else announce();
    },

    /** Bola comodín del bombo: se avisa cuando se revela (tras el giro). @param {number} delayMs */
    wildBall(delayMs) {
      setTimeout(() => announcer.show({ title: es.wild.announceTitle, lines: [es.wild.announceBody], tone: 'ok' }), delayMs);
    },
  };
}
