import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { loginWeek } from '@/feature/admin/helpers/login-week';
import { adminCatalog } from '@/feature/admin/translations/catalog';
import type { LoginActivityDay } from '@/feature/admin/types/admin';
import { Card } from '@/feature/common/components/card';
import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';

const BAR_AREA_HEIGHT = 72;
const EMPTY_BAR_HEIGHT = 3;
const PAST_DAY_OPACITY = 0.25;

/** One bar per day for the last seven days of student logins, today on the right in full colour. */
export function WeeklyLogins({ rows }: { rows: LoginActivityDay[] }) {
  const t = useTranslations(adminCatalog);
  const format = useFormatters();
  const { colors } = useTheme();
  const narrowDay = useMemo(() => new Intl.DateTimeFormat(format.locale, { weekday: 'narrow' }), [format.locale]);
  const fullDay = useMemo(() => new Intl.DateTimeFormat(format.locale, { weekday: 'long' }), [format.locale]);
  const days = loginWeek(rows);
  const peak = Math.max(1, ...days.map((day) => day.count));

  return (
    <Card style={styles.card}>
      <View style={styles.bars}>
        {days.map((day) => {
          const height =
            day.count > 0 ? Math.max(EMPTY_BAR_HEIGHT, (day.count / peak) * BAR_AREA_HEIGHT) : EMPTY_BAR_HEIGHT;

          return (
            <View
              key={day.date.toDateString()}
              accessible
              accessibilityLabel={t('loginDayA11y', { day: fullDay.format(day.date), count: format.number(day.count) })}
              style={styles.column}
            >
              <View style={styles.barArea}>
                <View
                  style={[
                    styles.bar,
                    { height, backgroundColor: colors.primary, opacity: day.isToday ? 1 : PAST_DAY_OPACITY }
                  ]}
                />
              </View>
              <Text variant="micro" tone={day.isToday ? 'ink' : 'muted'} numberOfLines={1}>
                {narrowDay.format(day.date)}
              </Text>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: SPACING.md, paddingTop: SPACING.md, paddingBottom: SPACING.sm },
  bars: { flexDirection: 'row', gap: SPACING.xs },
  column: { flex: 1, alignItems: 'center', gap: SPACING.xs },
  barArea: { height: BAR_AREA_HEIGHT, width: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: RADII.sm }
});
