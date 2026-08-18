import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ALLOWED_DIGITS, SECRET_LENGTH } from '../lib/gameRules';
import { colors, radii, spacing } from '../theme';

type DigitPadProps = {
  value: string;
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  concealed?: boolean;
  disabled?: boolean;
};

export function DigitPad({
  value,
  onDigit,
  onBackspace,
  concealed = false,
  disabled = false,
}: DigitPadProps) {
  return (
    <View style={styles.wrapper}>
      <View style={styles.display} accessibilityLabel={`${value.length} of ${SECRET_LENGTH} digits entered`}>
        {Array.from({ length: SECRET_LENGTH }, (_, index) => {
          const digit = value[index];
          return (
            <View key={index} style={[styles.slot, digit && styles.slotFilled]}>
              <Text style={styles.slotText}>{digit ? (concealed ? '●' : digit) : '—'}</Text>
            </View>
          );
        })}
      </View>

      <View style={styles.pad}>
        {ALLOWED_DIGITS.map((digit) => {
          const used = value.includes(digit);
          return (
            <Pressable
              key={digit}
              accessibilityRole="button"
              accessibilityLabel={`Digit ${digit}${used ? ', already used' : ''}`}
              disabled={disabled || used || value.length >= SECRET_LENGTH}
              onPress={() => onDigit(digit)}
              style={({ pressed }) => [
                styles.key,
                used && styles.keyUsed,
                pressed && styles.keyPressed,
              ]}
            >
              <Text style={[styles.keyText, used && styles.keyTextUsed]}>{digit}</Text>
            </Pressable>
          );
        })}
        <View style={styles.keySpacer} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete last digit"
          disabled={disabled || value.length === 0}
          onPress={onBackspace}
          style={({ pressed }) => [
            styles.key,
            styles.backspace,
            value.length === 0 && styles.keyUsed,
            pressed && styles.keyPressed,
          ]}
        >
          <Text style={styles.backspaceText}>⌫</Text>
        </Pressable>
        <View style={styles.keySpacer} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.lg },
  display: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm },
  slot: {
    width: 56,
    height: 68,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotFilled: { borderColor: colors.ink, backgroundColor: colors.lime },
  slotText: { color: colors.ink, fontSize: 28, fontWeight: '900' },
  pad: {
    width: '100%',
    maxWidth: 340,
    alignSelf: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  key: {
    width: '29%',
    aspectRatio: 1.35,
    minHeight: 58,
    maxHeight: 72,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyUsed: { backgroundColor: '#E5E1D7', borderColor: colors.line, opacity: 0.55 },
  keyPressed: { transform: [{ translateY: 2 }], backgroundColor: colors.violetSoft },
  keyText: { color: colors.ink, fontSize: 23, fontWeight: '800' },
  keyTextUsed: { color: '#8D887E', textDecorationLine: 'line-through' },
  backspace: { backgroundColor: colors.coralSoft },
  backspaceText: { color: colors.ink, fontSize: 24, fontWeight: '800' },
  keySpacer: { width: '29%', aspectRatio: 1.35, minHeight: 58, maxHeight: 72 },
});
