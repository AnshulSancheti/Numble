import { StyleSheet, Text, View } from 'react-native';

import { AppButton, Card, Screen, SectionHeader } from '../components/ui';
import { colors, radii, spacing } from '../theme';

const steps = [
  ['01', 'LOCK A NUMBER', 'Each player secretly chooses 4 unique digits from 1 to 9.'],
  ['02', 'TAKE TURNS', "Guess the other player's number. The game checks it privately."],
  ['03', 'READ ONLY COUNTS', 'You see how many digits match and how many are correctly placed.'],
  ['04', 'CRACK ALL FOUR', 'Get 4 correct and 4 placed before your opponent does.'],
];

export function HowToPlayScreen({ onBack }: { onBack: () => void }) {
  return (
    <Screen>
      <SectionHeader
        description="The clues give you information, but never reveal which digit caused it."
        eyebrow="THE RULES"
        title="Deduce. Don’t disclose."
      />

      <View style={styles.steps}>
        {steps.map(([number, title, description]) => (
          <View key={number} style={styles.step}>
            <Text style={styles.stepNumber}>{number}</Text>
            <View style={styles.stepCopy}>
              <Text style={styles.stepTitle}>{title}</Text>
              <Text style={styles.stepDescription}>{description}</Text>
            </View>
          </View>
        ))}
      </View>

      <Card accent="lime">
        <Text style={styles.exampleLabel}>EXAMPLE</Text>
        <View style={styles.exampleNumbers}>
          <View>
            <Text style={styles.caption}>SECRET</Text>
            <Text style={styles.number}>1926</Text>
          </View>
          <Text style={styles.arrow}>←</Text>
          <View>
            <Text style={styles.caption}>GUESS</Text>
            <Text style={styles.number}>1639</Text>
          </View>
        </View>
        <View style={styles.clueLine}>
          <View style={[styles.clue, styles.clueCorrect]}>
            <Text style={styles.clueBig}>3</Text>
            <Text style={styles.clueSmall}>DIGITS CORRECT</Text>
          </View>
          <View style={[styles.clue, styles.cluePlaced]}>
            <Text style={styles.clueBig}>1</Text>
            <Text style={styles.clueSmall}>CORRECTLY PLACED</Text>
          </View>
        </View>
        <Text style={styles.hiddenText}>
          You are not told which 3 digits matched or which 1 was placed correctly.
        </Text>
      </Card>

      <AppButton onPress={onBack} title="GOT IT — LET'S PLAY" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  steps: { gap: spacing.md },
  step: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  stepNumber: { color: colors.violet, fontSize: 13, fontWeight: '900', letterSpacing: 1 },
  stepCopy: { flex: 1, gap: 4, paddingBottom: spacing.md, borderBottomWidth: 1, borderColor: colors.line },
  stepTitle: { color: colors.ink, fontSize: 15, fontWeight: '900', letterSpacing: 0.4 },
  stepDescription: { color: colors.inkSoft, fontSize: 14, lineHeight: 21 },
  exampleLabel: { color: colors.success, fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  exampleNumbers: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  caption: { color: colors.inkSoft, fontSize: 8, fontWeight: '900', letterSpacing: 1.2 },
  number: { color: colors.ink, fontSize: 31, fontWeight: '900', letterSpacing: 5 },
  arrow: { color: colors.violet, fontSize: 28, fontWeight: '900', paddingBottom: 2 },
  clueLine: { flexDirection: 'row', gap: spacing.sm },
  clue: { flex: 1, padding: spacing.md, borderRadius: radii.md, alignItems: 'center' },
  clueCorrect: { backgroundColor: colors.lime },
  cluePlaced: { backgroundColor: colors.violetSoft },
  clueBig: { color: colors.ink, fontSize: 27, fontWeight: '900' },
  clueSmall: { color: colors.inkSoft, fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  hiddenText: { color: colors.inkSoft, fontSize: 13, lineHeight: 19, fontStyle: 'italic' },
});
