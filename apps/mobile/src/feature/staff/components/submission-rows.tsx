import { ClipboardTextIcon } from 'phosphor-react-native/src/icons/ClipboardText';

import { Avatar } from '@/feature/common/components/avatar';
import { IconTile } from '@/feature/common/components/icon-tile';
import {
  Item,
  ItemActions,
  ItemChevron,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle
} from '@/feature/common/components/item';
import { Text } from '@/feature/common/components/text';
import { parseTimestamp } from '@/feature/common/helpers/time-ago';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { GradedSubmission, UpcomingSubmission } from '@/feature/staff/types/staff';

const PASSING_PERCENT = 70;

type UpcomingSubmissionRowProps = { item: UpcomingSubmission; onPress: (item: UpcomingSubmission) => void };

/** An exercise with a due date ahead and how many of its students have yet to submit. */
export function UpcomingSubmissionRow({ item, onPress }: UpcomingSubmissionRowProps) {
  const t = useTranslations(staffCatalog);
  const format = useFormatters();
  const due = new Date(parseTimestamp(item.dueBy));
  const title = [item.title, item.courseTitle].filter(Boolean).join(' · ');
  const dueLabel = t('dueOn', { date: `${format.shortDate(due)}, ${format.time(due)}` });
  const pendingCount = Math.max(0, item.studentCount - item.submittedCount);
  const pending = t('yetToSubmitCount', { count: pendingCount });

  return (
    <Item onPress={() => onPress(item)} accessibilityLabel={[title, dueLabel, pending].join(', ')}>
      <ItemMedia>
        <IconTile icon={ClipboardTextIcon} tone="primary" shape="circle" size={36} />
      </ItemMedia>
      <ItemContent>
        <ItemTitle numberOfLines={2}>{title}</ItemTitle>
        <ItemDescription numberOfLines={1}>{[dueLabel, pending].join(' · ')}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <ItemChevron />
      </ItemActions>
    </Item>
  );
}

type GradedSubmissionRowProps = { item: GradedSubmission; onPress: (item: GradedSubmission) => void };

/** A graded submission with when it was graded and its score on the right. */
export function GradedSubmissionRow({ item, onPress }: GradedSubmissionRowProps) {
  const t = useTranslations(staffCatalog);
  const format = useFormatters();
  const student = item.student?.fullname || t('learnerFallback');
  const percent = item.maxPoints > 0 ? Math.round(((item.total ?? 0) / item.maxPoints) * 100) : 0;
  const score = format.percent(percent);
  const graded = item.gradedAt ? format.shortDate(new Date(parseTimestamp(item.gradedAt))) : null;

  return (
    <Item
      onPress={() => onPress(item)}
      accessibilityLabel={[student, item.exerciseTitle, item.courseTitle, score, graded].filter(Boolean).join(', ')}
    >
      <ItemMedia>
        <Avatar name={student} uri={item.student?.avatarUrl ?? null} size={36} />
      </ItemMedia>
      <ItemContent>
        <ItemTitle numberOfLines={1}>{student}</ItemTitle>
        <ItemDescription numberOfLines={1}>{[item.exerciseTitle, graded].filter(Boolean).join(' · ')}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Text variant="captionStrong" tone={percent >= PASSING_PERCENT ? 'success' : 'muted'}>
          {score}
        </Text>
        <ItemChevron />
      </ItemActions>
    </Item>
  );
}
