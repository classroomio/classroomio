import { StyleSheet, View } from 'react-native';

import { RADII, SPACING } from '@/feature/common/constants/layout';
import { useTheme } from '@/feature/common/helpers/use-theme';

import { Text } from './text';

export type StatusLabelTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';

/** A short status word on a tinted background, such as "To do" or "Graded". */
export function StatusLabel({ tone = 'neutral', children }: { tone?: StatusLabelTone; children: string }) {
  const { colors } = useTheme();
  const palette = {
    neutral: { background: colors.muted, text: colors.inkMuted },
    primary: { background: colors.primaryTint, text: colors.primaryText },
    success: { background: colors.successTint, text: colors.success },
    warning: { background: colors.warningTint, text: colors.warning },
    danger: { background: colors.dangerTint, text: colors.danger }
  }[tone];

  return (
    <View style={[styles.label, { backgroundColor: palette.background }]}>
      <Text variant="micro" color={palette.text} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    flexShrink: 0,
    paddingHorizontal: SPACING.xs,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    borderCurve: 'continuous'
  }
});
