// @ts-check
// WebSocket con reconexión automática (backoff con variación aleatoria) y ping de mantenimiento.
import { PING, PONG } from '../shared/protocol.js';

const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000];
const PING_EVERY_MS = 20000;
const DEAD_AFTER_MS = 50000; // sin noticias del servidor en este tiempo → reconectar

/** @typedef {'connecting' | 'open' | 'reconnecting' | 'stopped'} SocketStatus */

/**
 * @typedef {Object} RoomSocketHandlers
 * @property {() => void} onOpen               se llama en cada (re)conexión: enviar aquí el hello
 * @property {(msg: any) => void} onMessage
 * @property {(status: SocketStatus) => void} [onStatus]
 * @property {(closeCode: number) => void} [onFatal] cierre con código propio (4000-4999): no se reintenta
 */

export class RoomSocket {
  /**
   * @param {string} roomCode
   * @param {RoomSocketHandlers} handlers
   */
  constructor(roomCode, handlers) {
    this.url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?sala=${encodeURIComponent(roomCode)}`;
    this.h = handlers;
    /** @type {WebSocket | null} */
    this.ws = null;
    this.attempt = 0;
    this.stopped = false;
    this.lastSeen = 0;
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    this.retryTimer = undefined;
    /** @type {ReturnType<typeof setInterval> | undefined} */
    this.pingTimer = undefined;

    this.onWake = () => {
      if (this.stopped) return;
      if (!this.ws || this.ws.readyState > WebSocket.OPEN) this.connectNow();
      else if (this.ws.readyState === WebSocket.OPEN) this.ws.send(PING);
    };
    window.addEventListener('online', this.onWake);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.onWake());
  }

  connect() {
    this.stopped = false;
    this.connectNow();
  }

  connectNow() {
    clearTimeout(this.retryTimer);
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) return;
    this.status(this.attempt === 0 ? 'connecting' : 'reconnecting');

    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0;
      this.lastSeen = Date.now();
      this.startPing();
      this.status('open');
      this.h.onOpen();
    };
    ws.onmessage = (ev) => {
      this.lastSeen = Date.now();
      if (ev.data === PONG) return;
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      this.h.onMessage(msg);
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.stopPing();
      this.ws = null;
      if (this.stopped) return;
      if (ev.code >= 4000 && ev.code <= 4999) {
        this.stopped = true;
        this.status('stopped');
        this.h.onFatal?.(ev.code);
        return;
      }
      this.scheduleRetry();
    };
  }

  scheduleRetry() {
    const base = BACKOFF_MS[Math.min(this.attempt, BACKOFF_MS.length - 1)];
    const delay = base * (0.7 + Math.random() * 0.6);
    this.attempt++;
    this.status('reconnecting');
    this.retryTimer = setTimeout(() => this.connectNow(), delay);
  }

  startPing() {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      if (Date.now() - this.lastSeen > DEAD_AFTER_MS) {
        this.ws.close(); // conexión zombi: forzar reconexión
        return;
      }
      this.ws.send(PING);
    }, PING_EVERY_MS);
  }

  stopPing() {
    clearInterval(this.pingTimer);
  }

  /** @param {object} obj */
  send(obj) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(obj));
  }

  /** Cierra sin reintentar. */
  stop() {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    this.stopPing();
    const ws = this.ws;
    this.ws = null;
    if (ws && ws.readyState <= WebSocket.OPEN) ws.close(1000, 'bye');
    this.status('stopped');
  }

  /** @param {SocketStatus} s */
  status(s) {
    this.h.onStatus?.(s);
  }
}
