import { CaretRightIcon } from 'phosphor-react-native/src/icons/CaretRight';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { FlameIcon } from 'phosphor-react-native/src/icons/Flame';
import { StyleSheet, View } from 'react-native';

import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import { Card } from '@/feature/common/components/card';
import { Icon } from '@/feature/common/components/icon';
import { Text } from '@/feature/common/components/text';
import { SPACING } from '@/feature/common/constants/layout';
import { FONT_FAMILY } from '@/feature/common/constants/typography';
import { withAlpha } from '@/feature/common/helpers/color';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { goalsCatalog } from '@/feature/goals/translations/catalog';
import type { GoalsSummary, StreakDay } from '@/feature/goals/types/goals';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';

const BADGE = 52;
const DOT = 34;

function dayDate(day: StreakDay) {
  return new Date(`${day.date}T12:00:00`);
}

type StreakCardProps = { streak: GoalsSummary['streak']; onLearnNow?: () => void };

/** The current streak, a dot for each of the last seven days, the longest streak and a way back into learning. */
export function StreakCard({ streak, onLearnNow }: StreakCardProps) {
  const t = useTranslations(goalsCatalog);
  const { colors } = useTheme();
  const title = streak.current > 0 ? t('streakDays', { count: streak.current }) : t('noStreak');
  const status = streak.activeToday
    ? t('activeToday')
    : streak.current > 0
      ? t('notActiveToday')
      : t('noStreakDescription');

  return (
    <Card style={styles.card}>
      <View style={styles.summary} accessible accessibilityRole="summary" accessibilityLabel={`${title}. ${status}`}>
        <View style={[styles.badge, { backgroundColor: withAlpha(colors.primary, 0.12) }]}>
          <Icon icon={FlameIcon} size={24} tone="primary" />
        </View>
        <View style={styles.copy}>
          <Text style={[styles.title, { color: colors.ink }]}>{title}</Text>
          <Text variant="caption" tone="muted">
            {status}
          </Text>
        </View>
      </View>

      <WeekDots days={streak.days} />

      {streak.best > 0 ? (
        <Text variant="caption" tone="muted">
          {t('bestStreak', { count: streak.best })}
        </Text>
      ) : null}

      {onLearnNow && !streak.activeToday ? (
        <Button onPress={onLearnNow}>
          <ButtonText>{t('learnNow')}</ButtonText>
          <ButtonIcon icon={CaretRightIcon} />
        </Button>
      ) : null}
    </Card>
  );
}

function WeekDots({ days }: { days: StreakDay[] }) {
  const t = useTranslations(goalsCatalog);
  const format = useFormatters();
  const { colors } = useTheme();
  const narrow = new Intl.DateTimeFormat(format.locale, { weekday: 'narrow' });
  const long = new Intl.DateTimeFormat(format.locale, { weekday: 'long' });
  const todayIndex = days.length - 1;

  return (
    <View style={styles.dots} accessibilityRole="list">
      {days.map((day, index) => {
        const today = index === todayIndex;
        const name = long.format(dayDate(day));
        const ringColor = day.active || today ? colors.primary : colors.border;

        return (
          <View
            key={day.date}
            style={styles.day}
            accessible
            accessibilityLabel={day.active ? t('dayActive', { day: name }) : t('dayInactive', { day: name })}
          >
            <View
              style={[
                styles.dot,
                { borderColor: ringColor, backgroundColor: day.active ? colors.primary : 'transparent' }
              ]}
            >
              {day.active ? <Icon icon={CheckIcon} size={16} color={colors.onPrimary} weight="bold" /> : null}
            </View>
            <Text variant="micro" tone="muted">
              {today ? t('streakToday') : narrow.format(dayDate(day))}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: SPACING.md, gap: 14 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  badge: { width: BADGE, height: BADGE, borderRadius: BADGE / 2, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: SPACING.xxs },
  title: { fontFamily: FONT_FAMILY.semibold, fontSize: 28, lineHeight: 32, letterSpacing: -0.84 },
  dots: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: 5 },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  }
});
