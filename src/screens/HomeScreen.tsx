import { useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppButton, BrandMark, Card, Eyebrow, Screen } from '../components/ui';
import { normalizeDisplayName, normalizeRoomCode } from '../lib/gameRules';
import { colors, radii, spacing } from '../theme';

type HomeScreenProps = {
  configured: boolean;
  busy: boolean;
  onCreate: (displayName: string) => Promise<unknown>;
  onJoin: (roomCode: string, displayName: string) => Promise<unknown>;
  onHowToPlay: () => void;
};

const apkUrl = process.env.EXPO_PUBLIC_APK_URL?.trim() ?? '';

export function HomeScreen({
  configured,
  busy,
  onCreate,
  onJoin,
  onHowToPlay,
}: HomeScreenProps) {
  const [displayName, setDisplayName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  function validName(): string | null {
    const normalized = normalizeDisplayName(displayName);
    if (normalized.length < 2) {
      setFormError('Enter a name with at least 2 characters.');
      return null;
    }
    setFormError(null);
    return normalized;
  }

  async function create() {
    const name = validName();
    if (!name) return;
    try {
      await onCreate(name);
    } catch {
      // The shared error banner provides the server message.
    }
  }

  async function join() {
    const name = validName();
    if (!name) return;
    if (roomCode.length !== 6) {
      setFormError('Enter the complete 6-character room code.');
      return;
    }
    try {
      await onJoin(roomCode, name);
    } catch {
      // The shared error banner provides the server message.
    }
  }

  return (
    <Screen>
      <View style={styles.hero}>
        <BrandMark />
        <View style={styles.heroCopy}>
          <Eyebrow>PRIVATE CODE-BREAKING DUEL</Eyebrow>
          <Text style={styles.title}>Crack their number.{`\n`}Protect yours.</Text>
          <Text style={styles.subtitle}>
            Four unique digits. Count-only clues. No hints about which digit matched.
          </Text>
        </View>
      </View>

      <Card>
        <Text style={styles.cardTitle}>{joining ? 'JOIN A DUEL' : 'START A DUEL'}</Text>
        <Text style={styles.label}>YOUR NAME</Text>
        <TextInput
          autoCapitalize="words"
          autoCorrect={false}
          editable={!busy}
          maxLength={20}
          onChangeText={setDisplayName}
          placeholder="Player name"
          placeholderTextColor="#8B877E"
          returnKeyType={joining ? 'next' : 'done'}
          style={styles.input}
          value={displayName}
        />

        {joining ? (
          <>
            <Text style={styles.label}>ROOM CODE</Text>
            <TextInput
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!busy}
              maxLength={6}
              onChangeText={(value) => setRoomCode(normalizeRoomCode(value))}
              onSubmitEditing={() => void join()}
              placeholder="ABC234"
              placeholderTextColor="#8B877E"
              returnKeyType="go"
              style={[styles.input, styles.codeInput]}
              value={roomCode}
            />
          </>
        ) : null}

        {formError ? <Text style={styles.formError}>{formError}</Text> : null}

        <AppButton
          disabled={!configured}
          loading={busy}
          onPress={() => void (joining ? join() : create())}
          title={joining ? 'ENTER ROOM  →' : 'CREATE PRIVATE ROOM  →'}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setJoining((value) => !value);
            setFormError(null);
          }}
          style={styles.switchMode}
        >
          <Text style={styles.switchModeText}>
            {joining ? 'Want to host? Create a room' : 'Have a code? Join a room'}
          </Text>
        </Pressable>
      </Card>

      {!configured ? (
        <Card accent="coral">
          <Text style={styles.noticeTitle}>BACKEND SETUP NEEDED</Text>
          <Text style={styles.noticeText}>
            Online play stays locked until EXPO_PUBLIC_GAME_SERVER_URL points to the Number Duel
            WebSocket server. Follow SETUP.md in the project.
          </Text>
        </Card>
      ) : null}

      <View style={styles.ruleStrip}>
        <View style={styles.ruleItem}>
          <Text style={styles.ruleNumber}>1–9</Text>
          <Text style={styles.ruleLabel}>NO ZERO</Text>
        </View>
        <View style={styles.ruleDivider} />
        <View style={styles.ruleItem}>
          <Text style={styles.ruleNumber}>×1</Text>
          <Text style={styles.ruleLabel}>NO REPEATS</Text>
        </View>
        <View style={styles.ruleDivider} />
        <View style={styles.ruleItem}>
          <Text style={styles.ruleNumber}>4</Text>
          <Text style={styles.ruleLabel}>DIGITS</Text>
        </View>
      </View>

      <AppButton onPress={onHowToPlay} title="HOW TO PLAY" variant="secondary" />

      {apkUrl ? (
        <Card accent="violet">
          <Text style={styles.downloadEyebrow}>ANDROID</Text>
          <Text style={styles.downloadTitle}>Take the duel with you.</Text>
          <Text style={styles.noticeText}>
            Download the signed APK directly. Google Play is not required.
          </Text>
          <AppButton
            onPress={() => void Linking.openURL(apkUrl)}
            title={Platform.OS === 'android' ? 'DOWNLOAD APK' : 'GET ANDROID APK'}
            variant="secondary"
          />
        </Card>
      ) : null}

      <Text style={styles.footer}>NUMBER DUEL · PRIVATE ROOMS · COUNT-ONLY CLUES</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.sm },
  heroCopy: { gap: spacing.md },
  title: { color: colors.ink, fontSize: 44, lineHeight: 47, fontWeight: '900', letterSpacing: -2 },
  subtitle: { color: colors.inkSoft, fontSize: 17, lineHeight: 25, maxWidth: 480 },
  cardTitle: { color: colors.ink, fontSize: 20, fontWeight: '900', letterSpacing: -0.3 },
  label: { color: colors.inkSoft, fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  input: {
    minHeight: 54,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.white,
    color: colors.ink,
    paddingHorizontal: spacing.md,
    fontSize: 17,
    fontWeight: '700',
  },
  codeInput: { fontSize: 23, letterSpacing: 6, textTransform: 'uppercase' },
  formError: { color: colors.danger, fontSize: 13, fontWeight: '700' },
  switchMode: { paddingVertical: spacing.xs, alignItems: 'center' },
  switchModeText: { color: colors.violet, fontSize: 14, fontWeight: '800' },
  noticeTitle: { color: colors.danger, fontSize: 13, fontWeight: '900', letterSpacing: 1.2 },
  noticeText: { color: colors.inkSoft, fontSize: 14, lineHeight: 21 },
  ruleStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1.5,
    borderBottomWidth: 1.5,
    borderColor: colors.ink,
    paddingVertical: spacing.md,
  },
  ruleItem: { flex: 1, alignItems: 'center', gap: 3 },
  ruleNumber: { color: colors.ink, fontSize: 22, fontWeight: '900' },
  ruleLabel: { color: colors.inkSoft, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  ruleDivider: { width: 1, height: 36, backgroundColor: colors.line },
  downloadEyebrow: { color: colors.violet, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  downloadTitle: { color: colors.ink, fontSize: 24, lineHeight: 28, fontWeight: '900' },
  footer: { color: colors.inkSoft, fontSize: 9, fontWeight: '800', letterSpacing: 1, textAlign: 'center' },
});
