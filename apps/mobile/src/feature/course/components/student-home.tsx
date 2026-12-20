import { BookOpenIcon } from 'phosphor-react-native/src/icons/BookOpen';
import { router, Stack } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { TabAssistant } from '@/feature/assistant/components/tab-assistant';
import { useAssistantScrollOffset } from '@/feature/assistant/helpers/assistant-scroll-store';
import { useAuth } from '@/feature/auth/components/auth-provider';
import { Empty, EmptyDescription, EmptyIllustration, EmptyMedia, EmptyTitle } from '@/feature/common/components/empty';
import { PagedCarousel } from '@/feature/common/components/paged-carousel';
import { ScreenSection, ScreenSectionHeader } from '@/feature/common/components/screen';
import { Text } from '@/feature/common/components/text';
import { GUTTER, HIT_SLOP, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useEnrolledCoursesQuery } from '@/feature/course/api/enrolled-courses';
import { useHomeDigestQuery } from '@/feature/course/api/home-digest';
import { AnimatedScreenScrollView } from '@/feature/course/components/animated-screen-scroll-view';
import { CourseCard } from '@/feature/course/components/course-card';
import { HomeSkeleton } from '@/feature/course/components/course-skeletons';
import { HomeGreeting } from '@/feature/course/components/home-greeting';
import { LearningStatTiles } from '@/feature/course/components/learning-stat-tiles';
import { openCourseResume, ResumeCard } from '@/feature/course/components/resume-card';
import { retakeDueDays, retakeLabel } from '@/feature/course/helpers/compliance-retake';
import { homeStatusOf } from '@/feature/course/helpers/home-status';
import {
  courseToResume,
  courseToStart,
  learningStatusOf,
  progressPercentOf
} from '@/feature/course/helpers/learning-status';
import { useScrollThreshold } from '@/feature/course/helpers/use-scroll-threshold';
import { courseCatalog } from '@/feature/course/translations/catalog';
import type { EnrolledCourse } from '@/feature/course/types/course';
import { useGoalsQuery } from '@/feature/goals/api/goals';
import { StreakWelcome } from '@/feature/goals/components/streak-welcome';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useEnrolledPathsQuery } from '@/feature/learning-path/api/learning-paths';
import { EnrolledPathCard } from '@/feature/learning-path/components/path-card';
import { pathCourseIdsOf, pathMembershipOf } from '@/feature/learning-path/helpers/path-membership';
import type { EnrolledPath } from '@/feature/learning-path/types/learning-path';
import { useLiveClassesQuery } from '@/feature/live-class/api/live-classes';
import { LiveClassCard } from '@/feature/live-class/components/live-class-card';
import { liveClassCatalog } from '@/feature/live-class/translations/catalog';
import type { LiveClass } from '@/feature/live-class/types/live-class';

const GREETING_HEIGHT = 44;

const CARD_PEEK = 40;
const CURRENT_LIMIT = 3;

type CurrentItem =
  | { kind: 'path'; key: string; path: EnrolledPath }
  | { kind: 'course'; key: string; course: EnrolledCourse; retake: number | null };

function currentLearningOf(courses: EnrolledCourse[], paths: EnrolledPath[]): CurrentItem[] {
  const inPaths = pathCourseIdsOf(paths);
  const retakes: CurrentItem[] = [];
  const standalone: CurrentItem[] = [];

  for (const course of courses) {
    const retake = course.type === 'COMPLIANCE' ? retakeDueDays(course) : null;
    if (retake !== null) {
      retakes.push({ kind: 'course', key: `course-${course.id}`, course, retake });
      continue;
    }

    if (inPaths.has(course.id) || learningStatusOf(course) === 'completed') continue;

    standalone.push({ kind: 'course', key: `course-${course.id}`, course, retake: null });
  }

  const pathItems: CurrentItem[] = paths
    .filter((path) => !path.completedAt)
    .map((path) => ({ kind: 'path', key: `path-${path.id}`, path }));

  return [
    ...retakes.sort((a, b) => (a.kind === 'course' && b.kind === 'course' ? (a.retake ?? 0) - (b.retake ?? 0) : 0)),
    ...pathItems,
    ...standalone
  ].slice(0, CURRENT_LIMIT);
}

function overallPercentOf(courses: EnrolledCourse[]) {
  if (courses.length === 0) return 0;

  const total = courses.reduce((sum, course) => sum + progressPercentOf(course), 0);

  return Math.round(total / courses.length);
}

function liveClassKey(liveClass: LiveClass) {
  return liveClass.lessonId;
}

/** The student Home: where to resume, what they are working through, upcoming live classes and the assistant. */
export function StudentHome() {
  const t = useTranslations(courseCatalog);
  const tl = useTranslations(liveClassCatalog);
  const common = useTranslations(commonCatalog);
  const { userId } = useAuth();
  const { width } = useWindowDimensions();
  const courses = useEnrolledCoursesQuery();
  const paths = useEnrolledPathsQuery();
  const liveClasses = useLiveClassesQuery();
  const goals = useGoalsQuery();
  const digest = useHomeDigestQuery();
  const { onScroll, offset, past } = useScrollThreshold(GREETING_HEIGHT);

  useAssistantScrollOffset(offset);

  const enrolled = courses.data ?? [];
  const enrolledPaths = paths.data ?? [];
  const resume = courseToResume(enrolled);
  const start = resume ? null : courseToStart(enrolled);
  const featured = resume ?? start;
  const membership = featured ? pathMembershipOf(featured.id, enrolledPaths) : null;
  const current = currentLearningOf(enrolled, enrolledPaths);
  const upcoming = liveClasses.data ?? [];
  const status = courses.data ? homeStatusOf(courses.data, digest.data) : null;
  const overallPercent = overallPercentOf(enrolled);
  const completedCount = enrolled.filter((course) => learningStatusOf(course) === 'completed').length;
  const fullWidth = width - GUTTER * 2;
  const cardWidth = fullWidth - CARD_PEEK;
  const currentWidth = current.length > 1 ? cardWidth : fullWidth;
  const openSchedule = () => router.push('/home/schedule');

  const openResume = resume ? () => openCourseResume(resume) : null;

  const seeAll = (onPress: () => void) => (
    <Pressable accessibilityRole="link" hitSlop={HIT_SLOP} onPress={onPress}>
      <Text variant="captionStrong" tone="primary">
        {t('seeAll')}
      </Text>
    </Pressable>
  );

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: past ? common('tabHome') : '' }} />
      <AnimatedScreenScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: SPACING.xxxl + 56 }}
        onRefresh={() =>
          Promise.all([courses.refetch(), paths.refetch(), liveClasses.refetch(), goals.refetch(), digest.refetch()])
        }
      >
        <HomeGreeting status={status} overallPercent={overallPercent} />

        {courses.isPending ? <HomeSkeleton /> : null}

        {courses.isError ? (
          <Empty>
            <EmptyMedia icon={BookOpenIcon} />
            <EmptyTitle>{t('coursesLoadError')}</EmptyTitle>
            <EmptyDescription>{errorMessage(courses.error)}</EmptyDescription>
          </Empty>
        ) : null}

        {courses.isSuccess && courses.data.length === 0 && (paths.data?.length ?? 0) === 0 ? (
          <Empty>
            <EmptyIllustration name="courses" />
            <EmptyTitle>{t('homeNoCoursesTitle')}</EmptyTitle>
            <EmptyDescription>{t('homeNoCoursesDescription')}</EmptyDescription>
          </Empty>
        ) : null}

        {featured ? <ResumeCard course={featured} membership={membership} starting={!resume} /> : null}

        {enrolled.length > 0 ? (
          <LearningStatTiles overallPercent={overallPercent} enrolled={enrolled.length} completed={completedCount} />
        ) : null}

        {current.length > 0 ? (
          <ScreenSection>
            <ScreenSectionHeader title={t('currentLearning')} action={seeAll(() => router.navigate('/learning'))} />
            <PagedCarousel
              items={current}
              itemWidth={currentWidth}
              keyOf={(item) => item.key}
              renderItem={(item) =>
                item.kind === 'path' ? (
                  <EnrolledPathCard path={item.path} width={currentWidth} />
                ) : (
                  <CourseCard
                    course={item.course}
                    width={currentWidth}
                    status={
                      item.retake === null ? undefined : { label: retakeLabel(item.retake, t), urgent: item.retake < 0 }
                    }
                  />
                )
              }
            />
          </ScreenSection>
        ) : null}

        {upcoming.length > 0 ? (
          <ScreenSection>
            <ScreenSectionHeader title={tl('upcomingTitle')} action={seeAll(openSchedule)} />
            <PagedCarousel
              items={upcoming}
              itemWidth={upcoming.length > 1 ? cardWidth : fullWidth}
              keyOf={liveClassKey}
              renderItem={(liveClass) => <LiveClassCard liveClass={liveClass} onOpenSchedule={openSchedule} />}
            />
          </ScreenSection>
        ) : null}
      </AnimatedScreenScrollView>

      <TabAssistant />
      <StreakWelcome userId={userId} goals={goals.data} onResume={openResume} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 }
});
