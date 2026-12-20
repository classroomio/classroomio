import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { GraduationCapIcon } from 'phosphor-react-native/src/icons/GraduationCap';
import { MagnifyingGlassIcon } from 'phosphor-react-native/src/icons/MagnifyingGlass';
import { PathIcon } from 'phosphor-react-native/src/icons/Path';
import { FlashList } from '@shopify/flash-list';
import { router, Stack } from 'expo-router';
import { useDeferredValue, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { TabAssistant } from '@/feature/assistant/components/tab-assistant';
import { ASSISTANT_CONTENT_INSET } from '@/feature/assistant/constants/assistant';
import { assistantScrollHandlers } from '@/feature/assistant/helpers/assistant-scroll-store';
import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyIllustration,
  EmptyMedia,
  EmptyTitle
} from '@/feature/common/components/empty';
import { ChipGroup, ChipGroupItem } from '@/feature/common/components/chip-group';
import { ItemGroupRow } from '@/feature/common/components/item-group-row';
import { PullRefreshControl } from '@/feature/common/components/pull-refresh-control';
import { SkeletonList } from '@/feature/common/components/skeleton';
import { Text } from '@/feature/common/components/text';
import { GUTTER, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';
import { useTeachingPathsQuery } from '@/feature/staff/api/teaching-insights';
import { StaffCourseRow } from '@/feature/staff/components/staff-course-row';
import { StaffPathRow } from '@/feature/staff/components/staff-path-row';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { TeachingPath } from '@/feature/staff/types/staff';
import { useTeachingCoursesQuery } from '@/feature/teach/api/teaching-courses';
import { teachCatalog } from '@/feature/teach/translations/catalog';
import type { TeachingCourse } from '@/feature/teach/types/teach';

type Filter = 'all' | 'paths' | 'courses';

type Row = { kind: 'path'; key: string; path: TeachingPath } | { kind: 'course'; key: string; course: TeachingCourse };

function openCourse(course: TeachingCourse) {
  router.push({ pathname: '/courses/[courseId]', params: { courseId: course.id, title: course.title } });
}

function openPath(path: TeachingPath) {
  router.push({ pathname: '/courses/path/[pathId]', params: { pathId: path.id } });
}

export default function LearningScreen() {
  const t = useTranslations(staffCatalog);
  const teach = useTranslations(teachCatalog);
  const common = useTranslations(commonCatalog);
  const { colors } = useTheme();
  const locale = useLocale();
  const { role } = useActiveOrg();
  const courses = useTeachingCoursesQuery();
  const paths = useTeachingPathsQuery();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const search = useDeferredValue(query.trim().toLocaleLowerCase(locale));
  const matches = (text: string) => !search || text.toLocaleLowerCase(locale).includes(search);

  const pathRows: Row[] = (paths.data ?? [])
    .filter((path) => matches(path.name))
    .map((path) => ({ kind: 'path', key: `path-${path.id}`, path }));
  const courseRows: Row[] = (courses.data ?? [])
    .filter((course) => matches(course.title))
    .map((course) => ({ kind: 'course', key: `course-${course.id}`, course }));
  const rows = filter === 'paths' ? pathRows : filter === 'courses' ? courseRows : [...pathRows, ...courseRows];
  const active = filter === 'paths' ? paths : courses;
  const refresh = () => Promise.all([courses.refetch(), paths.refetch()]);
  const admin = role === 'admin';
  const heading =
    filter === 'paths'
      ? t('learningPathsHeading')
      : filter === 'courses'
        ? admin
          ? t('allCoursesHeading')
          : t('coursesYouTeachHeading')
        : admin
          ? t('allCoursesAndPathsHeading')
          : t('coursesAndPathsYouTeachHeading');

  const empty = active.isPending ? (
    <SkeletonList count={6} media="thumbnail" />
  ) : active.isError ? (
    <Empty>
      <EmptyMedia icon={GraduationCapIcon} />
      <EmptyTitle>{teach('coursesLoadError')}</EmptyTitle>
      <EmptyDescription>{errorMessage(active.error)}</EmptyDescription>
      <EmptyContent>
        <Button variant="outline" onPress={refresh}>
          <ButtonIcon icon={ArrowsClockwiseIcon} />
          <ButtonText>{common('retry')}</ButtonText>
        </Button>
      </EmptyContent>
    </Empty>
  ) : search ? (
    <Empty>
      <EmptyMedia icon={MagnifyingGlassIcon} />
      <EmptyDescription>{t('noLearningMatches', { search: query.trim() })}</EmptyDescription>
    </Empty>
  ) : filter === 'paths' ? (
    <Empty>
      <EmptyMedia icon={PathIcon} />
      <EmptyTitle>{t('noPathsTitle')}</EmptyTitle>
      <EmptyDescription>{t('noPathsDescription')}</EmptyDescription>
    </Empty>
  ) : (
    <Empty>
      <EmptyIllustration name="courses" />
      <EmptyTitle>{teach('noCoursesTitle')}</EmptyTitle>
      <EmptyDescription>{teach('noCoursesDescription')}</EmptyDescription>
    </Empty>
  );

  const header = (
    <View style={styles.header}>
      <ChipGroup value={filter} onValueChange={setFilter}>
        <ChipGroupItem value="all">{t('filterAll')}</ChipGroupItem>
        <ChipGroupItem value="paths">{t('filterLearningPaths')}</ChipGroupItem>
        <ChipGroupItem value="courses">{t('filterCourses')}</ChipGroupItem>
      </ChipGroup>
      {paths.isError && filter === 'all' ? (
        <Text variant="caption" tone="danger">
          {t('pathsLoadErrorInline', { error: errorMessage(paths.error) })}
        </Text>
      ) : null}
      {rows.length > 0 ? (
        <Text variant="subheading" accessibilityRole="header" style={styles.heading}>
          {heading}
        </Text>
      ) : null}
    </View>
  );

  return (
    <>
      <Stack.SearchBar
        placeholder={t('searchCoursesAndPaths')}
        hideWhenScrolling={false}
        obscureBackground={false}
        tintColor={colors.primary}
        onChangeText={(event) => setQuery(event.nativeEvent.text)}
        onCancelButtonPress={() => setQuery('')}
      />
      <FlashList
        {...assistantScrollHandlers}
        data={rows}
        keyExtractor={(row) => row.key}
        getItemType={(row) => row.kind}
        extraData={rows.length}
        renderItem={({ item: row, index }) => (
          <ItemGroupRow index={index} count={rows.length}>
            {row.kind === 'path' ? (
              <StaffPathRow path={row.path} onPress={openPath} />
            ) : (
              <StaffCourseRow course={row.course} onPress={openCourse} />
            )}
          </ItemGroupRow>
        )}
        ListHeaderComponent={header}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        refreshControl={<PullRefreshControl onRefresh={refresh} />}
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
        ListEmptyComponent={empty}
      />
      <TabAssistant />
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingTop: SPACING.xs, paddingBottom: ASSISTANT_CONTENT_INSET },
  header: { gap: SPACING.sm, paddingBottom: SPACING.sm },
  heading: { marginTop: SPACING.xs }
});
