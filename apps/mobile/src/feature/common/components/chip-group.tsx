import { createContext, use, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { RADII, SPACING } from '@/feature/common/constants/layout';
import { selectionHaptic } from '@/feature/common/helpers/haptics';
import { useTheme } from '@/feature/common/helpers/use-theme';

import { PressableScale } from './pressable-scale';
import { Text } from './text';

const CHIP_MIN_HEIGHT = 36;

type ChipGroupContextValue = {
  value: string;
  onValueChange: (value: string) => void;
};

const ChipGroupContext = createContext<ChipGroupContextValue>({ value: '', onValueChange: () => {} });

type ChipGroupProps<T extends string> = {
  value: T;
  onValueChange: (value: T) => void;
  accessibilityLabel?: string;
  /** Wraps the chips onto new lines instead of scrolling them sideways in one row. */
  wrap?: boolean;
  children: ReactNode;
};

/** Single-select chips in one sideways-scrolling row, or wrapped. Exposed to assistive tech as a radio group. */
export function ChipGroup<T extends string>({
  value,
  onValueChange,
  accessibilityLabel,
  wrap = false,
  children
}: ChipGroupProps<T>) {
  const context = { value, onValueChange: (next: string) => onValueChange(next as T) };

  return (
    <ChipGroupContext value={context}>
      {wrap ? (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={accessibilityLabel}
          style={[styles.group, styles.wrap]}
        >
          {children}
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityRole="radiogroup"
          accessibilityLabel={accessibilityLabel}
          contentContainerStyle={styles.group}
        >
          {children}
        </ScrollView>
      )}
    </ChipGroupContext>
  );
}

type ChipGroupItemProps = {
  value: string;
  /** Formatted count shown dimmed after the label. */
  count?: string;
  children: string;
};

export function ChipGroupItem({ value, count, children }: ChipGroupItemProps) {
  const { colors } = useTheme();
  const context = use(ChipGroupContext);
  const selected = context.value === value;

  return (
    <PressableScale
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={() => {
        if (selected) return;

        selectionHaptic();
        context.onValueChange(value);
      }}
      style={[
        styles.chip,
        selected
          ? { backgroundColor: colors.primary, borderColor: colors.primary }
          : { backgroundColor: 'transparent', borderColor: colors.border }
      ]}
    >
      <Text variant="captionStrong" tone={selected ? 'onPrimary' : 'ink'} numberOfLines={1}>
        {children}
      </Text>
      {count ? (
        <Text variant="captionStrong" tone={selected ? 'onPrimary' : 'ink'} numberOfLines={1} style={styles.count}>
          {count}
        </Text>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', gap: SPACING.xs },
  wrap: { flexWrap: 'wrap' },
  chip: {
    flexDirection: 'row',
    gap: SPACING.xxs,
    minHeight: CHIP_MIN_HEIGHT,
    paddingHorizontal: SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: RADII.input,
    borderCurve: 'continuous'
  },
  count: { opacity: 0.6 }
});
