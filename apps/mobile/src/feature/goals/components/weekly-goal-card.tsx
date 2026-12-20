import { MAX_WEEKLY_LESSON_TARGET, MIN_WEEKLY_LESSON_TARGET } from '@cio/utils/constants/learner-goals';
import { MinusIcon } from 'phosphor-react-native/src/icons/Minus';
import { PlusIcon } from 'phosphor-react-native/src/icons/Plus';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { ReduceMotion, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { Button, ButtonIcon } from '@/feature/common/components/button';
import { Card } from '@/feature/common/components/card';
import { Progress } from '@/feature/common/components/progress';
import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { EASE_OUT } from '@/feature/common/constants/motion';
import { FONT_FAMILY } from '@/feature/common/constants/typography';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { selectionHaptic } from '@/feature/common/helpers/haptics';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { useUpdateWeeklyTargetMutation } from '@/feature/goals/api/goals';
import { goalsCatalog } from '@/feature/goals/translations/catalog';
import type { GoalsSummary } from '@/feature/goals/types/goals';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { showToast } from '@/feature/toast/helpers/toast-store';

const SAVE_DELAY_MS = 600;

const RING = 68;
const STROKE = 6;
const RADIUS = (RING - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const FILL_MS = 700;

const STEP_BUTTON = 40;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** Lessons completed this week against the learner's target, which they can raise or lower. */
export function WeeklyGoalCard({ goal }: { goal: GoalsSummary['weeklyGoal'] }) {
  const t = useTranslations(goalsCatalog);
  const format = useFormatters();
  const { colors } = useTheme();
  const update = useUpdateWeeklyTargetMutation();
  const [draft, setDraft] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const target = draft ?? goal.target;
  const reached = goal.completed >= target;
  const percent = target > 0 ? Math.min(100, Math.round((goal.completed / target) * 100)) : 0;
  const completed = format.number(goal.completed);
  const summary =
    goal.completed > target
      ? t('weeklyOverTarget', { count: goal.completed })
      : t('weeklyCount', { completed, target: format.number(target) });

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const step = (delta: number) => {
    const next = Math.min(MAX_WEEKLY_LESSON_TARGET, Math.max(MIN_WEEKLY_LESSON_TARGET, target + delta));
    if (next === target) return;

    selectionHaptic();
    setDraft(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      update.mutate(next, {
        onSettled: () => setDraft(null),
        onError: (error) => showToast({ tone: 'danger', title: t('goalNotSaved'), description: errorMessage(error) })
      });
    }, SAVE_DELAY_MS);
  };

  const stepButtonStyle = [styles.stepButton, { borderColor: colors.border }];

  return (
    <Card style={styles.card}>
      <View style={styles.summary}>
        <GoalRing percent={percent} label={t('weeklyProgress', { completed, target: format.number(target) })} />
        <View style={styles.copy}>
          <Text variant="bodyStrong" style={styles.tabular}>
            {summary}
          </Text>
          <Text variant="caption" tone="muted">
            {reached ? t('weeklyReached') : t('weeklyRemaining', { count: target - goal.completed })}
          </Text>
        </View>
      </View>
      <Progress value={percent} />

      <View style={[styles.targetRow, { borderTopColor: colors.border }]}>
        <View style={styles.copy}>
          <Text variant="bodyStrong">{t('targetTitle')}</Text>
          <Text variant="caption" tone="muted">
            {t('targetDescription')}
          </Text>
        </View>
        <View style={styles.stepper}>
          <Button
            variant="secondary"
            size="icon"
            haptic={false}
            accessibilityLabel={t('lowerTarget')}
            disabled={target <= MIN_WEEKLY_LESSON_TARGET}
            onPress={() => step(-1)}
            style={stepButtonStyle}
          >
            <ButtonIcon icon={MinusIcon} />
          </Button>
          <View
            style={[styles.targetBox, { borderColor: colors.border }]}
            accessible
            accessibilityLiveRegion="polite"
            accessibilityLabel={t('targetLabel', { count: target })}
          >
            <Text style={[styles.targetValue, { color: colors.ink }]}>{format.number(target)}</Text>
          </View>
          <Button
            variant="secondary"
            size="icon"
            haptic={false}
            accessibilityLabel={t('raiseTarget')}
            disabled={target >= MAX_WEEKLY_LESSON_TARGET}
            onPress={() => step(1)}
            style={stepButtonStyle}
          >
            <ButtonIcon icon={PlusIcon} />
          </Button>
        </View>
      </View>
    </Card>
  );
}

function GoalRing({ percent, label }: { percent: number; label: string }) {
  const format = useFormatters();
  const { colors } = useTheme();
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.set(withTiming(percent / 100, { duration: FILL_MS, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  }, [percent, progress]);

  const arc = useAnimatedProps(() => ({ strokeDashoffset: CIRCUMFERENCE * (1 - progress.get()) }));

  return (
    <View
      style={styles.ring}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
    >
      <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
        <Circle cx={RING / 2} cy={RING / 2} r={RADIUS} stroke={colors.muted} strokeWidth={STROKE} fill="none" />
        <AnimatedCircle
          cx={RING / 2}
          cy={RING / 2}
          r={RADIUS}
          stroke={colors.primary}
          strokeWidth={STROKE}
          strokeDasharray={CIRCUMFERENCE}
          fill="none"
          transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
          animatedProps={arc}
        />
      </Svg>
      <Text style={[styles.ringValue, { color: colors.ink }]}>{format.percent(percent)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
  card: { gap: SPACING.sm, padding: SPACING.md },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  ringValue: { fontFamily: FONT_FAMILY.semibold, fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  copy: { flex: 1, gap: 2 },
  targetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    paddingTop: SPACING.sm
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepButton: { width: STEP_BUTTON, height: STEP_BUTTON, borderRadius: STEP_BUTTON / 2, borderWidth: 1 },
  targetBox: {
    width: 52,
    paddingVertical: SPACING.xs,
    borderWidth: 1,
    borderRadius: RADII.md,
    alignItems: 'center'
  },
  targetValue: { fontFamily: FONT_FAMILY.bold, fontSize: 18, lineHeight: 24, fontVariant: ['tabular-nums'] }
});
