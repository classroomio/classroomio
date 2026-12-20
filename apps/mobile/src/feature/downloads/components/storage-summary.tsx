import { StyleSheet, View } from 'react-native';

import { Card } from '@/feature/common/components/card';
import { Progress } from '@/feature/common/components/progress';
import { Text } from '@/feature/common/components/text';
import { SPACING } from '@/feature/common/constants/layout';
import { STORAGE_METER_FALLBACK_BYTES } from '@/feature/downloads/constants/downloads';
import { formatBytes } from '@/feature/downloads/helpers/format-bytes';
import { downloadsCatalog } from '@/feature/downloads/translations/catalog';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';

const MIN_VISIBLE_PERCENT = 1.5;

function usedPercent(usedBytes: number, freeBytes: number | null) {
  if (usedBytes <= 0) return 0;

  const capacity = freeBytes === null ? STORAGE_METER_FALLBACK_BYTES : usedBytes + freeBytes;

  return Math.max(MIN_VISIBLE_PERCENT, (usedBytes / capacity) * 100);
}

/** Space used by downloads, measured against the device's free space when the device reports it. */
export function StorageSummary({ usedBytes, freeBytes }: { usedBytes: number; freeBytes: number | null }) {
  const t = useTranslations(downloadsCatalog);
  const locale = useLocale();
  const size = formatBytes(usedBytes, locale);

  return (
    <Card style={styles.card}>
      <View style={styles.header} accessible accessibilityLabel={`${t('storageUsed')}, ${size}`}>
        <Text variant="caption" tone="body">
          {t('storageUsed')}
        </Text>
        <Text variant="captionStrong" style={styles.size}>
          {size}
        </Text>
      </View>
      <Progress value={usedPercent(usedBytes, freeBytes)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: SPACING.md, gap: SPACING.xs },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  size: { fontVariant: ['tabular-nums'] }
});
