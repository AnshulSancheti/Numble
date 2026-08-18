export type GameStatus = 'waiting' | 'choosing' | 'playing' | 'finished';

export type GameRecord = {
  id: string;
  roomCode: string;
  status: GameStatus;
  hostId: string;
  currentPlayerId: string | null;
  startingPlayerId: string | null;
  winnerId: string | null;
  round: number;
  createdAt: string;
};

export type GamePlayer = {
  gameId: string;
  playerId: string;
  displayName: string;
  seat: 1 | 2;
  ready: boolean;
  wantsRematch: boolean;
};

export type Guess = {
  id: number;
  gameId: string;
  playerId: string;
  turnNumber: number;
  value: string;
  matchingDigits: number;
  exactPositions: number;
  createdAt: string;
};

export type RevealedSecret = {
  playerId: string;
  secret: string;
};

export type GameSnapshot = {
  game: GameRecord;
  players: GamePlayer[];
  guesses: Guess[];
  mySecret: string | null;
  revealedSecrets: RevealedSecret[];
};

export type CreateGameResult = {
  gameId: string;
  roomCode: string;
  playerId: string;
  sessionToken: string;
  snapshot: GameSnapshot;
};

export type GameSession = Pick<
  CreateGameResult,
  'gameId' | 'roomCode' | 'playerId' | 'sessionToken'
>;

export type SubmitGuessResult = {
  matchingDigits: number;
  exactPositions: number;
  won: boolean;
};
