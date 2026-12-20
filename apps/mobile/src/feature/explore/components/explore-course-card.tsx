import { Link } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { PressableScale } from '@/feature/common/components/pressable-scale';
import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { tapHaptic } from '@/feature/common/helpers/haptics';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { ArtworkDuration } from '@/feature/course/components/artwork-duration';
import { CourseBanner } from '@/feature/course/components/course-banner';
import { courseTypeKey } from '@/feature/course/constants/course-type';
import { durationLabel, levelLabel } from '@/feature/course/helpers/course-facts';
import { courseCatalog } from '@/feature/course/translations/catalog';
import type { ExploreCourseSummary } from '@/feature/explore/types/explore';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';

/**
 * A catalogue course in Explore: its artwork labelled with the kind and length, then title, type and level. Opens the
 * course landing.
 */
export function ExploreCourseCard({ course }: { course: ExploreCourseSummary }) {
  const t = useTranslations(courseCatalog);
  const { colors } = useTheme();
  const locale = useLocale();
  const typeKey = courseTypeKey(course.type);
  const duration = durationLabel(course.durationMinutes, t, locale);
  const meta = [
    typeKey ? t(typeKey) : null,
    levelLabel(course.level, t),
    duration ? null : t('lessonCount', { count: course.lessonCount })
  ]
    .filter(Boolean)
    .join(' · ');
  const accessibilityLabel = [course.title, t('courseLabel'), meta, duration].filter(Boolean).join(', ');

  return (
    <Link href={{ pathname: '/explore/[courseId]', params: { courseId: course.id } }} push asChild onPress={tapHaptic}>
      <PressableScale accessibilityRole="button" accessibilityLabel={accessibilityLabel} scaleTo={0.96}>
        <View style={styles.card}>
          <View style={[styles.artwork, { backgroundColor: colors.muted, borderColor: colors.border }]}>
            <CourseBanner
              uri={course.bannerImage || course.logo}
              recyclingKey={course.id}
              style={StyleSheet.absoluteFill}
            />
            <ArtworkDuration label={t('courseLabel')} corner="left" />
            {duration ? <ArtworkDuration label={duration} /> : null}
          </View>
          <View style={styles.copy}>
            <Text variant="subheading" numberOfLines={2}>
              {course.title}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {meta}
            </Text>
          </View>
        </View>
      </PressableScale>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.sm },
  artwork: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: RADII.xl,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden'
  },
  copy: { gap: SPACING.xxs / 2 }
});
