import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/notifications', () => ({ getOrganizationEmailNotificationSettings: vi.fn() }));
vi.mock('@cio/db/queries/organization', () => ({ getOrganizationMemberRoleId: vi.fn() }));
vi.mock('@api/services/organization', () => ({ updateOrg: vi.fn() }));
vi.mock('@api/services/notification/member-email-notifications', () => ({
  getMemberEmailNotificationPreferences: vi.fn(),
  updateMemberEmailNotificationPreferences: vi.fn()
}));

import { ROLE } from '@cio/utils/constants';
import { getOrganizationEmailNotificationSettings } from '@cio/db/queries/notifications';
import { getOrganizationMemberRoleId } from '@cio/db/queries/organization';
import { updateOrg } from '@api/services/organization';
import {
  getMemberEmailNotificationPreferences,
  updateMemberEmailNotificationPreferences
} from '@api/services/notification/member-email-notifications';
import {
  getPublicApiEmailNotificationsService,
  updatePublicApiEmailNotificationsService
} from '@api/services/v1/organization/email-notifications';

const ORG_ID = 'org-1';
const ACTOR_ID = 'actor-1';

const PERSONAL = {
  newStudent: true,
  newSubmission: true,
  gradingResult: true,
  newsfeed: true,
  quizAssigned: true,
  cohortReminder: true,
  session: true,
  courseCompletion: true,
  templateShared: true,
  kbComments: false
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getOrganizationMemberRoleId).mockResolvedValue(ROLE.ADMIN);
  vi.mocked(getMemberEmailNotificationPreferences).mockResolvedValue(PERSONAL);
  vi.mocked(getOrganizationEmailNotificationSettings).mockResolvedValue({ kbComments: false, newsfeed: false });
});

describe('getPublicApiEmailNotificationsService', () => {
  it('returns personal preferences and every organization default for an admin, unset keys on', async () => {
    const result = await getPublicApiEmailNotificationsService(ORG_ID, ACTOR_ID);

    expect(result.personal).toEqual(PERSONAL);
    expect(result.organization).toEqual({
      ...PERSONAL,
      kbComments: false,
      newsfeed: false,
      enrollmentWelcome: true
    });
  });

  it('hides the organization defaults from a tutor', async () => {
    vi.mocked(getOrganizationMemberRoleId).mockResolvedValue(ROLE.TUTOR);

    const result = await getPublicApiEmailNotificationsService(ORG_ID, ACTOR_ID);

    expect(result).toEqual({ personal: PERSONAL, organization: null });
    expect(getOrganizationEmailNotificationSettings).not.toHaveBeenCalled();
  });

  it('rejects a key creator who is not a member', async () => {
    vi.mocked(getOrganizationMemberRoleId).mockResolvedValue(null);

    await expect(getPublicApiEmailNotificationsService(ORG_ID, ACTOR_ID)).rejects.toMatchObject({ statusCode: 403 });
  });
});

describe('updatePublicApiEmailNotificationsService', () => {
  it("saves the key creator's own switches", async () => {
    vi.mocked(getOrganizationMemberRoleId).mockResolvedValue(ROLE.TUTOR);

    await updatePublicApiEmailNotificationsService(ORG_ID, ACTOR_ID, { personal: { kbComments: false } });

    expect(updateMemberEmailNotificationPreferences).toHaveBeenCalledWith(ACTOR_ID, ORG_ID, { kbComments: false });
    expect(updateOrg).not.toHaveBeenCalled();
  });

  it('merges organization defaults into the organization settings for an admin', async () => {
    await updatePublicApiEmailNotificationsService(ORG_ID, ACTOR_ID, { organization: { kbComments: false } });

    expect(updateOrg).toHaveBeenCalledWith(ORG_ID, { settings: { emailNotifications: { kbComments: false } } });
  });

  it('rejects organization defaults from a tutor without saving anything', async () => {
    vi.mocked(getOrganizationMemberRoleId).mockResolvedValue(ROLE.TUTOR);

    await expect(
      updatePublicApiEmailNotificationsService(ORG_ID, ACTOR_ID, {
        personal: { kbComments: false },
        organization: { kbComments: false }
      })
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(updateMemberEmailNotificationPreferences).not.toHaveBeenCalled();
    expect(updateOrg).not.toHaveBeenCalled();
  });
});
