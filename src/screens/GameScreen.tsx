import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { DigitPad } from '../components/DigitPad';
import { GuessRow } from '../components/GuessRow';
import { AppButton, BrandMark, Card, Screen } from '../components/ui';
import { appendDigit, removeLastDigit, validateNumber } from '../lib/gameRules';
import { colors, radii, spacing } from '../theme';
import type { GameSnapshot } from '../types/game';

export function GameScreen({
  snapshot,
  userId,
  busy,
  onGuess,
  onLeave,
}: {
  snapshot: GameSnapshot;
  userId: string;
  busy: boolean;
  onGuess: (guess: string) => Promise<unknown>;
  onLeave: () => void;
}) {
  const [guess, setGuess] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const me = snapshot.players.find((player) => player.playerId === userId);
  const opponent = snapshot.players.find((player) => player.playerId !== userId);
  const isMyTurn = snapshot.game.currentPlayerId === userId;
  const orderedGuesses = useMemo(
    () => [...snapshot.guesses].sort((a, b) => b.turnNumber - a.turnNumber),
    [snapshot.guesses],
  );

  async function submit() {
    const validationError = validateNumber(guess);
    if (validationError) {
      setLocalError(validationError);
      return;
    }
    setLocalError(null);
    try {
      await onGuess(guess);
      setGuess('');
    } catch {
      // The shared error banner provides the server message.
    }
  }

  return (
    <Screen>
      <View style={styles.topBar}>
        <BrandMark small />
        <View style={styles.roundPill}>
          <Text style={styles.roundText}>ROUND {snapshot.game.round}</Text>
        </View>
        <AppButton compact onPress={onLeave} title="EXIT" variant="quiet" />
      </View>

      <View style={[styles.turnBanner, isMyTurn ? styles.turnMine : styles.turnTheirs]}>
        <View style={[styles.turnDot, isMyTurn ? styles.turnDotMine : styles.turnDotTheirs]} />
        <View style={styles.turnCopy}>
          <Text style={styles.turnEyebrow}>{isMyTurn ? 'YOUR TURN' : 'OPPONENT THINKING'}</Text>
          <Text style={styles.turnTitle}>
            {isMyTurn ? `Crack ${opponent?.displayName ?? "their"}’s number.` : `Waiting for ${opponent?.displayName ?? 'opponent'}…`}
          </Text>
        </View>
      </View>

      <View style={styles.secretBar}>
        <View>
          <Text style={styles.secretLabel}>YOUR SECRET</Text>
          <Text style={styles.secretNumber}>{snapshot.mySecret ?? '••••'}</Text>
        </View>
        <View style={styles.turnCountBox}>
          <Text style={styles.turnCount}>{snapshot.guesses.length}</Text>
          <Text style={styles.turnCountLabel}>GUESSES</Text>
        </View>
      </View>

      {isMyTurn ? (
        <Card>
          <Text style={styles.cardTitle}>ENTER YOUR GUESS</Text>
          <DigitPad
            disabled={busy}
            onBackspace={() => setGuess(removeLastDigit(guess))}
            onDigit={(digit) => setGuess(appendDigit(guess, digit))}
            value={guess}
          />
          {localError ? <Text style={styles.error}>{localError}</Text> : null}
          <AppButton
            disabled={guess.length !== 4}
            loading={busy}
            onPress={() => void submit()}
            title="SUBMIT GUESS"
          />
        </Card>
      ) : (
        <Card accent="violet">
          <Text style={styles.waitingSymbol}>···</Text>
          <Text style={styles.waitingTitle}>Your keypad will unlock on your turn.</Text>
          <Text style={styles.waitingDescription}>
            Watch the history below and plan your next deduction.
          </Text>
        </Card>
      )}

      <View style={styles.historySection}>
        <View style={styles.historyHeader}>
          <Text style={styles.historyTitle}>GUESS HISTORY</Text>
          <View style={styles.legend}>
            <View style={[styles.legendDot, { backgroundColor: colors.lime }]} />
            <Text style={styles.legendText}>CORRECT</Text>
            <View style={[styles.legendDot, { backgroundColor: colors.violetSoft }]} />
            <Text style={styles.legendText}>PLACED</Text>
          </View>
        </View>
        {orderedGuesses.length ? (
          <View style={styles.guessList}>
            {orderedGuesses.map((item) => (
              <GuessRow
                guess={item}
                isMine={item.playerId === userId}
                key={item.id}
                playerName={
                  item.playerId === me?.playerId
                    ? me.displayName
                    : (opponent?.displayName ?? 'Opponent')
                }
              />
            ))}
          </View>
        ) : (
          <View style={styles.emptyHistory}>
            <Text style={styles.emptyTitle}>No clues yet.</Text>
            <Text style={styles.emptyText}>The first submitted guess will appear here.</Text>
          </View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  roundPill: { paddingVertical: 7, paddingHorizontal: spacing.sm, borderRadius: radii.pill, backgroundColor: colors.ink },
  roundText: { color: colors.white, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  turnBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radii.lg, borderWidth: 1.5 },
  turnMine: { backgroundColor: '#F2FFD0', borderColor: colors.limeDark },
  turnTheirs: { backgroundColor: colors.violetSoft, borderColor: colors.violet },
  turnDot: { width: 14, height: 14, borderRadius: 7 },
  turnDotMine: { backgroundColor: colors.success },
  turnDotTheirs: { backgroundColor: colors.violet },
  turnCopy: { flex: 1, gap: 2 },
  turnEyebrow: { color: colors.inkSoft, fontSize: 9, fontWeight: '900', letterSpacing: 1.3 },
  turnTitle: { color: colors.ink, fontSize: 18, fontWeight: '900' },
  secretBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.sm },
  secretLabel: { color: colors.inkSoft, fontSize: 8, fontWeight: '900', letterSpacing: 1.2 },
  secretNumber: { color: colors.ink, fontSize: 27, fontWeight: '900', letterSpacing: 6 },
  turnCountBox: { alignItems: 'center' },
  turnCount: { color: colors.violet, fontSize: 23, fontWeight: '900' },
  turnCountLabel: { color: colors.inkSoft, fontSize: 7, fontWeight: '900', letterSpacing: 1 },
  cardTitle: { color: colors.ink, fontSize: 12, fontWeight: '900', letterSpacing: 1.3, textAlign: 'center' },
  error: { color: colors.danger, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  waitingSymbol: { color: colors.violet, fontSize: 38, lineHeight: 34, fontWeight: '900', letterSpacing: 8, textAlign: 'center' },
  waitingTitle: { color: colors.ink, fontSize: 17, fontWeight: '900', textAlign: 'center' },
  waitingDescription: { color: colors.inkSoft, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  historySection: { gap: spacing.md },
  historyHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  historyTitle: { color: colors.ink, fontSize: 12, fontWeight: '900', letterSpacing: 1.2 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { color: colors.inkSoft, fontSize: 7, fontWeight: '900' },
  guessList: { gap: spacing.sm },
  emptyHistory: { padding: spacing.xl, borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed', borderRadius: radii.lg, alignItems: 'center', gap: 4 },
  emptyTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  emptyText: { color: colors.inkSoft, fontSize: 13 },
});
