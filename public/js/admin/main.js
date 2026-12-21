// @ts-check
// Panel del anfitrión: login, crear/abrir sala, jugadores, expulsar y "Jugar yo también".
import { es } from '../i18n/es.js';
import { C2S, CLOSE, ERR, S2C } from '../shared/protocol.js';
import { isValidRoomCode, normalizeRoomCode, validateName } from '../shared/validate.js';
import { RoomSocket } from '../net/socket.js';
import { applyI18n } from '../ui/i18n-dom.js';
import { renderPlayerList } from '../ui/player-list.js';
import { createCardsPanel } from '../ui/cards-panel.js';
import {
  MAX_BALL_SECONDS, MAX_CARDS_LIMIT, MAX_WILD_BALLS, MIN_BALL_SECONDS, MIN_DRAW_GAP_MS, SPIN_MS, TOTAL_BALLS, WILD_BALL, letterFor,
} from '../shared/constants.js';
import { createDrum, renderBall } from '../ui/drum.js';
import { createBoard } from '../ui/board.js';
import { createVoice } from '../ui/voice.js';
import { createSound } from '../ui/sound.js';
import { createSetupBox } from './setup-box.js';
import { ballPool } from '../shared/patterns.js';
import { createClaimsView } from './claims-view.js';
import { createAnnouncer } from '../ui/announce.js';
import { bingoStateFor, createGameEvents, pausedText } from '../ui/game-events.js';
import { renderHall } from '../ui/hall.js';
import { renderStats } from '../ui/stats.js';
import { mountReactionBar, showReaction } from '../ui/reactions.js';
import { clearAdmin, loadAdmin, loadAdminRoom, saveAdmin, saveAdminRoom } from './session.js';
import { applyDisplayPrefs, mountDisplayPrefs } from '../ui/display-prefs.js';
import { keepScreenOn } from '../ui/wake-lock.js';

applyDisplayPrefs();

/** @param {string} id */
const $ = (id) => /** @type {any} */ (document.getElementById(id));

const ui = {
  login: $('login-screen'),
  loginForm: /** @type {HTMLFormElement} */ ($('login-form')),
  loginUser: /** @type {HTMLInputElement} */ ($('login-user')),
  loginPass: /** @type {HTMLInputElement} */ ($('login-pass')),
  loginError: $('login-error'),
  loginSubmit: /** @type {HTMLButtonElement} */ ($('login-submit')),

  rooms: $('rooms-screen'),
  createBtn: /** @type {HTMLButtonElement} */ ($('create-btn')),
  roomsError: $('rooms-error'),
  openForm: /** @type {HTMLFormElement} */ ($('open-form')),
  openCode: /** @type {HTMLInputElement} */ ($('open-code')),

  panel: $('panel-screen'),
  code: $('panel-code'),
  link: /** @type {HTMLInputElement} */ ($('panel-link')),
  copyBtn: $('copy-btn'),
  hostToggle: /** @type {HTMLInputElement} */ ($('host-toggle')),
  hostNameField: $('host-name-field'),
  hostName: /** @type {HTMLInputElement} */ ($('host-name')),
  hostStatus: $('host-status'),
  hostError: $('host-error'),
  playersCount: $('players-count'),
  playersEmpty: $('players-empty'),
  playersList: $('players-list'),
  panelError: $('panel-error'),
  changeRoom: $('change-room-btn'),
  maxCards: /** @type {HTMLSelectElement} */ ($('max-cards')),
  wildBalls: /** @type {HTMLSelectElement} */ ($('wild-balls')),
  tabs: $('tabs'),
  tabControl: /** @type {HTMLButtonElement} */ ($('tab-control')),
  tabCards: /** @type {HTMLButtonElement} */ ($('tab-cards')),
  paneControl: $('pane-control'),
  paneCards: $('pane-cards'),
  ballSeconds: /** @type {HTMLSelectElement} */ ($('ball-seconds')),
  showHistory: /** @type {HTMLInputElement} */ ($('show-history')),
  allowAutoMark: /** @type {HTMLInputElement} */ ($('allow-auto-mark')),
  showPrize: /** @type {HTMLInputElement} */ ($('show-prize')),
  disqualify: /** @type {HTMLInputElement} */ ($('disqualify')),
  resetRoomBtn: /** @type {HTMLButtonElement} */ ($('reset-room-btn')),
  pauseBtn: /** @type {HTMLButtonElement} */ ($('pause-btn')),
  resumeBtn: /** @type {HTMLButtonElement} */ ($('resume-btn')),
  roundOver: $('round-over'),
  nextRoundBtn: /** @type {HTMLButtonElement} */ ($('next-round-btn')),
  gameStatus: $('game-status'),
  gameLobby: $('game-lobby'),
  gameRunning: $('game-running'),
  startBtn: /** @type {HTMLButtonElement} */ ($('start-btn')),
  drawBtn: /** @type {HTMLButtonElement} */ ($('draw-btn')),
  undoBtn: /** @type {HTMLButtonElement} */ ($('undo-btn')),
  cancelRoundBtn: /** @type {HTMLButtonElement} */ ($('cancel-round-btn')),
  ballCount: $('ball-count'),
  historyList: $('history-list'),
  historyEmpty: $('history-empty'),
  gameError: $('game-error'),
  voiceToggle: /** @type {HTMLInputElement} */ ($('voice-toggle')),

  banner: $('conn-banner'),
  bannerText: $('conn-text'),
};

/** @type {{ code: string, socket: RoomSocket | null, host: { id: string, name: string } | null }} */
const app = { code: '', socket: null, host: null };

const cardsPanel = createCardsPanel($('host-cards'), { send: (msg) => app.socket?.send(msg) });
const voice = createVoice();
const sound = createSound();
// Si el anfitrión juega, la bola sale en la tarjeta del centro (como a los jugadores) para verla desde sus cartones.
const drum = createDrum($('drum'), {
  popup: () => app.host !== null,
  onReveal: (ball) => {
    sound.drop();
    voice.speakBall(ball);
  },
});
const board = createBoard($('board'));
const setupBox = createSetupBox($('setup-box'), { send: (msg) => app.socket?.send(msg) });
const claimsView = createClaimsView($('claims'), { send: (msg) => app.socket?.send(msg) });
const events = createGameEvents(createAnnouncer(), null, sound);

/** Estado de la partida que ve el anfitrión (siempre con historial). */
const game = {
  status: 'lobby',
  round: 0,
  displayMs: 6000,
  total: TOTAL_BALLS,
  /** @type {number[]} */
  history: [],
  /** @type {import('./claims-view.js').AdminClaim[]} */
  claims: [],
  manualPause: false,
  lockedBalls: 0,
  /** @type {import('../ui/pattern-view.js').PatternRef} */
  pattern: { id: 'any-line' },
  lastStage: true,
  coolingDown: false,
};
/** @type {ReturnType<typeof setTimeout> | undefined} */
let drawCooldown;

function renderGame() {
  const running = game.status !== 'lobby';
  const live = game.status === 'playing' || game.status === 'paused';
  const over = game.status === 'round_over';
  const open = game.claims.some((c) => c.status === 'pending' || c.status === 'valid');
  ui.gameLobby.hidden = running;
  ui.gameRunning.hidden = !running;
  ui.roundOver.hidden = !over;
  ui.drawBtn.hidden = over;
  ui.drawBtn.disabled = game.status !== 'playing' || game.coolingDown;
  ui.pauseBtn.hidden = game.status !== 'playing';
  ui.resumeBtn.hidden = game.status !== 'paused' || open;
  ui.cancelRoundBtn.hidden = !live;
  ui.undoBtn.hidden = !live;
  claimsView.update(game.claims, { history: game.history, pattern: game.pattern, lastStage: game.lastStage, running: live });
  ui.gameStatus.textContent =
    game.status === 'playing'
      ? es.game.statusPlaying(game.round, game.history.length)
      : game.status === 'paused'
        ? pausedText(game.round, game.claims)
        : game.status === 'round_over'
          ? es.game.statusOver(game.round)
          : es.game.statusLobby;
  ui.ballCount.textContent = game.history.length ? es.admin.ballCount(game.history.length, game.total) : '';
  ui.historyEmpty.hidden = game.history.length > 0;
  ui.historyList.replaceChildren(
    ...[...game.history].reverse().map((b) => {
      const li = document.createElement('li');
      li.append(renderBall(b, 'small'));
      return li;
    })
  );
  ui.undoBtn.disabled = game.history.length <= game.lockedBalls || open;
  board.update(game.history);
}

/** Bloquea "Sacar bolita" mientras gira el bombo y hasta que el servidor deje sacar otra. */
function startCooldown() {
  game.coolingDown = true;
  ui.drawBtn.disabled = true;
  clearTimeout(drawCooldown);
  drawCooldown = setTimeout(() => {
    game.coolingDown = false;
    renderGame();
  }, Math.max(SPIN_MS, MIN_DRAW_GAP_MS));
}

/** @param {string} code */
const errorText = (code) => /** @type {Record<string, string>} */ (es.errors)[code] ?? es.errors.generic;

// ───────────── Pantallas ─────────────

/** @param {'login' | 'rooms' | 'panel'} which */
function show(which) {
  ui.login.hidden = which !== 'login';
  ui.rooms.hidden = which !== 'rooms';
  ui.panel.hidden = which !== 'panel';
  if (which !== 'panel') ui.banner.hidden = true;
  keepScreenOn(which === 'panel');
}

function showLogin(message = '') {
  app.socket?.stop();
  app.socket = null;
  ui.loginError.textContent = message;
  ui.loginSubmit.disabled = false;
  ui.loginSubmit.textContent = es.admin.login;
  show('login');
  ui.loginUser.focus();
}

function showRooms(message = '') {
  app.socket?.stop();
  app.socket = null;
  app.code = '';
  saveAdminRoom('');
  ui.roomsError.textContent = message;
  show('rooms');
}

// ───────────── Login ─────────────

ui.loginForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  ui.loginError.textContent = '';
  ui.loginSubmit.disabled = true;
  ui.loginSubmit.textContent = es.admin.loggingIn;
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ user: ui.loginUser.value, pass: ui.loginPass.value }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      saveAdmin({ token: data.token, exp: data.exp });
      ui.loginPass.value = '';
      showRooms();
      return;
    }
    ui.loginError.textContent =
      res.status === 503 ? es.admin.notConfigured : res.status === 401 ? es.admin.badCredentials : es.admin.loginFailed;
  } catch {
    ui.loginError.textContent = es.admin.loginFailed;
  }
  ui.loginSubmit.disabled = false;
  ui.loginSubmit.textContent = es.admin.login;
});

for (const btn of document.querySelectorAll('[data-action="logout"]')) {
  btn.addEventListener('click', () => {
    clearAdmin();
    showLogin();
  });
}

// ───────────── Salas ─────────────

ui.createBtn.addEventListener('click', async () => {
  const session = loadAdmin();
  if (!session) return showLogin(es.errors.auth_expired);
  ui.createBtn.disabled = true;
  ui.createBtn.textContent = es.admin.creating;
  ui.roomsError.textContent = '';
  try {
    const res = await fetch('/api/admin/room', { method: 'POST', headers: { Authorization: `Bearer ${session.token}` } });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      clearAdmin();
      return showLogin(errorText(data.error ?? ERR.AUTH_FAILED));
    }
    if (!res.ok || !data.ok) throw new Error();
    openRoom(data.code);
  } catch {
    ui.roomsError.textContent = es.admin.createFailed;
  } finally {
    ui.createBtn.disabled = false;
    ui.createBtn.textContent = es.admin.create;
  }
});

ui.openForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const code = normalizeRoomCode(ui.openCode.value);
  if (!isValidRoomCode(code)) {
    ui.roomsError.textContent = es.join.badRoomCode;
    return;
  }
  openRoom(code);
});

ui.openCode.addEventListener('input', () => (ui.openCode.value = ui.openCode.value.toUpperCase()));
ui.changeRoom.addEventListener('click', () => showRooms());

// ───────────── Panel ─────────────

/** @param {string} code */
function openRoom(code) {
  const session = loadAdmin();
  if (!session) return showLogin(es.errors.auth_expired);
  app.socket?.stop();
  app.code = code;
  app.host = null;
  saveAdminRoom(code);

  const link = `${location.origin}/?sala=${code}`;
  ui.code.textContent = es.admin.roomTitle(code);
  ui.link.value = link;
  ui.panelError.textContent = '';
  ui.hostError.textContent = '';
  ui.playersList.replaceChildren();
  show('panel');

  app.socket = new RoomSocket(code, {
    onOpen() {
      const s = loadAdmin();
      if (!s) return showLogin(es.errors.auth_expired);
      app.socket?.send({ t: C2S.HELLO, role: 'admin', adminToken: s.token });
    },
    onMessage,
    onSendFailed(msg) {
      if (/^(cards\.|mark$|prefs$|bingo\.)/.test(msg.t)) cardsPanel.showError('offline');
      else showGameError('offline');
    },
    onStatus(s) {
      ui.banner.hidden = s === 'open' || s === 'stopped';
      ui.bannerText.textContent = s === 'connecting' ? es.conn.connecting : es.conn.reconnecting;
    },
    onFatal(closeCode) {
      if (closeCode === CLOSE.AUTH) {
        clearAdmin();
        showLogin(es.errors.auth_failed);
      }
    },
  });
  app.socket.connect();
}

/** @param {any} msg */
function onMessage(msg) {
  switch (msg.t) {
    case S2C.WELCOME:
      app.host = msg.you;
      events.setMe(msg.you?.id);
      renderHost();
      break;
    case S2C.STATE:
      ui.hostToggle.checked = Boolean(msg.settings?.hostPlays);
      ui.maxCards.value = String(msg.settings.maxCardsPerPlayer);
      ui.ballSeconds.value = String(msg.settings.ballDisplaySeconds);
      ui.wildBalls.value = String(msg.settings.wildBallsPerRound ?? 0);
      ui.showHistory.checked = msg.settings.showHistoryToPlayers;
      ui.allowAutoMark.checked = msg.settings.allowAutoMark;
      ui.showPrize.checked = msg.settings.showPrizeToPlayers;
      ui.disqualify.checked = msg.settings.disqualifyOnFalseBingo;
      renderHost();
      renderPlayers(msg.players);
      cardsPanel.update({
        cards: msg.cards,
        maxCards: msg.settings.maxCardsPerPlayer,
        status: msg.room.status,
        autoMark: msg.prefs.autoMark,
        allowAutoMark: msg.settings.allowAutoMark,
        pattern: msg.setup.stages[msg.setup.current].pattern,
        bingo: bingoStateFor(msg, app.host?.id),
        wildcards: msg.prefs.wildcards,
      });
      game.pattern = msg.setup.stages[msg.setup.current].pattern;
      game.lastStage = msg.setup.current >= msg.setup.stages.length - 1;
      game.total = ballPool(game.pattern)?.length ?? TOTAL_BALLS;
      game.claims = msg.claims;
      game.manualPause = msg.game.manualPause;
      game.lockedBalls = msg.game.lockedBalls ?? 0;
      setupBox.update(msg.setup, msg.room.status);
      renderHall($('hall'), msg.hall);
      renderStats($('stats'), msg.stats);
      game.status = msg.room.status;
      game.round = msg.room.round;
      game.displayMs = msg.settings.ballDisplaySeconds * 1000;
      game.history = msg.game.history ?? [];
      if (msg.game.last && game.status !== 'lobby') drum.resume(msg.game.last.ball, msg.game.last.agoMs, SPIN_MS, game.displayMs);
      else drum.hide();
      renderGame();
      break;
    case S2C.BALL_DRAWN:
      if (msg.ball === WILD_BALL) events.wildBall(msg.spinMs); // no es un número: no va al historial ni al tablero
      else game.history.push(msg.ball);
      startCooldown();
      drum.spin(msg.ball, msg.spinMs, game.displayMs);
      if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) sound.spin(msg.spinMs);
      renderGame(); // el anfitrión ve la bola en el tablero al instante
      break;
    case S2C.BALL_UNDONE:
      game.history = game.history.filter((b) => b !== msg.ball);
      clearTimeout(drawCooldown);
      game.coolingDown = false;
      drum.hide();
      renderGame();
      break;
    case S2C.CARDS:
      cardsPanel.update({ cards: msg.cards });
      break;
    case S2C.PLAYERS:
      renderPlayers(msg.players);
      break;
    case S2C.CLAIM_NEW:
      events.claimNew(msg);
      if (!msg.claim.auto) selectTab('control'); // a validar
      break;
    case S2C.CLAIM_RESOLVED:
      events.claimResolved(msg);
      break;
    case S2C.STAGE_WON:
      events.stageWon(msg, app.host?.name);
      break;
    case S2C.REACTION:
      showReaction(msg);
      break;
    case S2C.ERROR:
      onError(msg.code, msg.cell, msg.cardId);
      break;
  }
}

/** @type {ReturnType<typeof setTimeout> | undefined} */
let gameErrorTimer;
/** Error pasajero bajo los botones de la partida. @param {string} code */
function showGameError(code) {
  ui.gameError.textContent = errorText(code);
  clearTimeout(gameErrorTimer);
  gameErrorTimer = setTimeout(() => (ui.gameError.textContent = ''), 4000);
}

/** @param {string} code @param {{ row: number, col: number }} [cell] @param {string} [cardId] */
function onError(code, cell, cardId) {
  if (code.startsWith('card') || code === ERR.HOST_NOT_PLAYING || code === ERR.NOT_CALLED || code === ERR.AUTO_MARK_OFF || code === ERR.DISQUALIFIED || code === ERR.CLAIM_EXISTS || code === ERR.NO_WILDCARD || code === ERR.WILD_NOT_NEEDED) {
    return cardsPanel.showError(code, cell, cardId);
  }
  if ([ERR.BAD_PATTERN, ERR.BAD_PRIZE, ERR.PRIZE_TEXT_INVALID, ERR.BAD_STAGE].includes(code)) {
    return setupBox.showError(code);
  }
  if (
    [ERR.TOO_SOON, ERR.NO_BALLS_LEFT, ERR.NOTHING_TO_UNDO, ERR.ROUND_RUNNING, ERR.ROUND_NOT_RUNNING, ERR.ROUND_PAUSED,
      ERR.ROUND_NOT_OVER, ERR.CLAIMS_PENDING, ERR.STAGE_WON, ERR.NO_WINNER, ERR.CLAIM_NOT_FOUND, ERR.CLAIM_NOT_PENDING,
      ERR.CLAIM_AUTO, ERR.TOO_MANY_CLAIMS].includes(code)
  ) {
    return showGameError(code);
  }
  if (code === ERR.AUTH_FAILED || code === ERR.AUTH_EXPIRED) {
    clearAdmin();
    return showLogin(errorText(code));
  }
  if (code === ERR.ROOM_NOT_FOUND) return showRooms(errorText(code));
  if (code.startsWith('name_')) {
    ui.hostToggle.checked = false;
    ui.hostError.textContent = errorText(code);
    renderHost();
    return;
  }
  ui.panelError.textContent = errorText(code);
}

function renderHost() {
  const playing = Boolean(app.host);
  // Pestañas solo si el anfitrión juega; en pantallas anchas se ven las dos columnas a la vez (CSS).
  document.body.dataset.hostPlays = String(playing);
  ui.tabs.hidden = !playing;
  if (!playing) selectTab('control');
  ui.hostNameField.hidden = playing;
  ui.hostStatus.hidden = !playing;
  ui.hostStatus.textContent = playing ? es.admin.hostPlaying(app.host?.name ?? '') : '';
  if (playing) ui.hostError.textContent = '';
}

/** @param {import('../ui/player-list.js').PublicPlayer[]} players */
function renderPlayers(players) {
  ui.playersEmpty.hidden = players.length > 0;
  renderPlayerList(ui.playersList, ui.playersCount, players, {
    meId: app.host?.id,
    onKick(p) {
      if (!confirm(es.admin.kickConfirm(p.name))) return;
      ui.panelError.textContent = '';
      app.socket?.send({ t: C2S.PLAYER_KICK, playerId: p.id });
    },
  });
}

ui.hostToggle.addEventListener('change', () => {
  ui.hostError.textContent = '';
  if (ui.hostToggle.checked) {
    const v = validateName(ui.hostName.value);
    if (!v.ok) {
      ui.hostToggle.checked = false;
      ui.hostError.textContent = errorText(v.code);
      ui.hostName.focus();
      return;
    }
    app.socket?.send({ t: C2S.HOST_PLAY, enabled: true, name: v.name });
  } else {
    // Con la ronda en marcha se le retiran los cartones (PLAN §3.8): pedir confirmación.
    if ((game.status === 'playing' || game.status === 'paused') && !confirm(es.admin.hostStopConfirm)) {
      ui.hostToggle.checked = true;
      return;
    }
    app.socket?.send({ t: C2S.HOST_PLAY, enabled: false });
  }
});

/** @param {'control' | 'cards'} which */
function selectTab(which) {
  const cards = which === 'cards';
  ui.tabControl.setAttribute('aria-selected', String(!cards));
  ui.tabCards.setAttribute('aria-selected', String(cards));
  ui.tabControl.tabIndex = cards ? -1 : 0;
  ui.tabCards.tabIndex = cards ? 0 : -1;
  ui.paneControl.hidden = cards;
  ui.paneCards.hidden = !cards;
}

ui.tabControl.addEventListener('click', () => selectTab('control'));
ui.tabCards.addEventListener('click', () => selectTab('cards'));
ui.tabs.addEventListener('keydown', (/** @type {KeyboardEvent} */ ev) => {
  if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
  const toCards = ui.tabControl.getAttribute('aria-selected') === 'true';
  selectTab(toCards ? 'cards' : 'control');
  (toCards ? ui.tabCards : ui.tabControl).focus();
});

ui.wildBalls.addEventListener('change', () => {
  app.socket?.send({ t: C2S.SETTINGS_UPDATE, wildBallsPerRound: Number(ui.wildBalls.value) });
});
ui.maxCards.addEventListener('change', () => {
  app.socket?.send({ t: C2S.SETTINGS_UPDATE, maxCardsPerPlayer: Number(ui.maxCards.value) });
});
ui.ballSeconds.addEventListener('change', () => {
  app.socket?.send({ t: C2S.SETTINGS_UPDATE, ballDisplaySeconds: Number(ui.ballSeconds.value) });
});
ui.allowAutoMark.addEventListener('change', () => {
  app.socket?.send({ t: C2S.SETTINGS_UPDATE, allowAutoMark: ui.allowAutoMark.checked });
});
ui.showPrize.addEventListener('change', () => {
  app.socket?.send({ t: C2S.SETTINGS_UPDATE, showPrizeToPlayers: ui.showPrize.checked });
});
ui.disqualify.addEventListener('change', () => {
  app.socket?.send({ t: C2S.SETTINGS_UPDATE, disqualifyOnFalseBingo: ui.disqualify.checked });
});
ui.resetRoomBtn.addEventListener('click', () => {
  if (!confirm(es.admin.resetConfirm)) return;
  app.socket?.send({ t: C2S.ROOM_RESET });
});
ui.pauseBtn.addEventListener('click', () => app.socket?.send({ t: C2S.ROUND_PAUSE }));
ui.resumeBtn.addEventListener('click', () => app.socket?.send({ t: C2S.ROUND_RESUME }));
ui.nextRoundBtn.addEventListener('click', () => app.socket?.send({ t: C2S.ROUND_NEXT }));
ui.showHistory.addEventListener('change', () => {
  app.socket?.send({ t: C2S.SETTINGS_UPDATE, showHistoryToPlayers: ui.showHistory.checked });
});

ui.startBtn.addEventListener('click', () => {
  ui.gameError.textContent = '';
  app.socket?.send({ t: C2S.ROUND_START });
});
ui.drawBtn.addEventListener('click', () => {
  ui.gameError.textContent = '';
  startCooldown(); // evita el doble clic ya en el cliente; el servidor lo comprueba igual
  app.socket?.send({ t: C2S.BALL_DRAW });
});
ui.undoBtn.addEventListener('click', () => {
  const last = game.history.at(-1);
  if (last === undefined) return;
  if (!confirm(es.admin.undoConfirm(es.game.ballLabel(letterFor(last), last)))) return;
  app.socket?.send({ t: C2S.BALL_UNDO });
});
ui.cancelRoundBtn.addEventListener('click', () => {
  if (!confirm(es.admin.cancelConfirm)) return;
  app.socket?.send({ t: C2S.ROUND_CANCEL });
});
ui.voiceToggle.addEventListener('change', () => voice.setEnabled(ui.voiceToggle.checked));
const soundToggle = /** @type {HTMLInputElement} */ ($('sound-toggle'));
soundToggle.checked = sound.enabled;
soundToggle.addEventListener('change', () => sound.setEnabled(soundToggle.checked));

// Vista TV: ventana nueva de la misma pestaña (hereda la sesión de sessionStorage).
$('tv-btn').addEventListener('click', () => {
  window.open(`/tv?sala=${encodeURIComponent(app.code)}`, 'bingo-tv');
});
ui.copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(ui.link.value);
  } catch {
    ui.link.select(); // sin permiso de portapapeles: al menos dejarlo seleccionado
  }
  ui.copyBtn.textContent = es.admin.copied;
  setTimeout(() => (ui.copyBtn.textContent = es.admin.copy), 1500);
});

// ───────────── Arranque ─────────────

applyI18n(es);
mountDisplayPrefs(/** @type {HTMLElement} */ (document.getElementById('display-prefs')));
ui.hostName.value = es.admin.hostDefaultName;
ui.maxCards.replaceChildren(
  ...Array.from({ length: MAX_CARDS_LIMIT }, (_, i) => new Option(String(i + 1), String(i + 1)))
);
ui.ballSeconds.replaceChildren(
  ...Array.from({ length: MAX_BALL_SECONDS - MIN_BALL_SECONDS + 1 }, (_, i) => {
    const s = String(MIN_BALL_SECONDS + i);
    return new Option(s, s);
  })
);
ui.wildBalls.replaceChildren(
  ...Array.from({ length: MAX_WILD_BALLS + 1 }, (_, i) => new Option(i === 0 ? es.wild.settingNone : String(i), String(i)))
);
mountReactionBar($('reactions'), { send: (msg) => app.socket?.send(msg) });
ui.voiceToggle.checked = voice.enabled;
ui.voiceToggle.disabled = !voice.supported;
renderGame();

if (!loadAdmin()) showLogin();
else if (isValidRoomCode(loadAdminRoom())) openRoom(loadAdminRoom());
else showRooms();
