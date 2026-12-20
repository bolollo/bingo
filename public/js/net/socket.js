// @ts-check
// WebSocket con reconexión automática (backoff con variación aleatoria) y ping de mantenimiento.
import { PING, PONG } from '../shared/protocol.js';

const BACKOFF_MS = [1000, 2000, 4000, 8000, 15000];
const PING_EVERY_MS = 20000;
const DEAD_AFTER_MS = 50000; // sin noticias del servidor en este tiempo → reconectar
// Al volver a la pestaña (o recuperar la red) tras un rato callado, se pide un pong: si no llega en este
// tiempo, la conexión estaba muerta (típico al bloquear el móvil) y se reconecta sin esperar a DEAD_AFTER_MS.
const PROBE_AFTER_MS = 15000;
const PROBE_TIMEOUT_MS = 4000;

/** @typedef {'connecting' | 'open' | 'reconnecting' | 'stopped'} SocketStatus */

/**
 * @typedef {Object} RoomSocketHandlers
 * @property {() => void} onOpen               se llama en cada (re)conexión: enviar aquí el hello
 * @property {(msg: any) => void} onMessage
 * @property {(status: SocketStatus) => void} [onStatus]
 * @property {(closeCode: number) => void} [onFatal] cierre con código propio (4000-4999): no se reintenta
 * @property {(msg: any) => void} [onSendFailed] se intentó enviar algo sin conexión (no se reenvía después)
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

    /** @type {ReturnType<typeof setTimeout> | undefined} */
    this.probeTimer = undefined;

    this.onWake = () => {
      if (this.stopped) return;
      if (!this.ws || this.ws.readyState > WebSocket.OPEN) {
        this.attempt = 0; // el usuario está mirando: reintentar ya, sin la espera acumulada
        this.connectNow();
      } else if (this.ws.readyState === WebSocket.OPEN && Date.now() - this.lastSeen > PROBE_AFTER_MS) {
        this.probe();
      }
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
      clearTimeout(this.probeTimer);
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
        this.drop(); // conexión zombi: forzar reconexión
        return;
      }
      this.ws.send(PING);
    }, PING_EVERY_MS);
  }

  stopPing() {
    clearInterval(this.pingTimer);
    clearTimeout(this.probeTimer);
  }

  /** Comprueba que la conexión sigue viva: si no contesta pronto, se cierra para reconectar. */
  probe() {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    clearTimeout(this.probeTimer);
    ws.send(PING);
    this.probeTimer = setTimeout(() => {
      if (this.ws === ws && Date.now() - this.lastSeen > PROBE_TIMEOUT_MS) this.drop();
    }, PROBE_TIMEOUT_MS);
  }

  /**
   * Abandona la conexión actual y reconecta ya. No se espera a su onclose: con la red caída el navegador
   * puede tardar mucho en darla por cerrada.
   */
  drop() {
    const ws = this.ws;
    if (!ws) return;
    this.stopPing();
    this.ws = null;
    ws.onclose = null;
    ws.onmessage = null;
    try {
      ws.close();
    } catch {
      // ya cerrada
    }
    if (this.stopped) return;
    this.attempt = Math.max(this.attempt, 1); // que se vea "Reconectando…"
    this.connectNow();
  }

  /**
   * Envía un mensaje si hay conexión. Sin conexión no se guarda para después (un "¡BINGO!" o una bola
   * enviados tarde serían peor que avisar): se avisa con onSendFailed y se devuelve false.
   * @param {object} obj
   */
  send(obj) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
      return true;
    }
    this.h.onSendFailed?.(obj);
    return false;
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
