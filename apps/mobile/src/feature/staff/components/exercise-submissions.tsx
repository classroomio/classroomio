import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { BellRingingIcon } from 'phosphor-react-native/src/icons/BellRinging';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { ClockIcon } from 'phosphor-react-native/src/icons/Clock';
import { FileXIcon } from 'phosphor-react-native/src/icons/FileX';
import { HourglassIcon } from 'phosphor-react-native/src/icons/Hourglass';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/feature/common/components/avatar';
import { Button, ButtonIcon, ButtonSpinner, ButtonText } from '@/feature/common/components/button';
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
import { Skeleton, SkeletonList } from '@/feature/common/components/skeleton';
import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { successHaptic } from '@/feature/common/helpers/haptics';
import { parseTimestamp } from '@/feature/common/helpers/time-ago';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useRemindPendingMutation, useUpcomingSubmissionQuery } from '@/feature/staff/api/teaching-insights';
import { openLearner, type SubmissionStack } from '@/feature/staff/helpers/submission-routes';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import { Stat, StatGrid } from '@/feature/teach/components/stat-grid';
import { showToast } from '@/feature/toast/helpers/toast-store';

type ExerciseSubmissionsProps = { exerciseId: string; stack: SubmissionStack };

/** An exercise with a due date ahead: when it is due, how many submitted, who has not, and a reminder for them. */
export function ExerciseSubmissions({ exerciseId, stack }: ExerciseSubmissionsProps) {
  const t = useTranslations(staffCatalog);
  const common = useTranslations(commonCatalog);
  const format = useFormatters();
  const exercise = useUpcomingSubmissionQuery(exerciseId);
  const remind = useRemindPendingMutation(exerciseId);
  const [reminded, setReminded] = useState(false);

  if (exercise.isPending) {
    return (
      <ScreenScrollView>
        <Skeleton height={56} radius={RADII.lg} />
        <Skeleton height={120} radius={RADII.xl} />
        <SkeletonList count={4} />
      </ScreenScrollView>
    );
  }

  if (exercise.isError) {
    return (
      <ScreenScrollView>
        <Empty>
          <EmptyMedia icon={FileXIcon} />
          <EmptyTitle>{t('exerciseLoadError')}</EmptyTitle>
          <EmptyDescription>{errorMessage(exercise.error)}</EmptyDescription>
          <EmptyContent>
            <Button variant="outline" onPress={() => exercise.refetch()}>
              <ButtonIcon icon={ArrowsClockwiseIcon} />
              <ButtonText>{common('retry')}</ButtonText>
            </Button>
          </EmptyContent>
        </Empty>
      </ScreenScrollView>
    );
  }

  const data = exercise.data;
  const due = data.dueBy ? new Date(parseTimestamp(data.dueBy)) : null;
  const dueValue = due ? format.shortDate(due) : '–';
  const dueDetail = due ? format.time(due) : t('noDueDate');

  const sendReminder = () =>
    remind.mutate(undefined, {
      onSuccess: (result) => {
        successHaptic();
        setReminded(true);
        showToast({
          tone: 'success',
          title: result.sent > 0 ? t('remindersSentCount', { count: result.sent }) : t('remindersAlreadySent'),
          description: data.title
        });
      },
      onError: (error) => showToast({ tone: 'danger', title: t('remindersNotSent'), description: errorMessage(error) })
    });

  return (
    <ScreenScrollView onRefresh={() => exercise.refetch()}>
      <View style={styles.header}>
        <Text variant="heading" accessibilityRole="header">
          {data.title}
        </Text>
        <Text variant="caption" tone="muted">
          {data.courseTitle}
        </Text>
      </View>

      <StatGrid>
        <Stat iconShape="circle" label={t('statDue')} icon={ClockIcon} value={dueValue} detail={dueDetail} />
        <Stat
          iconShape="circle"
          label={t('statSubmitted')}
          icon={CheckIcon}
          tone="success"
          value={format.number(data.submittedCount)}
          detail={t('ofTotal', { total: format.number(data.studentCount) })}
        />
        <Stat
          iconShape="circle"
          label={t('statYetToSubmit')}
          icon={HourglassIcon}
          tone={data.pending.length > 0 ? 'warning' : 'neutral'}
          value={format.number(data.pending.length)}
        />
      </StatGrid>

      <ScreenSection>
        <ScreenSectionHeader title={t('yetToSubmit')} />
        {data.pending.length === 0 ? (
          <Text variant="caption" tone="muted">
            {t('everyoneSubmitted')}
          </Text>
        ) : (
          <ItemGroup>
            {data.pending.map((student) => {
              const name = student.fullname || student.email || t('learnerFallback');

              return (
                <Item
                  key={student.profileId}
                  onPress={() => openLearner(stack, data.courseId, student.profileId)}
                  accessibilityLabel={[name, t('exerciseNotSubmitted')].join(', ')}
                >
                  <ItemMedia>
                    <Avatar name={name} uri={student.avatarUrl} size={36} />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle numberOfLines={1}>{name}</ItemTitle>
                    <ItemDescription numberOfLines={1}>{t('exerciseNotSubmitted')}</ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <ItemChevron />
                  </ItemActions>
                </Item>
              );
            })}
          </ItemGroup>
        )}
      </ScreenSection>

      {data.pending.length > 0 ? (
        <Button size="lg" disabled={remind.isPending || reminded} onPress={sendReminder}>
          {remind.isPending ? <ButtonSpinner /> : <ButtonIcon icon={reminded ? CheckIcon : BellRingingIcon} />}
          <ButtonText>{reminded ? t('remindersSent') : t('remindLearners')}</ButtonText>
        </Button>
      ) : null}
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  header: { gap: SPACING.xxs }
});
