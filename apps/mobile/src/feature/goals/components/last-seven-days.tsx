import { StyleSheet, View } from 'react-native';

import { Card } from '@/feature/common/components/card';
import { Text } from '@/feature/common/components/text';
import { SPACING } from '@/feature/common/constants/layout';
import { withAlpha } from '@/feature/common/helpers/color';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { goalsCatalog } from '@/feature/goals/translations/catalog';
import type { StreakDay } from '@/feature/goals/types/goals';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';

const CHART_HEIGHT = 84;
const MIN_BAR = CHART_HEIGHT * 0.04;
const MIN_SCALE = 3;

function dayDate(day: StreakDay) {
  return new Date(`${day.date}T12:00:00`);
}

/** Lessons completed on each of the last seven days as bars, today's in the primary colour. */
export function LastSevenDays({ days }: { days: StreakDay[] }) {
  const t = useTranslations(goalsCatalog);
  const format = useFormatters();
  const { colors, isDark } = useTheme();
  const narrow = new Intl.DateTimeFormat(format.locale, { weekday: 'narrow' });
  const long = new Intl.DateTimeFormat(format.locale, { weekday: 'long' });
  const scale = Math.max(MIN_SCALE, ...days.map((day) => day.lessons));
  const total = days.reduce((sum, day) => sum + day.lessons, 0);
  const tint = withAlpha(colors.primary, isDark ? 0.34 : 0.13);

  return (
    <Card style={styles.card}>
      <View style={styles.chart} accessibilityRole="list">
        {days.map((day, index) => {
          const isToday = index === days.length - 1;
          const height = Math.max(MIN_BAR, (day.lessons / scale) * CHART_HEIGHT);
          const name = long.format(dayDate(day));

          return (
            <View
              key={day.date}
              style={styles.column}
              accessible
              accessibilityLabel={t('dayLessons', { day: name, count: day.lessons })}
            >
              <View style={styles.slot}>
                <View style={[styles.bar, { height, backgroundColor: isToday ? colors.primary : tint }]} />
              </View>
              <Text variant="micro" tone="muted">
                {narrow.format(dayDate(day))}
              </Text>
            </View>
          );
        })}
      </View>
      <Text variant="caption" tone="muted">
        {t('lessonsTotal', { count: total })}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, padding: SPACING.md },
  chart: { flexDirection: 'row', gap: SPACING.xs, paddingHorizontal: 2 },
  column: { flex: 1, alignItems: 'center', gap: 6 },
  slot: { height: CHART_HEIGHT, alignSelf: 'stretch', justifyContent: 'flex-end' },
  bar: {
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3
  }
});
