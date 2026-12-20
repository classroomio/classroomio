import { BookOpenIcon } from 'phosphor-react-native/src/icons/BookOpen';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/feature/common/components/card';
import { IconTile } from '@/feature/common/components/icon-tile';
import { ProgressRing } from '@/feature/common/components/progress';
import { Text } from '@/feature/common/components/text';
import { SPACING } from '@/feature/common/constants/layout';
import { courseCatalog } from '@/feature/course/translations/catalog';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';

const RING = 40;

type LearningStatTilesProps = { overallPercent: number; enrolled: number; completed: number };

type StatTileProps = { media: ReactNode; value?: string; label: string; spokenValue?: string };

function StatTile({ media, value, label, spokenValue }: StatTileProps) {
  return (
    <Card style={styles.tile} accessible accessibilityLabel={`${label}, ${spokenValue ?? value}`}>
      {media}
      <View style={styles.copy}>
        {value ? <Text variant="heading">{value}</Text> : null}
        <Text variant="caption" tone="muted" numberOfLines={2}>
          {label}
        </Text>
      </View>
    </Card>
  );
}

/** Overall progress across enrolled courses as a ring, then the enrolled and completed course counts. */
export function LearningStatTiles({ overallPercent, enrolled, completed }: LearningStatTilesProps) {
  const t = useTranslations(courseCatalog);
  const format = useFormatters();
  const percent = format.percent(overallPercent);

  return (
    <View style={styles.row}>
      <StatTile
        media={
          <View style={styles.ring}>
            <ProgressRing value={overallPercent} size={RING} strokeWidth={4} />
            <Text variant="micro" style={styles.ringLabel}>
              {percent}
            </Text>
          </View>
        }
        label={t('statLearningProgress')}
        spokenValue={percent}
      />
      <StatTile
        media={<IconTile icon={BookOpenIcon} size={RING} shape="circle" />}
        value={format.number(enrolled)}
        label={t('statEnrolled')}
      />
      <StatTile
        media={<IconTile icon={CheckIcon} tone="success" size={RING} shape="circle" />}
        value={format.number(completed)}
        label={t('completed')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: SPACING.sm },
  tile: { flex: 1, padding: SPACING.md, gap: SPACING.sm, alignItems: 'flex-start' },
  copy: { gap: 2 },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  ringLabel: { position: 'absolute' }
});
