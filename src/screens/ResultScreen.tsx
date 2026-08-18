import { StyleSheet, Text, View } from 'react-native';

import { AppButton, BrandMark, Card, Screen } from '../components/ui';
import { colors, radii, spacing } from '../theme';
import type { GameSnapshot } from '../types/game';

export function ResultScreen({
  snapshot,
  userId,
  busy,
  onRematch,
  onLeave,
}: {
  snapshot: GameSnapshot;
  userId: string;
  busy: boolean;
  onRematch: () => Promise<unknown>;
  onLeave: () => void;
}) {
  const won = snapshot.game.winnerId === userId;
  const me = snapshot.players.find((player) => player.playerId === userId);
  const opponent = snapshot.players.find((player) => player.playerId !== userId);
  const myReveal = snapshot.revealedSecrets.find((item) => item.playerId === userId);
  const opponentReveal = snapshot.revealedSecrets.find((item) => item.playerId !== userId);
  const opponentRequested = opponent?.wantsRematch ?? false;
  const iRequested = me?.wantsRematch ?? false;

  async function rematch() {
    try {
      await onRematch();
    } catch {
      // The shared error banner provides the server message.
    }
  }

  return (
    <Screen>
      <View style={styles.topBar}>
        <BrandMark small />
        <Text style={styles.room}>ROOM {snapshot.game.roomCode}</Text>
      </View>

      <View style={styles.hero}>
        <Text style={styles.symbol}>{won ? '✦' : '◇'}</Text>
        <Text style={styles.eyebrow}>{won ? 'CODE CRACKED' : 'NUMBER PROTECTED'}</Text>
        <Text style={styles.title}>{won ? 'You won the duel.' : `${opponent?.displayName ?? 'Opponent'} cracked it.`}</Text>
        <Text style={styles.description}>
          {won
            ? `Solved in ${snapshot.guesses.filter((guess) => guess.playerId === userId).length} of your guesses.`
            : 'Study the clue trail and demand a rematch.'}
        </Text>
      </View>

      <Card accent={won ? 'lime' : 'coral'}>
        <Text style={styles.revealLabel}>THE NUMBERS REVEALED</Text>
        <View style={styles.reveals}>
          <View style={styles.revealItem}>
            <Text style={styles.playerLabel}>YOU · {me?.displayName?.toUpperCase()}</Text>
            <Text style={styles.number}>{myReveal?.secret ?? snapshot.mySecret ?? '••••'}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.revealItem}>
            <Text style={styles.playerLabel}>{opponent?.displayName?.toUpperCase() ?? 'OPPONENT'}</Text>
            <Text style={styles.number}>{opponentReveal?.secret ?? '••••'}</Text>
          </View>
        </View>
      </Card>

      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={styles.statNumber}>{snapshot.guesses.length}</Text>
          <Text style={styles.statLabel}>TOTAL GUESSES</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statNumber}>{snapshot.game.round}</Text>
          <Text style={styles.statLabel}>ROUND</Text>
        </View>
      </View>

      {iRequested ? (
        <Card accent="violet">
          <Text style={styles.waitTitle}>REMATCH REQUESTED</Text>
          <Text style={styles.waitText}>
            Waiting for {opponent?.displayName ?? 'your opponent'} to accept…
          </Text>
        </Card>
      ) : opponentRequested ? (
        <Card accent="violet">
          <Text style={styles.waitTitle}>{opponent?.displayName ?? 'Your opponent'} wants a rematch.</Text>
          <Text style={styles.waitText}>Accept to choose fresh secret numbers.</Text>
        </Card>
      ) : null}

      <AppButton
        disabled={iRequested}
        loading={busy}
        onPress={() => void rematch()}
        title={opponentRequested ? 'ACCEPT REMATCH' : 'REQUEST REMATCH'}
      />
      <AppButton onPress={onLeave} title="BACK TO HOME" variant="quiet" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  room: { color: colors.inkSoft, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  hero: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  symbol: { color: colors.violet, fontSize: 52, lineHeight: 56 },
  eyebrow: { color: colors.violet, fontSize: 11, fontWeight: '900', letterSpacing: 1.7 },
  title: { color: colors.ink, fontSize: 36, lineHeight: 40, fontWeight: '900', textAlign: 'center', letterSpacing: -1.2 },
  description: { color: colors.inkSoft, fontSize: 15, lineHeight: 22, textAlign: 'center' },
  revealLabel: { color: colors.inkSoft, fontSize: 9, fontWeight: '900', letterSpacing: 1.4, textAlign: 'center' },
  reveals: { flexDirection: 'row', alignItems: 'stretch' },
  revealItem: { flex: 1, alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.sm },
  playerLabel: { color: colors.inkSoft, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  number: { color: colors.ink, fontSize: 27, fontWeight: '900', letterSpacing: 5 },
  divider: { width: 1, backgroundColor: colors.ink, opacity: 0.25 },
  stats: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, alignItems: 'center', padding: spacing.md, backgroundColor: 'rgba(255,255,255,0.6)', borderWidth: 1, borderColor: colors.line, borderRadius: radii.md },
  statNumber: { color: colors.violet, fontSize: 25, fontWeight: '900' },
  statLabel: { color: colors.inkSoft, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  waitTitle: { color: colors.violet, fontSize: 13, fontWeight: '900', letterSpacing: 0.7 },
  waitText: { color: colors.inkSoft, fontSize: 14, lineHeight: 20 },
});
