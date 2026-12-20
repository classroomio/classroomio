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
import type { TeachingPath } from '@/feature/staff/types/staff';

type StaffPathRowProps = { path: TeachingPath; onPress: (path: TeachingPath) => void };

/** A learning path: its course and learner counts and completion, with its published state on the right. */
export function StaffPathRow({ path, onPress }: StaffPathRowProps) {
  const t = useTranslations(staffCatalog);
  const format = useFormatters();
  const published = path.status === 'ACTIVE';
  const status = published ? t('published') : t('draft');
  const detail = published
    ? [
        t('courseCount', { count: path.courseCount }),
        t('learnerCount', { count: path.learnerCount }),
        t('averageCompletionShort', { percent: format.percent(path.completionRate) })
      ].join(' · ')
    : t('notVisibleToLearners');

  return (
    <Item
      onPress={() => onPress(path)}
      accessibilityLabel={[t('typeLearningPath'), path.name, detail, status].join(', ')}
    >
      <ItemMedia>
        <CourseThumbnail uri={path.coverImage} size={52} recyclingKey={path.id} />
      </ItemMedia>
      <ItemContent>
        <Text variant="micro" tone="primary" numberOfLines={1}>
          {t('typeLearningPath')}
        </Text>
        <ItemTitle numberOfLines={2}>{path.name}</ItemTitle>
        <ItemDescription numberOfLines={2}>{detail}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Text variant="captionStrong" tone={published ? 'success' : 'muted'}>
          {status}
        </Text>
      </ItemActions>
    </Item>
  );
}
