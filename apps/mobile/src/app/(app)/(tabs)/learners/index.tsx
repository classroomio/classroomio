import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { ChatTextIcon } from 'phosphor-react-native/src/icons/ChatText';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { HandWavingIcon } from 'phosphor-react-native/src/icons/HandWaving';
import { MagnifyingGlassIcon } from 'phosphor-react-native/src/icons/MagnifyingGlass';
import { StudentIcon } from 'phosphor-react-native/src/icons/Student';
import { FlashList } from '@shopify/flash-list';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { TabAssistant } from '@/feature/assistant/components/tab-assistant';
import { ASSISTANT_CONTENT_INSET } from '@/feature/assistant/constants/assistant';
import { assistantScrollHandlers } from '@/feature/assistant/helpers/assistant-scroll-store';
import type { SheetRef } from '@/feature/common/components/bottom-sheet';
import { Button, ButtonIcon, ButtonSpinner, ButtonText } from '@/feature/common/components/button';
import { Empty, EmptyContent, EmptyDescription, EmptyMedia, EmptyTitle } from '@/feature/common/components/empty';
import { ItemGroupRow } from '@/feature/common/components/item-group-row';
import { PullRefreshControl } from '@/feature/common/components/pull-refresh-control';
import { SegmentedControl, SegmentedControlItem } from '@/feature/common/components/segmented-control';
import { SkeletonList } from '@/feature/common/components/skeleton';
import { Spinner } from '@/feature/common/components/spinner';
import { GUTTER, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { successHaptic } from '@/feature/common/helpers/haptics';
import { useDebouncedValue } from '@/feature/common/helpers/use-debounced-value';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useNudgeAllMutation, useTeachingLearnersQuery } from '@/feature/staff/api/teaching-insights';
import { LearnerRow, learnerNameOf, nudgeReasonOf } from '@/feature/staff/components/learner-row';
import { MessageLearnersSheet } from '@/feature/staff/components/message-learners-sheet';
import { useSendNudge } from '@/feature/staff/helpers/use-send-nudge';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { LearnerFilter, TeachingLearner } from '@/feature/staff/types/staff';
import { useTeachingCoursesQuery } from '@/feature/teach/api/teaching-courses';
import type { TeachingCourse } from '@/feature/teach/types/teach';
import { showToast } from '@/feature/toast/helpers/toast-store';

function learnerKey(learner: TeachingLearner) {
  return `${learner.profileId}-${learner.course.id}`;
}

export default function LearnersScreen() {
  const t = useTranslations(staffCatalog);
  const common = useTranslations(commonCatalog);
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ filter?: string }>();
  const filter: LearnerFilter = params.filter === 'needs-nudge' ? 'needs-nudge' : 'all';
  const [query, setQuery] = useState('');
  const search = useDebouncedValue(query.trim());
  const learners = useTeachingLearnersQuery(filter, search);
  const needsNudge = useTeachingLearnersQuery('needs-nudge', '');
  const nudgeAll = useNudgeAllMutation();
  const nudge = useSendNudge({ onRateLimited: () => void learners.refetch() });
  const messageSheet = useRef<SheetRef>(null);
  const courses = useTeachingCoursesQuery().data ?? [];
  const [remindersSent, setRemindersSent] = useState(false);
  const items = learners.data?.pages.flatMap((page) => page.items) ?? [];
  const needsNudgeCount = needsNudge.data?.pages[0]?.pagination.total ?? null;
  const nudgeLabel =
    needsNudgeCount === null
      ? t('segmentNeedsNudge')
      : t('segmentWithCount', { label: t('segmentNeedsNudge'), count: needsNudgeCount });

  const openLearner = (learner: TeachingLearner) =>
    router.push({
      pathname: '/learners/[profileId]',
      params: {
        profileId: learner.profileId,
        courseId: learner.course.id,
        status: nudgeReasonOf(learner, t) ?? undefined
      }
    });

  const sendNudge = (learner: TeachingLearner) =>
    nudge.send({
      courseId: learner.course.id,
      profileId: learner.profileId,
      name: learnerNameOf(learner, t('learnerFallback'))
    });

  const announceTo = (course: TeachingCourse) =>
    router.push({ pathname: '/learners/announce', params: { courseId: course.id } });

  const sendMessage = () => {
    if (courses.length === 1) {
      announceTo(courses[0]!);
      return;
    }

    messageSheet.current?.present();
  };

  const sendAll = () =>
    nudgeAll.mutate(undefined, {
      onSuccess: (result) => {
        successHaptic();
        setRemindersSent(true);
        showToast({
          tone: 'success',
          title: result.sent > 0 ? t('remindersSentCount', { count: result.sent }) : t('remindersAlreadySent'),
          description: result.skipped > 0 ? t('remindersSkipped', { count: result.skipped }) : undefined
        });
      },
      onError: (error) => showToast({ tone: 'danger', title: t('remindersNotSent'), description: errorMessage(error) })
    });

  const empty = learners.isPending ? (
    <SkeletonList count={6} />
  ) : learners.isError ? (
    <Empty>
      <EmptyMedia icon={StudentIcon} />
      <EmptyTitle>{t('learnersLoadError')}</EmptyTitle>
      <EmptyDescription>{errorMessage(learners.error)}</EmptyDescription>
      <EmptyContent>
        <Button variant="outline" onPress={() => learners.refetch()}>
          <ButtonIcon icon={ArrowsClockwiseIcon} />
          <ButtonText>{common('retry')}</ButtonText>
        </Button>
      </EmptyContent>
    </Empty>
  ) : search ? (
    <Empty>
      <EmptyMedia icon={MagnifyingGlassIcon} />
      <EmptyDescription>{t('noLearnerMatches', { search })}</EmptyDescription>
    </Empty>
  ) : filter === 'needs-nudge' ? (
    <Empty>
      <EmptyMedia icon={HandWavingIcon} />
      <EmptyTitle>{t('noNudgeTitle')}</EmptyTitle>
      <EmptyDescription>{t('noNudgeDescription')}</EmptyDescription>
    </Empty>
  ) : (
    <Empty>
      <EmptyMedia icon={StudentIcon} />
      <EmptyTitle>{t('noLearnersTitle')}</EmptyTitle>
      <EmptyDescription>{t('noLearnersDescription')}</EmptyDescription>
    </Empty>
  );

  const showBulk = filter === 'needs-nudge' && !search && (needsNudgeCount ?? 0) > 0;

  const header = (
    <View style={styles.header}>
      <SegmentedControl
        value={filter}
        onValueChange={(next) => router.setParams({ filter: next === 'all' ? '' : next })}
      >
        <SegmentedControlItem value="all">{t('segmentAll')}</SegmentedControlItem>
        <SegmentedControlItem value="needs-nudge">{nudgeLabel}</SegmentedControlItem>
      </SegmentedControl>
      {showBulk ? (
        <Button disabled={nudgeAll.isPending || remindersSent} onPress={sendAll}>
          {nudgeAll.isPending ? <ButtonSpinner /> : <ButtonIcon icon={remindersSent ? CheckIcon : HandWavingIcon} />}
          <ButtonText>
            {remindersSent ? t('remindersSent') : t('sendReminderToCount', { count: needsNudgeCount ?? 0 })}
          </ButtonText>
        </Button>
      ) : null}
    </View>
  );

  const footer = (
    <View style={styles.footer}>
      {learners.isFetchingNextPage ? <Spinner /> : null}
      {courses.length > 0 && items.length > 0 ? (
        <Button variant="outline" onPress={sendMessage}>
          <ButtonIcon icon={ChatTextIcon} />
          <ButtonText>{t('sendMessage')}</ButtonText>
        </Button>
      ) : null}
    </View>
  );

  return (
    <>
      <Stack.SearchBar
        placeholder={t('searchLearners')}
        hideWhenScrolling={false}
        obscureBackground={false}
        tintColor={colors.primary}
        onChangeText={(event) => setQuery(event.nativeEvent.text)}
        onCancelButtonPress={() => setQuery('')}
      />
      <FlashList
        {...assistantScrollHandlers}
        data={items}
        keyExtractor={learnerKey}
        extraData={items.length}
        renderItem={({ item, index }) => (
          <ItemGroupRow index={index} count={items.length}>
            <LearnerRow learner={item} onPress={openLearner} onNudge={sendNudge} />
          </ItemGroupRow>
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={footer}
        onEndReached={() => {
          if (learners.hasNextPage && !learners.isFetchingNextPage) void learners.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        refreshControl={
          <PullRefreshControl
            onRefresh={() => {
              setRemindersSent(false);

              return Promise.all([learners.refetch(), needsNudge.refetch()]);
            }}
          />
        }
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
      />
      <TabAssistant />
      <MessageLearnersSheet ref={messageSheet} courses={courses} onSelect={announceTo} />
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingTop: SPACING.xs, paddingBottom: ASSISTANT_CONTENT_INSET },
  header: { gap: SPACING.sm, paddingBottom: SPACING.sm },
  footer: { gap: SPACING.md, paddingTop: SPACING.md }
});
