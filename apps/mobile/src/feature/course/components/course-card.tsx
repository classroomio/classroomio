import { StyleSheet, View } from 'react-native';

import { PressableScale } from '@/feature/common/components/pressable-scale';
import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { durationLabel } from '@/feature/course/helpers/course-facts';
import { learningStatusOf, progressPercentOf } from '@/feature/course/helpers/learning-status';
import { courseCatalog } from '@/feature/course/translations/catalog';
import type { EnrolledCourse } from '@/feature/course/types/course';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';

import { ArtworkDuration } from './artwork-duration';
import { CourseBanner } from './course-banner';
import { CourseZoomLink } from './course-zoom-link';

export const COURSE_CARD_WIDTH = 216;

/** A course on a shelf or in a list: the artwork with its length, then title and status. */
export function CourseCard({
  course,
  status,
  width = COURSE_CARD_WIDTH,
  showKind = false,
  onLongPress
}: {
  course: EnrolledCourse;
  status?: { label: string; urgent: boolean };
  width?: number;
  /** Labels the artwork "Course", for lists that mix courses with learning paths. */
  showKind?: boolean;
  onLongPress?: () => void;
}) {
  const t = useTranslations(courseCatalog);
  const format = useFormatters();
  const locale = useLocale();
  const { colors } = useTheme();
  const progress = progressPercentOf(course);
  const learning = learningStatusOf(course);
  const started = learning !== 'not-started';
  const lessons = t('lessonCount', { count: course.lessonCount ?? 0 });
  const duration = durationLabel(course.durationMinutes, t, locale);
  const state = course.pathLock
    ? t('locked')
    : learning === 'completed'
      ? t('completed')
      : started
        ? t('percentComplete', { percent: format.percent(progress) })
        : t('filterNotStarted');
  const meta = `${state} · ${lessons}`;

  return (
    <CourseZoomLink courseId={course.id}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={[course.title, status?.label, meta, duration].filter(Boolean).join(', ')}
        scaleTo={0.96}
        onLongPress={onLongPress}
      >
        <View style={[styles.card, { width }]}>
          <View style={[styles.artwork, { backgroundColor: colors.muted, borderColor: colors.border }]}>
            <CourseBanner
              uri={course.bannerImage || course.logo}
              recyclingKey={course.id}
              style={StyleSheet.absoluteFill}
            />
            {showKind ? <ArtworkDuration label={t('courseLabel')} corner="left" /> : null}
            {duration ? <ArtworkDuration label={duration} /> : null}
          </View>
          <View style={styles.copy}>
            <Text variant="subheading" numberOfLines={2}>
              {course.title}
            </Text>
            {status ? (
              <Text variant="captionStrong" tone={status.urgent ? 'danger' : 'warning'} numberOfLines={1}>
                {status.label}
              </Text>
            ) : null}
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {meta}
            </Text>
          </View>
        </View>
      </PressableScale>
    </CourseZoomLink>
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
