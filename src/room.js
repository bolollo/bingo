// @ts-check
// Durable Object de una sala de bingo: estado, permisos y difusión.
// Las reglas viven en módulos puros (src/players.js, public/js/shared/); aquí solo se orquesta.
import { DurableObject } from 'cloudflare:workers';
import { C2S, CLOSE, ERR, PING, PONG, S2C } from './protocol.js';
import { parseClientMessage } from '../public/js/shared/validate.js';
import { joinPlayer, publicPlayerList } from './players.js';
import { newPlayerId, newPlayerToken } from './random.js';

/**
 * @typedef {Object} RoomState
 * @property {string} code
 * @property {number} createdAt
 * @property {number} lastActivity
 * @property {'lobby' | 'playing' | 'paused' | 'round_over'} status
 * @property {{ maxPlayers: number }} settings
 * @property {import('./players.js').Players} players
 */

/** Lo que guarda cada socket (sobrevive a la hibernación). */
/** @typedef {{ playerId: string | null }} SocketInfo */

const STORAGE_KEY = 'room';
const DEFAULT_SETTINGS = Object.freeze({ maxPlayers: 100 });

export class BingoRoom extends DurableObject {
  /**
   * @param {DurableObjectState} ctx
   * @param {unknown} env
   */
  constructor(ctx, env) {
    super(ctx, env);
    /** @type {RoomState | null} */
    this.room = null;
    // El runtime responde "pong" a "ping" sin despertar el objeto.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    // Al crear o despertar el objeto, recuperar el estado antes de atender nada.
    ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get(STORAGE_KEY)) ?? null;
    });
  }

  async save() {
    if (!this.room) return;
    this.room.lastActivity = Date.now();
    await this.ctx.storage.put(STORAGE_KEY, this.room);
  }

  /** @param {Request} request */
  async fetch(request) {
    const url = new URL(request.url);

    // Llamada interna del Worker para crear la sala.
    if (url.pathname === '/init' && request.method === 'POST') {
      if (this.room) return new Response('exists', { status: 409 });
      const { code } = /** @type {{ code: string }} */ (await request.json());
      const now = Date.now();
      this.room = { code, createdAt: now, lastActivity: now, status: 'lobby', settings: { ...DEFAULT_SETTINGS }, players: {} };
      await this.save();
      return Response.json({ code }, { status: 201 });
    }

    if (url.pathname === '/ws') {
      const [client, server] = Object.values(new WebSocketPair());
      if (!this.room) {
        // Se acepta solo para explicar el motivo; nada se guarda, así que la sala no llega a existir.
        server.accept();
        server.send(JSON.stringify({ t: S2C.ERROR, code: ERR.ROOM_NOT_FOUND, fatal: true }));
        server.close(CLOSE.ROOM_NOT_FOUND, ERR.ROOM_NOT_FOUND);
        return new Response(null, { status: 101, webSocket: client });
      }
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment(/** @type {SocketInfo} */ ({ playerId: null }));
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('not found', { status: 404 });
  }

  /**
   * @param {WebSocket} ws
   * @param {string | ArrayBuffer} message
   */
  async webSocketMessage(ws, message) {
    if (!this.room) return;
    const parsed = parseClientMessage(message);
    if (!parsed.ok) return this.sendError(ws, parsed.code);
    const { msg } = parsed;
    const info = this.infoOf(ws);

    switch (msg.t) {
      case C2S.HELLO:
        return this.onHello(ws, info, /** @type {{ name?: string, playerToken?: string }} */ (msg));
      case C2S.LEAVE:
        return this.onLeave(ws, info);
    }
  }

  /**
   * @param {WebSocket} ws
   * @param {number} _code
   * @param {string} _reason
   * @param {boolean} _wasClean
   */
  async webSocketClose(ws, _code, _reason, _wasClean) {
    this.onSocketGone(ws);
  }

  /** @param {WebSocket} ws */
  async webSocketError(ws) {
    this.onSocketGone(ws);
  }

  // ───────────── Manejadores ─────────────

  /**
   * @param {WebSocket} ws
   * @param {SocketInfo} info
   * @param {{ name?: string, playerToken?: string }} hello
   */
  async onHello(ws, info, hello) {
    const room = /** @type {RoomState} */ (this.room);
    if (info.playerId) return this.sendError(ws, ERR.ALREADY_JOINED);

    const result = joinPlayer(room.players, hello, {
      connectedIds: this.connectedIds(ws),
      maxPlayers: room.settings.maxPlayers,
      now: Date.now(),
      newId: () => {
        let id;
        do id = newPlayerId();
        while (room.players[id]);
        return id;
      },
      newToken: newPlayerToken,
    });
    if (!result.ok) return this.sendError(ws, result.code);
    const player = result.player;

    // Si el mismo jugador tenía otra pestaña abierta, la nueva la sustituye.
    for (const other of this.socketsOf(player.id)) {
      if (other === ws) continue;
      other.serializeAttachment(/** @type {SocketInfo} */ ({ playerId: null }));
      this.sendError(other, ERR.SESSION_REPLACED, true);
      this.safeClose(other, CLOSE.SESSION_REPLACED, ERR.SESSION_REPLACED);
    }

    ws.serializeAttachment(/** @type {SocketInfo} */ ({ playerId: player.id }));
    await this.save();

    this.send(ws, {
      t: S2C.WELCOME,
      you: { id: player.id, name: player.name, isHost: player.isHost },
      playerToken: player.token,
    });
    this.send(ws, this.stateFor());
    this.broadcastPlayers({ skip: ws }); // ws ya tiene la lista en el estado
  }

  /**
   * @param {WebSocket} ws
   * @param {SocketInfo} info
   */
  async onLeave(ws, info) {
    const room = /** @type {RoomState} */ (this.room);
    if (!info.playerId) return this.sendError(ws, ERR.NOT_JOINED);
    const id = info.playerId;
    delete room.players[id];
    await this.save();
    for (const s of this.socketsOf(id)) {
      s.serializeAttachment(/** @type {SocketInfo} */ ({ playerId: null }));
      this.safeClose(s, CLOSE.LEFT, 'left');
    }
    this.broadcastPlayers();
  }

  /** @param {WebSocket} ws */
  onSocketGone(ws) {
    const info = this.infoOf(ws);
    ws.serializeAttachment(/** @type {SocketInfo} */ ({ playerId: null }));
    this.safeClose(ws, 1000, 'bye');
    if (info.playerId) this.broadcastPlayers({ gone: ws });
  }

  // ───────────── Ayudantes ─────────────

  /** Instantánea para un jugador. En la Fase 1 todos reciben lo mismo. */
  stateFor() {
    const room = /** @type {RoomState} */ (this.room);
    return {
      t: S2C.STATE,
      room: { code: room.code, status: room.status },
      players: publicPlayerList(room.players, this.connectedIds()),
    };
  }

  /** @param {WebSocket} ws @returns {SocketInfo} */
  infoOf(ws) {
    return /** @type {SocketInfo | null} */ (ws.deserializeAttachment()) ?? { playerId: null };
  }

  /** @param {WebSocket} [exclude] socket que se está cerrando y no debe contar */
  connectedIds(exclude) {
    const ids = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const { playerId } = this.infoOf(ws);
      if (playerId) ids.add(playerId);
    }
    return ids;
  }

  /** @param {string} playerId */
  socketsOf(playerId) {
    return this.ctx.getWebSockets().filter((ws) => this.infoOf(ws).playerId === playerId);
  }

  /**
   * Envía la lista de jugadores a todos los sockets identificados.
   * @param {{ skip?: WebSocket, gone?: WebSocket }} [opts] skip: no enviarle a ese socket;
   *   gone: socket que se está cerrando (no cuenta como conectado ni recibe nada)
   */
  broadcastPlayers({ skip, gone } = {}) {
    const room = /** @type {RoomState} */ (this.room);
    const msg = JSON.stringify({ t: S2C.PLAYERS, players: publicPlayerList(room.players, this.connectedIds(gone)) });
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === skip || ws === gone || !this.infoOf(ws).playerId) continue;
      try {
        ws.send(msg);
      } catch {
        // socket ya cerrado: se limpiará en webSocketClose
      }
    }
  }

  /** @param {WebSocket} ws @param {object} obj */
  send(ws, obj) {
    try {
      ws.send(JSON.stringify(obj));
    } catch {
      // ignorar: el socket se está cerrando
    }
  }

  /** @param {WebSocket} ws @param {string} code @param {boolean} [fatal] */
  sendError(ws, code, fatal = false) {
    this.send(ws, { t: S2C.ERROR, code, ...(fatal ? { fatal: true } : {}) });
  }

  /** @param {WebSocket} ws @param {number} code @param {string} reason */
  safeClose(ws, code, reason) {
    try {
      ws.close(code, reason);
    } catch {
      // ya estaba cerrado
    }
  }
}
