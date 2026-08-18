import { LinearGradient } from 'expo-linear-gradient';
import type { PropsWithChildren, ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, radii, spacing } from '../theme';

type ScreenProps = PropsWithChildren<{
  scroll?: boolean;
  header?: ReactNode;
  compact?: boolean;
}>;

export function Screen({ children, scroll = true, header, compact = false }: ScreenProps) {
  const content = (
    <View style={[styles.page, compact && styles.pageCompact]}>
      {header}
      {children}
    </View>
  );

  return (
    <LinearGradient colors={[colors.canvas, '#EDE8DC']} style={styles.screen}>
      <View style={[styles.orb, styles.orbTop]} />
      <View style={[styles.orb, styles.orbBottom]} />
      <SafeAreaView style={styles.safeArea} edges={['top', 'right', 'bottom', 'left']}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {content}
          </ScrollView>
        ) : (
          content
        )}
      </SafeAreaView>
    </LinearGradient>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';

type AppButtonProps = {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: ButtonVariant;
  compact?: boolean;
  testID?: string;
};

export function AppButton({
  title,
  onPress,
  disabled = false,
  loading = false,
  variant = 'primary',
  compact = false,
  testID,
}: AppButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || loading}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        styles[`button_${variant}`],
        compact && styles.buttonCompact,
        pressed && !(disabled || loading) && styles.buttonPressed,
        (disabled || loading) && styles.buttonDisabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? colors.ink : colors.violet} />
      ) : (
        <Text style={[styles.buttonText, styles[`buttonText_${variant}`]]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Card({
  children,
  accent,
}: PropsWithChildren<{ accent?: 'violet' | 'lime' | 'coral' }>) {
  return (
    <View
      style={[
        styles.card,
        accent === 'violet' && styles.cardViolet,
        accent === 'lime' && styles.cardLime,
        accent === 'coral' && styles.cardCoral,
      ]}
    >
      {children}
    </View>
  );
}

export function BrandMark({ small = false }: { small?: boolean }) {
  return (
    <View style={[styles.brandRow, small && styles.brandRowSmall]} accessibilityLabel="Number Duel">
      {['N', 'U', 'M', '4'].map((character, index) => (
        <View
          key={character}
          style={[
            styles.brandCell,
            small && styles.brandCellSmall,
            index === 3 && styles.brandCellAccent,
          ]}
        >
          <Text style={[styles.brandCharacter, small && styles.brandCharacterSmall]}>
            {character}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function Eyebrow({ children }: PropsWithChildren) {
  return <Text style={styles.eyebrow}>{children}</Text>;
}

export function ErrorBanner({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <View style={styles.errorBanner} accessibilityRole="alert">
      <Text style={styles.errorText}>{message}</Text>
      <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Dismiss error">
        <Text style={styles.errorDismiss}>×</Text>
      </Pressable>
    </View>
  );
}

export function LoadingScreen() {
  return (
    <Screen scroll={false} compact>
      <View style={styles.loadingContent}>
        <BrandMark />
        <ActivityIndicator size="large" color={colors.violet} />
        <Text style={styles.loadingText}>Setting the board…</Text>
      </View>
    </Screen>
  );
}

export function SectionHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
}) {
  return (
    <View style={styles.sectionHeader}>
      {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
      <Text style={styles.sectionTitle}>{title}</Text>
      {description ? <Text style={styles.sectionDescription}>{description}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safeArea: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  page: {
    width: '100%',
    maxWidth: 620,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  pageCompact: { flex: 1, justifyContent: 'center' },
  orb: {
    position: 'absolute',
    width: 280,
    height: 280,
    borderRadius: 140,
    opacity: 0.38,
  },
  orbTop: { backgroundColor: colors.violetSoft, top: -120, right: -120 },
  orbBottom: { backgroundColor: colors.lime, bottom: -160, left: -140 },
  button: {
    minHeight: 54,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  buttonCompact: { minHeight: 42, paddingHorizontal: spacing.md },
  button_primary: { backgroundColor: colors.lime, borderColor: colors.ink },
  button_secondary: { backgroundColor: colors.paper, borderColor: colors.ink },
  button_quiet: { backgroundColor: 'transparent', borderColor: colors.line },
  button_danger: { backgroundColor: colors.coralSoft, borderColor: colors.coral },
  buttonPressed: { transform: [{ translateY: 2 }], opacity: 0.88 },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { fontSize: 15, fontWeight: '800', letterSpacing: 0.7 },
  buttonText_primary: { color: colors.ink },
  buttonText_secondary: { color: colors.ink },
  buttonText_quiet: { color: colors.inkSoft },
  buttonText_danger: { color: colors.danger },
  card: {
    backgroundColor: colors.paper,
    borderColor: colors.ink,
    borderWidth: 1.5,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.md,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 3,
  },
  cardViolet: { backgroundColor: colors.violetSoft },
  cardLime: { backgroundColor: '#F2FFD0' },
  cardCoral: { backgroundColor: colors.coralSoft },
  brandRow: { flexDirection: 'row', gap: spacing.xs },
  brandRowSmall: { gap: 4 },
  brandCell: {
    width: 46,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
    backgroundColor: colors.ink,
    transform: [{ rotate: '-2deg' }],
  },
  brandCellSmall: { width: 32, height: 38, borderRadius: 8 },
  brandCellAccent: { backgroundColor: colors.violet, transform: [{ rotate: '3deg' }] },
  brandCharacter: { color: colors.white, fontSize: 25, fontWeight: '900' },
  brandCharacterSmall: { fontSize: 17 },
  eyebrow: {
    color: colors.violet,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '900',
    letterSpacing: 1.8,
    textTransform: 'uppercase',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.coralSoft,
    borderWidth: 1,
    borderColor: colors.coral,
  },
  errorText: { flex: 1, color: colors.danger, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  errorDismiss: { color: colors.danger, fontSize: 25, lineHeight: 26, fontWeight: '700' },
  loadingContent: { alignItems: 'center', gap: spacing.xl },
  loadingText: { color: colors.inkSoft, fontSize: 15, fontWeight: '600' },
  sectionHeader: { gap: spacing.sm },
  sectionTitle: { color: colors.ink, fontSize: 36, lineHeight: 40, fontWeight: '900', letterSpacing: -1.2 },
  sectionDescription: { color: colors.inkSoft, fontSize: 16, lineHeight: 24 },
});
