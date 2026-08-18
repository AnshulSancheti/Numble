import assert from 'node:assert/strict';

import { WebSocket } from 'ws';

import { createNumberDuelServer } from '../server/gameServer.mjs';

class TestClient {
  constructor(socket) {
    this.socket = socket;
    this.nextRequestId = 1;
    this.pending = new Map();
    this.snapshots = [];

    socket.on('message', (data) => {
      const message = JSON.parse(data.toString('utf8'));
      if (message.type === 'game_snapshot') {
        this.snapshots.push(message.snapshot);
        return;
      }
      if (message.type !== 'response') return;
      const pending = this.pending.get(message.requestId);
      if (!pending) return;
      this.pending.delete(message.requestId);
      clearTimeout(pending.timeout);
      if (message.ok) pending.resolve(message.data);
      else pending.reject(Object.assign(new Error(message.error.message), { code: message.error.code }));
    });
  }

  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.once('open', resolve);
      socket.once('error', reject);
    });
    return new TestClient(socket);
  }

  request(type, fields = {}) {
    const requestId = `test-${this.nextRequestId}`;
    this.nextRequestId += 1;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error(`Timed out waiting for ${type}`));
      }, 2_000);
      this.pending.set(requestId, { resolve, reject, timeout });
      this.socket.send(JSON.stringify({ type, requestId, ...fields }));
    });
  }

  async close() {
    if (this.socket.readyState >= WebSocket.CLOSING) return;
    await new Promise((resolve) => {
      this.socket.once('close', resolve);
      this.socket.close(1000, 'Test complete');
    });
  }
}

const gameServer = createNumberDuelServer({ host: '127.0.0.1', port: 0 });
const address = await gameServer.listen();
assert.equal(typeof address, 'object');
const websocketUrl = `ws://127.0.0.1:${address.port}/ws`;

let first;
let second;
let resumedFirst;
let invalidSessionClient;

try {
  const healthResponse = await fetch(`http://127.0.0.1:${address.port}/health`);
  assert.equal(healthResponse.status, 200);
  assert.deepEqual(await healthResponse.json(), { ok: true, activeRooms: 0 });

  first = await TestClient.connect(websocketUrl);
  second = await TestClient.connect(websocketUrl);

  const created = await first.request('create_game', { displayName: 'Ada' });
  assert.match(created.roomCode, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(created.snapshot.game.status, 'waiting');
  assert.ok(created.sessionToken.length >= 40);

  const joined = await second.request('join_game', {
    roomCode: created.roomCode,
    displayName: 'Linus',
  });
  assert.equal(joined.gameId, created.gameId);
  assert.equal(joined.snapshot.game.status, 'choosing');

  await first.request('set_secret', { gameId: created.gameId, secret: '1926' });
  await second.request('set_secret', { gameId: created.gameId, secret: '5738' });

  const firstSnapshotResult = await first.request('get_snapshot', { gameId: created.gameId });
  const secondSnapshotResult = await second.request('get_snapshot', { gameId: created.gameId });
  const firstSnapshot = firstSnapshotResult.snapshot;
  const secondSnapshot = secondSnapshotResult.snapshot;
  assert.equal(firstSnapshot.mySecret, '1926');
  assert.equal(secondSnapshot.mySecret, '5738');
  assert.deepEqual(firstSnapshot.revealedSecrets, []);
  assert.deepEqual(secondSnapshot.revealedSecrets, []);
  assert.equal(firstSnapshot.game.status, 'playing');

  invalidSessionClient = await TestClient.connect(websocketUrl);
  await assert.rejects(
    invalidSessionClient.request('resume_game', {
      gameId: created.gameId,
      playerId: created.playerId,
      sessionToken: 'not-the-real-token',
    }),
    (error) => error.code === 'INVALID_SESSION',
  );
  await invalidSessionClient.close();
  invalidSessionClient = null;

  await first.close();
  first = null;
  resumedFirst = await TestClient.connect(websocketUrl);
  const resumed = await resumedFirst.request('resume_game', {
    gameId: created.gameId,
    playerId: created.playerId,
    sessionToken: created.sessionToken,
  });
  assert.equal(resumed.snapshot.mySecret, '1926');
  assert.equal(resumed.snapshot.game.status, 'playing');

  const starterIsFirst = resumed.snapshot.game.currentPlayerId === created.playerId;
  const starter = starterIsFirst ? resumedFirst : second;
  const waitingPlayer = starterIsFirst ? second : resumedFirst;
  const starterGuess = starterIsFirst ? '5382' : '1639';

  await assert.rejects(
    waitingPlayer.request('submit_guess', {
      gameId: created.gameId,
      guess: '1234',
    }),
    (error) => error.code === 'OUT_OF_TURN',
  );

  const clue = await starter.request('submit_guess', {
    gameId: created.gameId,
    guess: starterGuess,
  });
  assert.deepEqual(clue, { matchingDigits: 3, exactPositions: 1, won: false });

  const winningGuess = starterIsFirst ? '1926' : '5738';
  const win = await waitingPlayer.request('submit_guess', {
    gameId: created.gameId,
    guess: winningGuess,
  });
  assert.equal(win.won, true);

  const finishedResult = await resumedFirst.request('get_snapshot', { gameId: created.gameId });
  assert.equal(finishedResult.snapshot.game.status, 'finished');
  assert.equal(finishedResult.snapshot.revealedSecrets.length, 2);

  await resumedFirst.request('request_rematch', { gameId: created.gameId });
  await second.request('request_rematch', { gameId: created.gameId });
  const rematchResult = await resumedFirst.request('get_snapshot', { gameId: created.gameId });
  assert.equal(rematchResult.snapshot.game.status, 'choosing');
  assert.equal(rematchResult.snapshot.game.round, 2);
  assert.equal(rematchResult.snapshot.guesses.length, 0);
  assert.equal(rematchResult.snapshot.mySecret, null);

  await resumedFirst.request('leave_game', { gameId: created.gameId });
  assert.equal(gameServer.activeRoomCount, 0);
  console.log('WebSocket multiplayer flow passed:', created.roomCode);
} finally {
  await Promise.allSettled(
    [first, second, resumedFirst, invalidSessionClient]
      .filter(Boolean)
      .map((client) => client.close()),
  );
  await gameServer.close();
}
