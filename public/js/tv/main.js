// @ts-check
// Vista para compartir pantalla en la videollamada: bombo, bola, figura y premio, avisos y Salón de la Fama.
// Se conecta con la sesión del anfitrión (abierta desde su panel) pero no envía nada, y muestra solo lo que
// pueden ver los jugadores: el historial si el anfitrión lo permite, y el premio si es visible.
import { es } from '../i18n/es.js';
import { C2S, S2C } from '../shared/protocol.js';
import { isValidRoomCode, normalizeRoomCode } from '../shared/validate.js';
import { SPIN_MS, WILD_BALL } from '../shared/constants.js';
import { RoomSocket } from '../net/socket.js';
import { applyI18n } from '../ui/i18n-dom.js';
import { createDrum, renderBall } from '../ui/drum.js';
import { createRoundInfo } from '../ui/pattern-view.js';
import { createAnnouncer } from '../ui/announce.js';
import { createGameEvents, pausedText } from '../ui/game-events.js';
import { renderHall } from '../ui/hall.js';
import { renderStats } from '../ui/stats.js';
import { showReaction } from '../ui/reactions.js';
import { createSound } from '../ui/sound.js';
import { loadAdmin, loadAdminRoom } from '../admin/session.js';
import { applyDisplayPrefs } from '../ui/display-prefs.js';
import { keepScreenOn } from '../ui/wake-lock.js';

applyDisplayPrefs(); // la misma letra y contraste que eligió el anfitrión en este ordenador

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

applyI18n(es);
document.title = es.tv.title;
const sound = createSound();
const drum = createDrum($('drum'), { onReveal: () => sound.drop() });
const roundInfo = createRoundInfo($('round-info'));
const events = createGameEvents(createAnnouncer(), null, sound);
const status = $('tv-status');
const historyBox = $('tv-history');
const historyList = $('tv-history-list');
const soundToggle = /** @type {HTMLInputElement} */ ($('sound-toggle'));
soundToggle.checked = sound.enabled;
soundToggle.addEventListener('change', () => sound.setEnabled(soundToggle.checked));

const LAST_BALLS = 10;
const game = {
  status: 'lobby',
  round: 0,
  displayMs: 6000,
  /** @type {number[]} */
  history: [],
  showHistory: false,
  showPrize: false,
  /** @type {any[]} */
  claims: [],
};

function render() {
  status.textContent =
    game.status === 'playing'
      ? es.game.statusPlaying(game.round, game.history.length)
      : game.status === 'paused'
        ? pausedText(game.round, game.claims)
        : game.status === 'round_over'
          ? es.game.statusOver(game.round)
          : es.game.statusLobby;
  historyBox.hidden = !game.showHistory || game.history.length === 0;
  historyList.replaceChildren(
    ...game.history
      .slice(-LAST_BALLS)
      .reverse()
      .map((b) => {
        const li = document.createElement('li');
        li.append(renderBall(b, 'small'));
        return li;
      })
  );
}

/**
 * La TV es lo que ven los jugadores en la llamada: el premio de una etapa solo se enseña si el
 * anfitrión lo permite o si esa etapa ya tiene ganador (igual que el servidor hace con los jugadores).
 * @param {any} msg
 */
function playerSetup(msg) {
  const { stages, current } = msg.setup;
  return {
    current,
    stages: stages.map((/** @type {any} */ st, /** @type {number} */ i) => ({
      pattern: st.pattern,
      prize:
        msg.settings.showPrizeToPlayers || !st.prize || i < current || msg.room.status === 'round_over'
          ? st.prize
          : { kind: 'hidden' },
    })),
  };
}

/** @param {any} msg */
function onMessage(msg) {
  switch (msg.t) {
    case S2C.STATE:
      game.status = msg.room.status;
      game.round = msg.room.round;
      game.displayMs = msg.settings.ballDisplaySeconds * 1000;
      game.history = msg.game.history ?? [];
      game.showHistory = msg.settings.showHistoryToPlayers;
      game.showPrize = msg.settings.showPrizeToPlayers;
      game.claims = msg.claims;
      roundInfo.update(playerSetup(msg), msg.room.status);
      renderHall($('hall'), msg.hall);
      renderStats($('stats'), msg.stats);
      if (msg.game.last && game.status !== 'lobby') drum.resume(msg.game.last.ball, msg.game.last.agoMs, SPIN_MS, game.displayMs);
      else drum.hide();
      render();
      break;
    case S2C.BALL_DRAWN:
      drum.spin(msg.ball, msg.spinMs, game.displayMs);
      if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) sound.spin(msg.spinMs);
      if (msg.ball === WILD_BALL) {
        events.wildBall(msg.spinMs);
        break;
      }
      // Como en los móviles de los jugadores: la bola entra en la lista al revelarse.
      setTimeout(() => {
        game.history.push(msg.ball);
        render();
      }, msg.spinMs);
      break;
    case S2C.BALL_UNDONE:
      game.history = game.history.filter((b) => b !== msg.ball);
      drum.hide();
      render();
      break;
    case S2C.CLAIM_NEW:
      events.claimNew(msg);
      break;
    case S2C.CLAIM_RESOLVED:
      events.claimResolved(msg);
      break;
    case S2C.STAGE_WON:
      // La TV muestra lo que ven los jugadores: si el premio era sorpresa, la ruleta lo revela.
      events.stageWon(msg, undefined, { roulette: !game.showPrize });
      break;
    case S2C.REACTION:
      showReaction(msg);
      break;
    case S2C.ERROR:
      if (msg.fatal) status.textContent = es.errors[/** @type {keyof typeof es.errors} */ (msg.code)] ?? es.errors.generic;
      break;
  }
}

const admin = loadAdmin();
const code = normalizeRoomCode(new URLSearchParams(location.search).get('sala') ?? loadAdminRoom());
if (!admin || !isValidRoomCode(code)) {
  status.textContent = es.tv.noSession;
} else {
  status.textContent = es.tv.connecting;
  $('tv-join').textContent = es.tv.joinHint(`${location.host}/?sala=${code}`);
  const socket = new RoomSocket(code, {
    onOpen: () => socket.send({ t: C2S.HELLO, role: 'admin', adminToken: admin.token }),
    onMessage,
  });
  socket.connect();
  keepScreenOn(true);
}
