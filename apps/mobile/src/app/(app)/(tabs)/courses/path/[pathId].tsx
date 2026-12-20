import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { BooksIcon } from 'phosphor-react-native/src/icons/Books';
import { ChartLineUpIcon } from 'phosphor-react-native/src/icons/ChartLineUp';
import { PathIcon } from 'phosphor-react-native/src/icons/Path';
import { UsersIcon } from 'phosphor-react-native/src/icons/Users';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import { Empty, EmptyContent, EmptyDescription, EmptyMedia, EmptyTitle } from '@/feature/common/components/empty';
import {
  Item,
  ItemActions,
  ItemChevron,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from '@/feature/common/components/item';
import { ScreenScrollView, ScreenSection, ScreenSectionHeader } from '@/feature/common/components/screen';
import { Skeleton } from '@/feature/common/components/skeleton';
import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { CourseThumbnail } from '@/feature/course/components/course-thumbnail';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useStaffPathQuery, useTeachingPathsQuery } from '@/feature/staff/api/teaching-insights';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { StaffPathCourse } from '@/feature/staff/types/staff';
import { useTeachingCoursesQuery } from '@/feature/teach/api/teaching-courses';
import { Stat, StatGrid } from '@/feature/teach/components/stat-grid';

export default function LearningPathScreen() {
  const t = useTranslations(staffCatalog);
  const common = useTranslations(commonCatalog);
  const format = useFormatters();
  const { pathId = '' } = useLocalSearchParams<{ pathId: string }>();
  const path = useStaffPathQuery(pathId);
  const summary = useTeachingPathsQuery().data?.find((candidate) => candidate.id === pathId) ?? null;
  const taughtIds = new Set((useTeachingCoursesQuery().data ?? []).map((course) => course.id));

  if (path.isPending) {
    return (
      <ScreenScrollView>
        <Skeleton height={72} radius={RADII.lg} />
        <Skeleton height={120} radius={RADII.xl} />
        <Skeleton height={240} radius={RADII.xl} />
      </ScreenScrollView>
    );
  }

  if (path.isError) {
    return (
      <ScreenScrollView>
        <Empty>
          <EmptyMedia icon={PathIcon} />
          <EmptyTitle>{t('pathLoadError')}</EmptyTitle>
          <EmptyDescription>{errorMessage(path.error)}</EmptyDescription>
          <EmptyContent>
            <Button variant="outline" onPress={() => path.refetch()}>
              <ButtonIcon icon={ArrowsClockwiseIcon} />
              <ButtonText>{common('retry')}</ButtonText>
            </Button>
          </EmptyContent>
        </Empty>
      </ScreenScrollView>
    );
  }

  const courses = [...path.data.courses].sort((first, second) => first.order - second.order);
  const published = path.data.status === 'ACTIVE';
  const completion = summary ? format.percent(summary.completionRate) : '–';
  const unlockCopy = path.data.sequentialUnlock ? t('unlocksInOrder') : t('openInAnyOrder');

  const openCourse = (course: StaffPathCourse) =>
    router.push({ pathname: '/courses/[courseId]', params: { courseId: course.courseId, title: course.title } });

  return (
    <ScreenScrollView onRefresh={() => path.refetch()}>
      <View style={styles.header}>
        <Text variant="micro" tone="primary">
          {t('typeLearningPath')}
        </Text>
        <Text variant="heading" accessibilityRole="header">
          {path.data.name}
        </Text>
        <Text variant="captionStrong" tone={published ? 'success' : 'muted'}>
          {published ? t('published') : `${t('draft')} · ${t('notVisibleToLearners')}`}
        </Text>
        {path.data.description ? (
          <Text variant="caption" tone="muted">
            {path.data.description}
          </Text>
        ) : null}
      </View>

      <StatGrid>
        <Stat iconShape="circle" label={t('statCourses')} icon={BooksIcon} value={format.number(courses.length)} />
        <Stat
          iconShape="circle"
          label={t('statLearners')}
          icon={UsersIcon}
          tone="primary"
          value={format.number(path.data.learnerCount)}
        />
        <Stat
          iconShape="circle"
          label={t('statAverageCompletion')}
          icon={ChartLineUpIcon}
          tone="success"
          value={completion}
        />
      </StatGrid>

      <ScreenSection>
        <ScreenSectionHeader title={t('coursesInPath')} />
        <ItemGroup>
          {courses.map((course, index) => {
            const taught = taughtIds.has(course.courseId);
            const title = t('numberedTitle', { number: index + 1, title: course.title });

            return (
              <Item
                key={course.courseId}
                onPress={taught ? () => openCourse(course) : undefined}
                accessibilityLabel={[title, unlockCopy].join(', ')}
              >
                <ItemMedia>
                  <CourseThumbnail uri={course.bannerImage || course.logo} size={52} recyclingKey={course.courseId} />
                </ItemMedia>
                <ItemContent>
                  <Text variant="micro" tone="muted" numberOfLines={1}>
                    {t('typeCourse')}
                  </Text>
                  <ItemTitle numberOfLines={2}>{title}</ItemTitle>
                  <ItemDescription numberOfLines={1}>
                    {[t('lessonCount', { count: course.lessonCount }), unlockCopy].join(' · ')}
                  </ItemDescription>
                </ItemContent>
                {taught ? (
                  <ItemActions>
                    <ItemChevron />
                  </ItemActions>
                ) : null}
              </Item>
            );
          })}
        </ItemGroup>
      </ScreenSection>
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  header: { gap: SPACING.xxs }
});
