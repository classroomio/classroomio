import { Avatar } from '@/feature/common/components/avatar';
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/feature/common/components/item';
import { timeAgo } from '@/feature/common/helpers/time-ago';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { TeachingActivity, TeachingActivityKind } from '@/feature/staff/types/staff';

type ActivityRowProps = { item: TeachingActivity; showLearner?: boolean };

/** One learner event in a taught course: an enrollment, a completed lesson or course, or a submitted exercise. */
export function ActivityRow({ item, showLearner = true }: ActivityRowProps) {
  const t = useTranslations(staffCatalog);
  const locale = useLocale();
  const learner = item.learner.fullname || item.learner.username || t('learnerFallback');
  const subject = item.subjectTitle || item.courseTitle;
  const titles: Record<TeachingActivityKind, string> = {
    enrolled: t('activityEnrolled', { learner, course: item.courseTitle }),
    lesson_completed: t('activityLessonCompleted', { learner, lesson: subject }),
    exercise_submitted: t('activityExerciseSubmitted', { learner, exercise: subject }),
    course_completed: t('activityCourseCompleted', { learner, course: item.courseTitle })
  };
  const title = titles[item.kind];
  const ago = timeAgo(item.occurredAt, Date.now(), locale);

  return (
    <Item>
      {showLearner ? (
        <ItemMedia>
          <Avatar name={learner} size={36} />
        </ItemMedia>
      ) : null}
      <ItemContent>
        <ItemTitle numberOfLines={1} variant="body">
          {title}
        </ItemTitle>
        <ItemDescription numberOfLines={1}>{ago}</ItemDescription>
      </ItemContent>
    </Item>
  );
}
