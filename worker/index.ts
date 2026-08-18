import { DurableObject } from "cloudflare:workers";

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const SECRET_PATTERN = /^[1-9]{4}$/;
const MAX_HTTP_BODY_BYTES = 2 * 1024;
const MAX_MESSAGE_BYTES = 16 * 1024;
const MAX_CONNECTIONS_PER_ROOM = 8;
const DEFAULT_ROOM_TTL_MS = 2 * 60 * 60 * 1000;

type GameStatus = "waiting" | "choosing" | "playing" | "finished";

type PlayerState = {
  id: string;
  tokenHash: string;
  displayName: string;
  seat: 1 | 2;
  ready: boolean;
  wantsRematch: boolean;
  secret: string | null;
};

type GuessState = {
  id: number;
  gameId: string;
  playerId: string;
  turnNumber: number;
  value: string;
  matchingDigits: number;
  exactPositions: number;
  createdAt: string;
};

type RoomState = {
  id: string;
  code: string;
  status: GameStatus;
  hostId: string;
  currentPlayerId: string | null;
  startingPlayerId: string | null;
  winnerId: string | null;
  round: number;
  createdAt: string;
  lastActivityAt: number;
  nextGuessId: number;
  guesses: GuessState[];
  players: PlayerState[];
};

type SocketAttachment = { playerId: string | null };

type GameSnapshot = ReturnType<typeof publicSnapshot>;

type SessionResult = {
  gameId: string;
  roomCode: string;
  playerId: string;
  sessionToken: string;
  snapshot: GameSnapshot;
};

type RpcError = {
  code: string;
  message: string;
};

type RpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: RpcError; status: number };

class GameError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "GameError";
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function objectValue(value: unknown, label = "message"): Record<string, unknown> {
  if (!isObject(value)) {
    throw new GameError("INVALID_MESSAGE", `Invalid ${label}.`);
  }
  return value;
}

function stringValue(value: unknown, label: string, maxLength = 100): string {
  if (typeof value !== "string" || value.length > maxLength) {
    throw new GameError("INVALID_MESSAGE", `Invalid ${label}.`);
  }
  return value;
}

function normalizeDisplayName(value: unknown): string {
  const displayName = stringValue(value, "player name", 100)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 20);
  if (displayName.length < 2) {
    throw new GameError(
      "INVALID_NAME",
      "Player name must be between 2 and 20 characters.",
    );
  }
  return displayName;
}

function normalizeRoomCode(value: unknown): string {
  const code = stringValue(value, "room code", 20).trim().toUpperCase();
  if (!ROOM_CODE_PATTERN.test(code)) {
    throw new GameError(
      "INVALID_ROOM_CODE",
      "Enter a valid six-character room code.",
    );
  }
  return code;
}

function validateSecret(value: unknown): string {
  const secret = stringValue(value, "number", 4);
  if (!SECRET_PATTERN.test(secret) || new Set(secret).size !== 4) {
    throw new GameError(
      "INVALID_NUMBER",
      "Use four unique digits from 1 to 9.",
    );
  }
  return secret;
}

function scoreGuess(secret: string, guess: string) {
  const exactPositions = [...guess].filter(
    (digit, index) => digit === secret[index],
  ).length;
  const matchingDigits = [...guess].filter((digit) => secret.includes(digit)).length;
  return { matchingDigits, exactPositions, won: exactPositions === 4 };
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(value: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/.test(value)) return null;
  const bytes = new Uint8Array(32);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function generateRoomCode(): string {
  const bytes = randomBytes(6);
  return Array.from(bytes, (byte) => ROOM_CODE_ALPHABET[byte & 31]).join("");
}

function generateSessionToken(): string {
  return bytesToHex(randomBytes(32));
}

async function hashToken(token: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return new Uint8Array(digest);
}

async function tokenMatches(token: string, expectedHash: string): Promise<boolean> {
  const candidate = await hashToken(token);
  const expected = hexToBytes(expectedHash) ?? new Uint8Array(32);
  return crypto.subtle.timingSafeEqual(candidate, expected);
}

function randomPlayer(players: PlayerState[]): PlayerState {
  const choice = randomBytes(1)[0] & 1;
  return players[choice];
}

function getPlayer(room: RoomState, playerId: string): PlayerState | undefined {
  return room.players.find((player) => player.id === playerId);
}

function publicSnapshot(room: RoomState, playerId: string) {
  const players = [...room.players]
    .sort((left, right) => left.seat - right.seat)
    .map((player) => ({
      gameId: room.id,
      playerId: player.id,
      displayName: player.displayName,
      seat: player.seat,
      ready: player.ready,
      wantsRematch: player.wantsRematch,
    }));

  return {
    game: {
      id: room.id,
      roomCode: room.code,
      status: room.status,
      hostId: room.hostId,
      currentPlayerId: room.currentPlayerId,
      startingPlayerId: room.startingPlayerId,
      winnerId: room.winnerId,
      round: room.round,
      createdAt: room.createdAt,
    },
    players,
    guesses: room.guesses,
    mySecret: getPlayer(room, playerId)?.secret ?? null,
    revealedSecrets:
      room.status === "finished"
        ? room.players.map((player) => ({
            playerId: player.id,
            secret: player.secret ?? "",
          }))
        : [],
  };
}

function sessionResult(
  room: RoomState,
  playerId: string,
  sessionToken: string,
): SessionResult {
  return {
    gameId: room.id,
    roomCode: room.code,
    playerId,
    sessionToken,
    snapshot: publicSnapshot(room, playerId),
  };
}

function isRoomState(value: unknown): value is RoomState {
  if (!isObject(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.code === "string" &&
    typeof value.status === "string" &&
    typeof value.hostId === "string" &&
    typeof value.round === "number" &&
    typeof value.createdAt === "string" &&
    typeof value.lastActivityAt === "number" &&
    typeof value.nextGuessId === "number" &&
    Array.isArray(value.guesses) &&
    Array.isArray(value.players)
  );
}

function rpcFailure(error: unknown): RpcResult<never> {
  if (error instanceof GameError) {
    return {
      ok: false,
      error: { code: error.code, message: error.message },
      status: error.status,
    };
  }
  console.error(
    JSON.stringify({
      message: "Durable Object operation failed",
      error: error instanceof Error ? error.message : String(error),
    }),
  );
  return {
    ok: false,
    error: {
      code: "SERVER_ERROR",
      message: "The game server could not process that request.",
    },
    status: 500,
  };
}

function send(socket: WebSocket, message: unknown): void {
  if (socket.readyState !== WebSocket.OPEN) return;
  try {
    socket.send(JSON.stringify(message));
  } catch {
    // A concurrently closed socket will be removed by the runtime.
  }
}

function sendResponse(socket: WebSocket, requestId: string | null, data: unknown = null): void {
  send(socket, { type: "response", requestId, ok: true, data });
}

function sendError(socket: WebSocket, requestId: string | null, error: unknown): void {
  const failure = rpcFailure(error);
  if (failure.ok) return;
  send(socket, {
    type: "response",
    requestId,
    ok: false,
    error: failure.error,
  });
}

async function readSmallJson(request: Request): Promise<unknown> {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_HTTP_BODY_BYTES) {
    throw new GameError("INVALID_MESSAGE", "Request body is too large.", 413);
  }
  if (!request.body) return {};

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_HTTP_BODY_BYTES) {
      await reader.cancel();
      throw new GameError("INVALID_MESSAGE", "Request body is too large.", 413);
    }
    chunks.push(value);
  }

  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    throw new GameError("INVALID_MESSAGE", "Request body must be valid JSON.");
  }
}

function allowedOrigins(env: Env): string[] {
  return env.ALLOWED_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function originAllowed(request: Request, env: Env): boolean {
  const origin = request.headers.get("origin");
  const allowed = allowedOrigins(env);
  return !origin || allowed.includes("*") || allowed.includes(origin);
}

function corsHeaders(request: Request, env: Env): Headers {
  const origin = request.headers.get("origin");
  const allowed = allowedOrigins(env);
  const headers = new Headers({
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
  });
  if (allowed.includes("*")) {
    headers.set("access-control-allow-origin", "*");
  } else if (origin && allowed.includes(origin)) {
    headers.set("access-control-allow-origin", origin);
    headers.set("vary", "Origin");
  }
  return headers;
}

function jsonResponse(value: unknown, status = 200, headers?: Headers): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("content-type", "application/json; charset=utf-8");
  responseHeaders.set("cache-control", "no-store");
  return Response.json(value, { status, headers: responseHeaders });
}

function rpcResponse<T>(result: RpcResult<T>, request: Request, env: Env): Response {
  const headers = corsHeaders(request, env);
  return result.ok
    ? jsonResponse(result.data, 200, headers)
    : jsonResponse({ error: result.error }, result.status, headers);
}

function typedRoomNamespace(env: Env): DurableObjectNamespace<GameRoom> {
  // Wrangler generates the binding name, while this local annotation adds the
  // same-module RPC surface that cannot be represented in its generated file.
  return env.GAME_ROOMS as DurableObjectNamespace<GameRoom>;
}

export class GameRoom extends DurableObject<Env> {
  private roomCache: RoomState | null | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_state (
          singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
          state_json TEXT NOT NULL
        )
      `);
    });
  }

  async createRoom(roomCodeInput: string, displayNameInput: string): Promise<RpcResult<SessionResult>> {
    try {
      const roomCode = normalizeRoomCode(roomCodeInput);
      const displayName = normalizeDisplayName(displayNameInput);
      if (this.loadRoom()) {
        throw new GameError("ROOM_EXISTS", "That room code is already in use.", 409);
      }

      const playerId = crypto.randomUUID();
      const sessionToken = generateSessionToken();
      const tokenHash = bytesToHex(await hashToken(sessionToken));
      const now = Date.now();
      const room: RoomState = {
        id: crypto.randomUUID(),
        code: roomCode,
        status: "waiting",
        hostId: playerId,
        currentPlayerId: null,
        startingPlayerId: null,
        winnerId: null,
        round: 1,
        createdAt: new Date(now).toISOString(),
        lastActivityAt: now,
        nextGuessId: 1,
        guesses: [],
        players: [
          {
            id: playerId,
            tokenHash,
            displayName,
            seat: 1,
            ready: false,
            wantsRematch: false,
            secret: null,
          },
        ],
      };
      await this.persistRoom(room);
      return { ok: true, data: sessionResult(room, playerId, sessionToken) };
    } catch (error) {
      return rpcFailure(error);
    }
  }

  async joinRoom(displayNameInput: string): Promise<RpcResult<SessionResult>> {
    try {
      const displayName = normalizeDisplayName(displayNameInput);
      const current = this.requireRoom();
      if (current.status !== "waiting" || current.players.length >= 2) {
        throw new GameError(
          "ROOM_UNAVAILABLE",
          "This room is no longer accepting players.",
          409,
        );
      }

      const room = structuredClone(current);
      const playerId = crypto.randomUUID();
      const sessionToken = generateSessionToken();
      room.players.push({
        id: playerId,
        tokenHash: bytesToHex(await hashToken(sessionToken)),
        displayName,
        seat: 2,
        ready: false,
        wantsRematch: false,
        secret: null,
      });
      room.status = "choosing";
      room.startingPlayerId = randomPlayer(room.players).id;
      room.lastActivityAt = Date.now();
      await this.persistRoom(room);
      this.broadcastSnapshots(room);
      return { ok: true, data: sessionResult(room, playerId, sessionToken) };
    } catch (error) {
      return rpcFailure(error);
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
      return jsonResponse({ error: { code: "NOT_FOUND", message: "Not found." } }, 404);
    }
    if (!this.loadRoom()) {
      return jsonResponse(
        { error: { code: "ROOM_NOT_FOUND", message: "This game is no longer available." } },
        404,
      );
    }
    if (this.ctx.getWebSockets().length >= MAX_CONNECTIONS_PER_ROOM) {
      return jsonResponse(
        { error: { code: "ROOM_BUSY", message: "This room has too many open connections." } },
        429,
      );
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.serializeAttachment({ playerId: null } satisfies SocketAttachment);
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    let requestId: string | null = null;
    try {
      if (typeof message !== "string") {
        throw new GameError("INVALID_MESSAGE", "Binary messages are not supported.");
      }
      if (new TextEncoder().encode(message).byteLength > MAX_MESSAGE_BYTES) {
        throw new GameError("INVALID_MESSAGE", "Message is too large.");
      }
      const request = objectValue(JSON.parse(message));
      requestId = typeof request.requestId === "string" ? request.requestId : null;
      await this.handleSocketRequest(socket, request, requestId);
    } catch (error) {
      sendError(socket, requestId, error);
    }
  }

  webSocketClose(): void {
    // The runtime automatically handles the close frame. No room state is tied
    // to an individual in-memory socket, so there is nothing to persist here.
  }

  webSocketError(socket: WebSocket): void {
    try {
      socket.close(1011, "WebSocket error");
    } catch {
      // The socket may already be closed.
    }
  }

  async alarm(): Promise<void> {
    const room = this.loadRoom();
    if (!room) return;
    const expiresAt = room.lastActivityAt + this.roomTtlMs();
    if (Date.now() < expiresAt) {
      await this.ctx.storage.setAlarm(expiresAt);
      return;
    }
    this.endSockets("This room expired after two hours of inactivity.");
    await this.deleteRoom();
  }

  private loadRoom(): RoomState | null {
    if (this.roomCache !== undefined) return this.roomCache;
    const row = this.ctx.storage.sql
      .exec<{ state_json: string }>(
        "SELECT state_json FROM room_state WHERE singleton = 1",
      )
      .toArray()[0];
    if (!row) {
      this.roomCache = null;
      return null;
    }
    const parsed: unknown = JSON.parse(row.state_json);
    if (!isRoomState(parsed)) {
      throw new Error("Stored room state is invalid.");
    }
    this.roomCache = parsed;
    return parsed;
  }

  private requireRoom(): RoomState {
    const room = this.loadRoom();
    if (!room) {
      throw new GameError(
        "ROOM_NOT_FOUND",
        "Room not found. Check the code and try again.",
        404,
      );
    }
    return room;
  }

  private async persistRoom(room: RoomState): Promise<void> {
    this.ctx.storage.sql.exec(
      `INSERT INTO room_state (singleton, state_json) VALUES (1, ?)
       ON CONFLICT(singleton) DO UPDATE SET state_json = excluded.state_json`,
      JSON.stringify(room),
    );
    await this.ctx.storage.setAlarm(room.lastActivityAt + this.roomTtlMs());
    this.roomCache = room;
  }

  private async deleteRoom(): Promise<void> {
    this.ctx.storage.sql.exec("DELETE FROM room_state WHERE singleton = 1");
    await this.ctx.storage.deleteAlarm();
    this.roomCache = null;
  }

  private roomTtlMs(): number {
    const configured = Number(this.env.ROOM_TTL_MS);
    return Number.isFinite(configured) && configured >= 60_000
      ? configured
      : DEFAULT_ROOM_TTL_MS;
  }

  private attachment(socket: WebSocket): SocketAttachment {
    const value: unknown = socket.deserializeAttachment();
    if (isObject(value) && (typeof value.playerId === "string" || value.playerId === null)) {
      return { playerId: value.playerId };
    }
    return { playerId: null };
  }

  private authenticatedPlayer(socket: WebSocket, room: RoomState, gameId: unknown): PlayerState {
    const requestedGameId = stringValue(gameId, "game id", 100);
    const playerId = this.attachment(socket).playerId;
    if (!playerId) {
      throw new GameError("SESSION_REQUIRED", "Resume the saved player session first.", 401);
    }
    if (requestedGameId !== room.id) {
      throw new GameError(
        "INVALID_SESSION",
        "That game does not belong to this player session.",
        401,
      );
    }
    const player = getPlayer(room, playerId);
    if (!player) {
      throw new GameError("ROOM_NOT_FOUND", "This game is no longer available.", 404);
    }
    return player;
  }

  private async handleSocketRequest(
    socket: WebSocket,
    request: Record<string, unknown>,
    requestId: string | null,
  ): Promise<void> {
    const type = stringValue(request.type, "message type", 40);

    if (type === "resume_game") {
      await this.resumeSocket(socket, request, requestId);
      return;
    }

    const current = this.requireRoom();
    const currentPlayer = this.authenticatedPlayer(socket, current, request.gameId);

    switch (type) {
      case "get_snapshot": {
        const room = structuredClone(current);
        room.lastActivityAt = Date.now();
        await this.persistRoom(room);
        sendResponse(socket, requestId, { snapshot: publicSnapshot(room, currentPlayer.id) });
        return;
      }

      case "set_secret": {
        if (current.status !== "choosing") {
          throw new GameError(
            "INVALID_GAME_STATE",
            "Secret numbers cannot be changed after guessing begins.",
            409,
          );
        }
        const secret = validateSecret(request.secret);
        const room = structuredClone(current);
        const player = getPlayer(room, currentPlayer.id);
        if (!player) throw new GameError("INVALID_SESSION", "Player session not found.", 401);
        player.secret = secret;
        player.ready = true;
        if (room.players.length === 2 && room.players.every((item) => item.ready)) {
          room.status = "playing";
          room.currentPlayerId = room.startingPlayerId;
        }
        room.lastActivityAt = Date.now();
        await this.persistRoom(room);
        sendResponse(socket, requestId);
        this.broadcastSnapshots(room);
        return;
      }

      case "submit_guess": {
        if (current.status !== "playing") {
          throw new GameError(
            "INVALID_GAME_STATE",
            "This game is not accepting guesses.",
            409,
          );
        }
        if (current.currentPlayerId !== currentPlayer.id) {
          throw new GameError("OUT_OF_TURN", "Wait for your turn.", 409);
        }
        const guess = validateSecret(request.guess);
        const opponent = current.players.find((player) => player.id !== currentPlayer.id);
        if (!opponent?.secret) {
          throw new GameError(
            "OPPONENT_NOT_READY",
            "The opponent has not locked a secret number.",
            409,
          );
        }
        const result = scoreGuess(opponent.secret, guess);
        const room = structuredClone(current);
        room.guesses.push({
          id: room.nextGuessId,
          gameId: room.id,
          playerId: currentPlayer.id,
          turnNumber: room.guesses.length + 1,
          value: guess,
          matchingDigits: result.matchingDigits,
          exactPositions: result.exactPositions,
          createdAt: new Date().toISOString(),
        });
        room.nextGuessId += 1;
        if (result.won) {
          room.status = "finished";
          room.winnerId = currentPlayer.id;
          room.currentPlayerId = null;
        } else {
          room.currentPlayerId = opponent.id;
        }
        room.lastActivityAt = Date.now();
        await this.persistRoom(room);
        sendResponse(socket, requestId, result);
        this.broadcastSnapshots(room);
        return;
      }

      case "request_rematch": {
        if (current.status !== "finished") {
          throw new GameError(
            "INVALID_GAME_STATE",
            "A rematch can only start after the game ends.",
            409,
          );
        }
        const room = structuredClone(current);
        const player = getPlayer(room, currentPlayer.id);
        if (!player) throw new GameError("INVALID_SESSION", "Player session not found.", 401);
        player.wantsRematch = true;
        if (room.players.length === 2 && room.players.every((item) => item.wantsRematch)) {
          room.startingPlayerId = room.players.find(
            (item) => item.id !== room.startingPlayerId,
          )?.id ?? room.hostId;
          room.status = "choosing";
          room.currentPlayerId = null;
          room.winnerId = null;
          room.round += 1;
          room.guesses = [];
          room.nextGuessId = 1;
          for (const item of room.players) {
            item.ready = false;
            item.wantsRematch = false;
            item.secret = null;
          }
        }
        room.lastActivityAt = Date.now();
        await this.persistRoom(room);
        sendResponse(socket, requestId);
        this.broadcastSnapshots(room);
        return;
      }

      case "leave_game": {
        sendResponse(socket, requestId);
        await this.deleteRoom();
        this.endSockets("The other player left the room.", socket);
        return;
      }

      default:
        throw new GameError("UNKNOWN_MESSAGE", "Unknown game-server message.");
    }
  }

  private async resumeSocket(
    socket: WebSocket,
    request: Record<string, unknown>,
    requestId: string | null,
  ): Promise<void> {
    if (this.attachment(socket).playerId) {
      throw new GameError(
        "SESSION_ACTIVE",
        "This connection already has an active session.",
        409,
      );
    }
    const gameId = stringValue(request.gameId, "game id", 100);
    const playerId = stringValue(request.playerId, "player id", 100);
    const sessionToken = stringValue(request.sessionToken, "session token", 200);
    const current = this.requireRoom();
    const player = getPlayer(current, playerId);
    if (current.id !== gameId || !player) {
      throw new GameError("ROOM_NOT_FOUND", "This game is no longer available.", 404);
    }
    if (!(await tokenMatches(sessionToken, player.tokenHash))) {
      throw new GameError("INVALID_SESSION", "The saved player session is invalid.", 401);
    }

    for (const connected of this.ctx.getWebSockets()) {
      if (connected !== socket && this.attachment(connected).playerId === playerId) {
        try {
          connected.close(4001, "Session resumed on another connection");
        } catch {
          // The old socket may have closed concurrently.
        }
      }
    }
    socket.serializeAttachment({ playerId } satisfies SocketAttachment);
    const room = structuredClone(current);
    room.lastActivityAt = Date.now();
    await this.persistRoom(room);
    const snapshot = publicSnapshot(room, playerId);
    sendResponse(socket, requestId, { snapshot });
    this.broadcastSnapshots(room);
  }

  private broadcastSnapshots(room: RoomState): void {
    for (const socket of this.ctx.getWebSockets()) {
      const playerId = this.attachment(socket).playerId;
      if (playerId && getPlayer(room, playerId)) {
        send(socket, {
          type: "game_snapshot",
          snapshot: publicSnapshot(room, playerId),
        });
      }
    }
  }

  private endSockets(message: string, except?: WebSocket): void {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === except) continue;
      send(socket, { type: "session_ended", message });
      try {
        socket.close(4000, "Game ended");
      } catch {
        // The socket may have closed concurrently.
      }
    }
  }
}

async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);

  if (!originAllowed(request, env)) {
    return jsonResponse(
      { error: { code: "ORIGIN_NOT_ALLOWED", message: "Origin not allowed." } },
      403,
    );
  }

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request, env) });
  }

  if (request.method === "GET" && url.pathname === "/health") {
    return jsonResponse(
      { ok: true, service: "number-duel-server" },
      200,
      corsHeaders(request, env),
    );
  }

  if (request.method === "POST" && url.pathname === "/rooms") {
    const body = objectValue(await readSmallJson(request), "request body");
    const displayName = stringValue(body.displayName, "player name", 100);
    const namespace = typedRoomNamespace(env);
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const roomCode = generateRoomCode();
      const result = await namespace
        .getByName(roomCode, { locationHint: "apac" })
        .createRoom(roomCode, displayName);
      if (!result.ok && result.error.code === "ROOM_EXISTS") continue;
      return rpcResponse(result, request, env);
    }
    return rpcResponse(
      {
        ok: false,
        error: {
          code: "ROOM_CODE_UNAVAILABLE",
          message: "Could not create a room code. Please try again.",
        },
        status: 503,
      },
      request,
      env,
    );
  }

  const joinMatch = /^\/rooms\/([A-HJ-NP-Z2-9]{6})\/join$/i.exec(url.pathname);
  if (request.method === "POST" && joinMatch) {
    const body = objectValue(await readSmallJson(request), "request body");
    const displayName = stringValue(body.displayName, "player name", 100);
    const result = await typedRoomNamespace(env)
      .getByName(joinMatch[1].toUpperCase())
      .joinRoom(displayName);
    return rpcResponse(result, request, env);
  }

  const socketMatch = /^\/rooms\/([A-HJ-NP-Z2-9]{6})\/ws$/i.exec(url.pathname);
  if (request.method === "GET" && socketMatch) {
    return typedRoomNamespace(env).getByName(socketMatch[1].toUpperCase()).fetch(request);
  }

  return jsonResponse(
    { error: { code: "NOT_FOUND", message: "Not found." } },
    404,
    corsHeaders(request, env),
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await handleRequest(request, env);
    } catch (error) {
      const failure = rpcFailure(error);
      if (failure.ok) return jsonResponse({}, 500);
      return jsonResponse(
        { error: failure.error },
        failure.status,
        corsHeaders(request, env),
      );
    }
  },
} satisfies ExportedHandler<Env>;
