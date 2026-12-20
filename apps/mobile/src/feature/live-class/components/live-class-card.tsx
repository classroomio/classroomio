import { CalendarBlankIcon } from 'phosphor-react-native/src/icons/CalendarBlank';
import { CalendarPlusIcon } from 'phosphor-react-native/src/icons/CalendarPlus';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { VideoCameraIcon } from 'phosphor-react-native/src/icons/VideoCamera';
import { useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { SheetRef } from '@/feature/common/components/bottom-sheet';
import { Button, ButtonIcon, ButtonSpinner, ButtonText } from '@/feature/common/components/button';
import { Card } from '@/feature/common/components/card';
import { Icon } from '@/feature/common/components/icon';
import { Text } from '@/feature/common/components/text';
import { HIT_SLOP, RADII, SPACING } from '@/feature/common/constants/layout';
import { withAlpha } from '@/feature/common/helpers/color';
import { parseTimestamp } from '@/feature/common/helpers/time-ago';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { CourseBanner } from '@/feature/course/components/course-banner';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { LiveClassRegisteredSheet } from '@/feature/live-class/components/live-class-registered-sheet';
import { liveClassDetail, liveClassWhen } from '@/feature/live-class/helpers/live-class-copy';
import { useLiveClassActions } from '@/feature/live-class/helpers/use-live-class-actions';
import { liveClassCatalog } from '@/feature/live-class/translations/catalog';
import type { LiveClass } from '@/feature/live-class/types/live-class';

type LiveClassCardProps = {
  liveClass: LiveClass;
  /** Opens the full schedule from the date and the calendar button; without it the button adds the class to the calendar. */
  onOpenSchedule?: () => void;
};

/** A live class: its course artwork with the date, then title, host and length, then Register, Join now or Registered. */
export function LiveClassCard({ liveClass, onOpenSchedule }: LiveClassCardProps) {
  const t = useTranslations(liveClassCatalog);
  const format = useFormatters();
  const { colors } = useTheme();
  const actions = useLiveClassActions(liveClass);
  const registeredSheet = useRef<SheetRef>(null);
  const startsAt = new Date(parseTimestamp(liveClass.startsAt));
  const when = liveClassWhen(startsAt, t, format);
  const today = new Date().toDateString() === startsAt.toDateString();
  const status = liveClass.isLive ? t('liveNow') : today ? t('liveToday') : null;

  const main = actions.join ? (
    <Button size="sm" style={styles.main} onPress={actions.join}>
      <ButtonIcon icon={VideoCameraIcon} />
      <ButtonText>{t('joinNow')}</ButtonText>
    </Button>
  ) : liveClass.isRegistered ? (
    <Button
      size="sm"
      variant="outline"
      style={styles.main}
      disabled={actions.pending}
      accessibilityHint={t('registeredHint')}
      onPress={() => registeredSheet.current?.present()}
    >
      {actions.pending ? <ButtonSpinner /> : <ButtonIcon icon={CheckIcon} />}
      <ButtonText>{t('registered')}</ButtonText>
    </Button>
  ) : liveClass.canRegister ? (
    <Button size="sm" style={styles.main} disabled={actions.pending} onPress={actions.register}>
      {actions.pending ? <ButtonSpinner /> : <ButtonText>{t('register')}</ButtonText>}
    </Button>
  ) : liveClass.requiresPayment ? (
    <Text variant="caption" tone="muted" style={styles.main}>
      {t('paidCourse')}
    </Text>
  ) : (
    <View style={styles.main} />
  );

  return (
    <Card style={styles.card}>
      <View style={styles.cover}>
        <CourseBanner uri={liveClass.course.image} recyclingKey={liveClass.lessonId} style={StyleSheet.absoluteFill} />
        <Pressable
          accessibilityRole={onOpenSchedule ? 'button' : undefined}
          accessibilityHint={onOpenSchedule ? t('openSchedule') : undefined}
          disabled={!onOpenSchedule}
          hitSlop={HIT_SLOP}
          onPress={onOpenSchedule}
          style={[styles.when, { backgroundColor: withAlpha(colors.artworkScrim, 0.6) }]}
        >
          <Icon icon={CalendarBlankIcon} size={14} color={colors.onSolid} />
          <Text variant="captionStrong" style={{ color: colors.onSolid }} numberOfLines={1}>
            {when}
          </Text>
        </Pressable>
        {status ? (
          <View style={[styles.status, { backgroundColor: withAlpha(colors.artworkScrim, 0.6) }]}>
            <Text variant="captionStrong" style={{ color: colors.onSolid }}>
              {status}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {liveClass.title}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {liveClassDetail(liveClass, t)}
        </Text>
      </View>
      <View style={styles.footer}>
        {main}
        {liveClass.isLive && !onOpenSchedule ? null : (
          <Button
            size="icon"
            variant="secondary"
            accessibilityLabel={onOpenSchedule ? t('openSchedule') : t('addToCalendar')}
            onPress={onOpenSchedule ?? actions.addToCalendar}
          >
            <ButtonIcon icon={onOpenSchedule ? CalendarBlankIcon : CalendarPlusIcon} />
          </Button>
        )}
      </View>
      <LiveClassRegisteredSheet
        ref={registeredSheet}
        title={liveClass.title}
        onAddToCalendar={actions.addToCalendar}
        onCancelRegistration={actions.unregister}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, gap: 0, overflow: 'hidden' },
  cover: { width: '100%', aspectRatio: 16 / 8 },
  when: {
    position: 'absolute',
    top: SPACING.sm,
    left: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xxs,
    paddingHorizontal: SPACING.xs,
    paddingVertical: SPACING.xxs,
    borderRadius: RADII.sm
  },
  status: {
    position: 'absolute',
    bottom: SPACING.sm,
    left: SPACING.sm,
    paddingHorizontal: SPACING.xs,
    paddingVertical: 2,
    borderRadius: RADII.xs
  },
  body: { gap: 2, paddingHorizontal: SPACING.md, paddingTop: SPACING.md },
  footer: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, padding: SPACING.md },
  main: { flex: 1 }
});
