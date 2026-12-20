import { StyleSheet, View } from 'react-native';

import { adminCatalog } from '@/feature/admin/translations/catalog';
import { Card } from '@/feature/common/components/card';
import { ProgressRing } from '@/feature/common/components/progress';
import { Text } from '@/feature/common/components/text';
import { SPACING } from '@/feature/common/constants/layout';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';

const RING_SIZE = 48;

/** How many of the plan's learner seats are taken and how many are left. */
export function PlanUsageCard({ used, limit }: { used: number; limit: number }) {
  const t = useTranslations(adminCatalog);
  const format = useFormatters();
  const percent = limit > 0 ? Math.min(100, (used / limit) * 100) : 100;
  const left = Math.max(0, limit - used);

  return (
    <Card style={styles.card}>
      <View style={styles.ring}>
        <ProgressRing value={percent} size={RING_SIZE} strokeWidth={4} />
        <View style={styles.ringLabel}>
          <Text variant="micro" numberOfLines={1} adjustsFontSizeToFit>
            {format.percent(percent)}
          </Text>
        </View>
      </View>
      <View style={styles.text}>
        <Text variant="bodyStrong">{t('learnerSeats')}</Text>
        <Text variant="caption" tone="muted">
          {t('seatsUsed', { used: format.number(used), limit: format.number(limit) })}
        </Text>
        <Text variant="caption" tone="muted">
          {t('seatsLeftCount', { count: left, formatted: format.number(left) })}
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.md },
  ring: { width: RING_SIZE, height: RING_SIZE },
  ringLabel: {
    position: 'absolute',
    inset: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xxs
  },
  text: { flex: 1, gap: 2 }
});
