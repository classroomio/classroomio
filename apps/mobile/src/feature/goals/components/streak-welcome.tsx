import { CaretRightIcon } from 'phosphor-react-native/src/icons/CaretRight';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { XIcon } from 'phosphor-react-native/src/icons/X';
import { router } from 'expo-router';
import Storage from 'expo-sqlite/kv-store';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, Keyframe, ReduceMotion } from 'react-native-reanimated';

import { useAccountQuery } from '@/feature/account/api/account';
import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import { Icon } from '@/feature/common/components/icon';
import { ProgressRing } from '@/feature/common/components/progress';
import { Text } from '@/feature/common/components/text';
import { GUTTER, HIT_SLOP, RADII, SPACING } from '@/feature/common/constants/layout';
import { DURATION, EASE_OUT } from '@/feature/common/constants/motion';
import { FONT_FAMILY } from '@/feature/common/constants/typography';
import { successHaptic } from '@/feature/common/helpers/haptics';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { useWindowInsets } from '@/feature/common/helpers/use-window-insets';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { firstNameOf } from '@/feature/course/helpers/home-status';
import { StreakFlame } from '@/feature/goals/components/streak-flame';
import { FLAME } from '@/feature/goals/constants/flame';
import { showGoalsBadge } from '@/feature/goals/helpers/goals-badge-store';
import { useCountUp } from '@/feature/goals/helpers/use-count-up';
import { goalsCatalog } from '@/feature/goals/translations/catalog';
import type { GoalsSummary, StreakDay } from '@/feature/goals/types/goals';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { showToast } from '@/feature/toast/helpers/toast-store';

const SHOWN_KEY = 'streak-welcome:last-shown';

const FLAME_SIZE = 64;
const COUNT_UP_MS = 700;
const DOT = 28;
const RING = 52;

const CARD_IN = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.96 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: EASE_OUT }
})
  .duration(DURATION.base)
  .reduceMotion(ReduceMotion.System);

const FLAME_IN = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.9 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: EASE_OUT }
})
  .duration(360)
  .reduceMotion(ReduceMotion.System);

function dayDate(day: StreakDay) {
  return new Date(`${day.date}T12:00:00`);
}

type StreakWelcomeProps = {
  userId: string | null;
  goals: GoalsSummary | undefined;
  /** Opens the lesson to resume, or null when there is none. */
  onResume: (() => void) | null;
};

/** Streak greeting card over Home on the first open of the learner's day, with the week and the weekly goal. */
export function StreakWelcome({ userId, goals, onResume }: StreakWelcomeProps) {
  const t = useTranslations(goalsCatalog);
  const common = useTranslations(commonCatalog);
  const locale = useLocale();
  const format = useFormatters();
  const { colors, elevation } = useTheme();
  const insets = useWindowInsets();
  const account = useAccountQuery();
  const name = firstNameOf(account.data?.profile.fullname);
  const [visible, setVisible] = useState(false);
  const today = goals?.today ?? null;
  const current = goals?.streak.current ?? 0;
  const counted = useCountUp(visible ? current : 0, COUNT_UP_MS);

  useEffect(() => {
    if (!userId || !today || current <= 0) return;

    const key = `${SHOWN_KEY}:${userId}`;
    if (Storage.getItemSync(key) === today) return;

    Storage.setItemSync(key, today);
    setVisible(true);
    successHaptic();
  }, [userId, today, current]);

  if (!visible || !goals) return null;

  const close = (next?: () => void) => {
    setVisible(false);
    showGoalsBadge(format.number(current));
    showToast({ tone: 'info', title: t('welcomeMovedTitle'), description: t('welcomeMovedDescription') });
    next?.();
  };

  const narrow = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });
  const long = new Intl.DateTimeFormat(locale, { weekday: 'long' });
  const weekly = goals.weeklyGoal;
  const weeklyReached = weekly.target > 0 && weekly.completed >= weekly.target;
  const weeklyPercent = weekly.target > 0 ? Math.min(100, (weekly.completed / weekly.target) * 100) : 0;

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => close()}>
      <Animated.View
        entering={FadeIn.duration(DURATION.base).easing(EASE_OUT)}
        exiting={FadeOut.duration(DURATION.fast)}
        style={[
          styles.backdrop,
          { backgroundColor: colors.scrim, paddingTop: insets.top, paddingBottom: insets.bottom }
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={common('close')}
          style={StyleSheet.absoluteFill}
          onPress={() => close()}
        />
        <Animated.View
          entering={CARD_IN}
          style={[styles.card, elevation.floating, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={common('close')}
            hitSlop={HIT_SLOP}
            onPress={() => close()}
            style={({ pressed }) => [styles.close, { backgroundColor: pressed ? colors.mutedStrong : colors.muted }]}
          >
            <Icon icon={XIcon} size={16} tone="muted" weight="bold" />
          </Pressable>

          <Animated.View entering={FLAME_IN}>
            <StreakFlame state={goals.streak.activeToday ? 'lit' : 'waiting'} size={FLAME_SIZE} />
          </Animated.View>
          <View style={styles.countBlock} accessible accessibilityLabel={t('welcomeTitle', { count: current })}>
            <Text style={[styles.count, { color: colors.ink }]}>{format.number(counted)}</Text>
            <Text variant="subheading" style={{ color: FLAME.body }}>
              {t('streakUnit', { count: current })}
            </Text>
          </View>
          <Text variant="caption" tone="muted" style={styles.text}>
            {name ? `${t('welcomeBack', { name })} ` : ''}
            {goals.streak.activeToday ? t('welcomeDescriptionActive') : t('welcomeDescription')}
          </Text>

          <View style={styles.week} accessibilityRole="list">
            {goals.streak.days.map((day, index) => {
              const isToday = index === goals.streak.days.length - 1;
              const dayName = long.format(dayDate(day));

              return (
                <View
                  key={day.date}
                  style={styles.day}
                  accessible
                  accessibilityLabel={
                    day.active ? t('dayActive', { day: dayName }) : t('dayInactive', { day: dayName })
                  }
                >
                  <View
                    style={[
                      styles.dot,
                      day.active
                        ? { backgroundColor: FLAME.body }
                        : {
                            borderColor: isToday ? colors.primary : colors.borderStrong,
                            borderWidth: isToday ? 2 : 1.5
                          }
                    ]}
                  >
                    {day.active ? <Icon icon={CheckIcon} size={14} color={colors.onSolid} weight="bold" /> : null}
                  </View>
                  <Text variant="micro" tone={isToday ? 'ink' : 'subtle'} numberOfLines={1}>
                    {isToday ? t('streakToday') : narrow.format(dayDate(day))}
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={[styles.weekly, { borderColor: colors.border }]}>
            <View
              style={styles.ring}
              accessible
              accessibilityLabel={t('weeklyProgress', { completed: weekly.completed, target: weekly.target })}
            >
              <ProgressRing value={weeklyPercent} size={RING} strokeWidth={5} />
              <Text variant="micro" style={[StyleSheet.absoluteFill, styles.ringLabel]}>
                {format.percent(Math.round(weeklyPercent))}
              </Text>
            </View>
            <View style={styles.weeklyCopy}>
              <Text variant="subheading">{t('weeklyTitle')}</Text>
              <Text variant="caption" tone={weeklyReached ? 'success' : 'muted'}>
                {weeklyReached
                  ? t('weeklyReached')
                  : t('weeklyProgress', { completed: weekly.completed, target: weekly.target })}
              </Text>
            </View>
          </View>

          {onResume ? (
            <Button onPress={() => close(onResume)} style={styles.action}>
              <ButtonText>{t('welcomeResume')}</ButtonText>
              <ButtonIcon icon={CaretRightIcon} />
            </Button>
          ) : (
            <Button onPress={() => close(() => router.navigate('/explore'))} style={styles.action}>
              <ButtonText>{t('welcomeExplore')}</ButtonText>
              <ButtonIcon icon={CaretRightIcon} />
            </Button>
          )}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: GUTTER },
  card: {
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.lg,
    paddingTop: SPACING.xl,
    borderRadius: RADII.xl,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth
  },
  close: {
    position: 'absolute',
    top: SPACING.md,
    right: SPACING.md,
    width: 32,
    height: 32,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1
  },
  countBlock: { alignItems: 'center' },
  count: {
    fontFamily: FONT_FAMILY.extrabold,
    fontSize: 56,
    lineHeight: 60,
    letterSpacing: -1.5,
    fontVariant: ['tabular-nums']
  },
  text: { textAlign: 'center', paddingHorizontal: SPACING.sm },
  week: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', marginTop: SPACING.sm },
  day: { alignItems: 'center', gap: SPACING.xxs, minWidth: DOT },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, alignItems: 'center', justifyContent: 'center' },
  weekly: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: SPACING.md,
    padding: SPACING.md,
    marginTop: SPACING.sm,
    borderRadius: RADII.lg,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth * 2
  },
  ring: { width: RING, height: RING },
  ringLabel: { textAlign: 'center', textAlignVertical: 'center', lineHeight: RING, fontVariant: ['tabular-nums'] },
  weeklyCopy: { flex: 1, gap: 2 },
  action: { alignSelf: 'stretch', marginTop: SPACING.sm }
});
