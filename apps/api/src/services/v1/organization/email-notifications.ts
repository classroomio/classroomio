import type { TPublicApiUpdateEmailNotifications } from '@cio/utils/validation/public-api';

import { getOrganizationEmailNotificationSettings } from '@cio/db/queries/notifications';
import { getOrganizationMemberRoleId } from '@cio/db/queries/organization';
import { ROLE } from '@cio/utils/constants';
import { EMAIL_NOTIFICATION_TOGGLE_KEYS, type EmailNotificationToggleKey } from '@cio/utils/notifications';
import { updateOrg } from '@api/services/organization';
import {
  getMemberEmailNotificationPreferences,
  updateMemberEmailNotificationPreferences
} from '@api/services/notification/member-email-notifications';
import { assertOrgAdmin, assertOrgMember } from '../shared';

async function getOrganizationDefaults(orgId: string) {
  const settings = await getOrganizationEmailNotificationSettings(orgId);
  const entries = EMAIL_NOTIFICATION_TOGGLE_KEYS.map((key) => [key, settings?.[key] !== false]);

  return Object.fromEntries(entries) as Record<EmailNotificationToggleKey, boolean>;
}

async function readEmailNotifications(orgId: string, actorId: string) {
  const personal = await getMemberEmailNotificationPreferences(actorId, orgId);
  const roleId = await getOrganizationMemberRoleId(orgId, actorId);
  const organization = roleId === ROLE.ADMIN ? await getOrganizationDefaults(orgId) : null;

  return { personal, organization };
}

export async function getPublicApiEmailNotificationsService(orgId: string, actorId: string | null) {
  await assertOrgMember(orgId, actorId);

  return readEmailNotifications(orgId, actorId!);
}

/**
 * Updates the key creator's own preferences and, for an org admin, the organization defaults. A non-admin who sends
 * organization is rejected before anything is written.
 */
export async function updatePublicApiEmailNotificationsService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiUpdateEmailNotifications
) {
  await assertOrgMember(orgId, actorId);

  if (payload.organization) {
    await assertOrgAdmin(orgId, actorId);
  }

  if (payload.personal) {
    await updateMemberEmailNotificationPreferences(actorId!, orgId, payload.personal);
  }

  if (payload.organization) {
    await updateOrg(orgId, { settings: { emailNotifications: payload.organization } });
  }

  return readEmailNotifications(orgId, actorId!);
}
