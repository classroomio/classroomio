import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/tag', () => ({
  getCourseOrganizationId: vi.fn()
}));

vi.mock('@cio/db/queries/group', () => ({
  isCourseTeamMemberOrOrgAdmin: vi.fn(),
  getGroupMemberIdByCourseAndProfile: vi.fn(),
  linkPendingStudentGroupMembers: vi.fn()
}));

vi.mock('@cio/db/queries/course/people', () => ({
  getCourseMemberIdByEmail: vi.fn()
}));

vi.mock('@cio/db/queries/organization', () => ({
  getOrganizationMembersByNormalizedEmails: vi.fn(),
  getOrganizationMemberRoleId: vi.fn()
}));

vi.mock('@cio/db/queries/course', () => ({
  getCoursesByGroupIds: vi.fn()
}));

const TX = vi.hoisted(() => ({ client: 'transaction' }));

vi.mock('@cio/db/drizzle', () => ({
  db: { transaction: async (callback: (client: unknown) => Promise<unknown>) => callback(TX) }
}));

vi.mock('@api/services/course/compliance', () => ({
  emitComplianceEnrollmentEvents: vi.fn(),
  ensureComplianceEnrollmentRecordsForProfiles: vi.fn()
}));

vi.mock('@api/services/course/path-gate', () => ({
  assertCourseAllowsDirectStudentAdd: vi.fn()
}));

vi.mock('@api/services/organization/student-activation', () => ({
  activateOrganizationStudent: vi.fn()
}));

vi.mock('@cio/db/queries/course/invite', () => ({
  findActiveCourseInviteIdForEmail: vi.fn(),
  listCourseInviteAuditStatsForInvites: vi.fn(),
  revokeCourseInvite: vi.fn(),
  deleteCourseInvite: vi.fn()
}));

vi.mock('@api/services/course/invite-rate-limit', () => ({
  reserveCourseInviteCreation: vi.fn()
}));

vi.mock('@api/services/course/invite', () => ({
  createEmailInviteAndSend: vi.fn(),
  resolveCourseInviteContext: vi.fn()
}));

vi.mock('@api/services/product-events', () => ({
  captureLearnerInvited: vi.fn()
}));

vi.mock('@api/services/v1/courses/members', () => ({
  addCourseMemberService: vi.fn()
}));

import { ROLE } from '@cio/utils/constants';
import { ErrorCodes } from '@cio/utils/constants/error-codes';
import { getCourseOrganizationId } from '@cio/db/queries/tag';
import {
  getGroupMemberIdByCourseAndProfile,
  isCourseTeamMemberOrOrgAdmin,
  linkPendingStudentGroupMembers
} from '@cio/db/queries/group';
import { getCourseMemberIdByEmail } from '@cio/db/queries/course/people';
import { getOrganizationMemberRoleId, getOrganizationMembersByNormalizedEmails } from '@cio/db/queries/organization';
import { activateOrganizationStudent } from '@api/services/organization/student-activation';
import { getCoursesByGroupIds } from '@cio/db/queries/course';
import {
  emitComplianceEnrollmentEvents,
  ensureComplianceEnrollmentRecordsForProfiles
} from '@api/services/course/compliance';
import { assertCourseAllowsDirectStudentAdd } from '@api/services/course/path-gate';
import {
  deleteCourseInvite,
  findActiveCourseInviteIdForEmail,
  listCourseInviteAuditStatsForInvites,
  revokeCourseInvite
} from '@cio/db/queries/course/invite';
import { createEmailInviteAndSend, resolveCourseInviteContext } from '@api/services/course/invite';
import { reserveCourseInviteCreation } from '@api/services/course/invite-rate-limit';
import { AppError } from '@api/utils/errors';
import { captureLearnerInvited } from '@api/services/product-events';
import { addCourseMemberService } from '@api/services/v1/courses/members';
import type { TAutomationPrincipal } from '@api/utils/automation-principal';
import { enrollCourseStudentService } from '@api/services/v1/courses/enrollments';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const COURSE_ID = '22222222-2222-4222-8222-222222222222';
const ACTOR_ID = '33333333-3333-4333-8333-333333333333';
const MEMBER_ID = '44444444-4444-4444-8444-444444444444';
const INVITE_ID = '55555555-5555-4555-8555-555555555555';
const STUDENT_PROFILE_ID = '66666666-6666-4666-8666-666666666666';

const principal: TAutomationPrincipal = {
  automationKey: {
    id: 'key-1',
    organizationId: ORG_ID,
    createdByProfileId: ACTOR_ID,
    oauthConsentId: 'consent-1',
    type: 'zapier',
    label: 'Zapier',
    secretPrefix: 'cio_oa_',
    secretHash: 'hash',
    scopes: ['course:member:write'],
    lastUsedAt: null,
    expiresAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    revokedAt: null
  },
  oauthClientId: 'client-1'
};

const courseParam = { courseId: COURSE_ID };
const releaseInviteBudget = vi.fn();

describe('enrollCourseStudentService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(findActiveCourseInviteIdForEmail).mockResolvedValue(null);
    vi.mocked(listCourseInviteAuditStatsForInvites).mockResolvedValue([
      { inviteId: INVITE_ID, eventType: 'EMAIL_SENT', count: 1, lastAt: '2026-01-01T00:00:00.000Z' }
    ]);
    vi.mocked(reserveCourseInviteCreation).mockResolvedValue(releaseInviteBudget);
    vi.mocked(getCourseOrganizationId).mockResolvedValue(ORG_ID);
    vi.mocked(isCourseTeamMemberOrOrgAdmin).mockResolvedValue(true);
    vi.mocked(getCourseMemberIdByEmail).mockResolvedValue(null);
    vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([]);
    vi.mocked(resolveCourseInviteContext).mockResolvedValue({
      organizationId: ORG_ID,
      orgName: 'Org',
      courseName: 'Course',
      courseSlug: 'course',
      org: { siteName: 'org', customDomain: null, isCustomDomainVerified: null },
      branding: {} as never
    });
    vi.mocked(createEmailInviteAndSend).mockResolvedValue({
      created: true,
      invite: { id: INVITE_ID } as never,
      inviteId: INVITE_ID,
      sent: true,
      error: null
    });
  });

  describe('permission and course validation guards', () => {
    it('throws 401 when actorId is null', async () => {
      await expect(
        enrollCourseStudentService(
          ORG_ID,
          null,
          courseParam,
          { email: 'student@example.com', sendEmail: true, activate: false },
          principal
        )
      ).rejects.toMatchObject({
        statusCode: 401,
        code: ErrorCodes.UNAUTHORIZED
      });
    });

    it('throws 404 when the course does not belong to the organization', async () => {
      vi.mocked(getCourseOrganizationId).mockResolvedValue('different-org');

      await expect(
        enrollCourseStudentService(
          ORG_ID,
          ACTOR_ID,
          courseParam,
          { email: 'student@example.com', sendEmail: true, activate: false },
          principal
        )
      ).rejects.toMatchObject({
        statusCode: 404,
        code: ErrorCodes.COURSE_NOT_FOUND
      });
    });

    it('throws 403 when the actor cannot manage course members', async () => {
      vi.mocked(isCourseTeamMemberOrOrgAdmin).mockResolvedValue(false);

      await expect(
        enrollCourseStudentService(
          ORG_ID,
          ACTOR_ID,
          courseParam,
          { email: 'student@example.com', sendEmail: true, activate: false },
          principal
        )
      ).rejects.toMatchObject({
        statusCode: 403,
        code: ErrorCodes.FORBIDDEN
      });
    });
  });

  describe('enrollment outcomes', () => {
    it('outcome 1 (already_enrolled): returns existing member ID without inviting or re-adding', async () => {
      vi.mocked(getCourseMemberIdByEmail).mockResolvedValue(MEMBER_ID);

      const result = await enrollCourseStudentService(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { email: 'Student@Example.com ', sendEmail: true, activate: false },
        principal
      );

      expect(result).toEqual({
        status: 'already_enrolled',
        memberId: MEMBER_ID,
        inviteId: null,
        inviteLink: null,
        email: 'student@example.com'
      });
      expect(addCourseMemberService).not.toHaveBeenCalled();
      expect(createEmailInviteAndSend).not.toHaveBeenCalled();
    });

    it('staff case: throws 409 STAFF_CANNOT_ENROLL when email belongs to an admin or tutor', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([
        {
          normalizedEmail: 'tutor@example.com',
          profileId: 'profile-tutor',
          roleId: ROLE.TUTOR,
          status: 'ACTIVE',
          hasLapsedInvite: false
        }
      ]);

      await expect(
        enrollCourseStudentService(
          ORG_ID,
          ACTOR_ID,
          courseParam,
          { email: 'tutor@example.com', sendEmail: true, activate: false },
          principal
        )
      ).rejects.toMatchObject({
        statusCode: 409,
        code: ErrorCodes.STAFF_CANNOT_ENROLL
      });

      expect(addCourseMemberService).not.toHaveBeenCalled();
      expect(createEmailInviteAndSend).not.toHaveBeenCalled();
    });

    it('outcome 2 (enrolled): directly adds existing organization student', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([
        {
          normalizedEmail: 'orgstudent@example.com',
          profileId: 'profile-student',
          roleId: ROLE.STUDENT,
          status: 'ACTIVE',
          hasLapsedInvite: false
        }
      ]);
      vi.mocked(addCourseMemberService).mockResolvedValue({ id: MEMBER_ID } as never);

      const result = await enrollCourseStudentService(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { email: 'orgstudent@example.com', sendEmail: true, activate: false },
        principal
      );

      expect(result).toEqual({
        status: 'enrolled',
        memberId: MEMBER_ID,
        inviteId: null,
        inviteLink: null,
        email: 'orgstudent@example.com'
      });
      expect(addCourseMemberService).toHaveBeenCalledWith(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { email: 'orgstudent@example.com', roleId: ROLE.STUDENT, sendEmail: true },
        'public_api',
        'key-1',
        'client-1'
      );
      expect(createEmailInviteAndSend).not.toHaveBeenCalled();
    });

    it('outcome 3 (already_invited): returns existing active course invite for email not yet in organization', async () => {
      vi.mocked(findActiveCourseInviteIdForEmail).mockResolvedValue(INVITE_ID);

      const result = await enrollCourseStudentService(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { email: 'newperson@example.com', sendEmail: true, activate: false },
        principal
      );

      expect(result).toEqual({
        status: 'already_invited',
        memberId: null,
        inviteId: INVITE_ID,
        inviteLink: null,
        email: 'newperson@example.com'
      });
      expect(reserveCourseInviteCreation).not.toHaveBeenCalled();
      expect(createEmailInviteAndSend).not.toHaveBeenCalled();
      expect(captureLearnerInvited).not.toHaveBeenCalled();
      expect(addCourseMemberService).not.toHaveBeenCalled();
    });

    it('already_invited after a concurrent call created the invite: gives the invite budget back', async () => {
      vi.mocked(createEmailInviteAndSend).mockResolvedValue({
        created: false,
        invite: null,
        inviteId: INVITE_ID,
        sent: false,
        error: null
      });

      const result = await enrollCourseStudentService(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { email: 'newperson@example.com', sendEmail: true, activate: false },
        principal
      );

      expect(result).toEqual({
        status: 'already_invited',
        memberId: null,
        inviteId: INVITE_ID,
        inviteLink: null,
        email: 'newperson@example.com'
      });
      expect(createEmailInviteAndSend).toHaveBeenCalledTimes(1);
      expect(releaseInviteBudget).toHaveBeenCalledTimes(1);
      expect(captureLearnerInvited).not.toHaveBeenCalled();
      expect(addCourseMemberService).not.toHaveBeenCalled();
    });

    it('outcome 4 (invited): creates single-use course invite when student has no active invite', async () => {
      const result = await enrollCourseStudentService(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { email: 'brandnew@example.com', sendEmail: false, activate: false },
        principal
      );

      expect(result).toEqual({
        status: 'invited',
        memberId: null,
        inviteId: INVITE_ID,
        inviteLink: null,
        email: 'brandnew@example.com'
      });
      expect(createEmailInviteAndSend).toHaveBeenCalledWith(
        expect.objectContaining({
          courseId: COURSE_ID,
          createdByProfileId: ACTOR_ID,
          recipientEmail: 'brandnew@example.com',
          shouldSend: false,
          reuseActiveInvite: true
        })
      );
      expect(captureLearnerInvited).toHaveBeenCalledWith(
        expect.objectContaining({ inviteType: 'email', count: 1, courseId: COURSE_ID, source: 'public_api' })
      );
      expect(reserveCourseInviteCreation).toHaveBeenCalledWith(ACTOR_ID, COURSE_ID);
      expect(releaseInviteBudget).not.toHaveBeenCalled();
    });

    it('idempotency: successive calls return already_enrolled after enrolling', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([
        {
          normalizedEmail: 'repeat@example.com',
          profileId: 'profile-repeat',
          roleId: ROLE.STUDENT,
          status: 'ACTIVE',
          hasLapsedInvite: false
        }
      ]);
      vi.mocked(addCourseMemberService).mockResolvedValue({ id: MEMBER_ID } as never);

      const firstCall = await enrollCourseStudentService(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { email: 'repeat@example.com', sendEmail: true, activate: false },
        principal
      );
      expect(firstCall.status).toBe('enrolled');

      vi.mocked(getCourseMemberIdByEmail).mockResolvedValue(MEMBER_ID);
      const secondCall = await enrollCourseStudentService(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { email: 'repeat@example.com', sendEmail: true, activate: false },
        principal
      );
      expect(secondCall.status).toBe('already_enrolled');
      expect(secondCall.memberId).toBe(MEMBER_ID);
    });
  });

  describe('invite budget', () => {
    it('refuses a fresh email with 429 once the shared invite budget is spent, creating nothing', async () => {
      vi.mocked(reserveCourseInviteCreation).mockRejectedValue(
        new AppError(
          'Too many invite creation attempts. Please try again later.',
          ErrorCodes.COURSE_INVITE_RATE_LIMIT_EXCEEDED,
          429
        )
      );

      await expect(
        enrollCourseStudentService(
          ORG_ID,
          ACTOR_ID,
          courseParam,
          { email: 'brandnew@example.com', sendEmail: true, activate: false },
          principal
        )
      ).rejects.toMatchObject({ statusCode: 429, code: ErrorCodes.COURSE_INVITE_RATE_LIMIT_EXCEEDED });

      expect(createEmailInviteAndSend).not.toHaveBeenCalled();
      expect(captureLearnerInvited).not.toHaveBeenCalled();
    });

    it('lets repeats through when the budget is spent, without counting them', async () => {
      vi.mocked(reserveCourseInviteCreation).mockRejectedValue(
        new AppError(
          'Too many invite creation attempts. Please try again later.',
          ErrorCodes.COURSE_INVITE_RATE_LIMIT_EXCEEDED,
          429
        )
      );
      vi.mocked(findActiveCourseInviteIdForEmail).mockResolvedValue(INVITE_ID);

      const invited = await enrollCourseStudentService(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { email: 'invited@example.com', sendEmail: true, activate: false },
        principal
      );

      vi.mocked(getCourseMemberIdByEmail).mockResolvedValue(MEMBER_ID);
      const enrolled = await enrollCourseStudentService(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { email: 'enrolled@example.com', sendEmail: true, activate: false },
        principal
      );

      expect(invited.status).toBe('already_invited');
      expect(enrolled.status).toBe('already_enrolled');
      expect(reserveCourseInviteCreation).not.toHaveBeenCalled();
    });

    it('does not count enrolling an existing organization student', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([
        {
          normalizedEmail: 'orgstudent@example.com',
          profileId: 'profile-student',
          roleId: ROLE.STUDENT,
          status: 'ACTIVE',
          hasLapsedInvite: false
        }
      ]);
      vi.mocked(addCourseMemberService).mockResolvedValue({ id: MEMBER_ID } as never);

      await enrollCourseStudentService(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { email: 'orgstudent@example.com', sendEmail: true, activate: false },
        principal
      );

      expect(reserveCourseInviteCreation).not.toHaveBeenCalled();
    });

    it('rejects an archived organization student instead of enrolling them', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([
        {
          normalizedEmail: 'archived@example.com',
          profileId: 'profile-archived',
          roleId: ROLE.STUDENT,
          status: 'ARCHIVED',
          hasLapsedInvite: false
        }
      ]);

      await expect(
        enrollCourseStudentService(
          ORG_ID,
          ACTOR_ID,
          courseParam,
          { email: 'archived@example.com', sendEmail: true, activate: false },
          principal
        )
      ).rejects.toMatchObject({ statusCode: 409, code: ErrorCodes.ORG_MEMBER_ARCHIVED });

      expect(addCourseMemberService).not.toHaveBeenCalled();
      expect(reserveCourseInviteCreation).not.toHaveBeenCalled();
      expect(createEmailInviteAndSend).not.toHaveBeenCalled();
      expect(captureLearnerInvited).not.toHaveBeenCalled();
    });

    it('rejects an archived student before the existing-member shortcut', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([
        {
          normalizedEmail: 'archived@example.com',
          profileId: 'profile-archived',
          roleId: ROLE.STUDENT,
          status: 'ARCHIVED',
          hasLapsedInvite: false
        }
      ]);
      vi.mocked(getCourseMemberIdByEmail).mockResolvedValue(MEMBER_ID);

      await expect(
        enrollCourseStudentService(
          ORG_ID,
          ACTOR_ID,
          courseParam,
          { email: 'archived@example.com', sendEmail: true, activate: false },
          principal
        )
      ).rejects.toMatchObject({ statusCode: 409, code: ErrorCodes.ORG_MEMBER_ARCHIVED });

      expect(addCourseMemberService).not.toHaveBeenCalled();
      expect(createEmailInviteAndSend).not.toHaveBeenCalled();
    });

    it('gives the invite budget back when the invite context cannot be resolved', async () => {
      vi.mocked(resolveCourseInviteContext).mockRejectedValueOnce(
        new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404)
      );

      await expect(
        enrollCourseStudentService(
          ORG_ID,
          ACTOR_ID,
          courseParam,
          { email: 'brandnew@example.com', sendEmail: true, activate: false },
          principal
        )
      ).rejects.toMatchObject({ statusCode: 404 });

      expect(reserveCourseInviteCreation).toHaveBeenCalledWith(ACTOR_ID, COURSE_ID);
      expect(releaseInviteBudget).toHaveBeenCalledTimes(1);
      expect(createEmailInviteAndSend).not.toHaveBeenCalled();
    });

    it('gives the invite budget back when creating the invite throws', async () => {
      vi.mocked(createEmailInviteAndSend).mockRejectedValueOnce(new Error('db down'));

      await expect(
        enrollCourseStudentService(
          ORG_ID,
          ACTOR_ID,
          courseParam,
          { email: 'brandnew@example.com', sendEmail: true, activate: false },
          principal
        )
      ).rejects.toThrow('db down');

      expect(releaseInviteBudget).toHaveBeenCalledTimes(1);
      expect(captureLearnerInvited).not.toHaveBeenCalled();
    });

    it('revokes the fresh invite and fails when the invitation email cannot be queued', async () => {
      vi.mocked(createEmailInviteAndSend).mockResolvedValueOnce({
        created: true,
        invite: { id: INVITE_ID } as never,
        inviteId: INVITE_ID,
        sent: false,
        error: 'smtp down'
      });

      await expect(
        enrollCourseStudentService(
          ORG_ID,
          ACTOR_ID,
          courseParam,
          { email: 'brandnew@example.com', sendEmail: true, activate: false },
          principal
        )
      ).rejects.toMatchObject({ statusCode: 500, code: ErrorCodes.INTERNAL_ERROR });

      expect(revokeCourseInvite).toHaveBeenCalledWith(COURSE_ID, INVITE_ID, ACTOR_ID);
      expect(releaseInviteBudget).toHaveBeenCalledTimes(1);
      expect(captureLearnerInvited).not.toHaveBeenCalled();
    });

    it('deletes the fresh invite when revoking it fails, so a retry starts clean', async () => {
      vi.mocked(createEmailInviteAndSend).mockResolvedValueOnce({
        created: true,
        invite: { id: INVITE_ID } as never,
        inviteId: INVITE_ID,
        sent: false,
        error: 'smtp down'
      });
      vi.mocked(revokeCourseInvite).mockRejectedValueOnce(new Error('db down'));

      await expect(
        enrollCourseStudentService(
          ORG_ID,
          ACTOR_ID,
          courseParam,
          { email: 'brandnew@example.com', sendEmail: true, activate: false },
          principal
        )
      ).rejects.toMatchObject({ statusCode: 500, code: ErrorCodes.INTERNAL_ERROR });

      expect(deleteCourseInvite).toHaveBeenCalledWith(COURSE_ID, INVITE_ID);
      expect(releaseInviteBudget).toHaveBeenCalledTimes(1);
      expect(captureLearnerInvited).not.toHaveBeenCalled();
    });

    it('returns the fresh invite link so the caller can deliver it', async () => {
      vi.mocked(createEmailInviteAndSend).mockResolvedValueOnce({
        created: true,
        invite: { id: INVITE_ID, inviteLink: 'https://acme.test/invites/token' } as never,
        inviteId: INVITE_ID,
        sent: false,
        error: null
      });

      const result = await enrollCourseStudentService(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { email: 'brandnew@example.com', sendEmail: false, activate: false },
        principal
      );

      expect(result).toEqual({
        status: 'invited',
        memberId: null,
        inviteId: INVITE_ID,
        inviteLink: 'https://acme.test/invites/token',
        email: 'brandnew@example.com'
      });
    });

    it('refuses already_invited when the invite email was never queued', async () => {
      vi.mocked(findActiveCourseInviteIdForEmail).mockResolvedValue(INVITE_ID);
      vi.mocked(listCourseInviteAuditStatsForInvites).mockResolvedValue([]);

      await expect(
        enrollCourseStudentService(
          ORG_ID,
          ACTOR_ID,
          courseParam,
          { email: 'stuck@example.com', sendEmail: true, activate: false },
          principal
        )
      ).rejects.toMatchObject({ statusCode: 500, code: ErrorCodes.INTERNAL_ERROR });

      expect(createEmailInviteAndSend).not.toHaveBeenCalled();
      expect(reserveCourseInviteCreation).not.toHaveBeenCalled();
    });
  });

  describe('activate', () => {
    const activatePayload = { email: 'Paid@Example.com', sendEmail: false, activate: true };

    beforeEach(() => {
      vi.mocked(getOrganizationMemberRoleId).mockResolvedValue(ROLE.ADMIN);
      vi.mocked(activateOrganizationStudent).mockResolvedValue(STUDENT_PROFILE_ID);
      vi.mocked(getGroupMemberIdByCourseAndProfile).mockResolvedValue(null);
      vi.mocked(linkPendingStudentGroupMembers).mockResolvedValue([]);
      vi.mocked(addCourseMemberService).mockResolvedValue({ id: MEMBER_ID } as never);
      vi.mocked(getCoursesByGroupIds).mockResolvedValue([]);
      vi.mocked(assertCourseAllowsDirectStudentAdd).mockResolvedValue(undefined);
      vi.mocked(ensureComplianceEnrollmentRecordsForProfiles).mockResolvedValue({
        createdCount: 0,
        createdRecords: []
      });
    });

    function expectNothingActivated() {
      expect(activateOrganizationStudent).not.toHaveBeenCalled();
      expect(linkPendingStudentGroupMembers).not.toHaveBeenCalled();
      expect(addCourseMemberService).not.toHaveBeenCalled();
      expect(createEmailInviteAndSend).not.toHaveBeenCalled();
    }

    it.each([
      ['a course tutor', ROLE.TUTOR],
      ['an organization student', ROLE.STUDENT],
      ['someone outside the organization', null]
    ])('refuses %s with 403, creating nothing', async (_label, roleId) => {
      vi.mocked(getOrganizationMemberRoleId).mockResolvedValue(roleId as never);

      await expect(
        enrollCourseStudentService(ORG_ID, ACTOR_ID, courseParam, activatePayload, principal)
      ).rejects.toMatchObject({ statusCode: 403, code: ErrorCodes.ORG_TEAM_NOT_AUTHORIZED });

      expectNothingActivated();
    });

    it("refuses a course in another organization before checking the actor's role", async () => {
      vi.mocked(getCourseOrganizationId).mockResolvedValue('different-org');

      await expect(
        enrollCourseStudentService(ORG_ID, ACTOR_ID, courseParam, activatePayload, principal)
      ).rejects.toMatchObject({ statusCode: 404, code: ErrorCodes.COURSE_NOT_FOUND });

      expect(getOrganizationMemberRoleId).not.toHaveBeenCalled();
      expectNothingActivated();
    });

    it('passes the name through to the activation', async () => {
      await enrollCourseStudentService(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { ...activatePayload, name: 'Maya Okafor' },
        principal
      );

      expect(activateOrganizationStudent).toHaveBeenCalledWith(
        ORG_ID,
        ACTOR_ID,
        'paid@example.com',
        'public_api',
        'Maya Okafor'
      );
    });

    it('refuses a name without activate, creating nothing', async () => {
      await expect(
        enrollCourseStudentService(
          ORG_ID,
          ACTOR_ID,
          courseParam,
          { email: 'paid@example.com', sendEmail: false, activate: false, name: 'Maya Okafor' },
          principal
        )
      ).rejects.toMatchObject({ statusCode: 400, code: ErrorCodes.VALIDATION_ERROR, field: 'name' });

      expectNothingActivated();
      expect(reserveCourseInviteCreation).not.toHaveBeenCalled();
    });

    it('refuses a staff email before activating anyone', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([
        {
          normalizedEmail: 'paid@example.com',
          profileId: 'profile-tutor',
          roleId: ROLE.TUTOR,
          status: 'ACTIVE',
          hasLapsedInvite: false
        }
      ]);

      await expect(
        enrollCourseStudentService(ORG_ID, ACTOR_ID, courseParam, activatePayload, principal)
      ).rejects.toMatchObject({ statusCode: 409, code: ErrorCodes.STAFF_CANNOT_ENROLL });

      expectNothingActivated();
    });

    it('activates someone new and enrolls their profile, without an invite or the invite budget', async () => {
      const result = await enrollCourseStudentService(ORG_ID, ACTOR_ID, courseParam, activatePayload, principal);

      expect(result).toEqual({
        status: 'activated',
        memberId: MEMBER_ID,
        inviteId: null,
        inviteLink: null,
        email: 'paid@example.com'
      });
      expect(activateOrganizationStudent).toHaveBeenCalledWith(
        ORG_ID,
        ACTOR_ID,
        'paid@example.com',
        'public_api',
        undefined
      );
      expect(addCourseMemberService).toHaveBeenCalledWith(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { profileId: STUDENT_PROFILE_ID, email: 'paid@example.com', roleId: ROLE.STUDENT, sendEmail: false },
        'public_api',
        'key-1',
        'client-1'
      );
      expect(reserveCourseInviteCreation).not.toHaveBeenCalled();
      expect(createEmailInviteAndSend).not.toHaveBeenCalled();
    });

    it('activates a pending student already enrolled by email and keeps that course membership', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([
        {
          normalizedEmail: 'paid@example.com',
          profileId: null,
          roleId: ROLE.STUDENT,
          status: 'ACTIVE',
          hasLapsedInvite: false
        }
      ]);
      vi.mocked(getCourseMemberIdByEmail).mockResolvedValue(MEMBER_ID);
      vi.mocked(getGroupMemberIdByCourseAndProfile).mockResolvedValue(MEMBER_ID);

      const result = await enrollCourseStudentService(ORG_ID, ACTOR_ID, courseParam, activatePayload, principal);

      expect(result).toMatchObject({ status: 'activated', memberId: MEMBER_ID });
      expect(activateOrganizationStudent).toHaveBeenCalledOnce();
      expect(linkPendingStudentGroupMembers).toHaveBeenCalledWith(
        { organizationId: ORG_ID, email: 'paid@example.com', profileId: STUDENT_PROFILE_ID },
        TX
      );
      expect(getGroupMemberIdByCourseAndProfile).toHaveBeenCalledWith(COURSE_ID, STUDENT_PROFILE_ID, TX);
      expect(addCourseMemberService).not.toHaveBeenCalled();
      expect(ensureComplianceEnrollmentRecordsForProfiles).toHaveBeenCalledWith([COURSE_ID], [STUDENT_PROFILE_ID], TX);
    });

    it('creates compliance records for every course it links in one transaction, then announces them', async () => {
      const complianceCreated = [{ id: 'record-1' }, { id: 'record-2' }] as never[];
      vi.mocked(ensureComplianceEnrollmentRecordsForProfiles).mockResolvedValue({
        createdCount: 2,
        createdRecords: complianceCreated
      });
      vi.mocked(linkPendingStudentGroupMembers).mockResolvedValue([
        { id: MEMBER_ID, groupId: 'group-this' },
        { id: 'member-other', groupId: 'group-other' }
      ] as never);
      vi.mocked(getCoursesByGroupIds).mockResolvedValue([
        { courseId: COURSE_ID, groupId: 'group-this' },
        { courseId: 'course-other', groupId: 'group-other' }
      ] as never);
      vi.mocked(getGroupMemberIdByCourseAndProfile).mockResolvedValue(MEMBER_ID);

      await enrollCourseStudentService(ORG_ID, ACTOR_ID, courseParam, activatePayload, principal);

      expect(getCoursesByGroupIds).toHaveBeenCalledWith(['group-this', 'group-other'], TX);
      expect(ensureComplianceEnrollmentRecordsForProfiles).toHaveBeenCalledWith(
        [COURSE_ID, 'course-other'],
        [STUDENT_PROFILE_ID],
        TX
      );
      expect(emitComplianceEnrollmentEvents).toHaveBeenCalledWith(complianceCreated);
    });

    it('activates a member already in a course that has since become path-only', async () => {
      vi.mocked(assertCourseAllowsDirectStudentAdd).mockRejectedValue(
        new AppError('This course can only be accessed through a learning path', ErrorCodes.VALIDATION_ERROR, 400)
      );
      vi.mocked(getCourseMemberIdByEmail).mockResolvedValue(MEMBER_ID);
      vi.mocked(getGroupMemberIdByCourseAndProfile).mockResolvedValue(MEMBER_ID);

      const result = await enrollCourseStudentService(ORG_ID, ACTOR_ID, courseParam, activatePayload, principal);

      expect(result).toMatchObject({ status: 'activated', memberId: MEMBER_ID });
      expect(assertCourseAllowsDirectStudentAdd).not.toHaveBeenCalled();
    });

    it('refuses a path-only course for someone not in it, before activating anyone', async () => {
      vi.mocked(assertCourseAllowsDirectStudentAdd).mockRejectedValue(
        new AppError('This course can only be accessed through a learning path', ErrorCodes.VALIDATION_ERROR, 400)
      );

      await expect(
        enrollCourseStudentService(ORG_ID, ACTOR_ID, courseParam, activatePayload, principal)
      ).rejects.toMatchObject({ statusCode: 400 });

      expect(assertCourseAllowsDirectStudentAdd).toHaveBeenCalledWith(COURSE_ID);
      expectNothingActivated();
    });

    it('reports already_enrolled for an active student and repairs a course row left without their profile', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([
        {
          normalizedEmail: 'paid@example.com',
          profileId: STUDENT_PROFILE_ID,
          roleId: ROLE.STUDENT,
          status: 'ACTIVE',
          hasLapsedInvite: false
        }
      ]);
      vi.mocked(getGroupMemberIdByCourseAndProfile).mockResolvedValue(MEMBER_ID);

      const result = await enrollCourseStudentService(ORG_ID, ACTOR_ID, courseParam, activatePayload, principal);

      expect(result).toMatchObject({ status: 'already_enrolled', memberId: MEMBER_ID });
      expect(activateOrganizationStudent).not.toHaveBeenCalled();
      expect(linkPendingStudentGroupMembers).toHaveBeenCalledWith(
        { organizationId: ORG_ID, email: 'paid@example.com', profileId: STUDENT_PROFILE_ID },
        TX
      );
    });

    it('enrolls an active student who is not in the course yet', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([
        {
          normalizedEmail: 'paid@example.com',
          profileId: STUDENT_PROFILE_ID,
          roleId: ROLE.STUDENT,
          status: 'ACTIVE',
          hasLapsedInvite: false
        }
      ]);

      const result = await enrollCourseStudentService(ORG_ID, ACTOR_ID, courseParam, activatePayload, principal);

      expect(result).toMatchObject({ status: 'enrolled', memberId: MEMBER_ID });
      expect(activateOrganizationStudent).not.toHaveBeenCalled();
    });

    it('surfaces a full plan from activation without enrolling', async () => {
      vi.mocked(activateOrganizationStudent).mockRejectedValue(
        new AppError("Your plan's student limit is reached", ErrorCodes.UPGRADE_REQUIRED, 403)
      );

      await expect(
        enrollCourseStudentService(ORG_ID, ACTOR_ID, courseParam, activatePayload, principal)
      ).rejects.toMatchObject({ statusCode: 403, code: ErrorCodes.UPGRADE_REQUIRED });

      expect(addCourseMemberService).not.toHaveBeenCalled();
    });

    it('never activates when activate is false: a new email is still invited', async () => {
      const result = await enrollCourseStudentService(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { ...activatePayload, activate: false },
        principal
      );

      expect(result.status).toBe('invited');
      expect(getOrganizationMemberRoleId).not.toHaveBeenCalled();
      expect(activateOrganizationStudent).not.toHaveBeenCalled();
    });
  });
});
