import { Stack } from 'expo-router';

import { useAccountQuery } from '@/feature/account/api/account';
import { tabStackScreenOptions } from '@/feature/common/helpers/stack-screen-options';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { firstNameOf } from '@/feature/course/helpers/home-status';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { NotificationBell } from '@/feature/notifications/components/notification-bell';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';
import { StaffOfflineGate } from '@/feature/offline/components/staff-offline-gate';

export const unstable_settings = { anchor: 'index' };

export default function HomeLayout() {
  const { colors } = useTheme();
  const common = useTranslations(commonCatalog);
  const { isStaff } = useActiveOrg();
  const account = useAccountQuery();
  const firstName = firstNameOf(account.data?.profile.fullname);
  const greeting = firstName ? common('staffGreeting', { name: firstName }) : common('staffGreetingNoName');

  return (
    <StaffOfflineGate>
      <Stack screenOptions={tabStackScreenOptions(colors)}>
        <Stack.Screen
          name="index"
          options={{
            title: isStaff ? greeting : '',
            headerLargeTitleEnabled: isStaff,
            headerRight: () => <NotificationBell />
          }}
        />
      </Stack>
    </StaffOfflineGate>
  );
}
