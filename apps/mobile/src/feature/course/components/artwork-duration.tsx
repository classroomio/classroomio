import { StyleSheet, View } from 'react-native';

import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { withAlpha } from '@/feature/common/helpers/color';
import { useTheme } from '@/feature/common/helpers/use-theme';

/**
 * A short label on a course or path artwork: the length such as "45 min" in the bottom-right corner, or the kind such
 * as "Learning path" in the top-left corner.
 */
export function ArtworkDuration({ label, corner = 'right' }: { label: string; corner?: 'left' | 'right' }) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.root,
        corner === 'left' ? styles.left : styles.right,
        { backgroundColor: withAlpha(colors.artworkScrim, 0.6) }
      ]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Text variant="micro" style={{ color: colors.onSolid }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    paddingHorizontal: SPACING.xs,
    paddingVertical: 2,
    borderRadius: RADII.xs
  },
  left: { top: SPACING.sm, left: SPACING.sm },
  right: { bottom: SPACING.sm, right: SPACING.sm }
});
