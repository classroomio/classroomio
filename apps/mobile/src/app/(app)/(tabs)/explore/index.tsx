import { BookOpenIcon } from 'phosphor-react-native/src/icons/BookOpen';
import { CalendarBlankIcon } from 'phosphor-react-native/src/icons/CalendarBlank';
import { CompassIcon } from 'phosphor-react-native/src/icons/Compass';
import { FileTextIcon } from 'phosphor-react-native/src/icons/FileText';
import { MagnifyingGlassIcon } from 'phosphor-react-native/src/icons/MagnifyingGlass';
import { PathIcon } from 'phosphor-react-native/src/icons/Path';
import { SparkleIcon } from 'phosphor-react-native/src/icons/Sparkle';
import { Stack } from 'expo-router';
import { useDeferredValue, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { TabAssistant } from '@/feature/assistant/components/tab-assistant';
import { Banner, BannerContent, BannerDescription, BannerIcon } from '@/feature/common/components/banner';
import type { SheetRef } from '@/feature/common/components/bottom-sheet';
import { Button, ButtonText } from '@/feature/common/components/button';
import { Empty, EmptyContent, EmptyDescription, EmptyMedia, EmptyTitle } from '@/feature/common/components/empty';
import { PagedCarousel } from '@/feature/common/components/paged-carousel';
import { ScreenSection, ScreenSectionHeader } from '@/feature/common/components/screen';
import { GUTTER, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { useIsOffline } from '@/feature/common/helpers/network-status';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { levelLabel } from '@/feature/course/helpers/course-facts';
import { courseCatalog } from '@/feature/course/translations/catalog';
import { useExploreCoursesQuery } from '@/feature/explore/api/explore-courses';
import { ExploreCourseCard } from '@/feature/explore/components/explore-course-card';
import { ExploreCourseGrid, ExploreCourseGridSkeleton } from '@/feature/explore/components/explore-course-grid';
import { exploreCatalog } from '@/feature/explore/translations/catalog';
import type { ExploreCourseSummary } from '@/feature/explore/types/explore';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useExplorePathsQuery } from '@/feature/learning-path/api/learning-paths';
import { PathCard } from '@/feature/learning-path/components/path-card';
import { learningPathCatalog } from '@/feature/learning-path/translations/catalog';
import type { ExplorePath } from '@/feature/learning-path/types/learning-path';
import { FilterButton } from '@/feature/learning/components/filter-button';
import { activeFilterCount, FilterSheet, type FilterValues } from '@/feature/learning/components/filter-sheet';
import { learningCatalog } from '@/feature/learning/translations/catalog';
import { useExploreLiveClassesQuery } from '@/feature/live-class/api/live-classes';
import { LiveClassCard } from '@/feature/live-class/components/live-class-card';
import { liveClassCatalog } from '@/feature/live-class/translations/catalog';
import { NotificationBell } from '@/feature/notifications/components/notification-bell';

const DEFAULT_FILTERS: FilterValues = { type: 'all', level: 'all', duration: 'all' };

const CARD_PEEK = 40;

const RECOMMENDED_LIMIT = 5;

const RECOMMENDED_PATHS = 2;

type RecommendedItem =
  | { kind: 'path'; key: string; path: ExplorePath }
  | { kind: 'course'; key: string; course: ExploreCourseSummary };

function recommendedOf(paths: ExplorePath[], courses: ExploreCourseSummary[]): RecommendedItem[] {
  const pathItems: RecommendedItem[] = paths
    .slice(0, RECOMMENDED_PATHS)
    .map((path) => ({ kind: 'path', key: `path-${path.id}`, path }));
  const courseItems: RecommendedItem[] = courses.map((course) => ({
    kind: 'course',
    key: `course-${course.id}`,
    course
  }));

  return [...pathItems, ...courseItems].slice(0, RECOMMENDED_LIMIT);
}

export default function ExploreScreen() {
  const t = useTranslations(exploreCatalog);
  const tl = useTranslations(learningCatalog);
  const tp = useTranslations(learningPathCatalog);
  const tlc = useTranslations(liveClassCatalog);
  const common = useTranslations(commonCatalog);
  const tc = useTranslations(courseCatalog);
  const format = useFormatters();
  const locale = useLocale();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const offline = useIsOffline();
  const [query, setQuery] = useState('');
  const search = useDeferredValue(query.trim());
  const [filters, setFilters] = useState<FilterValues>(DEFAULT_FILTERS);
  const filterSheet = useRef<SheetRef>(null);
  const showPaths = filters.type !== 'courses';
  const showCourses = filters.type !== 'paths';
  const courseFilters = {
    search: search || undefined,
    level: filters.level === 'all' ? undefined : filters.level,
    duration: filters.duration === 'all' ? undefined : filters.duration
  };
  const courses = useExploreCoursesQuery(courseFilters);
  const paths = useExplorePathsQuery(showPaths);
  const liveClasses = useExploreLiveClassesQuery();
  const filtering = Boolean(search) || activeFilterCount(filters) > 0;
  const lowered = search.toLocaleLowerCase(locale);
  const visiblePaths = showPaths
    ? (paths.data ?? []).filter((path) => !lowered || path.name.toLocaleLowerCase(locale).includes(lowered))
    : [];
  const upcoming = filtering ? [] : (liveClasses.data ?? []);
  const allCourses = showCourses ? (courses.data?.pages.flatMap((page) => page.data) ?? []) : [];
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = courses;
  const fullWidth = width - GUTTER * 2;
  const cardWidth = fullWidth - CARD_PEEK;
  const firstPage = courses.data?.pages[0];
  const courseTotal = firstPage?.pagination.total ?? allCourses.length;
  const recommended = filtering ? [] : recommendedOf(paths.data ?? [], firstPage?.data ?? []);

  const loadMore = () => {
    if (offline || !showCourses || !hasNextPage || isFetchingNextPage) return;

    void fetchNextPage();
  };

  const noMatches = (
    <Empty>
      <EmptyMedia icon={MagnifyingGlassIcon} />
      <EmptyTitle>{t('noMatchesTitle')}</EmptyTitle>
      <EmptyDescription>{t('noMatchesDescription')}</EmptyDescription>
      {activeFilterCount(filters) > 0 ? (
        <EmptyContent>
          <Button variant="outline" onPress={() => setFilters(DEFAULT_FILTERS)}>
            <ButtonText>{tl('clearAll')}</ButtonText>
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  );

  const footer = (
    <Banner tone="info" style={styles.footnote}>
      <BannerIcon icon={FileTextIcon} />
      <BannerContent>
        <BannerDescription>{t('catalogNote')}</BannerDescription>
      </BannerContent>
    </Banner>
  );

  const pathMeta = (path: ExplorePath) =>
    [tp('courseCount', { count: path.courseCount }), levelLabel(path.level, tc)].filter(Boolean).join(' · ');

  const header = (
    <View style={styles.header}>
      {recommended.length > 0 ? (
        <ScreenSection>
          <ScreenSectionHeader title={t('recommendedTitle')} icon={SparkleIcon} />
          <PagedCarousel
            items={recommended}
            itemWidth={cardWidth}
            keyOf={(item) => item.key}
            renderItem={(item) =>
              item.kind === 'path' ? (
                <PathCard
                  id={item.path.id}
                  name={item.path.name}
                  coverImage={item.path.coverImage}
                  meta={pathMeta(item.path)}
                  durationMinutes={item.path.durationMinutes}
                  from="explore"
                  width={cardWidth}
                />
              ) : (
                <View style={{ width: cardWidth }}>
                  <ExploreCourseCard course={item.course} />
                </View>
              )
            }
          />
        </ScreenSection>
      ) : null}

      {visiblePaths.length > 0 ? (
        <ScreenSection>
          <ScreenSectionHeader title={t('pathsTitle')} icon={PathIcon} count={format.number(visiblePaths.length)} />
          <PagedCarousel
            items={visiblePaths}
            itemWidth={visiblePaths.length > 1 ? cardWidth : fullWidth}
            keyOf={(path) => path.id}
            renderItem={(path) => (
              <PathCard
                id={path.id}
                name={path.name}
                coverImage={path.coverImage}
                meta={pathMeta(path)}
                durationMinutes={path.durationMinutes}
                from="explore"
                width={visiblePaths.length > 1 ? cardWidth : fullWidth}
              />
            )}
          />
        </ScreenSection>
      ) : null}

      {upcoming.length > 0 ? (
        <ScreenSection>
          <ScreenSectionHeader title={tlc('upcomingTitle')} icon={CalendarBlankIcon} />
          <PagedCarousel
            items={upcoming}
            itemWidth={upcoming.length > 1 ? cardWidth : fullWidth}
            keyOf={(liveClass) => liveClass.lessonId}
            renderItem={(liveClass) => <LiveClassCard liveClass={liveClass} />}
          />
        </ScreenSection>
      ) : null}

      {showCourses && (allCourses.length > 0 || courses.isPending) ? (
        <ScreenSectionHeader
          title={t('coursesTitle')}
          icon={BookOpenIcon}
          count={courses.isPending ? undefined : format.number(courseTotal)}
        />
      ) : null}
    </View>
  );

  const empty = !showCourses ? (
    visiblePaths.length === 0 ? (
      noMatches
    ) : undefined
  ) : courses.isPending ? (
    <ExploreCourseGridSkeleton />
  ) : courses.isError && !courses.data ? (
    <Empty>
      <EmptyMedia icon={CompassIcon} />
      <EmptyTitle>{t('loadError')}</EmptyTitle>
      <EmptyDescription>{errorMessage(courses.error)}</EmptyDescription>
      <EmptyContent>
        <Button variant="outline" onPress={() => courses.refetch()}>
          <ButtonText>{common('retry')}</ButtonText>
        </Button>
      </EmptyContent>
    </Empty>
  ) : filtering ? (
    visiblePaths.length === 0 ? (
      noMatches
    ) : undefined
  ) : visiblePaths.length === 0 && upcoming.length === 0 ? (
    <Empty>
      <EmptyMedia icon={CompassIcon} />
      <EmptyTitle>{t('emptyTitle')}</EmptyTitle>
      <EmptyDescription>{t('emptyDescription')}</EmptyDescription>
    </Empty>
  ) : undefined;

  return (
    <>
      <Stack.SearchBar
        placeholder={t('searchCatalog')}
        hideWhenScrolling={false}
        obscureBackground={false}
        tintColor={colors.primary}
        onChangeText={(event) => setQuery(event.nativeEvent.text)}
        onCancelButtonPress={() => setQuery('')}
      />
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={styles.headerActions}>
              <FilterButton count={activeFilterCount(filters)} onPress={() => filterSheet.current?.present()} />
              <NotificationBell />
            </View>
          )
        }}
      />
      <ExploreCourseGrid
        courses={allCourses}
        header={header}
        empty={empty}
        loadingMore={isFetchingNextPage}
        onEndReached={loadMore}
        footer={footer}
        onRefresh={() => Promise.all([courses.refetch(), paths.refetch(), liveClasses.refetch()])}
      />
      <TabAssistant />
      <FilterSheet ref={filterSheet} value={filters} onChange={setFilters} />
    </>
  );
}

const styles = StyleSheet.create({
  header: { gap: SPACING.xl, paddingBottom: SPACING.md },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  footnote: { marginTop: SPACING.sm }
});
