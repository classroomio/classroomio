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
  getLiveStudentOrgInviteForEmail: vi.fn(),
  getOrganizationMembersByNormalizedEmails: vi.fn(),
  getOrganizationMemberRoleId: vi.fn(),
  hasOrganizationInviteEmailBeenSent: vi.fn()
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

vi.mock('@api/services/course/invite-rate-limit', () => ({
  reserveCourseInviteCreation: vi.fn()
}));

vi.mock('@api/services/course/invite', () => ({
  inviteStudentsToCourseByEmail: vi.fn()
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
import {
  getLiveStudentOrgInviteForEmail,
  getOrganizationMemberRoleId,
  getOrganizationMembersByNormalizedEmails,
  hasOrganizationInviteEmailBeenSent
} from '@cio/db/queries/organization';
import { activateOrganizationStudent } from '@api/services/organization/student-activation';
import { getCoursesByGroupIds } from '@cio/db/queries/course';
import {
  emitComplianceEnrollmentEvents,
  ensureComplianceEnrollmentRecordsForProfiles
} from '@api/services/course/compliance';
import { assertCourseAllowsDirectStudentAdd } from '@api/services/course/path-gate';
import { inviteStudentsToCourseByEmail } from '@api/services/course/invite';
import { reserveCourseInviteCreation } from '@api/services/course/invite-rate-limit';
import { AppError } from '@api/utils/errors';
import { addCourseMemberService } from '@api/services/v1/courses/members';
import type { TAutomationPrincipal } from '@api/utils/automation-principal';
import { enrollCourseStudentService } from '@api/services/v1/courses/enrollments';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const COURSE_ID = '22222222-2222-4222-8222-222222222222';
const ACTOR_ID = '33333333-3333-4333-8333-333333333333';
const MEMBER_ID = '44444444-4444-4444-8444-444444444444';
const INVITE_ID = '55555555-5555-4555-8555-555555555555';
const INVITE_LINK = 'https://acme.classroomio.com/invite/s/token';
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

function orgMember(overrides: Record<string, unknown>) {
  return {
    normalizedEmail: 'student@example.com',
    profileId: null,
    roleId: ROLE.STUDENT,
    status: 'ACTIVE',
    hasLapsedInvite: false,
    ...overrides
  } as never;
}

function inviteResult(status: string, options: { emailsFailed?: number; inviteId?: string | null } = {}) {
  const inviteId = options.inviteId === undefined ? INVITE_ID : options.inviteId;

  return {
    recipients: [
      {
        email: 'student@example.com',
        status,
        inviteId,
        inviteKind: inviteId ? 'organization' : null,
        inviteLink: inviteId ? INVITE_LINK : null
      }
    ],
    emailsSent: 0,
    emailsFailed: options.emailsFailed ?? 0,
    emailFailures: []
  } as never;
}

function enroll(sendEmail = true, email = 'student@example.com') {
  return enrollCourseStudentService(ORG_ID, ACTOR_ID, courseParam, { email, sendEmail, activate: false }, principal);
}

describe('enrollCourseStudentService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(reserveCourseInviteCreation).mockResolvedValue(releaseInviteBudget);
    vi.mocked(getCourseOrganizationId).mockResolvedValue(ORG_ID);
    vi.mocked(isCourseTeamMemberOrOrgAdmin).mockResolvedValue(true);
    vi.mocked(getCourseMemberIdByEmail).mockResolvedValue(null);
    vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([]);
    vi.mocked(getLiveStudentOrgInviteForEmail).mockResolvedValue(null);
    vi.mocked(hasOrganizationInviteEmailBeenSent).mockResolvedValue(true);
    vi.mocked(inviteStudentsToCourseByEmail).mockResolvedValue(inviteResult('invited'));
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
    it('already_enrolled: returns the existing member without inviting or re-adding', async () => {
      vi.mocked(getCourseMemberIdByEmail).mockResolvedValue(MEMBER_ID);

      const result = await enroll(true, 'Student@Example.com ');

      expect(result).toEqual({
        status: 'already_enrolled',
        memberId: MEMBER_ID,
        inviteId: null,
        inviteKind: null,
        inviteLink: null,
        email: 'student@example.com'
      });
      expect(addCourseMemberService).not.toHaveBeenCalled();
      expect(inviteStudentsToCourseByEmail).not.toHaveBeenCalled();
      expect(reserveCourseInviteCreation).not.toHaveBeenCalled();
    });

    it('enrolled: adds a student who already joined the organization directly', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([orgMember({ profileId: 'profile-1' })]);
      vi.mocked(addCourseMemberService).mockResolvedValue({ id: MEMBER_ID } as never);

      const result = await enroll();

      expect(result).toEqual({
        status: 'enrolled',
        memberId: MEMBER_ID,
        inviteId: null,
        inviteKind: null,
        inviteLink: null,
        email: 'student@example.com'
      });
      expect(addCourseMemberService).toHaveBeenCalledWith(
        ORG_ID,
        ACTOR_ID,
        courseParam,
        { email: 'student@example.com', roleId: ROLE.STUDENT, sendEmail: true },
        'public_api',
        'key-1',
        'client-1'
      );
      expect(inviteStudentsToCourseByEmail).not.toHaveBeenCalled();
      expect(reserveCourseInviteCreation).not.toHaveBeenCalled();
    });

    it('invited: puts the course on an organization invite for an email that has not joined', async () => {
      const result = await enroll();

      expect(inviteStudentsToCourseByEmail).toHaveBeenCalledWith(COURSE_ID, ACTOR_ID, ['student@example.com'], {
        sendEmail: true,
        reissue: 'when-changed',
        includeInviteLinks: true,
        source: 'public_api',
        inviteSource: 'V1_ENROLLMENT'
      });
      expect(result).toEqual({
        status: 'invited',
        memberId: null,
        inviteId: INVITE_ID,
        inviteKind: 'organization',
        inviteLink: INVITE_LINK,
        email: 'student@example.com'
      });
      expect(releaseInviteBudget).not.toHaveBeenCalled();
    });

    it('invited: merges the course into a pending member invite', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([orgMember({ profileId: null })]);

      const result = await enroll();

      expect(addCourseMemberService).not.toHaveBeenCalled();
      expect(inviteStudentsToCourseByEmail).toHaveBeenCalledTimes(1);
      expect(result).toMatchObject({ status: 'invited', inviteKind: 'organization', inviteId: INVITE_ID });
    });

    it('already_invited: a repeat changes nothing and gives the invite budget back', async () => {
      vi.mocked(inviteStudentsToCourseByEmail).mockResolvedValue(inviteResult('already_invited'));

      const result = await enroll();

      expect(hasOrganizationInviteEmailBeenSent).toHaveBeenCalledWith(INVITE_ID);
      expect(inviteStudentsToCourseByEmail).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        status: 'already_invited',
        memberId: null,
        inviteId: INVITE_ID,
        inviteKind: 'organization',
        inviteLink: INVITE_LINK,
        email: 'student@example.com'
      });
      expect(releaseInviteBudget).toHaveBeenCalledTimes(1);
    });

    it('already_invited: reissues and emails the invite when its email was never sent', async () => {
      vi.mocked(hasOrganizationInviteEmailBeenSent).mockResolvedValue(false);
      vi.mocked(inviteStudentsToCourseByEmail)
        .mockResolvedValueOnce(inviteResult('already_invited'))
        .mockResolvedValueOnce(inviteResult('invited', { inviteId: 'reissued-invite' }));

      const result = await enroll();

      expect(inviteStudentsToCourseByEmail).toHaveBeenNthCalledWith(
        2,
        COURSE_ID,
        ACTOR_ID,
        ['student@example.com'],
        expect.objectContaining({ sendEmail: true, reissue: 'always' })
      );
      expect(result).toMatchObject({ status: 'invited', inviteId: 'reissued-invite' });
      expect(releaseInviteBudget).not.toHaveBeenCalled();
    });

    it('already_invited without sendEmail: does not check or resend the email', async () => {
      vi.mocked(inviteStudentsToCourseByEmail).mockResolvedValue(inviteResult('already_invited'));

      const result = await enroll(false);

      expect(hasOrganizationInviteEmailBeenSent).not.toHaveBeenCalled();
      expect(inviteStudentsToCourseByEmail).toHaveBeenCalledTimes(1);
      expect(result.status).toBe('already_invited');
    });

    it('idempotency: a second call after enrolling reports already_enrolled', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([orgMember({ profileId: 'profile-1' })]);
      vi.mocked(addCourseMemberService).mockResolvedValue({ id: MEMBER_ID } as never);

      const first = await enroll();
      vi.mocked(getCourseMemberIdByEmail).mockResolvedValue(MEMBER_ID);
      const second = await enroll();

      expect(first.status).toBe('enrolled');
      expect(second).toMatchObject({ status: 'already_enrolled', memberId: MEMBER_ID });
      expect(addCourseMemberService).toHaveBeenCalledTimes(1);
    });

    it('staff: refuses an admin or tutor email with 409 STAFF_CANNOT_ENROLL', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([
        orgMember({ profileId: 'profile-tutor', roleId: ROLE.TUTOR })
      ]);

      await expect(enroll()).rejects.toMatchObject({ statusCode: 409, code: ErrorCodes.STAFF_CANNOT_ENROLL });
      expect(addCourseMemberService).not.toHaveBeenCalled();
      expect(inviteStudentsToCourseByEmail).not.toHaveBeenCalled();
    });

    it('archived: refuses an archived student before the existing-member shortcut', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([
        orgMember({ profileId: 'profile-1', status: 'ARCHIVED' })
      ]);
      vi.mocked(getCourseMemberIdByEmail).mockResolvedValue(MEMBER_ID);

      await expect(enroll()).rejects.toMatchObject({ statusCode: 409, code: ErrorCodes.ORG_MEMBER_ARCHIVED });
      expect(getCourseMemberIdByEmail).not.toHaveBeenCalled();
      expect(addCourseMemberService).not.toHaveBeenCalled();
    });

    it.each([
      ['is_staff', 409, ErrorCodes.STAFF_CANNOT_ENROLL],
      ['archived', 409, ErrorCodes.ORG_MEMBER_ARCHIVED],
      ['over_seat_limit', 403, ErrorCodes.UPGRADE_REQUIRED],
      ['invalid_email', 500, ErrorCodes.INTERNAL_ERROR]
    ])('maps an invite row of %s to an error and gives the budget back', async (status, statusCode, code) => {
      vi.mocked(inviteStudentsToCourseByEmail).mockResolvedValue(inviteResult(status, { inviteId: null }));

      await expect(enroll()).rejects.toMatchObject({ statusCode, code });
      expect(releaseInviteBudget).toHaveBeenCalledTimes(1);
    });

    it.each(['enrolled', 'already_enrolled'])(
      'reports %s when the student joined between the membership check and the invite',
      async (status) => {
        vi.mocked(inviteStudentsToCourseByEmail).mockResolvedValue(inviteResult(status, { inviteId: null }));
        vi.mocked(getCourseMemberIdByEmail).mockResolvedValueOnce(null).mockResolvedValueOnce(MEMBER_ID);

        await expect(enroll()).resolves.toMatchObject({
          status,
          memberId: MEMBER_ID,
          inviteId: null,
          inviteKind: null,
          inviteLink: null
        });
        expect(releaseInviteBudget).toHaveBeenCalledTimes(1);
      }
    );
  });

  describe('invite budget', () => {
    it('refuses a fresh email with 429 once the budget is spent, inviting nobody', async () => {
      vi.mocked(reserveCourseInviteCreation).mockRejectedValue(
        new AppError('Too many invites', ErrorCodes.COURSE_INVITE_RATE_LIMIT_EXCEEDED, 429)
      );

      await expect(enroll()).rejects.toMatchObject({ statusCode: 429 });
      expect(inviteStudentsToCourseByEmail).not.toHaveBeenCalled();
    });

    it('answers a repeat for a course already on the invite even once the budget is spent', async () => {
      vi.mocked(getLiveStudentOrgInviteForEmail).mockResolvedValue({
        id: INVITE_ID,
        metadata: { courseIds: [courseParam.courseId] }
      } as never);
      vi.mocked(reserveCourseInviteCreation).mockRejectedValue(
        new AppError('Too many invites', ErrorCodes.COURSE_INVITE_RATE_LIMIT_EXCEEDED, 429)
      );
      vi.mocked(inviteStudentsToCourseByEmail).mockResolvedValue(inviteResult('already_invited'));

      const result = await enroll();

      expect(result.status).toBe('already_invited');
      expect(reserveCourseInviteCreation).not.toHaveBeenCalled();
    });

    it('spends the budget when the live invite does not carry this course yet', async () => {
      vi.mocked(getLiveStudentOrgInviteForEmail).mockResolvedValue({
        id: INVITE_ID,
        metadata: { courseIds: ['another-course'] }
      } as never);

      await enroll();

      expect(reserveCourseInviteCreation).toHaveBeenCalledTimes(1);
    });

    it('does not spend the budget on an existing organization student', async () => {
      vi.mocked(getOrganizationMembersByNormalizedEmails).mockResolvedValue([orgMember({ profileId: 'profile-1' })]);
      vi.mocked(addCourseMemberService).mockResolvedValue({ id: MEMBER_ID } as never);

      await enroll();

      expect(reserveCourseInviteCreation).not.toHaveBeenCalled();
    });

    it('gives the budget back when inviting throws', async () => {
      vi.mocked(inviteStudentsToCourseByEmail).mockRejectedValue(new Error('db down'));

      await expect(enroll()).rejects.toThrow('db down');
      expect(releaseInviteBudget).toHaveBeenCalledTimes(1);
    });

    it('fails with 500 but keeps the budget spent when the invite was created and only its email failed', async () => {
      vi.mocked(inviteStudentsToCourseByEmail).mockResolvedValue(inviteResult('invited', { emailsFailed: 1 }));

      await expect(enroll()).rejects.toMatchObject({ statusCode: 500, field: 'email' });
      expect(releaseInviteBudget).not.toHaveBeenCalled();
    });

    it('fails with 500 and gives the budget back when an existing invite was kept and its email failed', async () => {
      vi.mocked(inviteStudentsToCourseByEmail).mockResolvedValue(inviteResult('already_invited', { emailsFailed: 1 }));
      vi.mocked(hasOrganizationInviteEmailBeenSent).mockResolvedValue(true);

      await expect(enroll()).rejects.toMatchObject({ statusCode: 500, field: 'email' });
      expect(releaseInviteBudget).toHaveBeenCalledTimes(1);
    });

    it('ignores email failures when sendEmail is false', async () => {
      vi.mocked(inviteStudentsToCourseByEmail).mockResolvedValue(inviteResult('invited', { emailsFailed: 1 }));

      await expect(enroll(false)).resolves.toMatchObject({ status: 'invited' });
      expect(releaseInviteBudget).not.toHaveBeenCalled();
    });

    it('fails with 500 when no recipient row comes back', async () => {
      vi.mocked(inviteStudentsToCourseByEmail).mockResolvedValue({
        recipients: [],
        emailsSent: 0,
        emailsFailed: 0,
        emailFailures: []
      });

      await expect(enroll()).rejects.toMatchObject({ statusCode: 500 });
      expect(releaseInviteBudget).toHaveBeenCalledTimes(1);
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
      expect(inviteStudentsToCourseByEmail).not.toHaveBeenCalled();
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
        inviteKind: null,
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
      expect(inviteStudentsToCourseByEmail).not.toHaveBeenCalled();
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
