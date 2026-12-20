import { XIcon } from 'phosphor-react-native/src/icons/X';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, type AppIcon } from '@/feature/common/components/icon';
import { Text } from '@/feature/common/components/text';
import { HIT_SLOP, RADII, SPACING } from '@/feature/common/constants/layout';
import { tapHaptic } from '@/feature/common/helpers/haptics';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { notificationsCatalog } from '@/feature/notifications/translations/catalog';

const BUTTON_SIZE = 32;

type NotificationsSheetHeaderProps = {
  unreadCount: number;
  canMarkAllRead: boolean;
  onMarkAllRead: () => void;
  onClose: () => void;
};

export function NotificationsSheetHeader({
  unreadCount,
  canMarkAllRead,
  onMarkAllRead,
  onClose
}: NotificationsSheetHeaderProps) {
  const t = useTranslations(notificationsCatalog);
  const common = useTranslations(commonCatalog);

  return (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <View style={styles.title}>
          <Text variant="heading" accessibilityRole="header">
            {t('title')}
          </Text>
          {unreadCount > 0 ? (
            <Text variant="captionStrong" tone="primary">
              {t('newCount', { count: unreadCount })}
            </Text>
          ) : null}
        </View>
        <SheetHeaderButton icon={XIcon} label={common('close')} onPress={onClose} />
      </View>
      {canMarkAllRead ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={HIT_SLOP}
          onPress={onMarkAllRead}
          style={({ pressed }) => [styles.markAllRead, pressed && styles.pressed]}
        >
          <Text variant="captionStrong" tone="primary">
            {t('markAllRead')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function SheetHeaderButton({ icon, label, onPress }: { icon: AppIcon; label: string; onPress: () => void }) {
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={HIT_SLOP}
      onPress={() => {
        tapHaptic();
        onPress();
      }}
      style={({ pressed }) => [styles.button, { backgroundColor: pressed ? colors.mutedStrong : colors.muted }]}
    >
      <Icon icon={icon} size={16} tone="muted" weight="bold" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { gap: SPACING.xxs, marginBottom: SPACING.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  title: { flex: 1, flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: SPACING.xs },
  button: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center'
  },
  markAllRead: { alignSelf: 'flex-start' },
  pressed: { opacity: 0.5 }
});
