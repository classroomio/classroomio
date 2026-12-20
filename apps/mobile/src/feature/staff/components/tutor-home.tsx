import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { TabAssistant } from '@/feature/assistant/components/tab-assistant';
import { ASSISTANT_CONTENT_INSET } from '@/feature/assistant/constants/assistant';
import { assistantScrollHandlers } from '@/feature/assistant/helpers/assistant-scroll-store';
import { Button, ButtonText } from '@/feature/common/components/button';
import { OrgCaption } from '@/feature/admin/components/org-caption';
import { Empty, EmptyDescription, EmptyIllustration, EmptyTitle } from '@/feature/common/components/empty';
import { Item, ItemActions, ItemContent, ItemGroup, ItemMedia, ItemTitle } from '@/feature/common/components/item';
import { Progress } from '@/feature/common/components/progress';
import { ScreenScrollView, ScreenSection, ScreenSectionHeader } from '@/feature/common/components/screen';
import { Skeleton, SkeletonList } from '@/feature/common/components/skeleton';
import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { CourseThumbnail } from '@/feature/course/components/course-thumbnail';
import type { Translator } from '@/feature/i18n/helpers/translate';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useRefreshStaff } from '@/feature/staff/api/refresh-staff';
import { useTeachingSessionsQuery, useTeachingStatsQuery } from '@/feature/staff/api/teaching-insights';
import { ActivityPreview } from '@/feature/staff/components/activity-preview';
import { TutorSessionCard } from '@/feature/staff/components/tutor-session-card';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { en } from '@/feature/staff/translations/en';
import type { TeachingStats } from '@/feature/staff/types/staff';
import { useTeachingCoursesQuery } from '@/feature/teach/api/teaching-courses';
import { teachCatalog } from '@/feature/teach/translations/catalog';
import type { TeachingCourse } from '@/feature/teach/types/teach';

const ACTIVITY_PREVIEW = 3;
const TOP_COURSES = 3;

function openCourse(course: TeachingCourse) {
  router.push({ pathname: '/courses/[courseId]', params: { courseId: course.id, title: course.title } });
}

function completionChangeOf(stats: TeachingStats, t: Translator<typeof en>) {
  if (stats.completionRateLastWeek === null) return t('completionNoComparison');

  const change = stats.completionRate - stats.completionRateLastWeek;
  if (change > 0) return t('completionUp', { count: change });
  if (change < 0) return t('completionDown', { count: -change });

  return t('completionNoChange');
}

function KeyNumberTile({ label, value, detail }: { label: string; value: string; detail: string }) {
  const { colors } = useTheme();

  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}, ${detail}`}
      style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {label}
      </Text>
      <Text variant="display" numberOfLines={1} adjustsFontSizeToFit style={styles.tileValue}>
        {value}
      </Text>
      <Text variant="micro" tone="muted" numberOfLines={2}>
        {detail}
      </Text>
    </View>
  );
}

function KeyNumbers({ stats }: { stats: TeachingStats }) {
  const t = useTranslations(staffCatalog);
  const format = useFormatters();
  const completionChange = completionChangeOf(stats, t);
  const newLearners =
    stats.newLearnersThisWeek > 0
      ? t('newLearnersThisWeek', { count: stats.newLearnersThisWeek })
      : t('noNewLearnersThisWeek');
  const averageGrade = stats.averageQuizScore === null ? '–' : format.percent(stats.averageQuizScore);
  const gradeDetail =
    stats.gradedAttempts > 0 ? t('fromGradedAttempts', { count: stats.gradedAttempts }) : t('statNoGrades');
  const medianDays = stats.medianDaysToFinish === null ? '–' : format.number(stats.medianDaysToFinish);
  const medianDetail =
    stats.completions > 0 ? t('fromCompletions', { count: stats.completions }) : t('noCompletionsYet');

  return (
    <View style={styles.grid}>
      <View style={styles.gridRow}>
        <KeyNumberTile label={t('statEnrolled')} value={format.number(stats.learners)} detail={newLearners} />
        <KeyNumberTile
          label={t('statCompletionRate')}
          value={format.percent(stats.completionRate)}
          detail={completionChange}
        />
      </View>
      <View style={styles.gridRow}>
        <KeyNumberTile label={t('statAverageGrade')} value={averageGrade} detail={gradeDetail} />
        <KeyNumberTile label={t('statMedianDays')} value={medianDays} detail={medianDetail} />
      </View>
    </View>
  );
}

function CoursePerformance() {
  const t = useTranslations(staffCatalog);
  const format = useFormatters();
  const courses = useTeachingCoursesQuery();
  const top = [...(courses.data ?? [])].sort((first, second) => second.enrolled - first.enrolled).slice(0, TOP_COURSES);
  if (courses.isSuccess && top.length === 0) return null;

  return (
    <ScreenSection>
      <ScreenSectionHeader title={t('coursePerformance')} />
      {courses.isPending ? <SkeletonList count={TOP_COURSES} media="thumbnail" /> : null}
      {top.length > 0 ? (
        <ItemGroup>
          {top.map((course) => {
            const learners = t('learnerCount', { count: course.enrolled });
            const completion = format.percent(course.completionRate);

            return (
              <Item
                key={course.id}
                onPress={() => openCourse(course)}
                accessibilityLabel={[course.title, learners, t('completionShort', { percent: completion })].join(', ')}
              >
                <ItemMedia>
                  <CourseThumbnail uri={course.bannerImage || course.logo} size={52} recyclingKey={course.id} />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle numberOfLines={1}>{course.title}</ItemTitle>
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {learners}
                  </Text>
                  <View style={styles.progress}>
                    <Progress value={course.completionRate} />
                  </View>
                </ItemContent>
                <ItemActions>
                  <Text variant="subheading" style={styles.tabular}>
                    {completion}
                  </Text>
                </ItemActions>
              </Item>
            );
          })}
        </ItemGroup>
      ) : null}
    </ScreenSection>
  );
}

/** The tutor Home: key numbers, the next live class, course performance and the newest learner activity. */
export function TutorHome() {
  const t = useTranslations(staffCatalog);
  const teach = useTranslations(teachCatalog);
  const stats = useTeachingStatsQuery();
  const sessions = useTeachingSessionsQuery();
  const refresh = useRefreshStaff();
  const nextSession = sessions.data?.[0] ?? null;

  if (stats.isSuccess && stats.data.courses === 0) {
    return (
      <>
        <ScreenScrollView onRefresh={refresh} contentContainerStyle={styles.content} {...assistantScrollHandlers}>
          <Empty>
            <EmptyIllustration name="courses" />
            <EmptyTitle>{teach('noCoursesTitle')}</EmptyTitle>
            <EmptyDescription>{teach('noCoursesDescription')}</EmptyDescription>
          </Empty>
        </ScreenScrollView>
        <TabAssistant />
      </>
    );
  }

  return (
    <>
      <ScreenScrollView onRefresh={refresh} contentContainerStyle={styles.content} {...assistantScrollHandlers}>
        <OrgCaption />

        <ScreenSection>
          <ScreenSectionHeader title={t('keyNumbers')} />
          {stats.isPending ? <Skeleton height={236} radius={RADII.xl} /> : null}
          {stats.isError ? (
            <Text variant="caption" tone="danger">
              {t('statsLoadErrorInline', { error: errorMessage(stats.error) })}
            </Text>
          ) : null}
          {stats.data ? <KeyNumbers stats={stats.data} /> : null}
        </ScreenSection>

        <ScreenSection>
          <ScreenSectionHeader
            title={t('upcomingLiveClass')}
            action={
              nextSession ? (
                <Button variant="ghost" size="sm" onPress={() => router.push('/home/schedule')}>
                  <ButtonText>{t('seeAll')}</ButtonText>
                </Button>
              ) : undefined
            }
          />
          {sessions.isPending ? <Skeleton height={320} radius={RADII.xl} /> : null}
          {sessions.isError ? (
            <Text variant="caption" tone="danger">
              {t('sessionsLoadErrorInline', { error: errorMessage(sessions.error) })}
            </Text>
          ) : null}
          {sessions.isSuccess && !nextSession ? (
            <Text variant="caption" tone="muted">
              {t('noSessions')}
            </Text>
          ) : null}
          {nextSession ? (
            <TutorSessionCard session={nextSession} onOpenSchedule={() => router.push('/home/schedule')} />
          ) : null}
        </ScreenSection>

        <CoursePerformance />

        <ActivityPreview limit={ACTIVITY_PREVIEW} />
      </ScreenScrollView>
      <TabAssistant />
    </>
  );
}

const styles = StyleSheet.create({
  grid: { gap: SPACING.xs },
  gridRow: { flexDirection: 'row', gap: SPACING.xs },
  tile: {
    flex: 1,
    gap: SPACING.xxs,
    padding: SPACING.md,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: RADII.xl,
    borderCurve: 'continuous'
  },
  tileValue: { marginTop: SPACING.xxs, fontVariant: ['tabular-nums'] },
  progress: { marginTop: SPACING.xxs },
  tabular: { fontVariant: ['tabular-nums'] },
  content: { paddingBottom: ASSISTANT_CONTENT_INSET }
});
