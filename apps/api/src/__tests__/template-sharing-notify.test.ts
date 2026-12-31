import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getOrganizationFamilyRootId: vi.fn(),
  listOrganizationsForAccount: vi.fn(),
  getOrganizationAdminEmails: vi.fn(),
  getOrganizationById: vi.fn(),
  enqueueWorkerTemplateEmail: vi.fn(),
  getProfilesByIds: vi.fn()
}));

vi.mock('@cio/db/queries/account', () => ({
  getOrganizationFamilyRootId: mocks.getOrganizationFamilyRootId,
  listOrganizationsForAccount: mocks.listOrganizationsForAccount
}));

vi.mock('@cio/db/queries/auth', () => ({ getProfilesByIds: mocks.getProfilesByIds }));

vi.mock('@cio/db/queries/organization', () => ({
  getOrganizationAdminEmails: mocks.getOrganizationAdminEmails,
  getOrganizationById: mocks.getOrganizationById
}));

vi.mock('@cio/core/services/learning-path/template-email', () => ({
  enqueueWorkerTemplateEmail: mocks.enqueueWorkerTemplateEmail
}));

vi.mock('@cio/core/config/dashboard-url', () => ({
  getAppBaseUrl: () => 'https://app.test'
}));

import { notifyTemplateShared } from '@api/services/course/template-sharing-notify';

const PRIMARY_ORG_ID = 'primary-org';
const CHILD_ORG_ID = 'child-org';
const TEMPLATE_ID = '11111111-1111-4111-8111-111111111111';

describe('notifyTemplateShared', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrganizationFamilyRootId.mockResolvedValue(PRIMARY_ORG_ID);
    mocks.getOrganizationById.mockResolvedValue({ id: PRIMARY_ORG_ID, name: 'Brightpath' });
    mocks.listOrganizationsForAccount.mockResolvedValue([
      { id: PRIMARY_ORG_ID, name: 'Brightpath', siteName: 'brightpath' },
      { id: CHILD_ORG_ID, name: 'Brightpath Kids', siteName: 'brightpath-kids' }
    ]);
    mocks.getOrganizationAdminEmails.mockResolvedValue([{ email: 'admin@test.com', fullname: 'Admin' }]);
    mocks.enqueueWorkerTemplateEmail.mockResolvedValue(true);
    mocks.getProfilesByIds.mockResolvedValue([{ id: 'actor-1', email: 'owner@test.com' }]);
  });

  it('emails the admins of the other organizations in the account', async () => {
    await notifyTemplateShared({
      templateId: TEMPLATE_ID,
      templateTitle: 'Onboarding',
      templateUpdatedAt: '2026-12-20T09:00:00.000Z',
      sourceOrgId: PRIMARY_ORG_ID,
      actorUserId: 'actor-1',
      actorName: 'Rotimi',
      action: 'shared'
    });

    expect(mocks.enqueueWorkerTemplateEmail).toHaveBeenCalledTimes(1);
    expect(mocks.enqueueWorkerTemplateEmail).toHaveBeenCalledWith(
      'templateShared',
      expect.objectContaining({
        to: 'admin@test.com',
        preference: { organizationId: CHILD_ORG_ID },
        fields: expect.objectContaining({
          orgName: 'Brightpath Kids',
          sourceOrgName: 'Brightpath',
          templateTitle: 'Onboarding',
          sharedByName: 'Rotimi',
          libraryUrl: 'https://app.test/org/brightpath-kids/courses/templates',
          action: 'shared'
        })
      })
    );
  });

  it('never throws when an email cannot be queued', async () => {
    mocks.enqueueWorkerTemplateEmail.mockRejectedValue(new Error('redis down'));

    await expect(
      notifyTemplateShared({
        templateId: TEMPLATE_ID,
        templateTitle: 'Onboarding',
        templateUpdatedAt: null,
        sourceOrgId: PRIMARY_ORG_ID,
        actorUserId: 'actor-1',
        actorName: 'Rotimi',
        action: 'unshared'
      })
    ).resolves.toBeUndefined();
  });

  it('emails a person once and never the actor, however many organizations they administer', async () => {
    mocks.listOrganizationsForAccount.mockResolvedValue([
      { id: PRIMARY_ORG_ID, name: 'Brightpath', siteName: 'brightpath' },
      { id: CHILD_ORG_ID, name: 'Kids', siteName: 'kids' },
      { id: 'third-org', name: 'Teens', siteName: 'teens' }
    ]);
    mocks.getOrganizationAdminEmails.mockResolvedValue([
      { email: 'owner@test.com', fullname: 'Owner' },
      { email: 'Admin@test.com', fullname: 'Admin' }
    ]);

    await notifyTemplateShared({
      templateId: TEMPLATE_ID,
      templateTitle: 'Onboarding',
      templateUpdatedAt: null,
      sourceOrgId: PRIMARY_ORG_ID,
      actorUserId: 'actor-1',
      actorName: 'Rotimi',
      action: 'shared'
    });

    expect(mocks.enqueueWorkerTemplateEmail).toHaveBeenCalledTimes(1);
    expect(mocks.enqueueWorkerTemplateEmail).toHaveBeenCalledWith(
      'templateShared',
      expect.objectContaining({ to: 'Admin@test.com' })
    );
  });

  it('keeps the idempotency key stable across share toggles', async () => {
    const keys: string[] = [];
    mocks.enqueueWorkerTemplateEmail.mockImplementation(async (_name: string, payload: { idempotencyKey: string }) => {
      keys.push(payload.idempotencyKey);
      return true;
    });

    for (const templateUpdatedAt of ['2026-12-20T09:00:00.000Z', '2026-12-20T10:00:00.000Z']) {
      await notifyTemplateShared({
        templateId: TEMPLATE_ID,
        templateTitle: 'Onboarding',
        templateUpdatedAt,
        sourceOrgId: PRIMARY_ORG_ID,
        actorUserId: 'actor-1',
        actorName: 'Rotimi',
        action: 'shared'
      });
    }

    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('emails only the organizations it is told to', async () => {
    await notifyTemplateShared({
      templateId: TEMPLATE_ID,
      templateTitle: 'Onboarding',
      templateUpdatedAt: null,
      sourceOrgId: PRIMARY_ORG_ID,
      actorUserId: 'actor-1',
      actorName: 'Rotimi',
      action: 'updated',
      recipientOrganizationIds: ['someone-else']
    });

    expect(mocks.enqueueWorkerTemplateEmail).not.toHaveBeenCalled();
  });
});
