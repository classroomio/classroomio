import { CalendarBlankIcon } from 'phosphor-react-native/src/icons/CalendarBlank';
import { UserIcon } from 'phosphor-react-native/src/icons/User';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/feature/common/components/card';
import { Icon } from '@/feature/common/components/icon';
import { Text } from '@/feature/common/components/text';
import { HIT_SLOP, RADII, SPACING } from '@/feature/common/constants/layout';
import { withAlpha } from '@/feature/common/helpers/color';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { CourseBanner } from '@/feature/course/components/course-banner';

type SessionArtworkCardProps = {
  imageUri?: string | null;
  recyclingKey?: string;
  when: string;
  /** Short state such as "Live today", set over the top-right corner of the artwork. */
  status?: string | null;
  title: string;
  detail: string;
  onPressWhen?: () => void;
  whenHint?: string;
  children?: ReactNode;
};

/** A live session: the course artwork with its date and state, then the title and host line, then optional actions. */
export function SessionArtworkCard({
  imageUri,
  recyclingKey,
  when,
  status,
  title,
  detail,
  onPressWhen,
  whenHint,
  children
}: SessionArtworkCardProps) {
  const { colors } = useTheme();
  const scrim = { backgroundColor: withAlpha(colors.artworkScrim, 0.6) };

  return (
    <Card style={styles.card}>
      <View style={styles.cover}>
        <CourseBanner uri={imageUri} recyclingKey={recyclingKey} style={StyleSheet.absoluteFill} />
        <Pressable
          accessibilityRole={onPressWhen ? 'button' : undefined}
          accessibilityHint={whenHint}
          disabled={!onPressWhen}
          hitSlop={HIT_SLOP}
          onPress={onPressWhen}
          style={[styles.tag, styles.when, scrim]}
        >
          <Icon icon={CalendarBlankIcon} size={14} color={colors.onSolid} />
          <Text variant="micro" numberOfLines={1} style={{ color: colors.onSolid }}>
            {when}
          </Text>
        </Pressable>
        {status ? (
          <View style={[styles.tag, styles.status, scrim]}>
            <Text variant="micro" style={{ color: colors.onSolid }}>
              {status}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {title}
        </Text>
        <View style={styles.detail}>
          <Icon icon={UserIcon} size={14} tone="muted" />
          <Text variant="caption" tone="muted" numberOfLines={1} style={styles.fill}>
            {detail}
          </Text>
        </View>
      </View>
      {children ? <View style={styles.footer}>{children}</View> : <View style={styles.end} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { padding: 0, gap: 0 },
  cover: { width: '100%', aspectRatio: 16 / 9 },
  tag: {
    position: 'absolute',
    top: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xxs,
    paddingHorizontal: SPACING.xs,
    paddingVertical: SPACING.xxs,
    borderRadius: RADII.sm
  },
  when: { left: SPACING.sm, maxWidth: '70%' },
  status: { right: SPACING.sm },
  body: { gap: SPACING.xxs, paddingHorizontal: SPACING.md, paddingTop: SPACING.md },
  detail: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  footer: { gap: SPACING.xs, padding: SPACING.md },
  end: { height: SPACING.md }
});
