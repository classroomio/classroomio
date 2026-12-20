import { ScreenScrollView } from '@/feature/common/components/screen';
import {
  NotificationCategoryGroup,
  NotificationPreferences,
  NotificationPreferencesStatus,
  QuietHoursGroup
} from '@/feature/notifications/components/notification-preferences';
import { preferenceCategoriesForRole } from '@/feature/notifications/helpers/preference-sections';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';

export default function NotificationPreferencesScreen() {
  const { role } = useActiveOrg();
  const categories = preferenceCategoriesForRole(role);

  return (
    <NotificationPreferences>
      <ScreenScrollView>
        <NotificationPreferencesStatus />
        <NotificationCategoryGroup categories={categories} />
        <QuietHoursGroup />
      </ScreenScrollView>
    </NotificationPreferences>
  );
}
