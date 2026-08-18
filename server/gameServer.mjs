import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

import { WebSocket, WebSocketServer } from 'ws';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const SECRET_PATTERN = /^[1-9]{4}$/;
const MAX_MESSAGE_BYTES = 16 * 1024;
const DEFAULT_ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const HEARTBEAT_INTERVAL_MS = 30_000;
const ATTEMPT_WINDOW_MS = 60_000;
const MAX_ROOM_ATTEMPTS_PER_WINDOW = 30;

class GameError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function objectValue(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new GameError('INVALID_MESSAGE', 'Messages must be JSON objects.');
  }
  return value;
}

function stringValue(value, label, maxLength = 100) {
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new GameError('INVALID_MESSAGE', `Invalid ${label}.`);
  }
  return value;
}

function normalizeDisplayName(value) {
  const displayName = stringValue(value, 'player name', 100)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);

  if (displayName.length < 2) {
    throw new GameError('INVALID_NAME', 'Player name must be between 2 and 20 characters.');
  }
  return displayName;
}

function validateSecret(value) {
  const secret = stringValue(value, 'number', 4);
  if (!SECRET_PATTERN.test(secret) || new Set(secret).size !== 4) {
    throw new GameError('INVALID_NUMBER', 'Use four unique digits from 1 to 9.');
  }
  return secret;
}

function scoreGuess(secret, guess) {
  const exactPositions = [...guess].filter((digit, index) => digit === secret[index]).length;
  const matchingDigits = [...guess].filter((digit) => secret.includes(digit)).length;
  return { matchingDigits, exactPositions, won: exactPositions === 4 };
}

function generateRoomCode() {
  let code = '';
  for (let index = 0; index < 6; index += 1) {
    code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

function generateSessionToken() {
  return randomBytes(32).toString('base64url');
}

function hashToken(token) {
  return createHash('sha256').update(token).digest();
}

function tokenMatches(token, expectedHash) {
  const candidateHash = hashToken(token);
  return candidateHash.length === expectedHash.length && timingSafeEqual(candidateHash, expectedHash);
}

function publicSnapshot(room, playerId) {
  const players = [...room.players.values()]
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
    mySecret: room.players.get(playerId)?.secret ?? null,
    revealedSecrets:
      room.status === 'finished'
        ? players.map((player) => ({
            playerId: player.playerId,
            secret: room.players.get(player.playerId)?.secret ?? '',
          }))
        : [],
  };
}

function send(socket, message) {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

function sendResponse(socket, requestId, data = null) {
  send(socket, { type: 'response', requestId, ok: true, data });
}

function sendError(socket, requestId, error) {
  const gameError =
    error instanceof GameError
      ? error
      : new GameError('SERVER_ERROR', 'The game server could not process that request.');
  send(socket, {
    type: 'response',
    requestId,
    ok: false,
    error: { code: gameError.code, message: gameError.message },
  });
}

function touch(room) {
  room.lastActivityAt = Date.now();
}

export function createNumberDuelServer({
  host = '0.0.0.0',
  port = 8080,
  roomTtlMs = DEFAULT_ROOM_TTL_MS,
  allowedOrigins = [],
} = {}) {
  const roomsById = new Map();
  const roomIdsByCode = new Map();
  const attemptsByAddress = new Map();
  let cleanupTimer;
  let closing = false;

  const httpServer = createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/health') {
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ ok: true, activeRooms: roomsById.size }));
      return;
    }

    response.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ error: 'Not found' }));
  });

  const webSocketServer = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_MESSAGE_BYTES,
  });

  function originAllowed(origin) {
    return allowedOrigins.length === 0 || !origin || allowedOrigins.includes(origin);
  }

  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
    if (pathname !== '/ws' || !originAllowed(request.headers.origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    webSocketServer.handleUpgrade(request, socket, head, (client) => {
      webSocketServer.emit('connection', client, request);
    });
  });

  function useRoomAttempt(address) {
    const now = Date.now();
    const current = attemptsByAddress.get(address);
    if (!current || current.resetAt <= now) {
      attemptsByAddress.set(address, { count: 1, resetAt: now + ATTEMPT_WINDOW_MS });
      return;
    }
    current.count += 1;
    if (current.count > MAX_ROOM_ATTEMPTS_PER_WINDOW) {
      throw new GameError('RATE_LIMITED', 'Too many room attempts. Wait a minute and try again.');
    }
  }

  function createRoom(displayName) {
    let code;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const candidate = generateRoomCode();
      if (!roomIdsByCode.has(candidate)) {
        code = candidate;
        break;
      }
    }
    if (!code) {
      throw new GameError('ROOM_CODE_UNAVAILABLE', 'Could not create a room code. Please try again.');
    }

    const roomId = randomUUID();
    const playerId = randomUUID();
    const sessionToken = generateSessionToken();
    const now = Date.now();
    const room = {
      id: roomId,
      code,
      status: 'waiting',
      hostId: playerId,
      currentPlayerId: null,
      startingPlayerId: null,
      winnerId: null,
      round: 1,
      createdAt: new Date(now).toISOString(),
      lastActivityAt: now,
      nextGuessId: 1,
      guesses: [],
      players: new Map([
        [
          playerId,
          {
            id: playerId,
            tokenHash: hashToken(sessionToken),
            displayName,
            seat: 1,
            ready: false,
            wantsRematch: false,
            secret: null,
            socket: null,
          },
        ],
      ]),
    };

    roomsById.set(roomId, room);
    roomIdsByCode.set(code, roomId);
    return { room, playerId, sessionToken };
  }

  function findRoomByCode(value) {
    const roomCode = stringValue(value, 'room code', 20).trim().toUpperCase();
    if (!ROOM_CODE_PATTERN.test(roomCode)) {
      throw new GameError('INVALID_ROOM_CODE', 'Enter a valid six-character room code.');
    }
    const roomId = roomIdsByCode.get(roomCode);
    const room = roomId ? roomsById.get(roomId) : null;
    if (!room) {
      throw new GameError('ROOM_NOT_FOUND', 'Room not found. Check the code and try again.');
    }
    return room;
  }

  function attachSocket(socket, room, player) {
    if (player.socket && player.socket !== socket && player.socket.readyState === WebSocket.OPEN) {
      player.socket.close(4001, 'Session resumed on another connection');
    }
    player.socket = socket;
    socket.gameSession = { roomId: room.id, playerId: player.id };
    touch(room);
  }

  function joinRoom(room, displayName) {
    if (room.status !== 'waiting' || room.players.size >= 2) {
      throw new GameError('ROOM_UNAVAILABLE', 'This room is no longer accepting players.');
    }

    const playerId = randomUUID();
    const sessionToken = generateSessionToken();
    room.players.set(playerId, {
      id: playerId,
      tokenHash: hashToken(sessionToken),
      displayName,
      seat: 2,
      ready: false,
      wantsRematch: false,
      secret: null,
      socket: null,
    });
    room.status = 'choosing';
    room.startingPlayerId = randomInt(2) === 0 ? room.hostId : playerId;
    touch(room);
    return { playerId, sessionToken };
  }

  function authenticatedContext(socket, requestedGameId) {
    const session = socket.gameSession;
    if (!session) {
      throw new GameError('SESSION_REQUIRED', 'Resume or join a game first.');
    }
    if (requestedGameId && requestedGameId !== session.roomId) {
      throw new GameError('INVALID_SESSION', 'That game does not belong to this player session.');
    }

    const room = roomsById.get(session.roomId);
    const player = room?.players.get(session.playerId);
    if (!room || !player) {
      throw new GameError('ROOM_NOT_FOUND', 'This game is no longer available.');
    }
    return { room, player };
  }

  function broadcastSnapshots(room) {
    for (const player of room.players.values()) {
      send(player.socket, {
        type: 'game_snapshot',
        snapshot: publicSnapshot(room, player.id),
      });
    }
  }

  function closeRoom(room, message, exceptSocket = null) {
    roomsById.delete(room.id);
    roomIdsByCode.delete(room.code);
    for (const player of room.players.values()) {
      const socket = player.socket;
      player.socket = null;
      if (socket && socket !== exceptSocket) {
        send(socket, { type: 'session_ended', message });
        socket.close(4000, 'Game ended');
      }
    }
  }

  function createSessionResult(room, playerId, sessionToken) {
    return {
      gameId: room.id,
      roomCode: room.code,
      playerId,
      sessionToken,
      snapshot: publicSnapshot(room, playerId),
    };
  }

  async function handleRequest(socket, request, address) {
    const type = stringValue(request.type, 'message type', 40);
    const requestId = stringValue(request.requestId, 'request id', 100);

    switch (type) {
      case 'create_game': {
        if (socket.gameSession) {
          throw new GameError('SESSION_ACTIVE', 'Leave the current game before creating another.');
        }
        useRoomAttempt(address);
        const displayName = normalizeDisplayName(request.displayName);
        const { room, playerId, sessionToken } = createRoom(displayName);
        const player = room.players.get(playerId);
        attachSocket(socket, room, player);
        sendResponse(socket, requestId, createSessionResult(room, playerId, sessionToken));
        broadcastSnapshots(room);
        return;
      }

      case 'join_game': {
        if (socket.gameSession) {
          throw new GameError('SESSION_ACTIVE', 'Leave the current game before joining another.');
        }
        useRoomAttempt(address);
        const displayName = normalizeDisplayName(request.displayName);
        const room = findRoomByCode(request.roomCode);
        const { playerId, sessionToken } = joinRoom(room, displayName);
        const player = room.players.get(playerId);
        attachSocket(socket, room, player);
        sendResponse(socket, requestId, createSessionResult(room, playerId, sessionToken));
        broadcastSnapshots(room);
        return;
      }

      case 'resume_game': {
        if (socket.gameSession) {
          throw new GameError('SESSION_ACTIVE', 'This connection already has an active session.');
        }
        const gameId = stringValue(request.gameId, 'game id', 100);
        const playerId = stringValue(request.playerId, 'player id', 100);
        const sessionToken = stringValue(request.sessionToken, 'session token', 200);
        const room = roomsById.get(gameId);
        const player = room?.players.get(playerId);
        if (!room || !player) {
          throw new GameError('ROOM_NOT_FOUND', 'This game is no longer available.');
        }
        if (!tokenMatches(sessionToken, player.tokenHash)) {
          throw new GameError('INVALID_SESSION', 'The saved player session is invalid.');
        }
        attachSocket(socket, room, player);
        const snapshot = publicSnapshot(room, playerId);
        sendResponse(socket, requestId, { snapshot });
        broadcastSnapshots(room);
        return;
      }

      case 'get_snapshot': {
        const gameId = stringValue(request.gameId, 'game id', 100);
        const { room, player } = authenticatedContext(socket, gameId);
        touch(room);
        sendResponse(socket, requestId, { snapshot: publicSnapshot(room, player.id) });
        return;
      }

      case 'set_secret': {
        const gameId = stringValue(request.gameId, 'game id', 100);
        const secret = validateSecret(request.secret);
        const { room, player } = authenticatedContext(socket, gameId);
        if (room.status !== 'choosing') {
          throw new GameError(
            'INVALID_GAME_STATE',
            'Secret numbers cannot be changed after guessing begins.',
          );
        }
        player.secret = secret;
        player.ready = true;
        if ([...room.players.values()].filter((item) => item.ready).length === 2) {
          room.status = 'playing';
          room.currentPlayerId = room.startingPlayerId;
        }
        touch(room);
        sendResponse(socket, requestId);
        broadcastSnapshots(room);
        return;
      }

      case 'submit_guess': {
        const gameId = stringValue(request.gameId, 'game id', 100);
        const guess = validateSecret(request.guess);
        const { room, player } = authenticatedContext(socket, gameId);
        if (room.status !== 'playing') {
          throw new GameError('INVALID_GAME_STATE', 'This game is not accepting guesses.');
        }
        if (room.currentPlayerId !== player.id) {
          throw new GameError('OUT_OF_TURN', 'Wait for your turn.');
        }
        const opponent = [...room.players.values()].find((item) => item.id !== player.id);
        if (!opponent?.secret) {
          throw new GameError('OPPONENT_NOT_READY', 'The opponent has not locked a secret number.');
        }

        const result = scoreGuess(opponent.secret, guess);
        room.guesses.push({
          id: room.nextGuessId,
          gameId: room.id,
          playerId: player.id,
          turnNumber: room.guesses.length + 1,
          value: guess,
          matchingDigits: result.matchingDigits,
          exactPositions: result.exactPositions,
          createdAt: new Date().toISOString(),
        });
        room.nextGuessId += 1;

        if (result.won) {
          room.status = 'finished';
          room.winnerId = player.id;
          room.currentPlayerId = null;
        } else {
          room.currentPlayerId = opponent.id;
        }
        touch(room);
        sendResponse(socket, requestId, result);
        broadcastSnapshots(room);
        return;
      }

      case 'request_rematch': {
        const gameId = stringValue(request.gameId, 'game id', 100);
        const { room, player } = authenticatedContext(socket, gameId);
        if (room.status !== 'finished') {
          throw new GameError('INVALID_GAME_STATE', 'A rematch can only start after the game ends.');
        }
        player.wantsRematch = true;
        if ([...room.players.values()].every((item) => item.wantsRematch)) {
          const nextStarter = [...room.players.keys()].find(
            (playerId) => playerId !== room.startingPlayerId,
          );
          room.status = 'choosing';
          room.currentPlayerId = null;
          room.startingPlayerId = nextStarter;
          room.winnerId = null;
          room.round += 1;
          room.guesses = [];
          room.nextGuessId = 1;
          for (const item of room.players.values()) {
            item.ready = false;
            item.wantsRematch = false;
            item.secret = null;
          }
        }
        touch(room);
        sendResponse(socket, requestId);
        broadcastSnapshots(room);
        return;
      }

      case 'leave_game': {
        const gameId = stringValue(request.gameId, 'game id', 100);
        const { room } = authenticatedContext(socket, gameId);
        sendResponse(socket, requestId);
        socket.gameSession = null;
        closeRoom(room, 'The other player left the room.', socket);
        return;
      }

      default:
        throw new GameError('UNKNOWN_MESSAGE', 'Unknown game-server message.');
    }
  }

  webSocketServer.on('connection', (socket, request) => {
    socket.isAlive = true;
    socket.gameSession = null;
    const address = request.socket.remoteAddress ?? 'unknown';

    socket.on('pong', () => {
      socket.isAlive = true;
    });

    socket.on('message', (data, isBinary) => {
      let requestId = null;
      try {
        if (isBinary) {
          throw new GameError('INVALID_MESSAGE', 'Binary messages are not supported.');
        }
        const request = objectValue(JSON.parse(data.toString('utf8')));
        requestId = typeof request.requestId === 'string' ? request.requestId : null;
        void handleRequest(socket, request, address).catch((error) => {
          sendError(socket, requestId, error);
        });
      } catch (error) {
        sendError(socket, requestId, error);
      }
    });

    socket.on('close', () => {
      const session = socket.gameSession;
      const room = session ? roomsById.get(session.roomId) : null;
      const player = room?.players.get(session?.playerId);
      if (player?.socket === socket) {
        player.socket = null;
      }
    });

    socket.on('error', () => {
      // The close handler owns connection cleanup.
    });
  });

  function cleanUp() {
    const now = Date.now();
    for (const socket of webSocketServer.clients) {
      if (!socket.isAlive) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }

    for (const room of roomsById.values()) {
      if (now - room.lastActivityAt >= roomTtlMs) {
        closeRoom(room, 'This room expired after a period of inactivity.');
      }
    }
    for (const [address, attempt] of attemptsByAddress) {
      if (attempt.resetAt <= now) attemptsByAddress.delete(address);
    }
  }

  return {
    async listen() {
      if (cleanupTimer) return httpServer.address();
      await new Promise((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, host, () => {
          httpServer.off('error', reject);
          resolve();
        });
      });
      cleanupTimer = setInterval(cleanUp, HEARTBEAT_INTERVAL_MS);
      return httpServer.address();
    },

    async close() {
      if (closing) return;
      closing = true;
      if (cleanupTimer) clearInterval(cleanupTimer);
      cleanupTimer = undefined;
      for (const socket of webSocketServer.clients) socket.terminate();
      await new Promise((resolve) => webSocketServer.close(resolve));
      if (httpServer.listening) {
        await new Promise((resolve, reject) => {
          httpServer.close((error) => (error ? reject(error) : resolve()));
        });
      }
    },

    get activeRoomCount() {
      return roomsById.size;
    },
  };
}
