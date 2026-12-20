import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { sparklinePath } from '@/feature/admin/helpers/sparkline';
import { adminCatalog } from '@/feature/admin/translations/catalog';
import { Card } from '@/feature/common/components/card';
import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import type { OrgHealth } from '@/feature/staff/types/staff';

const SPARKLINE_HEIGHT = 44;
const SPARKLINE_FILL_ID = 'learnerTrendFill';

function Metric({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();

  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={[styles.metric, { backgroundColor: colors.muted }]}
    >
      <Text variant="heading" numberOfLines={1} adjustsFontSizeToFit style={styles.metricValue}>
        {value}
      </Text>
      <Text variant="micro" tone="muted" numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

function LearnerTrend({ values, label }: { values: number[]; label: string }) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const line = width > 0 ? sparklinePath(values, width, SPARKLINE_HEIGHT) : '';
  const area = line ? `${line} L${width},${SPARKLINE_HEIGHT} L0,${SPARKLINE_HEIGHT} Z` : '';

  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={styles.trend}>
      {line ? (
        <Svg width={width} height={SPARKLINE_HEIGHT} accessibilityLabel={label} accessibilityRole="image">
          <Defs>
            <LinearGradient id={SPARKLINE_FILL_ID} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.primary} stopOpacity={0.35} />
              <Stop offset="1" stopColor={colors.primary} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d={area} fill={`url(#${SPARKLINE_FILL_ID})`} />
          <Path
            d={line}
            stroke={colors.primary}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      ) : null}
    </View>
  );
}

/** The organization's learner total with its 30-day trend, weekly activity, completion and certificates. */
export function LearnerSummaryCard({ health, orgName }: { health: OrgHealth; orgName: string }) {
  const t = useTranslations(adminCatalog);
  const format = useFormatters();
  const series = health.learnerSeries.map((point) => point.learners);

  return (
    <Card style={styles.card}>
      <View style={styles.label}>
        <Text variant="micro" tone="muted">
          {t('last30Days')}
        </Text>
        {health.newLearnersThisMonth > 0 ? (
          <Text variant="micro" tone="success">
            {t('newThisMonth', { count: health.newLearnersThisMonth })}
          </Text>
        ) : null}
      </View>
      <View accessible style={styles.headline}>
        <Text variant="display" numberOfLines={1} adjustsFontSizeToFit>
          {t('learnerTotal', { count: health.learners, formatted: format.number(health.learners) })}
        </Text>
        <Text variant="micro" tone="muted" numberOfLines={1}>
          {t('acrossOrg', { org: orgName })}
        </Text>
      </View>
      {series.length > 1 ? <LearnerTrend values={series} label={t('learnerTrendA11y')} /> : null}
      <View style={styles.metrics}>
        <Metric label={t('activeThisWeek')} value={format.number(health.activeLearnersThisWeek)} />
        <Metric label={t('completion')} value={format.percent(health.completionRate)} />
        <Metric label={t('certificates')} value={format.number(health.certificates)} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: SPACING.md, gap: SPACING.xs },
  label: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  headline: { gap: 2 },
  trend: { height: SPARKLINE_HEIGHT, marginTop: SPACING.xs },
  metrics: { flexDirection: 'row', gap: SPACING.xs, marginTop: SPACING.xs },
  metric: { flex: 1, gap: 2, padding: SPACING.xs, borderRadius: RADII.lg, borderCurve: 'continuous' },
  metricValue: { fontVariant: ['tabular-nums'] }
});
