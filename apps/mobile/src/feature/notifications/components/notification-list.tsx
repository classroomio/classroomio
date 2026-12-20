import { FlashList } from '@shopify/flash-list';
import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';

import { SkeletonList, SkeletonText } from '@/feature/common/components/skeleton';
import { Spinner } from '@/feature/common/components/spinner';
import { Text } from '@/feature/common/components/text';
import { GUTTER, SPACING } from '@/feature/common/constants/layout';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import type { NotificationListEntry } from '@/feature/notifications/helpers/notification-groups';
import { notificationsCatalog } from '@/feature/notifications/translations/catalog';

import { NotificationRow } from './notification-row';

type NotificationListProps = {
  entries: NotificationListEntry[];
  loading: boolean;
  loadingMore: boolean;
  header: ReactElement;
  empty: ReactElement;
  onEndReached: () => void;
  /** Reports the content height so the dropdown can fit its height to the list. */
  onContentSizeChange: (width: number, height: number) => void;
};

/** Today and Earlier groups of notification cards, scrolling with `header` as the dropdown's only scroll view. */
export function NotificationList({
  entries,
  loading,
  loadingMore,
  header,
  empty,
  onEndReached,
  onContentSizeChange
}: NotificationListProps) {
  const t = useTranslations(notificationsCatalog);

  return (
    <FlashList
      data={entries}
      keyExtractor={(entry) => entry.key}
      getItemType={(entry) => entry.kind}
      renderItem={({ item: entry }) =>
        entry.kind === 'header' ? (
          <NotificationSectionHeader title={t(entry.section)} first={entry.first} />
        ) : (
          <NotificationRow item={entry.item} position={entry.position} />
        )
      }
      ListHeaderComponent={header}
      ListEmptyComponent={loading ? <NotificationListSkeleton /> : empty}
      ListFooterComponent={loadingMore ? <NotificationListFooter /> : null}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.5}
      onContentSizeChange={onContentSizeChange}
      contentContainerStyle={styles.content}
    />
  );
}

function NotificationSectionHeader({ title, first }: { title: string; first: boolean }) {
  return (
    <View style={[styles.sectionHeader, !first && styles.sectionGap]}>
      <Text variant="captionStrong" tone="muted" accessibilityRole="header">
        {title}
      </Text>
    </View>
  );
}

function NotificationListSkeleton() {
  return (
    <View>
      <View style={styles.sectionHeader}>
        <SkeletonText variant="captionStrong" lines={1} width={56} />
      </View>
      <SkeletonList count={5} media="avatar" />
    </View>
  );
}

function NotificationListFooter() {
  return (
    <View style={styles.footer}>
      <Spinner />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: SPACING.md, paddingTop: SPACING.md, paddingBottom: SPACING.md },
  sectionHeader: { marginBottom: SPACING.xs },
  sectionGap: { marginTop: SPACING.md },
  footer: { paddingVertical: SPACING.lg, alignItems: 'center' }
});
