import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE } from '@cio/utils/constants';

const mocks = vi.hoisted(() => ({
  createOrganizationInviteAudits: vi.fn(),
  createOrganizationInvites: vi.fn(),
  getLatestOrganizationInviteRowsByEmails: vi.fn(),
  getStaffEmailsInOrganization: vi.fn(),
  listLiveStudentOrgInvitesForEmail: vi.fn(),
  lockOrganizationForUpdate: vi.fn(),
  lockOrganizationMemberEmail: vi.fn(),
  markOrganizationInvitesSuperseded: vi.fn(),
  revokeOpenStudentOrgInvitesForEmail: vi.fn()
}));

const tx = { id: 'test-tx' };

vi.mock('@cio/db/queries/organization', () => mocks);

import {
  getStaffInvitedEmails,
  listIssuedStudentOrgInvites,
  recordSupersedeAudits,
  supersedeStudentOrgInvites
} from '@cio/core/services/organization/supersede-invites';

function invite(id: string, email: string, metadata: unknown, overrides: Record<string, unknown> = {}) {
  return {
    id,
    organizationId: 'org-1',
    roleId: ROLE.STUDENT,
    email,
    metadata,
    isRevoked: false,
    acceptedAt: null,
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    ...overrides
  };
}

describe('supersedeStudentOrgInvites', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStaffEmailsInOrganization.mockResolvedValue(new Set());
    mocks.getLatestOrganizationInviteRowsByEmails.mockResolvedValue([]);
    mocks.listLiveStudentOrgInvitesForEmail.mockResolvedValue([]);
    mocks.revokeOpenStudentOrgInvitesForEmail.mockResolvedValue([]);
    mocks.createOrganizationInvites.mockImplementation(async (rows: Array<{ email: string; metadata: unknown }>) =>
      rows.map((row, index) => invite(`new-inv-${index}`, row.email, row.metadata))
    );
    mocks.createOrganizationInviteAudits.mockResolvedValue([]);
  });

  it('a course invite followed by a path invite leaves one invite with both', async () => {
    const oldInvite = invite('old-inv-1', 'ada@test.dev', { courseIds: ['c-1'] });
    mocks.listLiveStudentOrgInvitesForEmail.mockResolvedValue([oldInvite]);
    mocks.revokeOpenStudentOrgInvitesForEmail.mockResolvedValue([oldInvite]);

    const result = await supersedeStudentOrgInvites(tx as never, {
      orgId: 'org-1',
      emails: ['Ada@test.dev'],
      pathIds: ['path-1'],
      invitedByProfileId: 'admin-1',
      source: 'LEARNING_PATH_MANUAL_ADD'
    });

    expect(result.skippedStaff).toEqual([]);
    expect(result.created).toHaveLength(1);
    expect(result.created[0].metadata).toMatchObject({ courseIds: ['c-1'], pathIds: ['path-1'] });
    expect(result.revoked).toEqual([oldInvite]);
    expect(mocks.markOrganizationInvitesSuperseded).toHaveBeenCalledWith(tx, ['old-inv-1'], 'new-inv-0');
    expect(listIssuedStudentOrgInvites(result)).toEqual([
      expect.objectContaining({ email: 'ada@test.dev', inviteId: 'new-inv-0', token: expect.any(String) })
    ]);

    await recordSupersedeAudits(tx as never, { orgId: 'org-1', actorProfileId: 'admin-1' }, result);

    expect(mocks.createOrganizationInviteAudits).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ inviteId: 'old-inv-1', eventType: 'REVOKED', metadata: { mergedInto: 'new-inv-0' } }),
        expect.objectContaining({ inviteId: 'new-inv-0', eventType: 'CREATED' })
      ]),
      tx
    );
  });

  it('skips an email with a staff invite and leaves its invites untouched', async () => {
    mocks.getStaffEmailsInOrganization.mockResolvedValue(new Set(['tutor@test.dev']));

    const result = await supersedeStudentOrgInvites(tx as never, {
      orgId: 'org-1',
      emails: ['tutor@test.dev'],
      courseIds: ['c-1'],
      invitedByProfileId: 'admin-1'
    });

    expect(result.created).toEqual([]);
    expect(result.skippedStaff).toEqual(['tutor@test.dev']);
    expect(mocks.revokeOpenStudentOrgInvitesForEmail).not.toHaveBeenCalled();
    expect(mocks.createOrganizationInvites).toHaveBeenCalledWith([], tx);
  });

  it('renews the access of an expired invite into the new one', async () => {
    const expired = invite(
      'expired-inv',
      'ada@test.dev',
      { courseIds: ['c-old'] },
      {
        expiresAt: new Date(Date.now() - 3600_000).toISOString()
      }
    );
    mocks.getLatestOrganizationInviteRowsByEmails.mockResolvedValue([expired]);

    const result = await supersedeStudentOrgInvites(tx as never, {
      orgId: 'org-1',
      emails: ['ada@test.dev'],
      courseIds: ['c-new'],
      invitedByProfileId: 'admin-1'
    });

    expect(result.created[0].metadata).toMatchObject({ courseIds: ['c-old', 'c-new'] });
    expect(result.addedCourseIdsByEmail.get('ada@test.dev')).toEqual(['c-new']);
  });

  it('keeps the rest of an expired invite, still expired, when only removing access from it', async () => {
    const expired = invite(
      'expired-inv',
      'ada@test.dev',
      { courseIds: ['c-old', 'c-keep'] },
      {
        expiresAt: new Date(Date.now() - 3600_000).toISOString()
      }
    );
    mocks.getLatestOrganizationInviteRowsByEmails.mockResolvedValue([expired]);
    mocks.listLiveStudentOrgInvitesForEmail.mockResolvedValue([]);
    mocks.revokeOpenStudentOrgInvitesForEmail.mockResolvedValue([expired]);

    const result = await supersedeStudentOrgInvites(tx as never, {
      orgId: 'org-1',
      emails: ['ada@test.dev'],
      removeCourseIds: ['c-old'],
      invitedByProfileId: 'admin-1',
      source: 'AUDIENCE_REVOKE_COURSE'
    });

    expect(result.revoked).toEqual([expired]);
    expect(mocks.createOrganizationInvites).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          expiresAt: expired.expiresAt,
          metadata: expect.objectContaining({ courseIds: ['c-keep'] })
        })
      ],
      tx
    );
    expect(mocks.markOrganizationInvitesSuperseded).toHaveBeenCalledWith(tx, ['expired-inv'], 'new-inv-0');
  });

  it('revokes an expired invite without a replacement when nothing is left on it', async () => {
    const expiresAt = new Date(Date.now() - 3600_000).toISOString();
    const expired = invite('expired-inv', 'ada@test.dev', { courseIds: ['c-old'] }, { expiresAt });
    mocks.getLatestOrganizationInviteRowsByEmails.mockResolvedValue([expired]);
    mocks.revokeOpenStudentOrgInvitesForEmail.mockResolvedValue([expired]);

    const result = await supersedeStudentOrgInvites(tx as never, {
      orgId: 'org-1',
      emails: ['ada@test.dev'],
      removeCourseIds: ['c-old'],
      invitedByProfileId: 'admin-1'
    });

    expect(result.revoked).toEqual([expired]);
    expect(result.created).toEqual([]);
  });

  it('keeps a live invite that already covers everything when reissue is when-changed', async () => {
    const live = invite('live-inv', 'ada@test.dev', { courseIds: ['c-1'] });
    mocks.listLiveStudentOrgInvitesForEmail.mockResolvedValue([live]);

    const result = await supersedeStudentOrgInvites(tx as never, {
      orgId: 'org-1',
      emails: ['ada@test.dev'],
      courseIds: ['c-1'],
      invitedByProfileId: 'admin-1',
      reissue: 'when-changed'
    });

    expect(result.unchanged).toEqual([live]);
    expect(result.inviteByEmail.get('ada@test.dev')).toBe(live);
    expect(mocks.revokeOpenStudentOrgInvitesForEmail).not.toHaveBeenCalled();
  });

  it('locks the organization, then each email in sorted order', async () => {
    await supersedeStudentOrgInvites(tx as never, {
      orgId: 'org-1',
      emails: ['zed@test.dev', 'ada@test.dev'],
      courseIds: ['c-1'],
      invitedByProfileId: 'admin-1'
    });

    expect(mocks.lockOrganizationForUpdate).toHaveBeenCalledWith('org-1', tx);
    expect(mocks.lockOrganizationMemberEmail.mock.calls.map((call) => call[2])).toEqual([
      'ada@test.dev',
      'zed@test.dev'
    ]);
    expect(mocks.lockOrganizationForUpdate.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.lockOrganizationMemberEmail.mock.invocationCallOrder[0]
    );
  });
});

describe('getStaffInvitedEmails', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('looks up normalized, de-duplicated addresses', async () => {
    mocks.getStaffEmailsInOrganization.mockResolvedValue(new Set(['tutor@test.dev']));

    const staffInvitedEmails = await getStaffInvitedEmails(
      'org-1',
      [' Tutor@test.dev ', 'tutor@test.dev', 'student@test.dev', '  '],
      tx as never
    );

    expect([...staffInvitedEmails]).toEqual(['tutor@test.dev']);
    expect(mocks.getStaffEmailsInOrganization).toHaveBeenCalledWith(
      'org-1',
      ['tutor@test.dev', 'student@test.dev'],
      tx
    );
  });
});
