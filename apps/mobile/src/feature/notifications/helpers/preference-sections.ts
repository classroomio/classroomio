import {
  NOTIFICATION_PREFERENCE_ORDER,
  STAFF_NOTIFICATION_CATEGORIES
} from '@/feature/notifications/constants/notifications';
import type { OrgRole } from '@/feature/org/helpers/use-active-org';

/** The preference categories shown for a role, in display order, with categories outside that role's work removed. */
export function preferenceCategoriesForRole(role: OrgRole) {
  if (role === 'student') return NOTIFICATION_PREFERENCE_ORDER;

  const allowed = new Set(STAFF_NOTIFICATION_CATEGORIES[role]);

  return NOTIFICATION_PREFERENCE_ORDER.filter((category) => allowed.has(category));
}
