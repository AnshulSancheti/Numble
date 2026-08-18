import { createNumberDuelServer } from './gameServer.mjs';

function positiveInteger(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const port = positiveInteger(process.env.PORT, 8080);
const roomTtlMs = positiveInteger(process.env.ROOM_TTL_MS, 2 * 60 * 60 * 1000);
const allowedOrigins = (process.env.GAME_ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const gameServer = createNumberDuelServer({ port, roomTtlMs, allowedOrigins });
const address = await gameServer.listen();
const listeningPort = typeof address === 'object' && address ? address.port : port;

console.log(`Number Duel server listening on http://0.0.0.0:${listeningPort}`);
console.log(`WebSocket endpoint: ws://0.0.0.0:${listeningPort}/ws`);

async function shutDown() {
  await gameServer.close();
  process.exit(0);
}

process.once('SIGINT', () => void shutDown());
process.once('SIGTERM', () => void shutDown());
