import { ClipboardTextIcon } from 'phosphor-react-native/src/icons/ClipboardText';
import { router } from 'expo-router';

import { IconTile } from '@/feature/common/components/icon-tile';
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/feature/common/components/item';
import { StatusLabel } from '@/feature/common/components/status-label';
import { daysUntil, formatDay } from '@/feature/course/helpers/format-date';
import { exerciseCatalog } from '@/feature/exercise/translations/catalog';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { learningCatalog } from '@/feature/learning/translations/catalog';
import type { Assignment } from '@/feature/learning/types/learning';

/** An exercise in one of the learner's courses, with its course, due date or grade, and status. */
export function AssignmentRow({ assignment }: { assignment: Assignment }) {
  const t = useTranslations(learningCatalog);
  const te = useTranslations(exerciseCatalog);
  const format = useFormatters();
  const locale = useLocale();
  const overdue = assignment.status === 'upcoming' && assignment.dueAt !== null && daysUntil(assignment.dueAt) < 0;

  const detail =
    assignment.status === 'graded'
      ? [
          assignment.gradedAt ? formatDay(assignment.gradedAt, locale) : null,
          assignment.score !== null && assignment.maxScore
            ? format.percent(Math.round((assignment.score / assignment.maxScore) * 100))
            : null
        ]
      : assignment.status === 'submitted'
        ? [assignment.submittedAt ? formatDay(assignment.submittedAt, locale) : null, te('outcomeAwaitingGrade')]
        : [
            assignment.dueAt
              ? overdue
                ? t('overdueSince', { date: formatDay(assignment.dueAt, locale) })
                : t('dueOn', { date: formatDay(assignment.dueAt, locale) })
              : t('noDueDate')
          ];
  const meta = [assignment.course.title, ...detail].filter(Boolean).join(' · ');

  const label =
    assignment.status === 'graded' ? (
      <StatusLabel tone="success">{t('statusGraded')}</StatusLabel>
    ) : assignment.status === 'submitted' ? (
      <StatusLabel>{t('statusSubmitted')}</StatusLabel>
    ) : (
      <StatusLabel tone={overdue ? 'danger' : 'warning'}>{t('statusTodo')}</StatusLabel>
    );

  return (
    <Item
      onPress={() =>
        router.push({
          pathname: '/course/[courseId]/exercise/[exerciseId]',
          params: { courseId: assignment.course.id, exerciseId: assignment.exerciseId }
        })
      }
    >
      <ItemMedia>
        <IconTile icon={ClipboardTextIcon} tone="primary" shape="circle" size={40} />
      </ItemMedia>
      <ItemContent>
        <ItemTitle numberOfLines={2}>{assignment.title}</ItemTitle>
        <ItemDescription tone={overdue ? 'danger' : 'muted'}>{meta}</ItemDescription>
      </ItemContent>
      {label}
    </Item>
  );
}
