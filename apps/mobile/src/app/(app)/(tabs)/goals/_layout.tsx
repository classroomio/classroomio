import { Stack } from 'expo-router';

import { tabStackScreenOptions } from '@/feature/common/helpers/stack-screen-options';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { NotificationBell } from '@/feature/notifications/components/notification-bell';

export const unstable_settings = { anchor: 'index' };

export default function GoalsLayout() {
  const { colors } = useTheme();
  const t = useTranslations(commonCatalog);

  return (
    <Stack screenOptions={tabStackScreenOptions(colors)}>
      <Stack.Screen name="index" options={{ title: t('tabGoals'), headerRight: () => <NotificationBell /> }} />
    </Stack>
  );
}
