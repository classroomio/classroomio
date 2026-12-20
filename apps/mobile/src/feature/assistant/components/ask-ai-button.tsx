import { SparkleIcon } from 'phosphor-react-native/src/icons/Sparkle';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { useAssistantHidden } from '@/feature/assistant/helpers/assistant-scroll-store';
import { assistantCatalog } from '@/feature/assistant/translations/catalog';
import { Icon } from '@/feature/common/components/icon';
import { PressableScale } from '@/feature/common/components/pressable-scale';
import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { DURATION, EASE_OUT } from '@/feature/common/constants/motion';
import { tapHaptic } from '@/feature/common/helpers/haptics';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';

const HIDDEN_OFFSET = 24;

/** The floating Ask AI button on a tab's root screen, anchored above the tab bar. Hidden while the screen scrolls. */
export function AskAiButton({ onPress, bottom, hint }: { onPress: () => void; bottom: number; hint: string }) {
  const t = useTranslations(assistantCatalog);
  const { colors, elevation } = useTheme();
  const hidden = useAssistantHidden();
  const reducedMotion = useReducedMotion();
  const visible = useSharedValue(hidden ? 0 : 1);

  useEffect(() => {
    const target = hidden ? 0 : 1;
    visible.set(reducedMotion ? target : withTiming(target, { duration: DURATION.base, easing: EASE_OUT }));
  }, [hidden, reducedMotion, visible]);

  const buttonStyle = useAnimatedStyle(() => {
    const progress = visible.get();

    return { opacity: progress, transform: [{ translateY: HIDDEN_OFFSET * (1 - progress) }] };
  });

  return (
    <Animated.View pointerEvents={hidden ? 'none' : 'box-none'} style={[styles.anchor, { bottom }, buttonStyle]}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t('title')}
        accessibilityHint={hint}
        scaleTo={0.96}
        onPress={() => {
          tapHaptic();
          onPress();
        }}
        style={[styles.button, elevation.floating, { backgroundColor: colors.primary }]}
      >
        <Icon icon={SparkleIcon} size={18} color={colors.onPrimary} weight="fill" />
        <Text variant="label" tone="onPrimary">
          {t('title')}
        </Text>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', right: SPACING.lg },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    height: 48,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.pill
  }
});
