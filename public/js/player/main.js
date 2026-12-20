// @ts-check
// Pantalla del jugador: entrar a una sala y ver quién está.
import { es } from '../i18n/es.js';
import { C2S, CLOSE, ERR, S2C } from '../shared/protocol.js';
import { isValidRoomCode, normalizeRoomCode, validateName } from '../shared/validate.js';
import { RoomSocket } from '../net/socket.js';
import { applyI18n } from '../ui/i18n-dom.js';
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

/** Errores que significan "no pudiste entrar": se vuelve al formulario. */
const JOIN_ERRORS = new Set([
  ERR.NAME_EMPTY, ERR.NAME_TOO_LONG, ERR.NAME_INVALID, ERR.NAME_TAKEN, ERR.ROOM_FULL, ERR.UNKNOWN_PLAYER, ERR.ROOM_NOT_FOUND,
]);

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

/** @param {{ id: string, name: string, isHost: boolean, connected: boolean }[]} players */
function renderPlayers(players) {
  const on = players.filter((p) => p.connected).length;
  ui.playersCount.textContent = es.lobby.playersCount(on, players.length);
  // Conectados primero; dentro de cada grupo, por nombre (ya viene ordenado del servidor).
  const sorted = [...players].sort((a, b) => Number(b.connected) - Number(a.connected));
  ui.playersList.replaceChildren(
    ...sorted.map((p) => {
      const li = document.createElement('li');
      li.className = 'player';
      li.dataset.connected = String(p.connected);
      if (p.id === app.me?.id) li.dataset.me = 'true';

      const dot = document.createElement('span');
      dot.className = 'player__dot';
      dot.title = p.connected ? es.lobby.connected : es.lobby.disconnected;

      const name = document.createElement('span');
      name.className = 'player__name';
      name.textContent = (p.isHost ? '👑 ' : '') + p.name; // textContent: nunca innerHTML con datos de usuario

      li.append(dot, name);
      if (p.id === app.me?.id) {
        const you = document.createElement('span');
        you.className = 'player__tag';
        you.textContent = es.lobby.you;
        li.append(you);
      }
      const sr = document.createElement('span');
      sr.className = 'visually-hidden';
      sr.textContent = p.connected ? es.lobby.connected : es.lobby.disconnected;
      li.append(sr);
      return li;
    })
  );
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
      break;
    case S2C.PLAYERS:
      renderPlayers(msg.players);
      break;
    case S2C.ERROR:
      onError(msg.code);
      break;
  }
}

/** @param {string} code */
function onError(code) {
  if (code === ERR.SESSION_REPLACED) return; // lo gestiona onFatal
  if (JOIN_ERRORS.has(code)) {
    app.socket?.stop();
    app.socket = null;
    if (code === ERR.UNKNOWN_PLAYER || code === ERR.ROOM_NOT_FOUND) clearSession(app.code);
    ui.room.value = app.code;
    ui.name.value = app.name;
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
