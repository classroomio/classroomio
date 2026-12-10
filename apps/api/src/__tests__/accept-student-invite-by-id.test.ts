import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/drizzle', () => ({
  db: { transaction: vi.fn(async (run: (tx: object) => unknown) => run({})) }
}));

vi.mock('@cio/db/queries/course/invite', () => ({
  countInviteDistinctPreviewIps: vi.fn(),
  createCourseInviteAudit: vi.fn(),
  getActivePendingCourseInvitesForEmail: vi.fn(),
  selectCourseInviteAcceptBundleByInviteId: vi.fn(),
  selectCourseInviteAcceptBundleByTokenHash: vi.fn(),
  optimisticIncrementCourseInviteUsedCount: vi.fn()
}));

vi.mock('@cio/db/queries/group', () => ({
  addGroupMember: vi.fn(),
  getGroupMemberByGroupAndProfile: vi.fn(),
  getGroupMemberIdByGroupAndProfile: vi.fn()
}));

vi.mock('@api/services/course/enrollment-grants', () => ({
  recordDirectCourseGrant: vi.fn()
}));

vi.mock('@cio/db/queries/organization', () => ({
  createOrganizationMember: vi.fn(),
  getOrganizationMemberIdByOrgAndProfile: vi.fn(),
  hasLapsedStudentInvite: vi.fn(async () => false)
}));

vi.mock('@cio/db/queries/organization/invite', () => ({
  linkEmailOnlyOrganizationMember: vi.fn(),
  selectOrganizationMemberByOrgAndNormalizedEmail: vi.fn()
}));

vi.mock('@cio/db/queries/auth', () => ({
  getProfileById: vi.fn(),
  getProfileByEmail: vi.fn(),
  markUserAndProfileEmailVerified: vi.fn()
}));
vi.mock('@cio/db/queries/course/people', () => ({ getCourseTeachers: vi.fn(async () => []) }));
vi.mock('@cio/core/utils/redis/org-stats-cache', () => ({ invalidateOrgStats: vi.fn() }));
vi.mock('@api/services/course/compliance', () => ({ ensureComplianceEnrollmentRecordsForProfiles: vi.fn() }));
vi.mock('@api/services/organization/student-limit', () => ({
  assertStudentCapacityOrThrow: vi.fn(async () => null),
  notifyStudentMilestone: vi.fn()
}));
vi.mock('@api/services/product-events', () => ({ captureLearnerInvited: vi.fn(), captureLearnersEnrolled: vi.fn() }));
vi.mock('@cio/tracking', () => ({ trackServerEvent: vi.fn(), SERVER_EVENTS: { ENROLLMENT_COMPLETED: 'x' } }));
vi.mock('@api/services/course/session-invite', () => ({ getWelcomeSessionIcs: vi.fn(async () => null) }));
vi.mock('@api/services/jobs', () => ({ enqueueTransactionalEmail: vi.fn() }));
vi.mock('@cio/core/services/webhook/emit', () => ({
  buildMemberSource: vi.fn(),
  emitCourseMemberAddedWebhookEvent: vi.fn(),
  emitCourseWebhookEvent: vi.fn(),
  emitOrganizationMemberWebhookEvent: vi.fn()
}));

import {
  countInviteDistinctPreviewIps,
  getActivePendingCourseInvitesForEmail,
  optimisticIncrementCourseInviteUsedCount,
  selectCourseInviteAcceptBundleByInviteId,
  selectCourseInviteAcceptBundleByTokenHash
} from '@cio/db/queries/course/invite';
import { addGroupMember, getGroupMemberByGroupAndProfile } from '@cio/db/queries/group';
import { recordDirectCourseGrant } from '@api/services/course/enrollment-grants';
import { createOrganizationMember, getOrganizationMemberIdByOrgAndProfile } from '@cio/db/queries/organization';
import { markUserAndProfileEmailVerified } from '@cio/db/queries/auth';
import {
  linkEmailOnlyOrganizationMember,
  selectOrganizationMemberByOrgAndNormalizedEmail
} from '@cio/db/queries/organization/invite';
import { listPendingCourseInvitesForAccount } from '@api/services/account/invites';
import { acceptStudentInvite, acceptStudentInviteById } from '@api/services/course/invite';

const INVITE_ID = '22222222-2222-4222-8222-222222222222';

const EMAIL_ONLY_ROSTER_ROW = {
  id: 42,
  organizationId: 'org-1',
  roleId: 3,
  profileId: null,
  email: 'a@x.com',
  status: 'ACTIVE'
} as never;

function bundleWith(allowedEmails: string[] | null) {
  return {
    invite: {
      id: INVITE_ID,
      courseId: 'course-1',
      roleId: 3,
      allowedEmails,
      allowedDomains: null,
      isRevoked: false,
      expiresAt: '2999-01-01T00:00:00.000Z',
      usedCount: 0,
      maxUses: 1
    },
    course: {
      id: 'course-1',
      title: 'Course',
      status: 'ACTIVE',
      isPublished: true,
      metadata: null,
      enrollOnlyInLearningPath: false,
      groupId: 'group-1'
    },
    organization: { id: 'org-1', name: 'Org', siteName: 'org' }
  } as never;
}

describe('acceptStudentInviteById', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(countInviteDistinctPreviewIps).mockResolvedValue(0);
    vi.mocked(getGroupMemberByGroupAndProfile).mockResolvedValue(null as never);
  });

  it('refuses an account whose email is not verified, before reading the invite', async () => {
    await expect(
      acceptStudentInviteById(INVITE_ID, { id: 'u1', email: 'a@x.com', emailVerified: false })
    ).rejects.toMatchObject({ statusCode: 403 });

    expect(selectCourseInviteAcceptBundleByInviteId).not.toHaveBeenCalled();
  });

  it('refuses an invite that is not bound to any email', async () => {
    vi.mocked(selectCourseInviteAcceptBundleByInviteId).mockResolvedValue(bundleWith(null));

    await expect(
      acceptStudentInviteById(INVITE_ID, { id: 'u1', email: 'a@x.com', emailVerified: true })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('refuses an invite addressed to a different email', async () => {
    vi.mocked(selectCourseInviteAcceptBundleByInviteId).mockResolvedValue(bundleWith(['someone@x.com']));

    await expect(
      acceptStudentInviteById(INVITE_ID, { id: 'u1', email: 'a@x.com', emailVerified: true })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('enrolls a verified recipient, consumes the invite once and returns the course url', async () => {
    vi.mocked(selectCourseInviteAcceptBundleByInviteId).mockResolvedValue(bundleWith(['A@x.com']));
    vi.mocked(getOrganizationMemberIdByOrgAndProfile).mockResolvedValue(11);
    vi.mocked(addGroupMember).mockResolvedValue([{ id: 'member-1' }] as never);
    vi.mocked(optimisticIncrementCourseInviteUsedCount).mockResolvedValue({ id: INVITE_ID });

    const result = await acceptStudentInviteById(INVITE_ID, { id: 'u1', email: 'a@x.com', emailVerified: true });

    expect(selectCourseInviteAcceptBundleByInviteId).toHaveBeenCalledWith(expect.anything(), INVITE_ID);
    expect(addGroupMember).toHaveBeenCalledWith(
      expect.objectContaining({ groupId: 'group-1', profileId: 'u1' }),
      expect.anything()
    );
    expect(optimisticIncrementCourseInviteUsedCount).toHaveBeenCalledTimes(1);
    expect(optimisticIncrementCourseInviteUsedCount).toHaveBeenCalledWith(expect.anything(), INVITE_ID, 0);
    expect(result).toMatchObject({
      success: true,
      alreadyJoined: false,
      redirectTo: '/courses/course-1/lessons?next=true'
    });
  });

  it('links the email-only roster row an audience import left behind instead of failing on a duplicate', async () => {
    vi.mocked(selectCourseInviteAcceptBundleByInviteId).mockResolvedValue(bundleWith(['a@x.com']));
    vi.mocked(getOrganizationMemberIdByOrgAndProfile).mockResolvedValue(null);
    vi.mocked(selectOrganizationMemberByOrgAndNormalizedEmail).mockResolvedValue(EMAIL_ONLY_ROSTER_ROW);
    vi.mocked(linkEmailOnlyOrganizationMember).mockResolvedValue({ id: 42 } as never);
    vi.mocked(addGroupMember).mockResolvedValue([{ id: 'member-1' }] as never);
    vi.mocked(optimisticIncrementCourseInviteUsedCount).mockResolvedValue({ id: INVITE_ID });

    const result = await acceptStudentInviteById(INVITE_ID, { id: 'u1', email: 'a@x.com', emailVerified: true });

    expect(linkEmailOnlyOrganizationMember).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ memberId: 42, organizationId: 'org-1', email: 'a@x.com', profileId: 'u1' })
    );
    expect(createOrganizationMember).not.toHaveBeenCalled();
    expect(result).toMatchObject({ success: true, alreadyJoined: false });
  });

  it('returns alreadyJoined without consuming the invite for an enrolled recipient', async () => {
    vi.mocked(selectCourseInviteAcceptBundleByInviteId).mockResolvedValue(bundleWith(['a@x.com']));
    vi.mocked(getGroupMemberByGroupAndProfile).mockResolvedValue({ id: 'member-1', roleId: 3 } as never);

    const result = await acceptStudentInviteById(INVITE_ID, { id: 'u1', email: 'a@x.com', emailVerified: true });

    expect(result).toMatchObject({ success: true, alreadyJoined: true });
    expect(addGroupMember).not.toHaveBeenCalled();
    expect(recordDirectCourseGrant).toHaveBeenCalledWith(
      expect.objectContaining({ groupmemberId: 'member-1', courseId: 'course-1', profileId: 'u1' }),
      expect.objectContaining({ source: 'INVITE' }),
      expect.anything()
    );
    expect(optimisticIncrementCourseInviteUsedCount).not.toHaveBeenCalled();
  });
});

describe('acceptStudentInvite email proof', () => {
  const UNVERIFIED_LEARNER = { id: 'u1', email: 'a@x.com', emailVerified: false };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(countInviteDistinctPreviewIps).mockResolvedValue(0);
    vi.mocked(getGroupMemberByGroupAndProfile).mockResolvedValue(null as never);
    vi.mocked(getOrganizationMemberIdByOrgAndProfile).mockResolvedValue(null);
    vi.mocked(selectOrganizationMemberByOrgAndNormalizedEmail).mockResolvedValue(EMAIL_ONLY_ROSTER_ROW);
    vi.mocked(linkEmailOnlyOrganizationMember).mockResolvedValue({ id: 42 } as never);
    vi.mocked(addGroupMember).mockResolvedValue([{ id: 'member-1' }] as never);
    vi.mocked(optimisticIncrementCourseInviteUsedCount).mockResolvedValue({ id: INVITE_ID });
  });

  it('accepts a link sent only to the learner as proof of the email', async () => {
    vi.mocked(selectCourseInviteAcceptBundleByTokenHash).mockResolvedValue(bundleWith(['a@x.com']));

    const result = await acceptStudentInvite('token', UNVERIFIED_LEARNER);

    expect(linkEmailOnlyOrganizationMember).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ success: true, alreadyJoined: false });
  });

  it('marks the account verified only when the link was sent to that email alone', async () => {
    vi.mocked(selectCourseInviteAcceptBundleByTokenHash).mockResolvedValue(bundleWith(['a@x.com']));

    await acceptStudentInvite('token', UNVERIFIED_LEARNER);

    expect(markUserAndProfileEmailVerified).toHaveBeenCalledWith('u1', expect.anything());
  });

  it('does not mark an unverified account verified from an open link', async () => {
    vi.mocked(selectCourseInviteAcceptBundleByTokenHash).mockResolvedValue(bundleWith(null));
    vi.mocked(selectOrganizationMemberByOrgAndNormalizedEmail).mockResolvedValue(null as never);

    const result = await acceptStudentInvite('token', UNVERIFIED_LEARNER);

    expect(result).toMatchObject({ success: true, alreadyJoined: false });
    expect(markUserAndProfileEmailVerified).not.toHaveBeenCalled();
  });

  it('does not mark an unverified account verified when it rejoins through an open link', async () => {
    vi.mocked(selectCourseInviteAcceptBundleByTokenHash).mockResolvedValue(bundleWith(null));
    vi.mocked(getGroupMemberByGroupAndProfile).mockResolvedValue({ id: 'member-1', roleId: 3 } as never);

    const result = await acceptStudentInvite('token', UNVERIFIED_LEARNER);

    expect(result).toMatchObject({ success: true, alreadyJoined: true });
    expect(markUserAndProfileEmailVerified).not.toHaveBeenCalled();
  });

  it('does not link the row from a link shared with other addresses', async () => {
    vi.mocked(selectCourseInviteAcceptBundleByTokenHash).mockResolvedValue(bundleWith(['a@x.com', 'b@x.com']));

    await expect(acceptStudentInvite('token', UNVERIFIED_LEARNER)).rejects.toMatchObject({
      statusCode: 403,
      code: 'EMAIL_NOT_VERIFIED'
    });
    expect(linkEmailOnlyOrganizationMember).not.toHaveBeenCalled();
  });
});

describe('listPendingCourseInvitesForAccount', () => {
  it('returns nothing without querying when the email is unverified', async () => {
    const invites = await listPendingCourseInvitesForAccount({ id: 'u1', email: 'a@x.com', emailVerified: false });

    expect(invites).toEqual([]);
    expect(getActivePendingCourseInvitesForEmail).not.toHaveBeenCalled();
  });
});
