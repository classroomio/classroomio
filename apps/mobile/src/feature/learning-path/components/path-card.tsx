import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { PressableScale } from '@/feature/common/components/pressable-scale';
import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { tapHaptic } from '@/feature/common/helpers/haptics';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { CourseBanner } from '@/feature/course/components/course-banner';
import { ArtworkDuration } from '@/feature/course/components/artwork-duration';
import { COURSE_CARD_WIDTH } from '@/feature/course/components/course-card';
import { durationLabel } from '@/feature/course/helpers/course-facts';
import { courseCatalog } from '@/feature/course/translations/catalog';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { enrolledPathMeta } from '@/feature/learning-path/helpers/path-copy';
import { learningPathCatalog } from '@/feature/learning-path/translations/catalog';
import type { EnrolledPath } from '@/feature/learning-path/types/learning-path';

export function openPath(pathId: string, from: 'learning' | 'explore' = 'learning') {
  tapHaptic();
  router.push({
    pathname: from === 'explore' ? '/explore/path/[pathId]' : '/learning/path/[pathId]',
    params: { pathId }
  });
}

type PathCardProps = {
  id: string;
  name: string;
  coverImage: string | null;
  meta: string;
  durationMinutes?: number | null;
  from?: 'learning' | 'explore';
  /** Defaults to the shelf width; pass the column width for full-width lists. */
  width?: number;
};

/** A learning path on a shelf or in a list: its cover labelled with the kind and length, then name and status. */
export function PathCard({
  id,
  name,
  coverImage,
  meta,
  durationMinutes,
  from = 'learning',
  width = COURSE_CARD_WIDTH
}: PathCardProps) {
  const t = useTranslations(learningPathCatalog);
  const tc = useTranslations(courseCatalog);
  const locale = useLocale();
  const { colors } = useTheme();
  const duration = durationLabel(durationMinutes, tc, locale);

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={[name, t('pathLabel'), meta, duration].filter(Boolean).join(', ')}
      scaleTo={0.96}
      onPress={() => openPath(id, from)}
    >
      <View style={[styles.card, { width }]}>
        <View style={[styles.artwork, { backgroundColor: colors.muted, borderColor: colors.border }]}>
          <CourseBanner uri={coverImage} recyclingKey={id} style={StyleSheet.absoluteFill} />
          <ArtworkDuration label={t('pathLabel')} corner="left" />
          {duration ? <ArtworkDuration label={duration} /> : null}
        </View>
        <View style={styles.copy}>
          <Text variant="subheading" numberOfLines={2}>
            {name}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {meta}
          </Text>
        </View>
      </View>
    </PressableScale>
  );
}

/** The card for a path the learner has joined, with its progress. */
export function EnrolledPathCard({ path, width }: { path: EnrolledPath; width?: number }) {
  const t = useTranslations(learningPathCatalog);
  const format = useFormatters();

  return (
    <PathCard
      id={path.id}
      name={path.name}
      coverImage={path.coverImage}
      meta={enrolledPathMeta(path, t, format.percent)}
      durationMinutes={path.durationMinutes}
      width={width}
    />
  );
}

const styles = StyleSheet.create({
  card: { gap: SPACING.sm },
  artwork: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: RADII.xl,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden'
  },
  copy: { gap: SPACING.xxs / 2 }
});
