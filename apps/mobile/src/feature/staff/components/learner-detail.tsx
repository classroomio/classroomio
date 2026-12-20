import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { ChatTextIcon } from 'phosphor-react-native/src/icons/ChatText';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { ClockIcon } from 'phosphor-react-native/src/icons/Clock';
import { HandWavingIcon } from 'phosphor-react-native/src/icons/HandWaving';
import { UserCircleIcon } from 'phosphor-react-native/src/icons/UserCircle';
import { router } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';

import { Avatar } from '@/feature/common/components/avatar';
import { Button, ButtonIcon, ButtonSpinner, ButtonText } from '@/feature/common/components/button';
import { Card } from '@/feature/common/components/card';
import { Empty, EmptyContent, EmptyDescription, EmptyMedia, EmptyTitle } from '@/feature/common/components/empty';
import { Icon } from '@/feature/common/components/icon';
import { IconTile } from '@/feature/common/components/icon-tile';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle
} from '@/feature/common/components/item';
import { ProgressRing } from '@/feature/common/components/progress';
import { ScreenScrollView, ScreenSection, ScreenSectionHeader } from '@/feature/common/components/screen';
import { Skeleton, SkeletonList } from '@/feature/common/components/skeleton';
import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { timeAgo } from '@/feature/common/helpers/time-ago';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useLearnerActivityQuery, useLearnerAnalyticsQuery } from '@/feature/staff/api/teaching-insights';
import { ActivityRow } from '@/feature/staff/components/activity-row';
import { useSendNudge } from '@/feature/staff/helpers/use-send-nudge';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { LearnerExerciseStat } from '@/feature/staff/types/staff';
import { useTeachingCoursesQuery } from '@/feature/teach/api/teaching-courses';

const GRADED_STATUS = 3;
const PASSING_PERCENT = 60;
const ACTIVITY_LIMIT = 5;

function ExerciseRow({ exercise }: { exercise: LearnerExerciseStat }) {
  const t = useTranslations(staffCatalog);
  const format = useFormatters();
  const graded = exercise.status === GRADED_STATUS;
  const percent = exercise.totalPoints > 0 ? Math.round((exercise.score / exercise.totalPoints) * 100) : 0;
  const result = graded ? format.percent(percent) : t('exercisePending');
  const state = graded
    ? t('exerciseGraded')
    : exercise.isCompleted
      ? t('exerciseSubmitted')
      : t('exerciseNotSubmitted');

  return (
    <Item accessibilityLabel={[exercise.title, state, result].join(', ')}>
      <ItemContent>
        <ItemTitle numberOfLines={2}>{exercise.title}</ItemTitle>
        <ItemDescription numberOfLines={1}>{state}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Text
          variant="captionStrong"
          tone={graded ? (percent >= PASSING_PERCENT ? 'success' : 'warning') : 'muted'}
          style={styles.tabular}
        >
          {result}
        </Text>
      </ItemActions>
    </Item>
  );
}

function FactRow({ label, value }: { label: string; value: string }) {
  return (
    <Item accessibilityLabel={`${label}: ${value}`}>
      <ItemContent>
        <Text variant="caption" tone="muted">
          {label}
        </Text>
      </ItemContent>
      <ItemActions>
        <Text variant="subheading" style={styles.tabular}>
          {value}
        </Text>
      </ItemActions>
    </Item>
  );
}

type LearnerDetailProps = {
  courseId: string;
  profileId: string;
  /** Why the learner was listed, such as "No activity for 9 days", carried from the row that opened the screen. */
  status?: string;
};

/** One learner in one course: progress, exercises, recent activity and ways to reach them. */
export function LearnerDetail({ courseId, profileId, status }: LearnerDetailProps) {
  const t = useTranslations(staffCatalog);
  const common = useTranslations(commonCatalog);
  const format = useFormatters();
  const locale = useLocale();
  const analytics = useLearnerAnalyticsQuery(courseId, profileId);
  const activity = useLearnerActivityQuery(courseId, profileId, ACTIVITY_LIMIT);
  const nudge = useSendNudge();
  const course = useTeachingCoursesQuery().data?.find((candidate) => candidate.id === courseId);
  const refresh = () => Promise.all([analytics.refetch(), activity.refetch()]);

  if (analytics.isPending) {
    return (
      <ScreenScrollView>
        <Skeleton height={180} radius={RADII.xl} />
        <Skeleton height={140} radius={RADII.xl} />
        <SkeletonList count={3} />
      </ScreenScrollView>
    );
  }

  if (analytics.isError) {
    return (
      <ScreenScrollView>
        <Empty>
          <EmptyMedia icon={UserCircleIcon} />
          <EmptyTitle>{t('learnerLoadError')}</EmptyTitle>
          <EmptyDescription>{errorMessage(analytics.error)}</EmptyDescription>
          <EmptyContent>
            <Button variant="outline" onPress={() => analytics.refetch()}>
              <ButtonIcon icon={ArrowsClockwiseIcon} />
              <ButtonText>{common('retry')}</ButtonText>
            </Button>
          </EmptyContent>
        </Empty>
      </ScreenScrollView>
    );
  }

  const data = analytics.data;
  const name = data.user.fullName || data.user.email || t('learnerFallback');
  const email = data.user.email;
  const seen = data.user.lastSeen
    ? t('lastSeen', { time: timeAgo(data.user.lastSeen, Date.now(), locale) })
    : t('neverActive');
  const progress = Math.round(data.progressPercentage);
  const items = activity.data?.items ?? [];
  const assignmentCompletion =
    data.totalExercises > 0 ? Math.round((data.completedExercises / data.totalExercises) * 100) : 0;
  const firstName = data.user.fullName?.trim().split(/\s+/)[0] || name;

  const openMessage = () =>
    router.push({
      pathname: '/message-learner',
      params: { courseId, profileId, name: firstName, courseTitle: course?.title ?? '' }
    });

  return (
    <ScreenScrollView onRefresh={refresh}>
      <Card style={styles.profile}>
        <Avatar name={name} uri={data.user.avatarUrl || null} size={64} />
        <Text variant="heading" numberOfLines={2} style={styles.center}>
          {name}
        </Text>
        {email ? (
          <Text
            variant="caption"
            tone="muted"
            numberOfLines={1}
            accessibilityRole="link"
            accessibilityLabel={t('emailLearner', { email })}
            onPress={() => void Linking.openURL(`mailto:${email}`)}
          >
            {email}
          </Text>
        ) : null}
        <View style={styles.seen}>
          <Icon icon={ClockIcon} size={14} tone="muted" />
          <Text variant="caption" tone="muted">
            {seen}
          </Text>
        </View>
        {status ? (
          <Text variant="captionStrong" tone="warning" style={styles.center}>
            {status}
          </Text>
        ) : null}
      </Card>

      <Card style={styles.progress}>
        <View style={styles.ring}>
          <ProgressRing value={progress} size={72} strokeWidth={6} />
          <Text variant="subheading" style={[styles.ringValue, styles.tabular]}>
            {format.percent(progress)}
          </Text>
        </View>
        <Text variant="caption" tone="muted">
          {t('courseProgress')}
        </Text>
      </Card>

      <ItemGroup>
        <FactRow
          label={t('factLessons')}
          value={t('fraction', { done: format.number(data.lessonsCompleted), total: format.number(data.lessonsCount) })}
        />
        <FactRow
          label={t('factExercises')}
          value={t('fraction', {
            done: format.number(data.completedExercises),
            total: format.number(data.totalExercises)
          })}
        />
        <FactRow label={t('factAssignmentCompletion')} value={format.percent(assignmentCompletion)} />
        <FactRow
          label={t('statAverageGrade')}
          value={data.averageGrade === null ? '–' : format.percent(data.averageGrade)}
        />
      </ItemGroup>

      <ScreenSection>
        <ScreenSectionHeader title={t('exercisesHeading')} count={format.number(data.userExercisesStats.length)} />
        {data.userExercisesStats.length > 0 ? (
          <ItemGroup>
            {data.userExercisesStats.map((exercise) => (
              <ExerciseRow key={exercise.id} exercise={exercise} />
            ))}
          </ItemGroup>
        ) : (
          <Card style={styles.noExercises}>
            <IconTile icon={CheckIcon} tone="primary" shape="circle" size={36} />
            <Text variant="bodyStrong" style={styles.center}>
              {t('noExercisesTitle')}
            </Text>
            <Text variant="caption" tone="muted" style={styles.center}>
              {t('noExercisesDescription')}
            </Text>
          </Card>
        )}
      </ScreenSection>

      <ScreenSection>
        <ScreenSectionHeader title={t('recentActivity')} />
        {activity.isPending ? <SkeletonList count={2} /> : null}
        {activity.isError ? (
          <Text variant="caption" tone="danger">
            {t('activityLoadErrorInline', { error: errorMessage(activity.error) })}
          </Text>
        ) : null}
        {activity.isSuccess && items.length === 0 ? (
          <Text variant="caption" tone="muted">
            {t('noLearnerActivity')}
          </Text>
        ) : null}
        {items.length > 0 ? (
          <ItemGroup>
            {items.map((item) => (
              <ActivityRow key={item.id} item={item} showLearner={false} />
            ))}
          </ItemGroup>
        ) : null}
      </ScreenSection>

      <View style={styles.actions}>
        <Button onPress={openMessage}>
          <ButtonIcon icon={ChatTextIcon} />
          <ButtonText>{t('sendMessage')}</ButtonText>
        </Button>
        <Button variant="outline" disabled={nudge.pending} onPress={() => nudge.send({ courseId, profileId, name })}>
          {nudge.pending ? <ButtonSpinner /> : <ButtonIcon icon={HandWavingIcon} />}
          <ButtonText>{t('sendReminder')}</ButtonText>
        </Button>
      </View>
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
  center: { textAlign: 'center' },
  profile: { alignItems: 'center', gap: SPACING.xs, padding: SPACING.lg },
  seen: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs },
  progress: { alignItems: 'center', gap: SPACING.xs, padding: SPACING.lg },
  ring: { alignItems: 'center', justifyContent: 'center' },
  ringValue: { position: 'absolute' },
  noExercises: { alignItems: 'center', gap: SPACING.xs, padding: SPACING.lg },
  actions: { gap: SPACING.sm }
});
