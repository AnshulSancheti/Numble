import type {
  CreateGameResult,
  GamePlayer,
  GameRecord,
  GameSession,
  GameSnapshot,
  Guess,
  RevealedSecret,
  SubmitGuessResult,
} from '../types/game';

type JsonObject = Record<string, unknown>;
type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
};

const configuredUrl = process.env.EXPO_PUBLIC_GAME_SERVER_URL?.trim() ?? '';
const REQUEST_TIMEOUT_MS = 12_000;
const TERMINAL_SESSION_CODES = new Set(['ROOM_NOT_FOUND', 'INVALID_SESSION']);

export const hasGameServerConfig = /^wss?:\/\//i.test(configuredUrl);

export class GameServerError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'GameServerError';
  }
}

let socket: WebSocket | null = null;
let connectPromise: Promise<WebSocket> | null = null;
let resumePromise: Promise<GameSnapshot> | null = null;
let activeSession: GameSession | null = null;
let authenticated = false;
let lastSnapshot: GameSnapshot | null = null;
let nextRequestId = 1;
let reconnectAttempt = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
const pendingRequests = new Map<string, PendingRequest>();
const snapshotListeners = new Set<(snapshot: GameSnapshot) => void>();
const sessionEndedListeners = new Set<(message: string) => void>();

function asObject(value: unknown, label: string): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Invalid ${label} response from the game server.`);
  }
  return value as JsonObject;
}

function stringValue(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new Error(`Missing ${label} in the game-server response.`);
  }
  return value;
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function numberValue(value: unknown, label: string): number {
  if (typeof value !== 'number') {
    throw new Error(`Missing ${label} in the game-server response.`);
  }
  return value;
}

function booleanValue(value: unknown): boolean {
  return value === true;
}

function mapGame(rawValue: unknown): GameRecord {
  const raw = asObject(rawValue, 'game');
  const status = stringValue(raw.status, 'game status');
  if (!['waiting', 'choosing', 'playing', 'finished'].includes(status)) {
    throw new Error('The game server returned an unknown game status.');
  }

  return {
    id: stringValue(raw.id, 'game id'),
    roomCode: stringValue(raw.roomCode, 'room code'),
    status: status as GameRecord['status'],
    hostId: stringValue(raw.hostId, 'host id'),
    currentPlayerId: nullableString(raw.currentPlayerId),
    startingPlayerId: nullableString(raw.startingPlayerId),
    winnerId: nullableString(raw.winnerId),
    round: numberValue(raw.round, 'round'),
    createdAt: stringValue(raw.createdAt, 'created date'),
  };
}

function mapPlayer(rawValue: unknown): GamePlayer {
  const raw = asObject(rawValue, 'player');
  const seat = numberValue(raw.seat, 'player seat');
  if (seat !== 1 && seat !== 2) {
    throw new Error('The game server returned an invalid player seat.');
  }

  return {
    gameId: stringValue(raw.gameId, 'player game id'),
    playerId: stringValue(raw.playerId, 'player id'),
    displayName: stringValue(raw.displayName, 'display name'),
    seat,
    ready: booleanValue(raw.ready),
    wantsRematch: booleanValue(raw.wantsRematch),
  };
}

function mapGuess(rawValue: unknown): Guess {
  const raw = asObject(rawValue, 'guess');
  return {
    id: numberValue(raw.id, 'guess id'),
    gameId: stringValue(raw.gameId, 'guess game id'),
    playerId: stringValue(raw.playerId, 'guess player id'),
    turnNumber: numberValue(raw.turnNumber, 'turn number'),
    value: stringValue(raw.value, 'guess'),
    matchingDigits: numberValue(raw.matchingDigits, 'matching digits'),
    exactPositions: numberValue(raw.exactPositions, 'exact positions'),
    createdAt: stringValue(raw.createdAt, 'guess date'),
  };
}

function mapRevealedSecret(rawValue: unknown): RevealedSecret {
  const raw = asObject(rawValue, 'revealed secret');
  return {
    playerId: stringValue(raw.playerId, 'secret player id'),
    secret: stringValue(raw.secret, 'revealed secret'),
  };
}

function mapSnapshot(rawValue: unknown): GameSnapshot {
  const raw = asObject(rawValue, 'game snapshot');
  return {
    game: mapGame(raw.game),
    players: Array.isArray(raw.players) ? raw.players.map(mapPlayer) : [],
    guesses: Array.isArray(raw.guesses) ? raw.guesses.map(mapGuess) : [],
    mySecret: nullableString(raw.mySecret),
    revealedSecrets: Array.isArray(raw.revealedSecrets)
      ? raw.revealedSecrets.map(mapRevealedSecret)
      : [],
  };
}

function mapSessionResult(rawValue: unknown): CreateGameResult {
  const raw = asObject(rawValue, 'game session');
  return {
    gameId: stringValue(raw.gameId, 'game id'),
    roomCode: stringValue(raw.roomCode, 'room code'),
    playerId: stringValue(raw.playerId, 'player id'),
    sessionToken: stringValue(raw.sessionToken, 'session token'),
    snapshot: mapSnapshot(raw.snapshot),
  };
}

function emitSnapshot(snapshot: GameSnapshot) {
  lastSnapshot = snapshot;
  for (const listener of snapshotListeners) listener(snapshot);
}

function rejectPendingRequests(error: Error) {
  for (const pending of pendingRequests.values()) {
    clearTimeout(pending.timeout);
    pending.reject(error);
  }
  pendingRequests.clear();
}

function cancelReconnect() {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = null;
  reconnectAttempt = 0;
}

function endSession(message: string) {
  activeSession = null;
  authenticated = false;
  lastSnapshot = null;
  cancelReconnect();
  for (const listener of sessionEndedListeners) listener(message);
}

function isTerminalSessionError(error: unknown): error is GameServerError {
  return error instanceof GameServerError && TERMINAL_SESSION_CODES.has(error.code);
}

function endpointUrl(path: string, websocket: boolean): string {
  const url = new URL(configuredUrl);
  url.protocol = websocket
    ? url.protocol === 'wss:'
      ? 'wss:'
      : 'ws:'
    : url.protocol === 'wss:'
      ? 'https:'
      : 'http:';
  url.pathname = `${url.pathname.replace(/\/$/, '')}${path}`;
  url.search = '';
  url.hash = '';
  return url.toString();
}

async function postJson(path: string, fields: JsonObject): Promise<unknown> {
  if (!hasGameServerConfig) {
    throw new Error('Set EXPO_PUBLIC_GAME_SERVER_URL to a ws:// or wss:// server base URL.');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(endpointUrl(path, false), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(fields),
      signal: controller.signal,
    });
    const raw: unknown = await response.json();
    if (response.ok) return raw;
    const errorBody = asObject(raw, 'error response');
    const rawError = asObject(errorBody.error, 'error');
    throw new GameServerError(
      stringValue(rawError.code, 'error code'),
      stringValue(rawError.message, 'error message'),
    );
  } catch (error) {
    if (error instanceof GameServerError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('The game server took too long to respond.');
    }
    throw new Error('Could not connect to the Number Duel game server.');
  } finally {
    clearTimeout(timeout);
  }
}

function scheduleReconnect() {
  if (!activeSession || reconnectTimer || resumePromise) return;
  const delay = Math.min(1_000 * 2 ** reconnectAttempt, 10_000);
  reconnectAttempt += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void ensureAuthenticated().catch((error: unknown) => {
      if (isTerminalSessionError(error)) {
        endSession(error.message);
      } else {
        scheduleReconnect();
      }
    });
  }, delay);
}

function handleMessage(event: MessageEvent) {
  if (typeof event.data !== 'string') return;

  let message: JsonObject;
  try {
    message = asObject(JSON.parse(event.data), 'message');
  } catch {
    return;
  }

  if (message.type === 'response') {
    const requestId = typeof message.requestId === 'string' ? message.requestId : '';
    const pending = pendingRequests.get(requestId);
    if (!pending) return;
    pendingRequests.delete(requestId);
    clearTimeout(pending.timeout);

    if (message.ok === true) {
      pending.resolve(message.data);
      return;
    }
    const rawError = asObject(message.error, 'error');
    pending.reject(
      new GameServerError(
        stringValue(rawError.code, 'error code'),
        stringValue(rawError.message, 'error message'),
      ),
    );
    return;
  }

  if (message.type === 'game_snapshot') {
    try {
      emitSnapshot(mapSnapshot(message.snapshot));
    } catch {
      // Ignore malformed pushes and retain the last valid snapshot.
    }
    return;
  }

  if (message.type === 'session_ended') {
    endSession(
      typeof message.message === 'string' ? message.message : 'This game is no longer available.',
    );
  }
}

function connect(): Promise<WebSocket> {
  if (!hasGameServerConfig) {
    return Promise.reject(
      new Error('Set EXPO_PUBLIC_GAME_SERVER_URL to a ws:// or wss:// endpoint. See SETUP.md.'),
    );
  }
  if (socket?.readyState === WebSocket.OPEN) return Promise.resolve(socket);
  if (connectPromise) return connectPromise;
  const session = activeSession;
  if (!session) return Promise.reject(new Error('No active room session.'));

  const connection = new Promise<WebSocket>((resolve, reject) => {
    const nextSocket = new WebSocket(
      endpointUrl(`/rooms/${encodeURIComponent(session.roomCode)}/ws`, true),
    );
    let opened = false;

    nextSocket.onopen = () => {
      opened = true;
      socket = nextSocket;
      reconnectAttempt = 0;
      resolve(nextSocket);
    };
    nextSocket.onmessage = handleMessage;
    nextSocket.onerror = () => {
      if (!opened) reject(new Error('Could not connect to the Number Duel game server.'));
    };
    nextSocket.onclose = () => {
      const wasCurrentSocket = socket === nextSocket;
      if (wasCurrentSocket) {
        socket = null;
        authenticated = false;
        rejectPendingRequests(new Error('The connection to the game server was interrupted.'));
      }
      if (!opened) reject(new Error('Could not connect to the Number Duel game server.'));
      if (wasCurrentSocket) scheduleReconnect();
    };
  }).finally(() => {
    connectPromise = null;
  });
  connectPromise = connection;
  return connection;
}

async function request(type: string, fields: JsonObject = {}): Promise<unknown> {
  const activeSocket = await connect();
  const requestId = `${Date.now()}-${nextRequestId}`;
  nextRequestId += 1;

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pendingRequests.delete(requestId);
      reject(new Error('The game server took too long to respond.'));
    }, REQUEST_TIMEOUT_MS);
    pendingRequests.set(requestId, { resolve, reject, timeout });

    try {
      activeSocket.send(JSON.stringify({ type, requestId, ...fields }));
    } catch (error) {
      clearTimeout(timeout);
      pendingRequests.delete(requestId);
      reject(error instanceof Error ? error : new Error('Could not send the game request.'));
    }
  });
}

async function resumeActiveSession(): Promise<GameSnapshot> {
  if (!activeSession) throw new Error('No saved game session.');
  const raw = asObject(
    await request('resume_game', {
      gameId: activeSession.gameId,
      playerId: activeSession.playerId,
      sessionToken: activeSession.sessionToken,
    }),
    'resume game',
  );
  authenticated = true;
  const snapshot = mapSnapshot(raw.snapshot);
  emitSnapshot(snapshot);
  return snapshot;
}

async function ensureAuthenticated(): Promise<GameSnapshot> {
  if (authenticated && socket?.readyState === WebSocket.OPEN && lastSnapshot) {
    return lastSnapshot;
  }
  if (resumePromise) return resumePromise;

  resumePromise = resumeActiveSession()
    .catch((error: unknown) => {
      if (isTerminalSessionError(error)) endSession(error.message);
      throw error;
    })
    .finally(() => {
      resumePromise = null;
      if (!authenticated) scheduleReconnect();
    });
  return resumePromise;
}

function closeSocket() {
  const current = socket;
  socket = null;
  authenticated = false;
  if (current && current.readyState < WebSocket.CLOSING) current.close(1000, 'Client closed');
}

async function prepareForNewSession() {
  activeSession = null;
  lastSnapshot = null;
  cancelReconnect();
  closeSocket();
}

export async function createGame(displayName: string): Promise<CreateGameResult> {
  await prepareForNewSession();
  const result = mapSessionResult(await postJson('/rooms', { displayName }));
  activeSession = result;
  emitSnapshot(result.snapshot);
  await ensureAuthenticated();
  return result;
}

export async function joinGame(
  roomCode: string,
  displayName: string,
): Promise<CreateGameResult> {
  await prepareForNewSession();
  const normalizedRoomCode = roomCode.trim().toUpperCase();
  const result = mapSessionResult(
    await postJson(`/rooms/${encodeURIComponent(normalizedRoomCode)}/join`, { displayName }),
  );
  activeSession = result;
  emitSnapshot(result.snapshot);
  await ensureAuthenticated();
  return result;
}

export async function resumeGame(session: GameSession): Promise<GameSnapshot> {
  activeSession = session;
  return ensureAuthenticated();
}

export async function setSecret(gameId: string, secret: string): Promise<void> {
  await ensureAuthenticated();
  await request('set_secret', { gameId, secret });
}

export async function submitGuess(
  gameId: string,
  guess: string,
): Promise<SubmitGuessResult> {
  await ensureAuthenticated();
  const raw = asObject(await request('submit_guess', { gameId, guess }), 'submit guess');
  return {
    matchingDigits: numberValue(raw.matchingDigits, 'matching digits'),
    exactPositions: numberValue(raw.exactPositions, 'exact positions'),
    won: booleanValue(raw.won),
  };
}

export async function requestRematch(gameId: string): Promise<void> {
  await ensureAuthenticated();
  await request('request_rematch', { gameId });
}

export async function fetchGameSnapshot(gameId: string): Promise<GameSnapshot> {
  await ensureAuthenticated();
  const raw = asObject(await request('get_snapshot', { gameId }), 'get snapshot');
  const snapshot = mapSnapshot(raw.snapshot);
  emitSnapshot(snapshot);
  return snapshot;
}

export async function leaveGame(gameId: string): Promise<void> {
  try {
    await ensureAuthenticated();
    await request('leave_game', { gameId });
  } catch {
    // Leaving locally must still succeed if the server or room is already gone.
  } finally {
    activeSession = null;
    lastSnapshot = null;
    cancelReconnect();
    closeSocket();
  }
}

export function subscribeToGame(
  gameId: string,
  onSnapshot: (snapshot: GameSnapshot) => void,
  onSessionEnded: (message: string) => void,
): () => void {
  const snapshotListener = (snapshot: GameSnapshot) => {
    if (snapshot.game.id === gameId) onSnapshot(snapshot);
  };
  snapshotListeners.add(snapshotListener);
  sessionEndedListeners.add(onSessionEnded);
  if (lastSnapshot?.game.id === gameId) onSnapshot(lastSnapshot);

  return () => {
    snapshotListeners.delete(snapshotListener);
    sessionEndedListeners.delete(onSessionEnded);
  };
}

export function isExpiredGameSession(error: unknown): boolean {
  return isTerminalSessionError(error);
}
