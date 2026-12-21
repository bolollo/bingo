// @ts-check
// Pantalla del jugador: entrar a una sala y ver quién está.
import { es } from '../i18n/es.js';
import { C2S, CLOSE, ERR, S2C } from '../shared/protocol.js';
import { isValidRoomCode, normalizeRoomCode, validateName } from '../shared/validate.js';
import { RoomSocket } from '../net/socket.js';
import { applyI18n } from '../ui/i18n-dom.js';
import { renderPlayerList } from '../ui/player-list.js';
import { createCardsPanel } from '../ui/cards-panel.js';
import { createDrum, renderBall } from '../ui/drum.js';
import { createVoice } from '../ui/voice.js';
import { createSound } from '../ui/sound.js';
import { SPIN_MS, WILD_BALL } from '../shared/constants.js';
import { createRoundInfo } from '../ui/pattern-view.js';
import { createAnnouncer } from '../ui/announce.js';
import { bingoStateFor, createGameEvents, pausedText } from '../ui/game-events.js';
import { renderHall } from '../ui/hall.js';
import { renderStats } from '../ui/stats.js';
import { mountReactionBar, showReaction } from '../ui/reactions.js';
import { clearSession, lastRoom, loadSession, saveSession } from './session.js';
import { applyDisplayPrefs, mountDisplayPrefs } from '../ui/display-prefs.js';
import { keepScreenOn } from '../ui/wake-lock.js';

applyDisplayPrefs();

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

const ui = {
  join: $('join-screen'),
  form: /** @type {HTMLFormElement} */ ($('join-form')),
  room: /** @type {HTMLInputElement} */ ($('join-room')),
  name: /** @type {HTMLInputElement} */ ($('join-name')),
  error: $('join-error'),
  submit: /** @type {HTMLButtonElement} */ ($('join-submit')),
  lobby: $('lobby-screen'),
  lobbyRoom: $('lobby-room'),
  lobbyHello: $('lobby-hello'),
  playersCount: $('players-count'),
  playersList: $('players-list'),
  leave: $('leave-btn'),
  banner: $('conn-banner'),
  bannerText: $('conn-text'),
  bannerAction: /** @type {HTMLButtonElement} */ ($('conn-action')),
};

const cardsPanel = createCardsPanel($('cards-panel'), { send: (msg) => app.socket?.send(msg) });
const voice = createVoice();
const sound = createSound();
// La bola sale en una tarjeta en el centro: se ve aunque se esté mirando el cartón.
const drum = createDrum($('drum'), {
  popup: () => true,
  onReveal: (ball) => {
    sound.drop();
    voice.speakBall(ball);
  },
});
const roundInfo = createRoundInfo($('round-info'));
const events = createGameEvents(createAnnouncer(), null, sound);
const hallBox = $('hall');
mountReactionBar($('reactions'), { send: (msg) => app.socket?.send(msg) });
const statusLine = $('status-line');
const historyBox = $('history');
const historyList = $('history-list');
const voiceToggle = /** @type {HTMLInputElement} */ ($('voice-toggle'));

/** Lo que el jugador sabe de la partida. */
const game = {
  status: 'lobby',
  round: 0,
  count: 0,
  displayMs: 6000,
  /** @type {number[] | null} null si el anfitrión no comparte el historial */
  history: null,
  /** @type {import('../ui/game-events.js').PublicClaim[]} bingos de la etapa en curso */
  claims: [],
  /** Etapas cuyo premio es sorpresa para este jugador: al ganarse, la ruleta lo revela. */
  /** @type {Set<number>} */
  hiddenPrizes: new Set(),
};

function renderStatus() {
  statusLine.textContent =
    game.status === 'playing'
      ? es.game.statusPlaying(game.round, game.count)
      : game.status === 'paused'
        ? pausedText(game.round, game.claims)
        : game.status === 'round_over'
          ? es.game.statusOver(game.round)
          : es.game.statusLobby;
  historyBox.hidden = !game.history || game.history.length === 0;
  if (game.history) historyList.replaceChildren(...[...game.history].reverse().map((b) => {
    const li = document.createElement('li');
    li.append(renderBall(b, 'small'));
    return li;
  }));
}

/** Errores que significan "no pudiste entrar": se vuelve al formulario. */
const JOIN_ERRORS = new Set([
  ERR.NAME_EMPTY, ERR.NAME_TOO_LONG, ERR.NAME_INVALID, ERR.NAME_TAKEN, ERR.ROOM_FULL, ERR.UNKNOWN_PLAYER, ERR.ROOM_NOT_FOUND,
  ERR.KICKED,
]);
/** Errores tras los que la sesión guardada ya no sirve. */
const DROP_SESSION = new Set([ERR.UNKNOWN_PLAYER, ERR.ROOM_NOT_FOUND, ERR.KICKED]);

/** @type {{ code: string, name: string, me: { id: string, name: string } | null, socket: RoomSocket | null }} */
const app = { code: '', name: '', me: null, socket: null };

/** @param {string} code */
const errorText = (code) => /** @type {Record<string, string>} */ (es.errors)[code] ?? es.errors.generic;

// ───────────── Pantallas ─────────────

function showJoin(errorCode = '') {
  ui.lobby.hidden = true;
  ui.join.hidden = false;
  ui.error.textContent = errorCode ? errorText(errorCode) : '';
  ui.submit.disabled = false;
  ui.submit.textContent = es.join.submit;
  hideBanner();
  keepScreenOn(false);
}

function showLobby() {
  ui.join.hidden = true;
  ui.lobby.hidden = false;
  ui.lobbyRoom.textContent = es.lobby.roomTitle(app.code);
  ui.lobbyHello.textContent = es.lobby.hello(app.me?.name ?? app.name);
  keepScreenOn(true); // que el móvil no se apague mientras se juega
}

/** @param {string} text @param {{ label: string, onClick: () => void }} [action] */
function showBanner(text, action) {
  ui.banner.hidden = false;
  ui.bannerText.textContent = text;
  ui.bannerAction.hidden = !action;
  if (action) {
    ui.bannerAction.textContent = action.label;
    ui.bannerAction.onclick = action.onClick;
  }
}

function hideBanner() {
  ui.banner.hidden = true;
}

/** @param {import('../ui/player-list.js').PublicPlayer[]} players */
function renderPlayers(players) {
  renderPlayerList(ui.playersList, ui.playersCount, players, { meId: app.me?.id });
}

// ───────────── Conexión ─────────────

/** @param {string} code @param {string} name */
function connect(code, name) {
  app.socket?.stop();
  app.code = code;
  app.name = name;
  app.me = null;

  app.socket = new RoomSocket(code, {
    onOpen() {
      const session = loadSession(code);
      app.socket?.send({
        t: C2S.HELLO,
        role: 'player',
        name: session?.name ?? app.name,
        ...(session ? { playerToken: session.token } : {}),
      });
    },
    onMessage,
    // Sin conexión, lo que el jugador toca no llega: decírselo junto a sus cartones (el aviso de arriba ya dice que se reconecta).
    onSendFailed() {
      if (app.me) cardsPanel.showError('offline');
    },
    onStatus(s) {
      if (s === 'reconnecting' && app.me) showBanner(es.conn.reconnecting);
      else if (s === 'open') hideBanner();
    },
    onFatal(closeCode) {
      if (closeCode === CLOSE.SESSION_REPLACED) showReplaced();
    },
  });
  app.socket.connect();
}

/** @param {any} msg */
function onMessage(msg) {
  switch (msg.t) {
    case S2C.WELCOME:
      app.me = msg.you;
      events.setMe(msg.you.id);
      saveSession(app.code, { token: msg.playerToken, name: msg.you.name });
      setRoomInUrl(app.code);
      showLobby();
      break;
    case S2C.STATE: {
      renderPlayers(msg.players);
      cardsPanel.update({
        cards: msg.cards,
        maxCards: msg.settings.maxCardsPerPlayer,
        status: msg.room.status,
        autoMark: msg.prefs.autoMark,
        allowAutoMark: msg.settings.allowAutoMark,
        pattern: msg.setup.stages[msg.setup.current].pattern,
        bingo: bingoStateFor(msg, app.me?.id),
        wildcards: msg.prefs.wildcards,
      });
      roundInfo.update(msg.setup, msg.room.status);
      renderHall(hallBox, msg.hall);
      renderStats($('stats'), msg.stats);
      game.hiddenPrizes = new Set(
        msg.setup.stages.flatMap((/** @type {{ prize: { kind: string } | null }} */ st, /** @type {number} */ i) => (st.prize?.kind === 'hidden' ? [i] : []))
      );
      game.claims = msg.claims;
      const wasRound = game.round;
      game.status = msg.room.status;
      game.round = msg.room.round;
      game.count = msg.game.count;
      game.displayMs = msg.settings.ballDisplaySeconds * 1000;
      game.history = msg.game.history ?? null;
      // Al entrar o reconectar: retomar la bola que se esté mostrando ahora mismo.
      if (msg.game.last && game.status !== 'lobby') drum.resume(msg.game.last.ball, msg.game.last.agoMs, SPIN_MS, game.displayMs);
      else if (game.status === 'lobby' || wasRound !== game.round) drum.hide();
      renderStatus();
      break;
    }
    case S2C.BALL_DRAWN:
      game.count = msg.count;
      if (msg.ball === WILD_BALL) events.wildBall(msg.spinMs);
      else if (game.history) game.history.push(msg.ball);
      drum.spin(msg.ball, msg.spinMs, game.displayMs);
      if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) sound.spin(msg.spinMs);
      // El historial se actualiza al revelar la bola, no antes, para no estropear la sorpresa.
      setTimeout(renderStatus, msg.spinMs);
      break;
    case S2C.BALL_UNDONE:
      game.count = msg.count;
      if (game.history) game.history = game.history.filter((b) => b !== msg.ball);
      drum.hide();
      renderStatus();
      break;
    case S2C.CARDS:
      cardsPanel.update({ cards: msg.cards });
      break;
    case S2C.PLAYERS:
      renderPlayers(msg.players);
      break;
    case S2C.CLAIM_NEW:
      events.claimNew(msg);
      break;
    case S2C.CLAIM_RESOLVED:
      events.claimResolved(msg);
      break;
    case S2C.STAGE_WON:
      events.stageWon(msg, app.me?.name, { roulette: game.hiddenPrizes.has(msg.stage) });
      break;
    case S2C.REACTION:
      showReaction(msg);
      break;
    case S2C.ERROR:
      onError(msg.code, msg.cell, msg.cardId);
      break;
  }
}

/** @param {string} code @param {{ row: number, col: number }} [cell] @param {string} [cardId] */
function onError(code, cell, cardId) {
  if (code === ERR.SESSION_REPLACED) return; // lo gestiona onFatal
  if (code.startsWith('card') || code.startsWith('claim') || [ERR.NOT_CALLED, ERR.ROUND_NOT_RUNNING, ERR.AUTO_MARK_OFF, ERR.DISQUALIFIED, ERR.TOO_MANY_CLAIMS, ERR.NO_WILDCARD, ERR.WILD_NOT_NEEDED].includes(code)) {
    return cardsPanel.showError(code, cell, cardId);
  }
  if (JOIN_ERRORS.has(code)) {
    app.socket?.stop();
    app.socket = null;
    if (DROP_SESSION.has(code)) clearSession(app.code);
    ui.room.value = app.code;
    ui.name.value = code === ERR.KICKED ? '' : app.name;
    showJoin(code);
    return;
  }
  console.warn('Error del servidor:', code);
}

function showReplaced() {
  app.socket = null;
  showBanner(es.conn.replaced, {
    label: es.conn.useHere,
    onClick: () => {
      hideBanner();
      connect(app.code, app.name);
    },
  });
}

/** @param {string} code */
function setRoomInUrl(code) {
  const url = new URL(location.href);
  url.searchParams.set('sala', code);
  history.replaceState(null, '', url);
}

// ───────────── Eventos ─────────────

ui.form.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const code = normalizeRoomCode(ui.room.value);
  ui.room.value = code;
  if (!isValidRoomCode(code)) {
    ui.error.textContent = es.join.badRoomCode;
    ui.room.focus();
    return;
  }
  const v = validateName(ui.name.value);
  if (!v.ok) {
    ui.error.textContent = errorText(v.code);
    ui.name.focus();
    return;
  }
  // Si en este navegador ya había una sesión con OTRO nombre en esa sala, se descarta:
  // el jugador eligió entrar con este nombre.
  const prev = loadSession(code);
  if (prev && prev.name.toLocaleLowerCase('es') !== v.name.toLocaleLowerCase('es')) clearSession(code);

  ui.error.textContent = '';
  ui.submit.disabled = true;
  ui.submit.textContent = es.join.connecting;
  connect(code, v.name);
});

ui.room.addEventListener('input', () => {
  const pos = ui.room.selectionStart;
  ui.room.value = ui.room.value.toUpperCase();
  ui.room.setSelectionRange(pos, pos);
});

ui.leave.addEventListener('click', () => {
  if (!confirm(es.lobby.leaveConfirm)) return;
  const socket = app.socket;
  app.socket = null;
  socket?.send({ t: C2S.LEAVE });
  // El servidor cierra el socket; por si no llega, se para igualmente.
  setTimeout(() => socket?.stop(), 500);
  clearSession(app.code);
  app.me = null;
  ui.room.value = app.code;
  ui.name.value = '';
  showJoin();
});

// ───────────── Arranque ─────────────

applyI18n(es);
mountDisplayPrefs($('display-prefs'));
voiceToggle.checked = voice.enabled;
voiceToggle.disabled = !voice.supported;
if (!voice.supported) voiceToggle.title = es.game.voiceUnsupported;
voiceToggle.addEventListener('change', () => voice.setEnabled(voiceToggle.checked));
const soundToggle = /** @type {HTMLInputElement} */ ($('sound-toggle'));
soundToggle.checked = sound.enabled;
soundToggle.addEventListener('change', () => sound.setEnabled(soundToggle.checked));
renderStatus();
const fromUrl = normalizeRoomCode(new URL(location.href).searchParams.get('sala') ?? '');
const initialCode = isValidRoomCode(fromUrl) ? fromUrl : lastRoom();
const saved = initialCode ? loadSession(initialCode) : null;

if (saved) {
  // Reconexión automática con la identidad guardada.
  ui.room.value = initialCode;
  ui.name.value = saved.name;
  showBanner(es.conn.connecting);
  connect(initialCode, saved.name);
} else {
  ui.room.value = initialCode;
  showJoin();
  (initialCode ? ui.name : ui.room).focus();
}
