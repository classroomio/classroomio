import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { ClockIcon } from 'phosphor-react-native/src/icons/Clock';
import { XIcon } from 'phosphor-react-native/src/icons/X';
import { StyleSheet, View } from 'react-native';

import { Icon, type AppIcon } from '@/feature/common/components/icon';
import { PressableScale } from '@/feature/common/components/pressable-scale';
import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { selectionHaptic } from '@/feature/common/helpers/haptics';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { teachCatalog } from '@/feature/teach/translations/catalog';
import type { AttendanceStatus } from '@/feature/teach/types/teach';

const OPTIONS: Array<{ status: AttendanceStatus; icon: AppIcon; label: 'present' | 'statusLate' | 'absent' }> = [
  { status: 'present', icon: CheckIcon, label: 'present' },
  { status: 'late', icon: ClockIcon, label: 'statusLate' },
  { status: 'absent', icon: XIcon, label: 'absent' }
];

type AttendanceStatusControlProps = {
  value: AttendanceStatus | null;
  learner: string;
  onChange: (status: AttendanceStatus) => void;
};

/** Present, late and absent as three labelled buttons; the chosen one is tinted with its status colour. */
export function AttendanceStatusControl({ value, learner, onChange }: AttendanceStatusControlProps) {
  const t = useTranslations(teachCatalog);
  const { colors } = useTheme();
  const accent: Record<AttendanceStatus, { color: string; tint: string }> = {
    present: { color: colors.success, tint: colors.successTint },
    late: { color: colors.warning, tint: colors.warningTint },
    absent: { color: colors.danger, tint: colors.dangerTint }
  };

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('markLearner', { name: learner })} style={styles.row}>
      {OPTIONS.map((option) => {
        const selected = value === option.status;
        const color = selected ? accent[option.status].color : colors.inkMuted;

        return (
          <PressableScale
            key={option.status}
            accessibilityRole="radio"
            accessibilityLabel={t(option.label)}
            accessibilityState={{ selected }}
            scaleTo={0.96}
            onPress={() => {
              if (selected) return;

              selectionHaptic();
              onChange(option.status);
            }}
            style={[
              styles.option,
              selected
                ? { backgroundColor: accent[option.status].tint, borderColor: accent[option.status].color }
                : { backgroundColor: colors.surface, borderColor: colors.border }
            ]}
          >
            <Icon icon={option.icon} size={15} weight="bold" color={color} />
            <Text variant="captionStrong" numberOfLines={1} style={{ color }}>
              {t(option.label)}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: SPACING.xs },
  option: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xxs,
    paddingHorizontal: SPACING.xs,
    borderWidth: 1,
    borderRadius: RADII.md,
    borderCurve: 'continuous'
  }
});
