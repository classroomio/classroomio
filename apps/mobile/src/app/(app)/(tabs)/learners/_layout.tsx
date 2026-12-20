import { router, Stack } from 'expo-router';

import { tabStackScreenOptions } from '@/feature/common/helpers/stack-screen-options';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { NotificationBell } from '@/feature/notifications/components/notification-bell';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import { HeaderTextButton } from '@/feature/teach/components/header-text-button';
import { StaffOfflineGate } from '@/feature/offline/components/staff-offline-gate';

export const unstable_settings = { anchor: 'index' };

export default function LearnersLayout() {
  const { colors } = useTheme();
  const t = useTranslations(staffCatalog);
  const common = useTranslations(commonCatalog);

  return (
    <StaffOfflineGate>
      <Stack screenOptions={tabStackScreenOptions(colors)}>
        <Stack.Screen name="index" options={{ title: t('titleStudents'), headerRight: () => <NotificationBell /> }} />
        <Stack.Screen name="[profileId]" options={{ title: t('titleLearner'), headerLargeTitleEnabled: false }} />
        <Stack.Screen
          name="announce"
          options={{
            presentation: 'modal',
            headerLargeTitleEnabled: false,
            title: common('titleAnnouncement'),
            headerLeft: () => <HeaderTextButton onPress={() => router.back()}>{common('close')}</HeaderTextButton>
          }}
        />
      </Stack>
    </StaffOfflineGate>
  );
}
