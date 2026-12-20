import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { RADII, SPACING } from '@/feature/common/constants/layout';
import { useTheme } from '@/feature/common/helpers/use-theme';

type ItemGroupRowProps = { index: number; count: number; children: ReactNode };

/** One row of a virtualized list drawn as part of a single `ItemGroup` card, with hairlines between rows. */
export function ItemGroupRow({ index, count, children }: ItemGroupRowProps) {
  const { colors } = useTheme();
  const first = index === 0;
  const last = index === count - 1;

  return (
    <View
      style={[
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.border },
        first && styles.first,
        last && styles.last
      ]}
    >
      {first ? null : <View style={[styles.separator, { backgroundColor: colors.border }]} />}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    borderLeftWidth: StyleSheet.hairlineWidth * 2,
    borderRightWidth: StyleSheet.hairlineWidth * 2,
    overflow: 'hidden'
  },
  first: {
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    borderCurve: 'continuous'
  },
  last: {
    borderBottomWidth: StyleSheet.hairlineWidth * 2,
    borderBottomLeftRadius: RADII.xl,
    borderBottomRightRadius: RADII.xl,
    borderCurve: 'continuous'
  },
  separator: { height: StyleSheet.hairlineWidth * 2, marginLeft: SPACING.md }
});
