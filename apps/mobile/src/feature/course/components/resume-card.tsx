import { ArrowRightIcon } from 'phosphor-react-native/src/icons/ArrowRight';
import { router } from 'expo-router';
import { StyleSheet } from 'react-native';

import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import { Card } from '@/feature/common/components/card';
import { Text } from '@/feature/common/components/text';
import { SPACING } from '@/feature/common/constants/layout';
import { withAlpha } from '@/feature/common/helpers/color';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { courseCatalog } from '@/feature/course/translations/catalog';
import type { EnrolledCourse } from '@/feature/course/types/course';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import type { PathMembership } from '@/feature/learning-path/helpers/path-membership';

type ResumeCardProps = {
  course: EnrolledCourse;
  membership: PathMembership | null;
  /** The course has not been started, so the card offers to start it rather than continue. */
  starting?: boolean;
};

/** Opens the course's next lesson, or the course itself when every lesson is done. */
export function openCourseResume(course: Pick<EnrolledCourse, 'id' | 'nextLesson'>) {
  if (course.nextLesson) {
    router.push({
      pathname: '/course/[courseId]/lesson/[lessonId]',
      params: { courseId: course.id, lessonId: course.nextLesson.id }
    });

    return;
  }

  router.push({ pathname: '/course/[courseId]', params: { courseId: course.id } });
}

/** The course the learner is most likely to resume, its place in a path or its next lesson, and a button that opens it. */
export function ResumeCard({ course, membership, starting = false }: ResumeCardProps) {
  const t = useTranslations(courseCatalog);
  const { colors } = useTheme();
  const position = membership
    ? t('resumePathPosition', { path: membership.pathName, position: membership.position, total: membership.total })
    : course.nextLesson
      ? t('resumeLessonPosition', { position: course.nextLesson.position, total: course.lessonCount ?? 0 })
      : t('lessonCount', { count: course.lessonCount ?? 0 });

  return (
    <Card style={[styles.card, { backgroundColor: colors.primaryTint, borderColor: withAlpha(colors.primary, 0.3) }]}>
      <Text variant="captionStrong" tone="primary">
        {starting ? t('startTitle') : t('pickUpTitle')}
      </Text>
      <Text variant="heading" numberOfLines={2}>
        {course.title}
      </Text>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {position}
      </Text>
      <Button size="lg" style={styles.action} onPress={() => openCourseResume(course)}>
        <ButtonText>{starting ? t('startCourse') : t('continueLearning')}</ButtonText>
        <ButtonIcon icon={ArrowRightIcon} />
      </Button>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.xxs, padding: SPACING.lg },
  action: { marginTop: SPACING.sm }
});
