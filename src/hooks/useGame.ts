import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';

import { messageFromError } from '../lib/errors';
import * as gameService from '../services/gameService';
import type {
  CreateGameResult,
  GameSession,
  GameSnapshot,
  SubmitGuessResult,
} from '../types/game';

const ACTIVE_GAME_KEY = '@number-duel/active-game';

function parseStoredSession(value: string | null): GameSession | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<GameSession>;
    if (
      typeof parsed.gameId === 'string' &&
      typeof parsed.roomCode === 'string' &&
      typeof parsed.playerId === 'string' &&
      typeof parsed.sessionToken === 'string'
    ) {
      return {
        gameId: parsed.gameId,
        roomCode: parsed.roomCode,
        playerId: parsed.playerId,
        sessionToken: parsed.sessionToken,
      };
    }
  } catch {
    // Invalid local state is cleared during initialization.
  }
  return null;
}

function sessionFromResult(result: CreateGameResult): GameSession {
  return {
    gameId: result.gameId,
    roomCode: result.roomCode,
    playerId: result.playerId,
    sessionToken: result.sessionToken,
  };
}

export function useGame() {
  const [userId, setUserId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<GameSnapshot | null>(null);
  const [booting, setBooting] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const activeGameIdRef = useRef<string | null>(null);

  useEffect(() => {
    let mounted = true;

    async function initialize() {
      if (!gameService.hasGameServerConfig) {
        if (mounted) setBooting(false);
        return;
      }

      const storedValue = await AsyncStorage.getItem(ACTIVE_GAME_KEY);
      const storedSession = parseStoredSession(storedValue);
      if (!storedSession) {
        if (storedValue) await AsyncStorage.removeItem(ACTIVE_GAME_KEY);
        if (mounted) setBooting(false);
        return;
      }

      try {
        activeGameIdRef.current = storedSession.gameId;
        if (mounted) {
          setActiveGameId(storedSession.gameId);
          setUserId(storedSession.playerId);
        }
        const nextSnapshot = await gameService.resumeGame(storedSession);
        if (!mounted) return;
        setSnapshot(nextSnapshot);
      } catch (initializationError) {
        if (gameService.isExpiredGameSession(initializationError)) {
          await AsyncStorage.removeItem(ACTIVE_GAME_KEY);
          activeGameIdRef.current = null;
          if (mounted) {
            setActiveGameId(null);
            setUserId(null);
          }
        }
        if (mounted) setError(messageFromError(initializationError));
      } finally {
        if (mounted) setBooting(false);
      }
    }

    void initialize();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const gameId = activeGameId;
    if (!gameId) return undefined;

    return gameService.subscribeToGame(
      gameId,
      setSnapshot,
      (message) => {
        activeGameIdRef.current = null;
        setActiveGameId(null);
        setSnapshot(null);
        setUserId(null);
        setError(message);
        void AsyncStorage.removeItem(ACTIVE_GAME_KEY);
      },
    );
  }, [activeGameId]);

  const run = useCallback(async <T,>(operation: () => Promise<T>): Promise<T> => {
    setBusy(true);
    setError(null);
    try {
      return await operation();
    } catch (operationError) {
      setError(messageFromError(operationError));
      throw operationError;
    } finally {
      setBusy(false);
    }
  }, []);

  const openGame = useCallback(async (result: CreateGameResult) => {
    const session = sessionFromResult(result);
    activeGameIdRef.current = result.gameId;
    setActiveGameId(result.gameId);
    await AsyncStorage.setItem(ACTIVE_GAME_KEY, JSON.stringify(session));
    setUserId(result.playerId);
    setSnapshot(result.snapshot);
  }, []);

  const create = useCallback(
    async (displayName: string) =>
      run(async () => {
        const result = await gameService.createGame(displayName);
        await openGame(result);
        return result;
      }),
    [openGame, run],
  );

  const join = useCallback(
    async (roomCode: string, displayName: string) =>
      run(async () => {
        const result = await gameService.joinGame(roomCode, displayName);
        await openGame(result);
        return result;
      }),
    [openGame, run],
  );

  const lockSecret = useCallback(
    async (secret: string) =>
      run(async () => {
        if (!snapshot) throw new Error('No active game.');
        await gameService.setSecret(snapshot.game.id, secret);
      }),
    [run, snapshot],
  );

  const guess = useCallback(
    async (value: string): Promise<SubmitGuessResult> =>
      run(async () => {
        if (!snapshot) throw new Error('No active game.');
        return gameService.submitGuess(snapshot.game.id, value);
      }),
    [run, snapshot],
  );

  const rematch = useCallback(
    async () =>
      run(async () => {
        if (!snapshot) throw new Error('No active game.');
        await gameService.requestRematch(snapshot.game.id);
      }),
    [run, snapshot],
  );

  const leave = useCallback(async () => {
    const gameId = activeGameIdRef.current;
    activeGameIdRef.current = null;
    setActiveGameId(null);
    setSnapshot(null);
    setUserId(null);
    setError(null);
    await AsyncStorage.removeItem(ACTIVE_GAME_KEY);
    if (gameId) await gameService.leaveGame(gameId);
  }, []);

  const refresh = useCallback(async () => {
    const gameId = activeGameIdRef.current;
    if (!gameId) return;
    setSnapshot(await gameService.fetchGameSnapshot(gameId));
  }, []);

  return {
    configured: gameService.hasGameServerConfig,
    userId,
    snapshot,
    booting,
    busy,
    error,
    clearError: () => setError(null),
    create,
    join,
    lockSecret,
    guess,
    rematch,
    leave,
    refresh,
  };
}
