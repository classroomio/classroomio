import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle
} from '@/feature/common/components/item';
import { Text } from '@/feature/common/components/text';
import { CourseThumbnail } from '@/feature/course/components/course-thumbnail';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { TeachingCourse } from '@/feature/teach/types/teach';

type StaffCourseRowProps = { course: TeachingCourse; onPress: (course: TeachingCourse) => void };

/** A course the viewer teaches or manages: learners and average completion, with its published state on the right. */
export function StaffCourseRow({ course, onPress }: StaffCourseRowProps) {
  const t = useTranslations(staffCatalog);
  const format = useFormatters();
  const status = course.isPublished ? t('published') : t('draft');
  const completion = t('averageCompletionShort', { percent: format.percent(course.averageProgress) });
  const detail = course.isPublished
    ? [t('learnerCount', { count: course.enrolled }), completion].join(' · ')
    : t('notVisibleToLearners');

  return (
    <Item
      onPress={() => onPress(course)}
      accessibilityLabel={[t('typeCourse'), course.title, detail, status].join(', ')}
    >
      <ItemMedia>
        <CourseThumbnail uri={course.bannerImage || course.logo} size={52} recyclingKey={course.id} />
      </ItemMedia>
      <ItemContent>
        <Text variant="micro" tone="muted" numberOfLines={1}>
          {t('typeCourse')}
        </Text>
        <ItemTitle numberOfLines={2}>{course.title}</ItemTitle>
        <ItemDescription numberOfLines={2}>{detail}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Text variant="captionStrong" tone={course.isPublished ? 'success' : 'muted'}>
          {status}
        </Text>
      </ItemActions>
    </Item>
  );
}
