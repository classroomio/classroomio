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

export default function SubmissionsLayout() {
  const { colors } = useTheme();
  const t = useTranslations(commonCatalog);
  const staff = useTranslations(staffCatalog);

  return (
    <StaffOfflineGate>
      <Stack screenOptions={tabStackScreenOptions(colors)}>
        <Stack.Screen name="index" options={{ title: t('tabSubmissions'), headerRight: () => <NotificationBell /> }} />
        <Stack.Screen
          name="exercise/[exerciseId]"
          options={{ title: staff('titleExercise'), headerLargeTitleEnabled: false }}
        />
        <Stack.Screen
          name="learner/[profileId]"
          options={{ title: staff('titleLearner'), headerLargeTitleEnabled: false }}
        />
        <Stack.Screen
          name="[submissionId]"
          options={{
            presentation: 'modal',
            headerLargeTitleEnabled: false,
            title: t('titleSubmission'),
            headerLeft: () => <HeaderTextButton onPress={() => router.back()}>{t('close')}</HeaderTextButton>
          }}
        />
      </Stack>
    </StaffOfflineGate>
  );
}
