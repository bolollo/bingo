// @ts-check
// Durable Object de una sala de bingo: estado, permisos y difusión.
// Las reglas viven en módulos puros (src/players.js, src/permissions.js, public/js/shared/); aquí solo se orquesta.
import { DurableObject } from 'cloudflare:workers';
import { C2S, CLOSE, ERR, PING, PONG, S2C } from './protocol.js';
import { parseClientMessage } from '../public/js/shared/validate.js';
import { addHostPlayer, joinPlayer, publicPlayerList } from './players.js';
import { ACCESS, checkAccess } from './permissions.js';
import { verifyAdminToken } from './auth.js';
import { newCardId, newPlayerId, newPlayerToken, randomInt } from './random.js';
import {
  addManualCard, addMixedCard, addRandomCards, cardCounts, publicCards, regenerateCard, removeCard, removePlayerCards,
} from './card-ops.js';
import { SPIN_MS } from '../public/js/shared/constants.js';
import { cancelRound, catchUpAutoMark, drawBall, markCell, setAutoMark, startRound, undoBall } from './game-ops.js';
import { ballPool } from '../public/js/shared/patterns.js';
import { setPattern, setPrize, setStageCount } from './round-setup.js';
import {
  claimBingo, closeStage, dropPendingClaims, nextRound, pauseRound, resetRoom, resolveClaim, resumeRound,
} from './claims.js';
import { checkIdle, idleMsFrom, migrateRoom, newRoomState } from './room-state.js';
import { publicClaim, stateBody } from './room-view.js';
import { newBucket, REACT_GAP_MS, REACT_LIMITS, takeToken } from './rate-limit.js';
import { awardWildPrize, useWildcard } from './wildcards.js';
import { newStats, recordFalse, recordRoundEnd, recordStageWin } from './stats.js';

/** @typedef {import('./room-state.js').RoomState} RoomState */
/** @typedef {import('./room-state.js').RoomSettings} RoomSettings */

/**
 * Lo que guarda cada socket (sobrevive a la hibernación).
 * @typedef {Object} SocketInfo
 * @property {'player' | 'admin' | null} role  null hasta que envía un hello válido
 * @property {string | null} playerId          jugador al que representa (el anfitrión, si juega)
 * @property {number} [exp]                    caducidad del token de admin
 */

/** @typedef {{ SESSION_SECRET?: string, ROOM_IDLE_MINUTES?: string }} RoomEnv */

const STORAGE_KEY = 'room';
/** @type {import('./card-ops.js').CardCtx} */
const CARD_CTX = { randInt: randomInt, newId: newCardId };
/** @type {SocketInfo} */
const ANON = Object.freeze({ role: null, playerId: null });

export class BingoRoom extends DurableObject {
  /**
   * @param {DurableObjectState} ctx
   * @param {RoomEnv} env
   */
  constructor(ctx, env) {
    super(ctx, env);
    /** @type {RoomEnv} */
    this.env = env;
    /** @type {RoomState | null} */
    this.room = null;
    // El runtime responde "pong" a "ping" sin despertar el objeto.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    this.idleMs = idleMsFrom(env.ROOM_IDLE_MINUTES);
    /**
     * Cubeta de mensajes de cada socket. Vive en memoria: si el objeto hiberna se pierde y empieza llena,
     * que es lo justo (quien estaba inundando ya llevaba un rato callado).
     * @type {WeakMap<WebSocket, import('./rate-limit.js').Bucket>}
     */
    this.buckets = new WeakMap();
    /** Última reacción de cada socket y cubeta de reacciones de toda la sala (en memoria; no se guardan). */
    /** @type {WeakMap<WebSocket, number>} */
    this.reactAt = new WeakMap();
    /** @type {import('./rate-limit.js').Bucket | null} */
    this.reactBucket = null;
    /** Hay una alarma de limpieza programada (se comprueba al despertar). */
    this.alarmSet = false;
    // Al crear o despertar el objeto, recuperar el estado antes de atender nada.
    ctx.blockConcurrencyWhile(async () => {
      /** @type {any} */
      const saved = await ctx.storage.get(STORAGE_KEY);
      this.room = saved ? migrateRoom(saved) : null;
      this.alarmSet = (await ctx.storage.getAlarm()) !== null;
    });
  }

  async save() {
    if (!this.room) return;
    this.room.lastActivity = Date.now();
    await this.ctx.storage.put(STORAGE_KEY, this.room);
    // Salas creadas antes de existir la limpieza, o recién creadas: asegurar la alarma.
    if (!this.alarmSet) {
      await this.ctx.storage.setAlarm(this.room.lastActivity + this.idleMs);
      this.alarmSet = true;
    }
  }

  /** Limpieza: si la sala lleva `idleMs` sin actividad se borra entera; si no, se reprograma. */
  async alarm() {
    this.alarmSet = false;
    if (!this.room) return;
    const r = checkIdle(this.room.lastActivity, Date.now(), this.idleMs);
    if (!r.expired) {
      await this.ctx.storage.setAlarm(r.nextAt);
      this.alarmSet = true;
      return;
    }
    // Quien siga conectado (una pestaña olvidada) recibe "sala inexistente" y deja de reintentar.
    for (const ws of this.ctx.getWebSockets()) {
      ws.serializeAttachment(ANON);
      this.sendError(ws, ERR.ROOM_NOT_FOUND, true);
      this.safeClose(ws, CLOSE.ROOM_NOT_FOUND, ERR.ROOM_NOT_FOUND);
    }
    this.room = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  /** @param {Request} request */
  async fetch(request) {
    const url = new URL(request.url);

    // Llamada interna del Worker (ya autenticada allí) para crear la sala.
    if (url.pathname === '/init' && request.method === 'POST') {
      if (this.room) return new Response('exists', { status: 409 });
      const { code } = /** @type {{ code: string }} */ (await request.json());
      this.room = newRoomState(code, Date.now());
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
      server.serializeAttachment(ANON);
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
    const now = Date.now();
    let bucket = this.buckets.get(ws);
    if (!bucket) this.buckets.set(ws, (bucket = newBucket(now)));
    if (!takeToken(bucket, now)) {
      // Se avisa una vez por racha; el resto se descarta sin responder (no alimentar la inundación).
      if (!bucket.warned) this.sendError(ws, ERR.RATE_LIMITED);
      bucket.warned = true;
      return;
    }
    bucket.warned = false;
    const parsed = parseClientMessage(message);
    if (!parsed.ok) return this.sendError(ws, parsed.code);
    const { msg } = parsed;
    const info = this.infoOf(ws);

    const denied = checkAccess(ACCESS[msg.t], info, this.room.settings.hostPlays);
    if (denied) return this.sendError(ws, denied);

    // La sesión de admin caduca aunque el socket siga abierto.
    if (info.role === 'admin' && (info.exp ?? 0) <= Date.now()) {
      this.sendError(ws, ERR.AUTH_EXPIRED, true);
      return this.safeClose(ws, CLOSE.AUTH, ERR.AUTH_EXPIRED);
    }

    switch (msg.t) {
      case C2S.HELLO:
        if (info.role) return this.sendError(ws, ERR.ALREADY_JOINED);
        return msg.role === 'admin'
          ? this.onAdminHello(ws, /** @type {{ adminToken: string }} */ (msg))
          : this.onPlayerHello(ws, /** @type {{ name?: string, playerToken?: string }} */ (msg));
      case C2S.LEAVE:
        return this.onLeave(ws, info);
      case C2S.CARDS_RANDOM:
        return this.onCards(ws, info, (room, owner) => addRandomCards(room, owner, /** @type {number} */ (msg.count), CARD_CTX));
      case C2S.CARDS_MIXED:
        return this.onCards(ws, info, (room, owner) => addMixedCard(room, owner, msg.fixed, CARD_CTX));
      case C2S.CARDS_MANUAL:
        return this.onCards(ws, info, (room, owner) => addManualCard(room, owner, msg.grid, CARD_CTX));
      case C2S.CARDS_REMOVE:
        return this.onCards(ws, info, (room, owner) => removeCard(room, owner, /** @type {string} */ (msg.cardId)));
      case C2S.CARDS_REGENERATE:
        return this.onCards(ws, info, (room, owner) =>
          regenerateCard(room, owner, /** @type {string} */ (msg.cardId), CARD_CTX)
        );
      case C2S.SETTINGS_UPDATE:
        return this.onSettings(ws, /** @type {Partial<RoomSettings>} */ (msg));
      case C2S.MARK:
        return this.onMark(ws, info, /** @type {{ cardId: string, row: number, col: number, on: boolean }} */ (msg));
      case C2S.PREFS:
        return this.onPrefs(ws, info, /** @type {{ autoMark: boolean }} */ (msg));
      case C2S.ROUND_START:
        return this.onRoundChange(ws, (room) => startRound(room, randomInt));
      case C2S.ROUND_CANCEL:
        return this.onRoundChange(ws, cancelRound);
      case C2S.BALL_DRAW:
        return this.onDraw(ws);
      case C2S.BALL_UNDO:
        return this.onUndo(ws);
      case C2S.PATTERN_SET:
        return this.onRoundChange(ws, (room) => setPattern(room, /** @type {any} */ (msg)));
      case C2S.PRIZE_SET:
        return this.onRoundChange(ws, (room) => setPrize(room, /** @type {any} */ (msg), randomInt));
      case C2S.STAGES_SET:
        return this.onRoundChange(ws, (room) => setStageCount(room, /** @type {number} */ (msg.count)));
      case C2S.ROUND_PAUSE:
        return this.onRoundChange(ws, pauseRound);
      case C2S.ROUND_RESUME:
        return this.onRoundChange(ws, resumeRound);
      case C2S.ROUND_NEXT:
        return this.onRoundChange(ws, nextRound);
      case C2S.ROOM_RESET:
        return this.onRoundChange(ws, (room) => {
          const r = resetRoom(room);
          room.stats = newStats();
          return r;
        });
      case C2S.BINGO_CLAIM:
        return this.onClaim(ws, info, /** @type {string} */ (msg.cardId));
      case C2S.CLAIM_RESOLVE:
        return this.onResolve(ws, /** @type {string} */ (msg.claimId), /** @type {boolean} */ (msg.valid));
      case C2S.STAGE_CLOSE:
        return this.onCloseStage(ws);
      case C2S.WILDCARD_USE:
        return this.onWildcard(ws, info, /** @type {{ cardId: string, row: number, col: number }} */ (msg));
      case C2S.REACT:
        return this.onReact(ws, info, /** @type {number} */ (msg.e));
      case C2S.PLAYER_KICK:
        return this.onKick(ws, /** @type {{ playerId: string }} */ (msg));
      case C2S.HOST_PLAY:
        return this.onHostPlay(ws, /** @type {{ enabled: boolean, name?: string }} */ (msg));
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

  // ───────────── Jugadores ─────────────

  /**
   * @param {WebSocket} ws
   * @param {{ name?: string, playerToken?: string }} hello
   */
  async onPlayerHello(ws, hello) {
    const room = this.state();
    const result = joinPlayer(room.players, hello, {
      connectedIds: this.connectedIds(ws),
      maxPlayers: room.settings.maxPlayers,
      now: Date.now(),
      newId: () => this.freshPlayerId(),
      newToken: newPlayerToken,
    });
    if (!result.ok) return this.sendError(ws, result.code);
    const player = result.player;

    // Si el mismo jugador tenía otra pestaña abierta, la nueva la sustituye.
    for (const other of this.socketsOf(player.id)) {
      if (other === ws) continue;
      other.serializeAttachment(ANON);
      this.sendError(other, ERR.SESSION_REPLACED, true);
      this.safeClose(other, CLOSE.SESSION_REPLACED, ERR.SESSION_REPLACED);
    }

    ws.serializeAttachment(/** @type {SocketInfo} */ ({ role: 'player', playerId: player.id }));
    await this.save();

    this.send(ws, {
      t: S2C.WELCOME,
      role: 'player',
      you: { id: player.id, name: player.name, isHost: false },
      playerToken: player.token,
    });
    this.send(ws, this.stateFor('player', player.id));
    this.broadcastPlayers({ skip: ws }); // ws ya tiene la lista en el estado
  }

  /**
   * @param {WebSocket} ws
   * @param {SocketInfo} info
   */
  async onLeave(ws, info) {
    const id = /** @type {string} */ (info.playerId);
    delete this.state().players[id];
    removePlayerCards(this.state(), id);
    const claimsChanged = dropPendingClaims(this.state(), id);
    await this.save();
    for (const s of this.socketsOf(id)) {
      s.serializeAttachment(ANON);
      this.safeClose(s, CLOSE.LEFT, 'left');
    }
    if (claimsChanged) this.broadcastState();
    else this.broadcastPlayers();
  }

  // ───────────── Anfitrión ─────────────

  /**
   * @param {WebSocket} ws
   * @param {{ adminToken: string }} hello
   */
  async onAdminHello(ws, hello) {
    const room = this.state();
    const v = await verifyAdminToken(this.env.SESSION_SECRET, hello.adminToken, Date.now());
    if (!v.ok) {
      this.sendError(ws, v.reason === 'expired' ? ERR.AUTH_EXPIRED : ERR.AUTH_FAILED, true);
      return this.safeClose(ws, CLOSE.AUTH, ERR.AUTH_FAILED);
    }
    // Varias pestañas de admin pueden convivir (p. ej. portátil y móvil); todas representan al anfitrión.
    ws.serializeAttachment(/** @type {SocketInfo} */ ({ role: 'admin', playerId: room.hostPlayerId, exp: v.exp }));
    await this.save();

    this.send(ws, { t: S2C.WELCOME, role: 'admin', you: this.hostView() });
    this.send(ws, this.stateFor('admin', room.hostPlayerId));
    if (room.hostPlayerId) this.broadcastPlayers({ skip: ws }); // el anfitrión que juega vuelve a estar conectado
  }

  /**
   * @param {WebSocket} ws
   * @param {{ playerId: string }} msg
   */
  async onKick(ws, msg) {
    const room = this.state();
    const target = room.players[msg.playerId];
    if (!target) return this.sendError(ws, ERR.PLAYER_NOT_FOUND);
    if (target.isHost) return this.sendError(ws, ERR.FORBIDDEN); // para dejar de jugar: host.play
    delete room.players[target.id];
    removePlayerCards(room, target.id);
    const claimsChanged = dropPendingClaims(room, target.id);
    await this.save();
    for (const s of this.socketsOf(target.id)) {
      s.serializeAttachment(ANON);
      this.sendError(s, ERR.KICKED, true);
      this.safeClose(s, CLOSE.KICKED, ERR.KICKED);
    }
    if (claimsChanged) this.broadcastState();
    else this.broadcastPlayers();
  }

  /**
   * "Jugar yo también": crea o retira el registro de jugador del anfitrión.
   * @param {WebSocket} ws
   * @param {{ enabled: boolean, name?: string }} msg
   */
  async onHostPlay(ws, msg) {
    const room = this.state();
    if (msg.enabled) {
      if (room.hostPlayerId) {
        // Ya juega: solo se admite el mismo estado (idempotente).
        this.send(ws, this.stateFor('admin', room.hostPlayerId));
        return;
      }
      const r = addHostPlayer(room.players, msg.name, { now: Date.now(), newId: () => this.freshPlayerId() });
      if (!r.ok) return this.sendError(ws, r.code);
      room.hostPlayerId = r.player.id;
      room.settings.hostPlays = true;
    } else {
      // Con la ronda en curso también se retiran sus cartones (el panel pide confirmación antes, PLAN §3.8).
      // Sus bingos nunca quedan pendientes (los resuelve el servidor), así que no hay nada más que limpiar.
      if (room.hostPlayerId) {
        delete room.players[room.hostPlayerId];
        removePlayerCards(room, room.hostPlayerId);
      }
      room.hostPlayerId = null;
      room.settings.hostPlays = false;
    }
    await this.save();

    for (const s of this.adminSockets()) {
      const info = this.infoOf(s);
      s.serializeAttachment({ ...info, playerId: room.hostPlayerId });
    }
    const adminState = this.stateFor('admin', room.hostPlayerId);
    const you = this.hostView();
    for (const s of this.adminSockets()) {
      this.send(s, { t: S2C.WELCOME, role: 'admin', you });
      this.send(s, adminState);
    }
    this.broadcastPlayers({ skipAdmins: true });
  }

  // ───────────── Cartones ─────────────

  /**
   * Aplica una operación de cartones del jugador (o del anfitrión que juega) que envía el mensaje.
   * @param {WebSocket} ws
   * @param {SocketInfo} info
   * @param {(room: RoomState, ownerId: string) => import('./card-ops.js').CardResult} op
   */
  async onCards(ws, info, op) {
    const room = this.state();
    const owner = /** @type {string} */ (info.playerId); // checkAccess ya garantizó que existe
    const r = op(room, owner);
    if (!r.ok) return this.sendError(ws, r.code, false, r.cell ? { cell: r.cell } : {});
    await this.save();
    this.sendCards(owner);
    this.broadcastPlayers(); // cambia el número de cartones
  }

  /** Envía sus cartones a todos los sockets de ese jugador. @param {string} ownerId */
  sendCards(ownerId) {
    const msg = { t: S2C.CARDS, cards: publicCards(this.state(), ownerId) };
    for (const s of this.socketsOf(ownerId)) this.send(s, msg);
  }

  /**
   * @param {WebSocket} _ws
   * @param {Partial<RoomSettings>} msg
   */
  async onSettings(_ws, msg) {
    const room = this.state();
    const keys = /** @type {const} */ (['maxCardsPerPlayer', 'ballDisplaySeconds', 'showHistoryToPlayers', 'allowAutoMark', 'showPrizeToPlayers', 'disqualifyOnFalseBingo', 'wildBallsPerRound']);
    const wasAuto = room.settings.allowAutoMark;
    for (const key of keys) {
      if (msg[key] !== undefined) /** @type {any} */ (room.settings)[key] = msg[key];
    }
    // Permitirlo a mitad de ronda pone al día a quien ya lo tenía activado.
    const changed = !wasAuto && room.settings.allowAutoMark ? catchUpAutoMark(room) : new Set();
    await this.save();
    // Los cartones que ya existen se conservan aunque el nuevo límite sea menor; solo impide añadir más.
    this.broadcastState();
    for (const owner of changed) this.sendCards(owner);
  }

  /** Estado completo y personalizado a cada socket identificado. */
  broadcastState() {
    for (const ws of this.ctx.getWebSockets()) {
      const { role, playerId } = this.infoOf(ws);
      if (role) this.send(ws, this.stateFor(role, playerId));
    }
  }

  // ───────────── Ronda, sorteo y marcado ─────────────

  /**
   * @param {WebSocket} ws
   * @param {(g: RoomState) => { ok: true } | { ok: false, code: string }} op
   */
  async onRoundChange(ws, op) {
    const r = op(this.state());
    if (!r.ok) return this.sendError(ws, r.code);
    await this.save();
    this.broadcastState();
  }

  /** @param {WebSocket} ws */
  async onDraw(ws) {
    const room = this.state();
    const r = drawBall(room, Date.now(), randomInt, ballPool(room.stages[room.stageIndex].pattern));
    if (!r.ok) return this.sendError(ws, r.code);
    await this.save();
    // Todos reciben la bola a la vez y reproducen el mismo giro antes de verla. La bola comodín llega como bola 0.
    this.broadcast({ t: S2C.BALL_DRAWN, ball: r.ball, count: room.balls.length, spinMs: SPIN_MS, ...(r.wild ? { wild: true } : {}) });
    for (const owner of r.changedOwners) this.sendCards(owner);
  }

  /** @param {WebSocket} ws */
  async onUndo(ws) {
    const room = this.state();
    const r = undoBall(room);
    if (!r.ok) return this.sendError(ws, r.code);
    await this.save();
    const last = room.balls.at(-1) ?? null;
    this.broadcast({ t: S2C.BALL_UNDONE, ball: r.ball, count: room.balls.length, last });
    for (const owner of r.changedOwners) this.sendCards(owner);
  }

  /**
   * @param {WebSocket} ws
   * @param {SocketInfo} info
   * @param {{ cardId: string, row: number, col: number, on: boolean }} msg
   */
  async onMark(ws, info, msg) {
    const owner = /** @type {string} */ (info.playerId);
    const r = markCell(this.state(), owner, msg);
    if (!r.ok) return this.sendError(ws, r.code, false, { cardId: msg.cardId, cell: { row: msg.row, col: msg.col } });
    if (r.changed) await this.save();
    this.sendCards(owner); // también si no cambió, para que el cliente quede igual que el servidor
  }

  /**
   * @param {WebSocket} _ws
   * @param {SocketInfo} info
   * @param {{ autoMark: boolean }} msg
   */
  async onPrefs(ws, info, msg) {
    const owner = /** @type {string} */ (info.playerId);
    const r = setAutoMark(this.state(), owner, msg.autoMark);
    if (!r.ok) return this.sendError(ws, r.code);
    await this.save();
    for (const s of this.socketsOf(owner)) this.send(s, { t: S2C.STATE, ...this.stateBody(this.infoOf(s).role ?? 'player', owner) });
    if (r.cardsChanged) this.sendCards(owner);
  }

  /**
   * Usar un comodín en una casilla.
   * @param {WebSocket} ws
   * @param {SocketInfo} info
   * @param {{ cardId: string, row: number, col: number }} msg
   */
  async onWildcard(ws, info, msg) {
    const owner = /** @type {string} */ (info.playerId);
    const r = useWildcard(this.state(), owner, msg);
    if (!r.ok) return this.sendError(ws, r.code, false, { cardId: msg.cardId, cell: { row: msg.row, col: msg.col } });
    await this.save();
    this.sendCards(owner);
    // Si se gastó un comodín de premio, cambia el contador del jugador (va en su estado).
    if (r.use.src === 'player') {
      for (const s of this.socketsOf(owner)) this.send(s, { t: S2C.STATE, ...this.stateBody(this.infoOf(s).role ?? 'player', owner) });
    }
  }

  /**
   * Reacción con emoji: se reenvía a todos y no se guarda. Con límites para que 100 personas no saturen la sala;
   * lo que pasa del límite se descarta en silencio.
   * @param {WebSocket} ws
   * @param {SocketInfo} info
   * @param {number} e índice en REACTIONS
   */
  onReact(ws, info, e) {
    const now = Date.now();
    if (now - (this.reactAt.get(ws) ?? 0) < REACT_GAP_MS) return;
    this.reactBucket ??= newBucket(now, REACT_LIMITS.capacity);
    if (!takeToken(this.reactBucket, now, REACT_LIMITS)) return;
    this.reactAt.set(ws, now);
    const p = info.playerId ? this.state().players[info.playerId] : undefined;
    // El anfitrión que no juega no tiene nombre de jugador: el cliente pone "Anfitrión".
    this.broadcast({ t: S2C.REACTION, e, name: p?.name ?? null, isHost: info.role === 'admin' });
  }

  // ───────────── Bingo ─────────────

  /**
   * @param {WebSocket} ws
   * @param {SocketInfo} info
   * @param {string} cardId
   */
  async onClaim(ws, info, cardId) {
    const room = this.state();
    const owner = /** @type {string} */ (info.playerId);
    const r = claimBingo(room, owner, cardId, newCardId, room.settings.disqualifyOnFalseBingo);
    if (!r.ok) return this.sendError(ws, r.code, false, { cardId });
    recordFalse(room.stats, r.claim); // el del anfitrión puede llegar ya resuelto como falso
    await this.save();
    // Todos se enteran a la vez: "María cantó ¡BINGO!".
    this.broadcast({ t: S2C.CLAIM_NEW, claim: publicClaim(r.claim) });
    // El del anfitrión lo resuelve el servidor en el acto.
    if (r.claim.auto) this.broadcast({ t: S2C.CLAIM_RESOLVED, claim: publicClaim(r.claim) });
    this.broadcastState();
  }

  /**
   * @param {WebSocket} ws
   * @param {string} claimId
   * @param {boolean} valid
   */
  async onResolve(ws, claimId, valid) {
    const room = this.state();
    const r = resolveClaim(room, claimId, valid, room.settings.disqualifyOnFalseBingo);
    if (!r.ok) return this.sendError(ws, r.code);
    recordFalse(room.stats, r.claim);
    await this.save();
    this.broadcast({ t: S2C.CLAIM_RESOLVED, claim: publicClaim(r.claim) });
    this.broadcastState();
  }

  /** @param {WebSocket} ws */
  async onCloseStage(ws) {
    const room = this.state();
    const r = closeStage(room);
    if (!r.ok) return this.sendError(ws, r.code);
    recordStageWin(room.stats, r.entry, room.claims.filter((c) => c.stage === r.entry.stage));
    if (r.last) recordRoundEnd(room.stats, room.balls, Object.values(room.cards));
    // Premio "Bola comodín": el comodín de cada ganador llega en su estado (prefs.wildcards).
    awardWildPrize(room, r.entry);
    await this.save();
    const next = r.last ? null : room.stages[room.stageIndex];
    this.broadcast({
      t: S2C.STAGE_WON,
      round: r.entry.round,
      stage: r.entry.stage,
      stages: r.entry.stages,
      last: r.last,
      winners: r.entry.winners.map(({ name, isHost }) => ({ name, isHost })),
      pattern: r.entry.pattern,
      prize: r.entry.prize, // ya hay ganador: el premio se revela a todos
      next: next ? { pattern: next.pattern } : null,
    });
    this.broadcastState();
  }

  /** Envía un mensaje a todos los sockets identificados. @param {object} obj */
  broadcast(obj) {
    const msg = JSON.stringify(obj);
    for (const ws of this.ctx.getWebSockets()) {
      if (!this.infoOf(ws).role) continue;
      try {
        ws.send(msg);
      } catch {
        // se limpiará en webSocketClose
      }
    }
  }

  // ───────────── Sockets ─────────────

  /** @param {WebSocket} ws */
  onSocketGone(ws) {
    const info = this.infoOf(ws);
    ws.serializeAttachment(ANON);
    this.safeClose(ws, 1000, 'bye');
    if (info.playerId) this.broadcastPlayers({ gone: ws });
  }

  // ───────────── Ayudantes ─────────────

  state() {
    return /** @type {RoomState} */ (this.room);
  }

  freshPlayerId() {
    const players = this.state().players;
    let id;
    do id = newPlayerId();
    while (players[id]);
    return id;
  }

  /** Vista del anfitrión como jugador (o null si no juega). */
  hostView() {
    const room = this.state();
    const p = room.hostPlayerId ? room.players[room.hostPlayerId] : null;
    return p ? { id: p.id, name: p.name, isHost: true } : null;
  }

  /**
   * Instantánea según el rol. Nunca incluye tokens ni cartones ajenos.
   * @param {'player' | 'admin'} role
   * @param {string | null} playerId cuyos cartones se incluyen (el anfitrión, si juega)
   */
  stateFor(role, playerId) {
    return { t: S2C.STATE, ...this.stateBody(role, playerId) };
  }

  /**
   * @param {'player' | 'admin'} role
   * @param {string | null} playerId
   */
  stateBody(role, playerId) {
    return stateBody(this.state(), role, playerId, this.playerList(), Date.now());
  }

  /** @param {WebSocket} [gone] */
  playerList(gone) {
    const room = this.state();
    return publicPlayerList(room.players, this.connectedIds(gone), cardCounts(room));
  }

  /** @param {WebSocket} ws @returns {SocketInfo} */
  infoOf(ws) {
    const a = /** @type {Partial<SocketInfo> | null} */ (ws.deserializeAttachment());
    return { role: a?.role ?? null, playerId: a?.playerId ?? null, ...(a?.exp ? { exp: a.exp } : {}) };
  }

  adminSockets() {
    return this.ctx.getWebSockets().filter((ws) => this.infoOf(ws).role === 'admin');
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
   * Envía la lista de jugadores a todos los sockets identificados (jugadores y admin).
   * @param {{ skip?: WebSocket, gone?: WebSocket, skipAdmins?: boolean }} [opts]
   *   skip: no enviarle a ese socket; gone: socket que se está cerrando (no cuenta como conectado
   *   ni recibe nada); skipAdmins: los admin ya recibieron un estado completo
   */
  broadcastPlayers({ skip, gone, skipAdmins = false } = {}) {
    const msg = JSON.stringify({ t: S2C.PLAYERS, players: this.playerList(gone) });
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === skip || ws === gone) continue;
      const { role } = this.infoOf(ws);
      if (!role || (skipAdmins && role === 'admin')) continue;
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

  /** @param {WebSocket} ws @param {string} code @param {boolean} [fatal] @param {object} [extra] */
  sendError(ws, code, fatal = false, extra = {}) {
    this.send(ws, { t: S2C.ERROR, code, ...extra, ...(fatal ? { fatal: true } : {}) });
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
