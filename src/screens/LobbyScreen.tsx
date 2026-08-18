import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppButton, BrandMark, Card, Screen, SectionHeader } from '../components/ui';
import { colors, radii, spacing } from '../theme';
import type { GameSnapshot } from '../types/game';

export function LobbyScreen({
  snapshot,
  onLeave,
}: {
  snapshot: GameSnapshot;
  onLeave: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const host = snapshot.players.find((player) => player.seat === 1);

  async function copyCode() {
    await Clipboard.setStringAsync(snapshot.game.roomCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <Screen>
      <View style={styles.topBar}>
        <BrandMark small />
        <AppButton compact onPress={onLeave} title="LEAVE" variant="quiet" />
      </View>
      <SectionHeader
        description="Send this private code to your opponent. The duel starts when they enter it."
        eyebrow="ROOM CREATED"
        title="Waiting for player two."
      />

      <Card accent="violet">
        <Text style={styles.codeLabel}>YOUR ROOM CODE</Text>
        <View style={styles.codeBox}>
          <Text selectable style={styles.code}>{snapshot.game.roomCode}</Text>
        </View>
        <AppButton
          onPress={() => void copyCode()}
          title={copied ? 'COPIED!' : 'COPY ROOM CODE'}
          variant="secondary"
        />
      </Card>

      <View style={styles.players}>
        <View style={styles.playerRow}>
          <View style={[styles.statusDot, styles.statusOnline]} />
          <View style={styles.playerCopy}>
            <Text style={styles.playerName}>{host?.displayName ?? 'You'}</Text>
            <Text style={styles.playerState}>HOST · READY</Text>
          </View>
          <Text style={styles.seat}>P1</Text>
        </View>
        <View style={styles.playerRow}>
          <View style={[styles.statusDot, styles.statusWaiting]} />
          <View style={styles.playerCopy}>
            <Text style={styles.playerNameMuted}>Waiting…</Text>
            <Text style={styles.playerState}>ROOM OPEN</Text>
          </View>
          <Text style={styles.seat}>P2</Text>
        </View>
      </View>

      <Card accent="lime">
        <Text style={styles.tipTitle}>WHAT HAPPENS NEXT?</Text>
        <Text style={styles.tipText}>
          When your opponent joins, both of you choose a secret number. Neither phone receives the
          other player's number—only the clue counts.
        </Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  codeLabel: { color: colors.violet, fontSize: 10, fontWeight: '900', letterSpacing: 1.5, textAlign: 'center' },
  codeBox: {
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.violet,
    borderRadius: radii.md,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.md,
  },
  code: { color: colors.ink, fontSize: 35, fontWeight: '900', letterSpacing: 8, textAlign: 'center' },
  players: { gap: spacing.sm },
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    backgroundColor: 'rgba(255,255,255,0.56)',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.line,
  },
  statusDot: { width: 12, height: 12, borderRadius: 6 },
  statusOnline: { backgroundColor: colors.success },
  statusWaiting: { backgroundColor: colors.line },
  playerCopy: { flex: 1, gap: 2 },
  playerName: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  playerNameMuted: { color: '#8B877E', fontSize: 16, fontWeight: '800' },
  playerState: { color: colors.inkSoft, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  seat: { color: colors.violet, fontSize: 12, fontWeight: '900' },
  tipTitle: { color: colors.success, fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
  tipText: { color: colors.inkSoft, fontSize: 14, lineHeight: 21 },
});
