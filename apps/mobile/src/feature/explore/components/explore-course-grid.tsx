import { FlashList } from '@shopify/flash-list';
import type { ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';

import { assistantScrollHandlers } from '@/feature/assistant/helpers/assistant-scroll-store';
import { PullRefreshControl, type RefreshHandler } from '@/feature/common/components/pull-refresh-control';
import { Skeleton, SkeletonGroup, SkeletonText } from '@/feature/common/components/skeleton';
import { Spinner } from '@/feature/common/components/spinner';
import { GUTTER, RADII, SPACING } from '@/feature/common/constants/layout';
import { useTheme } from '@/feature/common/helpers/use-theme';
import type { ExploreCourseSummary } from '@/feature/explore/types/explore';

import { ExploreCourseCard } from './explore-course-card';

const SKELETON_CARDS = 3;

function renderCourse({ item }: { item: ExploreCourseSummary }) {
  return (
    <View style={styles.cell}>
      <ExploreCourseCard course={item} />
    </View>
  );
}

function keyOf(course: ExploreCourseSummary) {
  return course.id;
}

type ExploreCourseGridProps = {
  courses: ExploreCourseSummary[];
  header?: ReactElement;
  empty?: ReactElement;
  footer?: ReactElement;
  loadingMore: boolean;
  onEndReached: () => void;
  onRefresh: RefreshHandler;
};

/** The catalogue as a single column of full-width artwork cards, loading further pages as it nears the end. */
export function ExploreCourseGrid({
  courses,
  header,
  empty,
  footer,
  loadingMore,
  onEndReached,
  onRefresh
}: ExploreCourseGridProps) {
  const { colors } = useTheme();

  return (
    <FlashList
      {...assistantScrollHandlers}
      data={courses}
      keyExtractor={keyOf}
      renderItem={renderCourse}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ListFooterComponent={
        loadingMore ? (
          <View style={styles.footer}>
            <Spinner />
          </View>
        ) : (
          footer
        )
      }
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      refreshControl={<PullRefreshControl onRefresh={onRefresh} />}
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
    />
  );
}

/** Cards shaped like the Explore catalogue while it loads. */
export function ExploreCourseGridSkeleton() {
  return (
    <SkeletonGroup>
      {Array.from({ length: SKELETON_CARDS }, (_, index) => (
        <View key={index} style={[styles.cell, styles.skeletonCell]}>
          <Skeleton height={0} radius={RADII.xl} style={styles.skeletonArtwork} />
          <View>
            <SkeletonText variant="subheading" lines={1} width="85%" />
            <SkeletonText variant="caption" lines={1} width="55%" />
          </View>
        </View>
      ))}
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingTop: SPACING.xs, paddingBottom: SPACING.xxxl + 56 },
  cell: { paddingBottom: SPACING.lg },
  footer: { paddingVertical: SPACING.lg, alignItems: 'center' },
  skeletonCell: { gap: SPACING.sm },
  skeletonArtwork: { height: undefined, aspectRatio: 16 / 9 }
});
