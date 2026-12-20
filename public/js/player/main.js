// @ts-check
// Pantalla del jugador: entrar a una sala y ver quién está.
import { es } from '../i18n/es.js';
import { C2S, CLOSE, ERR, S2C } from '../shared/protocol.js';
import { isValidRoomCode, normalizeRoomCode, validateName } from '../shared/validate.js';
import { RoomSocket } from '../net/socket.js';
import { applyI18n } from '../ui/i18n-dom.js';
import { renderPlayerList } from '../ui/player-list.js';
import { createCardsPanel } from '../ui/cards-panel.js';
import { clearSession, lastRoom, loadSession, saveSession } from './session.js';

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
}

function showLobby() {
  ui.join.hidden = true;
  ui.lobby.hidden = false;
  ui.lobbyRoom.textContent = es.lobby.roomTitle(app.code);
  ui.lobbyHello.textContent = es.lobby.hello(app.me?.name ?? app.name);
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
      saveSession(app.code, { token: msg.playerToken, name: msg.you.name });
      setRoomInUrl(app.code);
      showLobby();
      break;
    case S2C.STATE:
      renderPlayers(msg.players);
      cardsPanel.update({
        cards: msg.cards,
        maxCards: msg.settings.maxCardsPerPlayer,
        locked: msg.room.status !== 'lobby',
      });
      break;
    case S2C.CARDS:
      cardsPanel.update({ cards: msg.cards });
      break;
    case S2C.PLAYERS:
      renderPlayers(msg.players);
      break;
    case S2C.ERROR:
      onError(msg.code, msg.cell);
      break;
  }
}

/** @param {string} code @param {{ row: number, col: number }} [cell] */
function onError(code, cell) {
  if (code === ERR.SESSION_REPLACED) return; // lo gestiona onFatal
  if (code.startsWith('card')) return cardsPanel.showError(code, cell);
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
