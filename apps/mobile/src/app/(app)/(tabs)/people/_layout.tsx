import { Stack } from 'expo-router';

import { tabStackScreenOptions } from '@/feature/common/helpers/stack-screen-options';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { NotificationBell } from '@/feature/notifications/components/notification-bell';
import { StaffOfflineGate } from '@/feature/offline/components/staff-offline-gate';

export const unstable_settings = { anchor: 'index' };

export default function PeopleLayout() {
  const { colors } = useTheme();
  const t = useTranslations(commonCatalog);

  return (
    <StaffOfflineGate>
      <Stack screenOptions={tabStackScreenOptions(colors)}>
        <Stack.Screen name="index" options={{ title: t('tabPeople'), headerRight: () => <NotificationBell /> }} />
        <Stack.Screen
          name="add"
          options={{
            headerShown: false,
            presentation: 'formSheet',
            sheetAllowedDetents: [0.75, 0.95],
            sheetGrabberVisible: true,
            sheetCornerRadius: 18,
            contentStyle: { backgroundColor: colors.background }
          }}
        />
      </Stack>
    </StaffOfflineGate>
  );
}
