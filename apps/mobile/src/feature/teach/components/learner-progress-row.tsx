import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/feature/common/components/avatar';
import { Item, ItemActions, ItemContent, ItemMedia, ItemTitle } from '@/feature/common/components/item';
import { Progress } from '@/feature/common/components/progress';
import { Text } from '@/feature/common/components/text';
import { SPACING } from '@/feature/common/constants/layout';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { AGO_KEYS, elapsedCopy } from '@/feature/teach/helpers/relative-time';
import { teachCatalog } from '@/feature/teach/translations/catalog';
import type { CourseAnalyticsLearner } from '@/feature/teach/types/teach';

type LearnerProgressRowProps = {
  learner: CourseAnalyticsLearner;
  onPress?: (learner: CourseAnalyticsLearner) => void;
};

export function LearnerProgressRow({ learner, onPress }: LearnerProgressRowProps) {
  const t = useTranslations(teachCatalog);
  const format = useFormatters();
  const name = learner.profile.fullname || learner.profile.email || t('learnerFallback');
  const progress = Math.round(learner.progressPercentage);
  const percent = format.percent(progress);
  const lessons = t('lessonsProgress', { completed: learner.lessonsCompleted, count: learner.totalLessons });
  const ago = elapsedCopy(t, AGO_KEYS, learner.lastSeen);
  const seen = ago ? t('seenAgo', { ago }) : t('notSeenYet');

  return (
    <Item
      onPress={onPress ? () => onPress(learner) : undefined}
      accessibilityLabel={t('learnerProgressA11y', { name, percent, lessons, seen })}
    >
      <ItemMedia>
        <Avatar name={name} uri={learner.profile.avatar_url || null} size={36} />
      </ItemMedia>
      <ItemContent>
        <ItemTitle numberOfLines={1}>{name}</ItemTitle>
        <View style={styles.progress}>
          <Progress value={progress} />
        </View>
      </ItemContent>
      <ItemActions>
        <Text variant="caption" tone="muted" style={styles.percent}>
          {percent}
        </Text>
      </ItemActions>
    </Item>
  );
}

const styles = StyleSheet.create({
  progress: { marginTop: SPACING.xxs },
  percent: { fontVariant: ['tabular-nums'] }
});
