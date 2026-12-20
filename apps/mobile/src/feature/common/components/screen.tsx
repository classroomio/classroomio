import type { ReactNode, Ref } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance, type ScrollViewProps } from 'react-native';

import { GUTTER, SPACING } from '@/feature/common/constants/layout';
import { useTheme } from '@/feature/common/helpers/use-theme';

import { Icon, type AppIcon } from './icon';
import { Text } from './text';
import { PullRefreshControl, type RefreshHandler } from '@/feature/common/components/pull-refresh-control';

type ScreenScrollViewProps = ScrollViewProps & {
  ref?: Ref<ScrollViewInstance>;
  onRefresh?: RefreshHandler;
};

export function ScreenScrollView({ onRefresh, contentContainerStyle, style, ...props }: ScreenScrollViewProps) {
  const { colors } = useTheme();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      refreshControl={onRefresh ? <PullRefreshControl onRefresh={onRefresh} /> : undefined}
      {...props}
      style={[{ backgroundColor: colors.background }, style]}
      contentContainerStyle={[styles.content, contentContainerStyle]}
    />
  );
}

export function ScreenSection({ children }: { children: ReactNode }) {
  return <View style={styles.section}>{children}</View>;
}

type ScreenSectionHeaderProps = {
  title: string;
  icon?: AppIcon;
  /** Formatted count shown after the title. */
  count?: string;
  action?: ReactNode;
};

export function ScreenSectionHeader({ title, icon, count, action }: ScreenSectionHeaderProps) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionTitle}>
        {icon ? <Icon icon={icon} size={18} tone="primary" /> : null}
        <Text variant="subheading" accessibilityRole="header" style={styles.sectionTitleText}>
          {title}
        </Text>
        {count ? (
          <Text variant="caption" tone="muted">
            {count}
          </Text>
        ) : null}
      </View>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingTop: SPACING.xs, paddingBottom: SPACING.xxxl, gap: SPACING.xl },
  section: { gap: SPACING.sm },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    minHeight: 24
  },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, flexShrink: 1 },
  sectionTitleText: { flexShrink: 1 }
});
