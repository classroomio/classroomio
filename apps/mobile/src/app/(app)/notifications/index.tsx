import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { BellIcon } from 'phosphor-react-native/src/icons/Bell';
import { useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, FadeOut, Keyframe, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyIllustration,
  EmptyMedia,
  EmptyTitle
} from '@/feature/common/components/empty';
import { OfflineNotice } from '@/feature/common/components/offline-notice';
import { GUTTER, RADII, SPACING } from '@/feature/common/constants/layout';
import { DURATION, EASE_OUT } from '@/feature/common/constants/motion';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { useIsOffline } from '@/feature/common/helpers/network-status';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useMarkAllNotificationsRead, useNotificationsQuery } from '@/feature/notifications/api/notifications';
import { NotificationActions } from '@/feature/notifications/components/notification-actions';
import { NotificationList } from '@/feature/notifications/components/notification-list';
import { NotificationsSheetHeader } from '@/feature/notifications/components/notifications-sheet-header';
import { groupNotifications } from '@/feature/notifications/helpers/notification-groups';
import { closeNotificationsSheet } from '@/feature/notifications/helpers/notifications-sheet';
import { notificationsCatalog } from '@/feature/notifications/translations/catalog';

const DROP_IN = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: -12 }, { scale: 0.98 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: EASE_OUT }
})
  .duration(DURATION.base)
  .reduceMotion(ReduceMotion.System);

const COLLAPSED_HEIGHT_RATIO = 0.5;

/** Notifications in a card that drops down from the top over the dimmed screen. */
export default function NotificationsScreen() {
  const t = useTranslations(notificationsCatalog);
  const common = useTranslations(commonCatalog);
  const { colors, elevation } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const notifications = useNotificationsQuery();
  const markAllRead = useMarkAllNotificationsRead();
  const offline = useIsOffline();
  const [contentHeight, setContentHeight] = useState(0);

  const pages = notifications.data?.pages ?? [];
  const items = pages.flatMap((page) => page.items);
  const unreadCount = pages[0]?.unreadCount ?? 0;
  const entries = groupNotifications(items);

  const refresh = () => notifications.refetch();

  const showError = notifications.isError && items.length === 0;
  const showOffline = offline && items.length > 0;
  const maxHeight = windowHeight - insets.top - insets.bottom - SPACING.xxxl;
  const cardHeight = contentHeight > 0 ? Math.min(contentHeight, maxHeight) : maxHeight * COLLAPSED_HEIGHT_RATIO;

  return (
    <View style={styles.screen}>
      <Animated.View
        entering={FadeIn.duration(DURATION.base)}
        exiting={FadeOut.duration(DURATION.fast)}
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={common('close')}
          style={StyleSheet.absoluteFill}
          onPress={closeNotificationsSheet}
        />
      </Animated.View>
      <Animated.View
        entering={DROP_IN}
        exiting={FadeOut.duration(DURATION.fast)}
        style={[
          styles.card,
          elevation.floating,
          { top: insets.top + SPACING.sm, height: cardHeight, backgroundColor: colors.background }
        ]}
      >
        <NotificationActions>
          <NotificationList
            entries={entries}
            loading={notifications.isPending}
            loadingMore={notifications.isFetchingNextPage}
            header={
              <View>
                <NotificationsSheetHeader
                  unreadCount={unreadCount}
                  canMarkAllRead={unreadCount > 0 && !offline}
                  onMarkAllRead={() => markAllRead.mutate()}
                  onClose={closeNotificationsSheet}
                />
                {showOffline ? (
                  <View style={styles.notices}>
                    <OfflineNotice description={t('offlineNote')} />
                  </View>
                ) : null}
              </View>
            }
            empty={
              showError ? (
                <Empty>
                  <EmptyMedia icon={BellIcon} />
                  <EmptyTitle>{t('loadError')}</EmptyTitle>
                  <EmptyDescription>{errorMessage(notifications.error)}</EmptyDescription>
                  <EmptyContent>
                    <Button variant="outline" onPress={refresh}>
                      <ButtonIcon icon={ArrowsClockwiseIcon} />
                      <ButtonText>{common('retry')}</ButtonText>
                    </Button>
                  </EmptyContent>
                </Empty>
              ) : (
                <Empty>
                  <EmptyIllustration name="notifications" />
                  <EmptyTitle>{t('emptyTitle')}</EmptyTitle>
                  <EmptyDescription>{t('emptyDescription')}</EmptyDescription>
                </Empty>
              )
            }
            onEndReached={() => {
              if (notifications.hasNextPage && !notifications.isFetchingNextPage) void notifications.fetchNextPage();
            }}
            onContentSizeChange={(_, height) => setContentHeight(height)}
          />
        </NotificationActions>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  card: {
    position: 'absolute',
    left: GUTTER,
    right: GUTTER,
    borderRadius: RADII.sheet + 6,
    borderCurve: 'continuous',
    overflow: 'hidden'
  },
  notices: { gap: SPACING.sm, marginBottom: SPACING.lg }
});
