import { StyleSheet } from 'react-native';

import { certificateCatalog } from '@/feature/certificate/translations/catalog';
import type { PendingCertificate } from '@/feature/certificate/types/certificate';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle
} from '@/feature/common/components/item';
import { ProgressRing } from '@/feature/common/components/progress';
import { CourseThumbnail } from '@/feature/course/components/course-thumbnail';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';

type PendingCertificateRowProps = {
  pending: PendingCertificate;
  /** Lessons left before the course completes, when known. */
  lessonsLeft: number | null;
  onPress: (pending: PendingCertificate) => void;
};

/** A course whose certificate is earned on completion. */
export function PendingCertificateRow({ pending, lessonsLeft, onPress }: PendingCertificateRowProps) {
  const t = useTranslations(certificateCatalog);
  const formatters = useFormatters();
  const progress = t('progressComplete', { percent: formatters.percent(pending.progressPercent) });
  const left = lessonsLeft && lessonsLeft > 0 ? t('lessonsToGo', { count: lessonsLeft }) : null;
  const detail = [progress, left].filter(Boolean).join(' · ');

  return (
    <Item onPress={() => onPress(pending)} accessibilityLabel={`${pending.courseTitle}, ${detail}`}>
      <ItemMedia>
        <CourseThumbnail uri={pending.courseImage} size={52} recyclingKey={pending.courseId} />
      </ItemMedia>
      <ItemContent>
        <ItemTitle>{pending.courseTitle}</ItemTitle>
        <ItemDescription style={styles.detail}>{detail}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <ProgressRing value={pending.progressPercent} size={36} strokeWidth={3.5} />
      </ItemActions>
    </Item>
  );
}

const styles = StyleSheet.create({
  detail: { fontVariant: ['tabular-nums'] }
});
