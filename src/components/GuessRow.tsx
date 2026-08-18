import { StyleSheet, Text, View } from 'react-native';

import { colors, radii, spacing } from '../theme';
import type { Guess } from '../types/game';

export function GuessRow({
  guess,
  playerName,
  isMine,
}: {
  guess: Guess;
  playerName: string;
  isMine: boolean;
}) {
  return (
    <View style={[styles.row, isMine && styles.rowMine]}>
      <View style={styles.turnBadge}>
        <Text style={styles.turnText}>{guess.turnNumber}</Text>
      </View>
      <View style={styles.main}>
        <Text style={styles.player}>{isMine ? 'YOU' : playerName.toUpperCase()}</Text>
        <Text style={styles.guess}>{guess.value}</Text>
      </View>
      <View style={styles.clues}>
        <View style={[styles.clue, styles.clueMatch]}>
          <Text style={styles.clueNumber}>{guess.matchingDigits}</Text>
          <Text style={styles.clueLabel}>CORRECT</Text>
        </View>
        <View style={[styles.clue, styles.clueExact]}>
          <Text style={styles.clueNumber}>{guess.exactPositions}</Text>
          <Text style={styles.clueLabel}>PLACED</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
  },
  rowMine: { borderColor: colors.violet, backgroundColor: '#F9F7FF' },
  turnBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink,
  },
  turnText: { color: colors.white, fontSize: 11, fontWeight: '900' },
  main: { flex: 1, gap: 2 },
  player: { color: colors.inkSoft, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  guess: { color: colors.ink, fontSize: 22, fontWeight: '900', letterSpacing: 4 },
  clues: { flexDirection: 'row', gap: spacing.xs },
  clue: {
    minWidth: 54,
    paddingVertical: 7,
    paddingHorizontal: 7,
    borderRadius: radii.sm,
    alignItems: 'center',
  },
  clueMatch: { backgroundColor: colors.lime },
  clueExact: { backgroundColor: colors.violetSoft },
  clueNumber: { color: colors.ink, fontSize: 18, lineHeight: 20, fontWeight: '900' },
  clueLabel: { color: colors.inkSoft, fontSize: 7, fontWeight: '900', letterSpacing: 0.5 },
});
