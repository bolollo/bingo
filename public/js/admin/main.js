// @ts-check
// Panel del anfitrión: login, crear/abrir sala, jugadores, expulsar y "Jugar yo también".
import { es } from '../i18n/es.js';
import { C2S, CLOSE, ERR, S2C } from '../shared/protocol.js';
import { isValidRoomCode, normalizeRoomCode, validateName } from '../shared/validate.js';
import { RoomSocket } from '../net/socket.js';
import { applyI18n } from '../ui/i18n-dom.js';
import { renderPlayerList } from '../ui/player-list.js';
import { createCardsPanel } from '../ui/cards-panel.js';
import { MAX_CARDS_LIMIT } from '../shared/constants.js';
import { clearAdmin, loadAdmin, loadAdminRoom, saveAdmin, saveAdminRoom } from './session.js';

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
  tabs: $('tabs'),
  tabControl: /** @type {HTMLButtonElement} */ ($('tab-control')),
  tabCards: /** @type {HTMLButtonElement} */ ($('tab-cards')),
  paneControl: $('pane-control'),
  paneCards: $('pane-cards'),

  banner: $('conn-banner'),
  bannerText: $('conn-text'),
};

/** @type {{ code: string, socket: RoomSocket | null, host: { id: string, name: string } | null }} */
const app = { code: '', socket: null, host: null };

const cardsPanel = createCardsPanel($('host-cards'), { send: (msg) => app.socket?.send(msg) });

/** @param {string} code */
const errorText = (code) => /** @type {Record<string, string>} */ (es.errors)[code] ?? es.errors.generic;

// ───────────── Pantallas ─────────────

/** @param {'login' | 'rooms' | 'panel'} which */
function show(which) {
  ui.login.hidden = which !== 'login';
  ui.rooms.hidden = which !== 'rooms';
  ui.panel.hidden = which !== 'panel';
  if (which !== 'panel') ui.banner.hidden = true;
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
      renderHost();
      break;
    case S2C.STATE:
      ui.hostToggle.checked = Boolean(msg.settings?.hostPlays);
      ui.maxCards.value = String(msg.settings.maxCardsPerPlayer);
      renderHost();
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
  if (code.startsWith('card') || code === ERR.HOST_NOT_PLAYING) return cardsPanel.showError(code, cell);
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

ui.maxCards.addEventListener('change', () => {
  app.socket?.send({ t: C2S.SETTINGS_UPDATE, maxCardsPerPlayer: Number(ui.maxCards.value) });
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
ui.hostName.value = es.admin.hostDefaultName;
ui.maxCards.replaceChildren(
  ...Array.from({ length: MAX_CARDS_LIMIT }, (_, i) => new Option(String(i + 1), String(i + 1)))
);

if (!loadAdmin()) showLogin();
else if (isValidRoomCode(loadAdminRoom())) openRoom(loadAdminRoom());
else showRooms();
