import { HandWavingIcon } from 'phosphor-react-native/src/icons/HandWaving';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/feature/common/components/avatar';
import {
  Item,
  ItemActions,
  ItemChevron,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle
} from '@/feature/common/components/item';
import { Progress } from '@/feature/common/components/progress';
import { SwipeActionRow } from '@/feature/common/components/swipe-action-row';
import { Text } from '@/feature/common/components/text';
import { SPACING } from '@/feature/common/constants/layout';
import { parseTimestamp, timeAgo } from '@/feature/common/helpers/time-ago';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import type { Translator } from '@/feature/i18n/helpers/translate';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { daysSince } from '@/feature/teach/helpers/relative-time';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { en } from '@/feature/staff/translations/en';
import type { TeachingLearner } from '@/feature/staff/types/staff';

/** Why a learner needs a nudge, or null when they don't. */
export function nudgeReasonOf(learner: TeachingLearner, t: Translator<typeof en>) {
  if (!learner.needsNudge) return null;
  if (learner.nudgeReason === 'failed_quiz' && learner.failedExercise) {
    return t('reasonFailedQuiz', { exercise: learner.failedExercise.title });
  }

  const idleDays = daysSince(learner.lastActivityAt);

  return idleDays !== null ? t('reasonInactive', { count: idleDays }) : t('reasonInactiveNever');
}

export function learnerNameOf(learner: TeachingLearner, fallback: string) {
  return learner.fullname || learner.email || fallback;
}

type LearnerRowProps = {
  learner: TeachingLearner;
  onPress: (learner: TeachingLearner) => void;
  onNudge: (learner: TeachingLearner) => void;
};

/**
 * A student enrollment in a taught course with progress, last activity and why they stalled. Swiping right sends a
 * nudge, which is also offered as an accessibility action.
 */
export function LearnerRow({ learner, onPress, onNudge }: LearnerRowProps) {
  const t = useTranslations(staffCatalog);
  const format = useFormatters();
  const locale = useLocale();
  const name = learnerNameOf(learner, t('learnerFallback'));
  const progress = learner.completed
    ? t('learnerCompleted')
    : t('progressComplete', { percent: format.percent(learner.progressPercent) });
  const active = learner.lastActivityAt
    ? t('lastActive', { time: timeAgo(learner.lastActivityAt, Date.now(), locale) })
    : t('neverActive');
  const reason = nudgeReasonOf(learner, t);
  const nudgeLocked = learner.nextNudgeAt !== null && parseTimestamp(learner.nextNudgeAt) > Date.now();
  const canNudge = !learner.completed && !nudgeLocked;
  const nudgeLabel = t('nudgeA11y', { name, course: learner.course.title });

  const status = reason ?? active;
  const percent = format.percent(learner.completed ? 100 : learner.progressPercent);

  return (
    <SwipeActionRow
      resetKey={`${learner.profileId}-${learner.course.id}`}
      enabled={canNudge}
      leading={{ label: t('nudge'), icon: HandWavingIcon, tone: 'primary', onCommit: () => onNudge(learner) }}
    >
      <Item
        onPress={() => onPress(learner)}
        accessibilityLabel={[
          name,
          learner.course.title,
          progress,
          active,
          reason,
          nudgeLocked ? t('nudgedToday') : null
        ]
          .filter(Boolean)
          .join(', ')}
        accessibilityActions={canNudge ? [{ name: 'nudge', label: nudgeLabel }] : undefined}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'nudge') onNudge(learner);
        }}
      >
        <ItemMedia>
          <Avatar name={name} uri={learner.avatarUrl} size={36} />
        </ItemMedia>
        <ItemContent>
          <ItemTitle numberOfLines={1}>{name}</ItemTitle>
          <ItemDescription numberOfLines={1}>{`${learner.course.title} · ${status}`}</ItemDescription>
          <View style={styles.progress}>
            <Progress value={learner.completed ? 100 : learner.progressPercent} />
          </View>
        </ItemContent>
        <ItemActions>
          {nudgeLocked ? (
            <Text variant="caption" tone="success" numberOfLines={1}>
              {t('nudgedToday')}
            </Text>
          ) : (
            <Text variant="caption" tone="muted" style={styles.percent}>
              {percent}
            </Text>
          )}
          <ItemChevron />
        </ItemActions>
      </Item>
    </SwipeActionRow>
  );
}

const styles = StyleSheet.create({
  progress: { marginTop: SPACING.xxs },
  percent: { fontVariant: ['tabular-nums'] }
});
