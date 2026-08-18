import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { DigitPad } from '../components/DigitPad';
import { AppButton, BrandMark, Card, Screen, SectionHeader } from '../components/ui';
import { appendDigit, removeLastDigit, validateNumber } from '../lib/gameRules';
import { colors, radii, spacing } from '../theme';
import type { GameSnapshot } from '../types/game';

export function SecretScreen({
  snapshot,
  userId,
  busy,
  onLock,
  onLeave,
}: {
  snapshot: GameSnapshot;
  userId: string;
  busy: boolean;
  onLock: (secret: string) => Promise<unknown>;
  onLeave: () => void;
}) {
  const [secret, setSecret] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const me = snapshot.players.find((player) => player.playerId === userId);
  const opponent = snapshot.players.find((player) => player.playerId !== userId);

  async function lock() {
    const validationError = validateNumber(secret);
    if (validationError) {
      setLocalError(validationError);
      return;
    }

    setLocalError(null);
    try {
      await onLock(secret);
    } catch {
      // The shared error banner provides the server message.
    }
  }

  if (me?.ready) {
    return (
      <Screen>
        <View style={styles.topBar}>
          <BrandMark small />
          <AppButton compact onPress={onLeave} title="LEAVE" variant="quiet" />
        </View>
        <SectionHeader
          description="Your number is locked on the server and hidden from the other player."
          eyebrow={`ROUND ${snapshot.game.round}`}
          title="Secret locked."
        />
        <Card accent="lime">
          <Text style={styles.lockedLabel}>YOUR NUMBER</Text>
          <Text style={styles.lockedNumber}>{snapshot.mySecret ?? '••••'}</Text>
          <View style={styles.secureRow}>
            <View style={styles.secureDot} />
            <Text style={styles.secureText}>PRIVATE · SERVER PROTECTED</Text>
          </View>
        </Card>
        <View style={styles.waitingCard}>
          <View style={styles.pulse} />
          <View style={styles.waitingCopy}>
            <Text style={styles.waitingTitle}>Waiting for {opponent?.displayName ?? 'opponent'}</Text>
            <Text style={styles.waitingText}>The first turn begins as soon as both numbers are locked.</Text>
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.topBar}>
        <BrandMark small />
        <Text style={styles.roomCode}>ROOM {snapshot.game.roomCode}</Text>
      </View>
      <SectionHeader
        description="Use four different digits. Zero is not allowed. Only you will see this number."
        eyebrow={`ROUND ${snapshot.game.round} · CHOOSE CAREFULLY`}
        title="Set your secret."
      />

      <Card>
        <DigitPad
          concealed
          disabled={busy}
          onBackspace={() => setSecret(removeLastDigit(secret))}
          onDigit={(digit) => setSecret(appendDigit(secret, digit))}
          value={secret}
        />
        {localError ? <Text style={styles.error}>{localError}</Text> : null}
        <AppButton
          disabled={secret.length !== 4}
          loading={busy}
          onPress={() => void lock()}
          title="LOCK THIS NUMBER"
        />
      </Card>

      <View style={styles.privacyNote}>
        <Text style={styles.privacyIcon}>◉</Text>
        <Text style={styles.privacyText}>
          Your opponent will only receive totals such as “2 correct, 1 placed.” They never receive
          the matching digits.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  roomCode: { color: colors.inkSoft, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  error: { color: colors.danger, textAlign: 'center', fontSize: 13, fontWeight: '700' },
  privacyNote: { flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.sm, alignItems: 'flex-start' },
  privacyIcon: { color: colors.violet, fontSize: 18 },
  privacyText: { flex: 1, color: colors.inkSoft, fontSize: 13, lineHeight: 20 },
  lockedLabel: { color: colors.success, textAlign: 'center', fontSize: 10, fontWeight: '900', letterSpacing: 1.5 },
  lockedNumber: { color: colors.ink, textAlign: 'center', fontSize: 42, fontWeight: '900', letterSpacing: 12 },
  secureRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  secureDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success },
  secureText: { color: colors.success, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  waitingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: radii.lg,
    backgroundColor: 'rgba(255,255,255,0.52)',
  },
  pulse: { width: 16, height: 16, borderRadius: 8, backgroundColor: colors.violet },
  waitingCopy: { flex: 1, gap: 4 },
  waitingTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' },
  waitingText: { color: colors.inkSoft, fontSize: 13, lineHeight: 19 },
});
