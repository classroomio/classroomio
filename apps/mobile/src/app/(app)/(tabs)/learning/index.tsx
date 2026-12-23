import { BookOpenIcon } from 'phosphor-react-native/src/icons/BookOpen';
import { CheckCircleIcon } from 'phosphor-react-native/src/icons/CheckCircle';
import { ClipboardTextIcon } from 'phosphor-react-native/src/icons/ClipboardText';
import { MagnifyingGlassIcon } from 'phosphor-react-native/src/icons/MagnifyingGlass';
import { PathIcon } from 'phosphor-react-native/src/icons/Path';
import { WifiSlashIcon } from 'phosphor-react-native/src/icons/WifiSlash';
import { courseDurationBucketOf } from '@cio/utils/constants/course-level';
import { FlashList } from '@shopify/flash-list';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useDeferredValue, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { TabAssistant } from '@/feature/assistant/components/tab-assistant';
import { assistantScrollHandlers } from '@/feature/assistant/helpers/assistant-scroll-store';
import { Banner, BannerContent, BannerDescription, BannerIcon } from '@/feature/common/components/banner';
import type { SheetRef } from '@/feature/common/components/bottom-sheet';
import { ChipGroup, ChipGroupItem } from '@/feature/common/components/chip-group';
import { Button, ButtonText } from '@/feature/common/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyIllustration,
  EmptyMedia,
  EmptyTitle
} from '@/feature/common/components/empty';
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/feature/common/components/item';
import { ItemGroupRow } from '@/feature/common/components/item-group-row';
import { PagedCarousel } from '@/feature/common/components/paged-carousel';
import { PullRefreshControl } from '@/feature/common/components/pull-refresh-control';
import { ScreenSection, ScreenSectionHeader } from '@/feature/common/components/screen';
import { SkeletonList } from '@/feature/common/components/skeleton';
import { Text } from '@/feature/common/components/text';
import { GUTTER, HIT_SLOP, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { useIsOffline } from '@/feature/common/helpers/network-status';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useEnrolledCoursesQuery } from '@/feature/course/api/enrolled-courses';
import { CourseCard } from '@/feature/course/components/course-card';
import { CourseList } from '@/feature/course/components/course-list';
import { CourseListSkeleton } from '@/feature/course/components/course-skeletons';
import { CourseThumbnail } from '@/feature/course/components/course-thumbnail';
import { retakeDueDays } from '@/feature/course/helpers/compliance-retake';
import { formatDay } from '@/feature/course/helpers/format-date';
import { learningStatusOf } from '@/feature/course/helpers/learning-status';
import type { EnrolledCourse } from '@/feature/course/types/course';
import { useDownloadedCourseIds } from '@/feature/downloads/helpers/download-store';
import { useExploreCoursesQuery } from '@/feature/explore/api/explore-courses';
import { ExploreCourseCard } from '@/feature/explore/components/explore-course-card';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useEnrolledPathsQuery, useExplorePathsQuery } from '@/feature/learning-path/api/learning-paths';
import { EnrolledPathCard, openPath, PathCard } from '@/feature/learning-path/components/path-card';
import { learningPathCatalog } from '@/feature/learning-path/translations/catalog';
import type { EnrolledPath } from '@/feature/learning-path/types/learning-path';
import { useAssignmentsQuery, useLearningHistoryQuery } from '@/feature/learning/api/learning';
import { AssignmentRow } from '@/feature/learning/components/assignment-row';
import { FilterButton } from '@/feature/learning/components/filter-button';
import { activeFilterCount, FilterSheet, type FilterValues } from '@/feature/learning/components/filter-sheet';
import { learningCatalog } from '@/feature/learning/translations/catalog';
import type { Assignment, AssignmentFilter, HistoryCourse } from '@/feature/learning/types/learning';

type LearningTab = 'paths' | 'courses' | 'assignments';

const EXPLORE_LIMIT = 3;

const CARD_PEEK = 40;

const DEFAULT_FILTERS: FilterValues = { status: 'all', level: 'all', duration: 'all' };

const DEFAULT_ASSIGNMENT_FILTERS: FilterValues = { assignment: 'all', level: 'all', duration: 'all' };

function isTab(value: string | undefined): value is LearningTab {
  return value === 'paths' || value === 'courses' || value === 'assignments';
}

function matchesSearch(text: string, search: string, locale: string) {
  return !search || text.toLocaleLowerCase(locale).includes(search);
}

function matchesFacts(level: string | null, durationMinutes: number | null, filters: FilterValues) {
  if (filters.level !== 'all' && level !== filters.level) return false;
  if (filters.duration !== 'all' && courseDurationBucketOf(durationMinutes) !== filters.duration) return false;

  return true;
}

function courseMatches(course: EnrolledCourse, filters: FilterValues) {
  const status = learningStatusOf(course);
  if (filters.status !== 'all' && filters.status !== status) return false;

  return matchesFacts(course.level ?? null, course.durationMinutes ?? null, filters);
}

function pathStatusOf(path: EnrolledPath) {
  if (path.completedAt) return 'completed';

  return path.progressPercent > 0 ? 'in-progress' : 'not-started';
}

function pathMatches(path: EnrolledPath, filters: FilterValues) {
  if (filters.status !== 'all' && filters.status !== pathStatusOf(path)) return false;

  return matchesFacts(path.level, path.durationMinutes, filters);
}

function isCurrentCourse(course: EnrolledCourse) {
  const retake = course.type === 'COMPLIANCE' ? retakeDueDays(course) : null;

  return retake !== null || learningStatusOf(course) === 'in-progress';
}

function assignmentMatches(assignment: Assignment, filter: AssignmentFilter | undefined) {
  if (!filter || filter === 'all') return true;
  if (filter === 'todo') return assignment.status === 'upcoming';

  return assignment.status !== 'upcoming';
}

type AssignmentListItem =
  | { kind: 'header'; key: string; title: string }
  | { kind: 'caught-up'; key: string }
  | { kind: 'row'; key: string; assignment: Assignment; index: number; count: number };

function assignmentItems(
  assignments: Assignment[],
  upcomingTitle: string,
  doneTitle: string,
  showCaughtUp: boolean
): AssignmentListItem[] {
  const upcoming = assignments.filter((assignment) => assignment.status === 'upcoming');
  const done = assignments.filter((assignment) => assignment.status !== 'upcoming');
  const items: AssignmentListItem[] = [];

  if (upcoming.length > 0 || showCaughtUp) items.push({ kind: 'header', key: 'header-upcoming', title: upcomingTitle });
  if (upcoming.length === 0 && showCaughtUp) items.push({ kind: 'caught-up', key: 'caught-up' });
  upcoming.forEach((assignment, index) =>
    items.push({ kind: 'row', key: assignment.exerciseId, assignment, index, count: upcoming.length })
  );
  if (done.length > 0) items.push({ kind: 'header', key: 'header-done', title: doneTitle });
  done.forEach((assignment, index) =>
    items.push({ kind: 'row', key: assignment.exerciseId, assignment, index, count: done.length })
  );

  return items;
}

function SectionAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" hitSlop={HIT_SLOP} onPress={onPress}>
      <Text variant="captionStrong" tone="primary">
        {label}
      </Text>
    </Pressable>
  );
}

function ExploreMoreSection({
  title,
  description,
  children
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  const t = useTranslations(learningCatalog);

  return (
    <ScreenSection>
      <ScreenSectionHeader
        title={title}
        action={<SectionAction label={t('seeAll')} onPress={() => router.navigate('/explore')} />}
      />
      <Text variant="caption" tone="muted">
        {description}
      </Text>
      <View style={styles.stack}>{children}</View>
    </ScreenSection>
  );
}

export default function MyLearningScreen() {
  const t = useTranslations(learningCatalog);
  const tp = useTranslations(learningPathCatalog);
  const common = useTranslations(commonCatalog);
  const locale = useLocale();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const offline = useIsOffline();
  const params = useLocalSearchParams<{ tab?: string }>();
  const courses = useEnrolledCoursesQuery();
  const paths = useEnrolledPathsQuery(!offline);
  const defaultTab: LearningTab = (paths.data?.length ?? 0) > 0 ? 'paths' : 'courses';
  const tab: LearningTab = offline ? 'courses' : isTab(params.tab) ? params.tab : defaultTab;
  const [query, setQuery] = useState('');
  const search = useDeferredValue(query.trim().toLocaleLowerCase(locale));
  const [filters, setFilters] = useState<FilterValues>(DEFAULT_FILTERS);
  const [assignmentFilters, setAssignmentFilters] = useState<FilterValues>(DEFAULT_ASSIGNMENT_FILTERS);
  const filterSheet = useRef<SheetRef>(null);
  const suggestedPaths = useExplorePathsQuery(!offline);
  const suggestedCourses = useExploreCoursesQuery();
  const assignments = useAssignmentsQuery(!offline && tab === 'assignments');
  const history = useLearningHistoryQuery(!offline);
  const downloadedIds = useDownloadedCourseIds();
  const cardWidth = width - GUTTER * 2 - CARD_PEEK;
  const fullWidth = width - GUTTER * 2;

  const refresh = () =>
    Promise.all([
      courses.refetch(),
      paths.refetch(),
      suggestedPaths.refetch(),
      suggestedCourses.refetch(),
      history.refetch(),
      tab === 'assignments' ? assignments.refetch() : Promise.resolve()
    ]);

  const tabFilters = tab === 'assignments' ? assignmentFilters : filters;
  const filterCount = activeFilterCount(tabFilters);
  const searching = tab !== 'assignments' && Boolean(search);
  const filtering = searching || filterCount > 0;
  const allCourses = courses.data ?? [];
  const showCompleted = filters.status === 'completed';
  const visibleCourses = allCourses.filter((course) => {
    if (offline) return downloadedIds.includes(course.id) && matchesSearch(course.title, search, locale);

    const completed = learningStatusOf(course) === 'completed' && course.type !== 'COMPLIANCE';
    if (completed && !showCompleted) return false;

    return matchesSearch(course.title, search, locale) && courseMatches(course, filters);
  });
  const currentCourses = filtering ? [] : allCourses.filter(isCurrentCourse);
  const allPaths = paths.data ?? [];
  const visiblePaths = allPaths.filter(
    (path) =>
      (showCompleted || !path.completedAt) && matchesSearch(path.name, search, locale) && pathMatches(path, filters)
  );
  const currentPaths = filtering ? [] : allPaths.filter((path) => pathStatusOf(path) === 'in-progress');
  const completedPaths = allPaths.filter((path) => path.completedAt);
  const historyCourses = history.data ?? [];
  const morePaths = (suggestedPaths.data ?? []).slice(0, EXPLORE_LIMIT);
  const moreCourses = (suggestedCourses.data?.pages[0]?.data ?? []).slice(0, EXPLORE_LIMIT);
  const visibleAssignments = (assignments.data ?? []).filter((assignment) =>
    assignmentMatches(assignment, assignmentFilters.assignment)
  );

  const tabs = offline ? null : (
    <ChipGroup value={tab} onValueChange={(next) => router.setParams({ tab: next })}>
      <ChipGroupItem value="paths">{t('tabPaths')}</ChipGroupItem>
      <ChipGroupItem value="courses">{t('tabCourses')}</ChipGroupItem>
      <ChipGroupItem value="assignments">{t('tabAssignments')}</ChipGroupItem>
    </ChipGroup>
  );

  const offlineBanner = offline ? (
    <Banner tone="info">
      <BannerIcon icon={WifiSlashIcon} />
      <BannerContent>
        <BannerDescription>{t('offlineBanner')}</BannerDescription>
      </BannerContent>
    </Banner>
  ) : null;

  const noMatches = (
    <Empty>
      <EmptyMedia icon={MagnifyingGlassIcon} />
      <EmptyTitle>{t('noMatchesTitle')}</EmptyTitle>
      <EmptyDescription>{t('noMatchesDescription')}</EmptyDescription>
    </Empty>
  );

  const historyItems = (kind: 'paths' | 'courses') =>
    kind === 'paths'
      ? completedPaths.map((path) => (
          <Item key={`path-${path.id}`} onPress={() => openPath(path.id)}>
            <ItemMedia>
              <CourseThumbnail uri={path.coverImage} size={48} recyclingKey={path.id} />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>{path.name}</ItemTitle>
              <ItemDescription>
                {path.completedAt ? t('completedOn', { date: formatDay(path.completedAt, locale) }) : null}
              </ItemDescription>
            </ItemContent>
            <CheckCircleIcon size={18} color={colors.success} weight="fill" />
          </Item>
        ))
      : historyCourses.map((course: HistoryCourse) => (
          <Item
            key={`course-${course.id}`}
            onPress={() => router.push({ pathname: '/course/[courseId]', params: { courseId: course.id } })}
          >
            <ItemMedia>
              <CourseThumbnail uri={course.bannerImage} size={48} recyclingKey={course.id} />
            </ItemMedia>
            <ItemContent>
              <ItemTitle>{course.title}</ItemTitle>
              <ItemDescription>
                {course.completedAt ? t('completedOn', { date: formatDay(course.completedAt, locale) }) : null}
              </ItemDescription>
            </ItemContent>
            <CheckCircleIcon size={18} color={colors.success} weight="fill" />
          </Item>
        ));

  const historySection = (kind: 'paths' | 'courses') => {
    const count = kind === 'paths' ? completedPaths.length : historyCourses.length;
    if (offline || filtering || count === 0) return null;

    return (
      <ScreenSection>
        <ScreenSectionHeader title={t('historyTitle')} />
        <ItemGroup>{historyItems(kind)}</ItemGroup>
      </ScreenSection>
    );
  };

  const searchPlaceholder = offline ? t('searchDownloaded') : tab === 'paths' ? t('searchPaths') : t('searchCourses');

  const searchBar =
    tab === 'assignments' ? null : (
      <Stack.SearchBar
        placeholder={searchPlaceholder}
        hideWhenScrolling={false}
        obscureBackground={false}
        tintColor={colors.primary}
        onChangeText={(event) => setQuery(event.nativeEvent.text)}
        onCancelButtonPress={() => setQuery('')}
      />
    );

  const filterHeader = (
    <Stack.Screen
      options={{
        headerRight: offline
          ? undefined
          : () => <FilterButton count={filterCount} onPress={() => filterSheet.current?.present()} />
      }}
    />
  );

  const sheet = (
    <FilterSheet
      ref={filterSheet}
      value={tabFilters}
      onChange={tab === 'assignments' ? setAssignmentFilters : setFilters}
    />
  );

  if (tab === 'paths') {
    return (
      <>
        {searchBar}
        {filterHeader}
        <FlashList
          {...assistantScrollHandlers}
          data={visiblePaths}
          keyExtractor={(path) => path.id}
          renderItem={({ item }) => (
            <View style={styles.pathItem}>
              <EnrolledPathCard path={item} width={fullWidth} />
            </View>
          )}
          ListHeaderComponent={
            <View style={styles.header}>
              {tabs}
              {paths.isPending ? <CourseListSkeleton /> : null}
              {currentPaths.length > 0 ? (
                <ScreenSection>
                  <ScreenSectionHeader title={t('currentlyLearning')} />
                  <PagedCarousel
                    items={currentPaths}
                    itemWidth={currentPaths.length > 1 ? cardWidth : fullWidth}
                    keyOf={(path) => path.id}
                    renderItem={(path) => (
                      <EnrolledPathCard path={path} width={currentPaths.length > 1 ? cardWidth : fullWidth} />
                    )}
                  />
                </ScreenSection>
              ) : null}
              {visiblePaths.length > 0 ? <ScreenSectionHeader title={t('learningPathsTitle')} /> : null}
            </View>
          }
          ListEmptyComponent={
            paths.isPending ? undefined : paths.isError ? (
              <Empty>
                <EmptyMedia icon={PathIcon} />
                <EmptyTitle>{tp('loadError')}</EmptyTitle>
                <EmptyDescription>{errorMessage(paths.error)}</EmptyDescription>
                <EmptyContent>
                  <Button variant="outline" onPress={() => paths.refetch()}>
                    <ButtonText>{common('retry')}</ButtonText>
                  </Button>
                </EmptyContent>
              </Empty>
            ) : filtering ? (
              noMatches
            ) : (
              <Empty>
                <EmptyMedia icon={PathIcon} />
                <EmptyTitle>{tp('emptyTitle')}</EmptyTitle>
                <EmptyDescription>{tp('emptyDescription')}</EmptyDescription>
              </Empty>
            )
          }
          ListFooterComponent={
            <View style={styles.footer}>
              {historySection('paths')}
              {!filtering && morePaths.length > 0 ? (
                <ExploreMoreSection title={t('exploreMorePaths')} description={t('exploreMorePathsDescription')}>
                  {morePaths.map((path) => (
                    <PathCard
                      key={path.id}
                      id={path.id}
                      name={path.name}
                      coverImage={path.coverImage}
                      meta={tp('courseCount', { count: path.courseCount })}
                      durationMinutes={path.durationMinutes}
                      from="explore"
                      width={fullWidth}
                    />
                  ))}
                </ExploreMoreSection>
              ) : null}
            </View>
          }
          contentInsetAdjustmentBehavior="automatic"
          keyboardDismissMode="on-drag"
          refreshControl={<PullRefreshControl onRefresh={refresh} />}
          style={{ backgroundColor: colors.background }}
          contentContainerStyle={styles.list}
        />
        <TabAssistant />
        {sheet}
      </>
    );
  }

  if (tab === 'assignments') {
    const showCaughtUp = assignments.isSuccess && assignmentFilters.assignment !== 'submitted';
    const items = assignmentItems(visibleAssignments, t('upcomingAssignments'), t('submittedAndGraded'), showCaughtUp);

    return (
      <>
        {filterHeader}
        <FlashList
          {...assistantScrollHandlers}
          data={items}
          keyExtractor={(item) => item.key}
          getItemType={(item) => item.kind}
          renderItem={({ item }) =>
            item.kind === 'header' ? (
              <View style={styles.sectionHeader}>
                <ScreenSectionHeader title={item.title} />
              </View>
            ) : item.kind === 'caught-up' ? (
              <Empty>
                <EmptyMedia icon={CheckCircleIcon} />
                <EmptyTitle>{t('caughtUpTitle')}</EmptyTitle>
                <EmptyDescription>{t('caughtUpDescription')}</EmptyDescription>
              </Empty>
            ) : (
              <ItemGroupRow index={item.index} count={item.count}>
                <AssignmentRow assignment={item.assignment} />
              </ItemGroupRow>
            )
          }
          ListHeaderComponent={
            <View style={styles.header}>
              {tabs}
              {assignments.isPending ? <SkeletonList count={5} /> : null}
            </View>
          }
          ListEmptyComponent={
            assignments.isPending ? undefined : assignments.isError ? (
              <Empty>
                <EmptyMedia icon={ClipboardTextIcon} />
                <EmptyTitle>{t('assignmentsLoadError')}</EmptyTitle>
                <EmptyDescription>{errorMessage(assignments.error)}</EmptyDescription>
                <EmptyContent>
                  <Button variant="outline" onPress={() => assignments.refetch()}>
                    <ButtonText>{common('retry')}</ButtonText>
                  </Button>
                </EmptyContent>
              </Empty>
            ) : (
              noMatches
            )
          }
          contentInsetAdjustmentBehavior="automatic"
          refreshControl={<PullRefreshControl onRefresh={refresh} />}
          style={{ backgroundColor: colors.background }}
          contentContainerStyle={styles.list}
        />
        <TabAssistant />
        {sheet}
      </>
    );
  }

  const coursesEmpty = courses.isPending ? undefined : courses.isError ? (
    <Empty>
      <EmptyMedia icon={BookOpenIcon} />
      <EmptyTitle>{t('coursesLoadError')}</EmptyTitle>
      <EmptyDescription>{errorMessage(courses.error)}</EmptyDescription>
      <EmptyContent>
        <Button variant="outline" onPress={() => courses.refetch()}>
          <ButtonText>{common('retry')}</ButtonText>
        </Button>
      </EmptyContent>
    </Empty>
  ) : offline && search ? (
    noMatches
  ) : offline ? (
    <Empty>
      <EmptyIllustration name="offline" />
      <EmptyTitle>{t('offlineEmptyTitle')}</EmptyTitle>
      <EmptyDescription>{t('offlineEmptyDescription')}</EmptyDescription>
    </Empty>
  ) : filtering ? (
    noMatches
  ) : (
    <Empty>
      <EmptyIllustration name="courses" />
      <EmptyTitle>{t('coursesEmptyTitle')}</EmptyTitle>
      <EmptyDescription>{t('coursesEmptyDescription')}</EmptyDescription>
    </Empty>
  );

  return (
    <>
      {searchBar}
      {filterHeader}
      <CourseList
        courses={visibleCourses}
        header={
          <View style={styles.header}>
            {offlineBanner}
            {tabs}
            {courses.isPending ? <CourseListSkeleton /> : null}
            {!offline && currentCourses.length > 0 ? (
              <ScreenSection>
                <ScreenSectionHeader title={t('currentlyLearning')} />
                <PagedCarousel
                  items={currentCourses}
                  itemWidth={currentCourses.length > 1 ? cardWidth : fullWidth}
                  keyOf={(course) => course.id}
                  renderItem={(course) => (
                    <CourseCard course={course} width={currentCourses.length > 1 ? cardWidth : fullWidth} />
                  )}
                />
              </ScreenSection>
            ) : null}
            {visibleCourses.length > 0 ? (
              <ScreenSectionHeader title={offline ? t('downloadedTitle') : t('coursesTitle')} />
            ) : null}
          </View>
        }
        empty={coursesEmpty}
        footer={
          offline ? undefined : (
            <View style={styles.footer}>
              {historySection('courses')}
              {!filtering && moreCourses.length > 0 ? (
                <ExploreMoreSection title={t('exploreMoreCourses')} description={t('exploreMoreCoursesDescription')}>
                  {moreCourses.map((course) => (
                    <ExploreCourseCard key={course.id} course={course} />
                  ))}
                </ExploreMoreSection>
              ) : null}
            </View>
          )
        }
        onRefresh={refresh}
      />
      <TabAssistant />
      {sheet}
    </>
  );
}

const styles = StyleSheet.create({
  header: { gap: SPACING.md, paddingBottom: SPACING.md },
  footer: { gap: SPACING.xl, paddingTop: SPACING.xl },
  list: { paddingHorizontal: GUTTER, paddingTop: SPACING.xs, paddingBottom: SPACING.xxxl + 56 },
  stack: { gap: SPACING.lg },
  pathItem: { paddingBottom: SPACING.lg },
  sectionHeader: { paddingTop: SPACING.lg, paddingBottom: SPACING.sm }
});
