import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { CalendarBlankIcon } from 'phosphor-react-native/src/icons/CalendarBlank';
import { SlidersHorizontalIcon } from 'phosphor-react-native/src/icons/SlidersHorizontal';
import { ClockCounterClockwiseIcon } from 'phosphor-react-native/src/icons/ClockCounterClockwise';
import { TrayIcon } from 'phosphor-react-native/src/icons/Tray';
import { FlashList } from '@shopify/flash-list';
import { useRef, type ReactElement } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { SheetRef } from '@/feature/common/components/bottom-sheet';
import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyIllustration,
  EmptyMedia,
  EmptyTitle
} from '@/feature/common/components/empty';
import { Icon } from '@/feature/common/components/icon';
import { ItemGroupRow } from '@/feature/common/components/item-group-row';
import { PullRefreshControl } from '@/feature/common/components/pull-refresh-control';
import { SegmentedControl, SegmentedControlItem } from '@/feature/common/components/segmented-control';
import { SkeletonList } from '@/feature/common/components/skeleton';
import { Spinner } from '@/feature/common/components/spinner';
import { Text } from '@/feature/common/components/text';
import { GUTTER, HIT_SLOP, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useSubmissionHistoryQuery, useUpcomingSubmissionsQuery } from '@/feature/staff/api/teaching-insights';
import { GradedSubmissionRow, UpcomingSubmissionRow } from '@/feature/staff/components/submission-rows';
import { SubmissionScopeSheet, type SubmissionScope } from '@/feature/staff/components/submission-scope-sheet';
import { openExercise, openSubmission, type SubmissionStack } from '@/feature/staff/helpers/submission-routes';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { GradedSubmission, UpcomingSubmission } from '@/feature/staff/types/staff';
import { useGradingQueueQuery } from '@/feature/teach/api/grading-queue';
import { GradingQueueRow } from '@/feature/teach/components/grading-queue-row';
import { teachCatalog } from '@/feature/teach/translations/catalog';
import type { GradingQueueItem } from '@/feature/teach/types/teach';

export type SubmissionSegment = 'upcoming' | 'review' | 'history';

type Row =
  | { kind: 'upcoming'; key: string; item: UpcomingSubmission }
  | { kind: 'review'; key: string; item: GradingQueueItem }
  | { kind: 'history'; key: string; item: GradedSubmission };

type SubmissionsListProps = {
  stack: SubmissionStack;
  segment: SubmissionSegment;
  onSegmentChange: (segment: SubmissionSegment) => void;
  /** The course or path the list is narrowed to; in a course's own stack it is that course and cannot change. */
  scope: SubmissionScope;
  onScopeChange?: (scope: SubmissionScope) => void;
};

/** Upcoming due dates, the grading queue and graded history for the viewer's courses, narrowed to one scope. */
export function SubmissionsList({ stack, segment, onSegmentChange, scope, onScopeChange }: SubmissionsListProps) {
  const t = useTranslations(staffCatalog);
  const teach = useTranslations(teachCatalog);
  const common = useTranslations(commonCatalog);
  const { colors } = useTheme();
  const queue = useGradingQueueQuery();
  const upcoming = useUpcomingSubmissionsQuery();
  const history = useSubmissionHistoryQuery({ enabled: segment === 'history' });
  const scopeSheet = useRef<SheetRef>(null);

  const inScope = (courseId: string | null | undefined) =>
    scope.kind === 'all' || (courseId ? scope.courseIds.includes(courseId) : false);
  const reviewItems = (queue.data ?? []).filter((item) => inScope(item.courseId));
  const upcomingItems = (upcoming.data ?? []).filter((item) => inScope(item.courseId));
  const historyItems = (history.data?.pages.flatMap((page) => page.items) ?? []).filter((item) =>
    inScope(item.courseId)
  );

  const rows: Row[] =
    segment === 'upcoming'
      ? upcomingItems.map((item) => ({ kind: 'upcoming', key: item.exerciseId, item }))
      : segment === 'history'
        ? historyItems.map((item) => ({ kind: 'history', key: item.id, item }))
        : reviewItems.map((item) => ({ kind: 'review', key: item.id, item }));

  const active = segment === 'upcoming' ? upcoming : segment === 'history' ? history : queue;
  const scopeTitle = scope.kind === 'all' ? t('allCoursesAndPaths') : scope.title;
  const scopeType = scope.kind === 'path' ? t('typeLearningPath') : scope.kind === 'course' ? t('typeCourse') : null;
  const upcomingLabel = upcoming.data
    ? t('segmentWithCount', { label: t('segmentUpcoming'), count: upcomingItems.length })
    : t('segmentUpcoming');
  const reviewLabel = queue.data
    ? t('segmentWithCount', { label: t('segmentToReview'), count: reviewItems.length })
    : t('segmentToReview');

  const retry = (
    <EmptyContent>
      <Button variant="outline" onPress={() => active.refetch()}>
        <ButtonIcon icon={ArrowsClockwiseIcon} />
        <ButtonText>{common('retry')}</ButtonText>
      </Button>
    </EmptyContent>
  );

  const emptyBySegment: Record<SubmissionSegment, ReactElement> = {
    upcoming: upcoming.isError ? (
      <Empty>
        <EmptyMedia icon={CalendarBlankIcon} />
        <EmptyTitle>{t('upcomingLoadError')}</EmptyTitle>
        <EmptyDescription>{errorMessage(upcoming.error)}</EmptyDescription>
        {retry}
      </Empty>
    ) : (
      <Empty>
        <EmptyMedia icon={CalendarBlankIcon} />
        <EmptyTitle>{t('noUpcomingTitle')}</EmptyTitle>
        <EmptyDescription>{t('noUpcomingDescription')}</EmptyDescription>
      </Empty>
    ),
    review: queue.isError ? (
      <Empty>
        <EmptyMedia icon={TrayIcon} />
        <EmptyTitle>{teach('queueLoadError')}</EmptyTitle>
        <EmptyDescription>{errorMessage(queue.error)}</EmptyDescription>
        {retry}
      </Empty>
    ) : (
      <Empty>
        <EmptyIllustration name="grading" />
        <EmptyTitle>{teach('allGradedTitle')}</EmptyTitle>
        <EmptyDescription>
          {scope.kind === 'all'
            ? teach('allGradedDescription')
            : teach('allGradedCourseDescription', { course: scope.title })}
        </EmptyDescription>
      </Empty>
    ),
    history: history.isError ? (
      <Empty>
        <EmptyMedia icon={ClockCounterClockwiseIcon} />
        <EmptyTitle>{t('historyLoadError')}</EmptyTitle>
        <EmptyDescription>{errorMessage(history.error)}</EmptyDescription>
        {retry}
      </Empty>
    ) : (
      <Empty>
        <EmptyMedia icon={ClockCounterClockwiseIcon} />
        <EmptyTitle>{t('noHistoryTitle')}</EmptyTitle>
        <EmptyDescription>{t('noHistoryDescription')}</EmptyDescription>
      </Empty>
    )
  };

  const scopeHeading = (
    <View style={styles.scopeCopy}>
      <View style={styles.scopeRow}>
        <Text variant="subheading" numberOfLines={2} style={styles.scopeTitle}>
          {scopeTitle}
        </Text>
        {onScopeChange ? <Icon icon={SlidersHorizontalIcon} size={16} tone="muted" /> : null}
      </View>
      {scopeType ? (
        <Text variant="micro" tone="muted">
          {scopeType}
        </Text>
      ) : null}
    </View>
  );

  const header = (
    <View style={styles.header}>
      {onScopeChange ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('chooseScopeA11y', { scope: scopeTitle })}
          hitSlop={HIT_SLOP}
          onPress={() => scopeSheet.current?.present()}
          style={({ pressed }) => pressed && styles.pressed}
        >
          {scopeHeading}
        </Pressable>
      ) : (
        scopeHeading
      )}
      <SegmentedControl value={segment} onValueChange={onSegmentChange}>
        <SegmentedControlItem value="upcoming">{upcomingLabel}</SegmentedControlItem>
        <SegmentedControlItem value="review">{reviewLabel}</SegmentedControlItem>
        <SegmentedControlItem value="history">{t('segmentHistory')}</SegmentedControlItem>
      </SegmentedControl>
    </View>
  );

  return (
    <>
      <FlashList
        data={rows}
        keyExtractor={(row) => `${row.kind}-${row.key}`}
        getItemType={(row) => row.kind}
        extraData={rows.length}
        renderItem={({ item: row, index }) => (
          <ItemGroupRow index={index} count={rows.length}>
            {row.kind === 'upcoming' ? (
              <UpcomingSubmissionRow item={row.item} onPress={(item) => openExercise(stack, item.exerciseId)} />
            ) : row.kind === 'history' ? (
              <GradedSubmissionRow
                item={row.item}
                onPress={(item) => openSubmission(stack, item.id, { readOnly: true })}
              />
            ) : (
              <GradingQueueRow item={row.item} onPress={(item) => openSubmission(stack, item.id)} />
            )}
          </ItemGroupRow>
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={active.isPending ? <SkeletonList count={5} /> : emptyBySegment[segment]}
        ListFooterComponent={
          segment === 'history' && history.isFetchingNextPage ? (
            <View style={styles.footer}>
              <Spinner />
            </View>
          ) : null
        }
        onEndReached={() => {
          if (segment === 'history' && history.hasNextPage && !history.isFetchingNextPage) {
            void history.fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.5}
        contentInsetAdjustmentBehavior="automatic"
        refreshControl={<PullRefreshControl onRefresh={() => active.refetch()} />}
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
      />
      {onScopeChange ? (
        <SubmissionScopeSheet ref={scopeSheet} value={scope} queue={queue.data ?? []} onSelect={onScopeChange} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingTop: SPACING.xs, paddingBottom: SPACING.xxxl },
  header: { gap: SPACING.sm, paddingBottom: SPACING.sm },
  scopeCopy: { gap: 2 },
  scopeRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs },
  scopeTitle: { flexShrink: 1 },
  pressed: { opacity: 0.6 },
  footer: { paddingVertical: SPACING.lg }
});
