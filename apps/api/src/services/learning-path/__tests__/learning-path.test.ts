import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE } from '@cio/utils/constants';
import { AppError, ErrorCodes } from '@api/utils/errors';

const mocks = vi.hoisted(() => ({
  getMemberPathLinksForCourse: vi.fn(),
  getLinkedCourseIdsInPath: vi.fn(),
  addMemberSource: vi.fn(),
  getLearningPathTagIds: vi.fn(),
  getLearningPathTagsByPathIds: vi.fn(),
  getCourseAuthors: vi.fn(),
  listLiveMemberSources: vi.fn(),
  evaluateMemberPathCourses: vi.fn(),
  getCourseMinutes: vi.fn(),
  getPathDurations: vi.fn(),
  env: { PUBLIC_IS_SELFHOSTED: undefined } as { PUBLIC_IS_SELFHOSTED?: string },
  transaction: vi.fn(),
  getLearningPathById: vi.fn(),
  getLearningPathByPublicId: vi.fn(),
  getLearningPathBySlug: vi.fn(),
  getMemberByPathAndProfile: vi.fn(),
  pathHasPrivateCourse: vi.fn(),
  lockLearningPathStateForUpdate: vi.fn(),
  lockLearningPathMemberSources: vi.fn(),
  lockOrgLearningPathMembers: vi.fn(),
  createLearningPath: vi.fn(),
  listLearningPaths: vi.fn(),
  updateLearningPath: vi.fn(),
  deleteLearningPath: vi.fn(),
  getCourseIdsInPath: vi.fn(),
  reorderLearningPathCourses: vi.fn(),
  isCourseTeamMemberOrOrgAdmin: vi.fn(),
  getPathsContainingCourseForMember: vi.fn(),
  hasLiveNonPathGrant: vi.fn(),
  getCourseCompletionStatsForProfile: vi.fn(),
  listLearningPathCourses: vi.fn(),
  enrollMember: vi.fn(),
  initializeMemberCourseProgress: vi.fn(),
  grantCourseAccess: vi.fn(),
  ensureLearningPathCourseGrants: vi.fn(),
  revokeLearningPathGrants: vi.fn(),
  updateMemberRole: vi.fn(),
  getMemberById: vi.fn(),
  revokeLearningPathGrantsForPath: vi.fn(),
  listPublicLearningPaths: vi.fn(),
  countIssuedCertificates: vi.fn(),
  countActivePathStudents: vi.fn(),
  getCourseGroupIds: vi.fn(),
  getCourseById: vi.fn(async () => [{ title: 'Course 0' }]),
  getGroupMemberIdByGroupAndProfile: vi.fn(),
  insertGroupMembersOnConflictDoNothing: vi.fn(),
  getMemberCourseProgress: vi.fn(),
  getLearningPathCertificate: vi.fn(),
  getOrganizationMemberIdByOrgAndProfile: vi.fn(),
  getUserOrgRolesMap: vi.fn(),
  createOrganizationMember: vi.fn(),
  getOrganizationById: vi.fn(),
  getProfilesByEmails: vi.fn(),
  getProfileById: vi.fn(),
  assertStudentCapacityOrThrow: vi.fn(),
  ensureComplianceEnrollmentRecordsForProfiles: vi.fn(),
  invalidateOrgStats: vi.fn(),
  createOrganizationMembers: vi.fn(),
  createOrganizationInvites: vi.fn(),
  createOrganizationInviteAudits: vi.fn(),
  getOrganizationMembersByNormalizedEmails: vi.fn(),
  revokeActiveOrganizationInvitesByEmails: vi.fn(),
  enqueueTransactionalEmail: vi.fn(),
  sendLearningPathWelcomeEmail: vi.fn(),
  supersedeStudentOrgInvites: vi.fn(),
  recordSupersedeAudits: vi.fn(),
  getStaffInvitedEmails: vi.fn(),
  orgHasCertificatesEnabled: vi.fn(),
  publishPathCourses: vi.fn()
}));

const transactionClient = { id: 'test-transaction-client' };

vi.mock('@cio/db/drizzle', () => ({
  db: {
    transaction: mocks.transaction
  }
}));

vi.mock('@cio/core/config/env', () => ({
  env: mocks.env
}));

vi.mock('@cio/db/queries/learning-path', () => ({
  getMemberPathLinksForCourse: mocks.getMemberPathLinksForCourse,
  getLinkedCourseIdsInPath: mocks.getLinkedCourseIdsInPath,
  addMemberSource: mocks.addMemberSource,
  getLearningPathTagIds: mocks.getLearningPathTagIds,
  getLearningPathTagsByPathIds: mocks.getLearningPathTagsByPathIds,
  getCourseAuthors: mocks.getCourseAuthors,
  listLiveMemberSources: mocks.listLiveMemberSources,
  countIssuedCertificates: mocks.countIssuedCertificates,
  countActivePathStudents: mocks.countActivePathStudents,
  getLearningPathById: mocks.getLearningPathById,
  getLearningPathByPublicId: mocks.getLearningPathByPublicId,
  getLearningPathBySlug: mocks.getLearningPathBySlug,
  getMemberByPathAndProfile: mocks.getMemberByPathAndProfile,
  pathHasPrivateCourse: mocks.pathHasPrivateCourse,
  lockLearningPathStateForUpdate: mocks.lockLearningPathStateForUpdate,
  lockLearningPathMemberSources: mocks.lockLearningPathMemberSources,
  lockOrgLearningPathMembers: mocks.lockOrgLearningPathMembers,
  createLearningPath: mocks.createLearningPath,
  listLearningPaths: mocks.listLearningPaths,
  updateLearningPath: mocks.updateLearningPath,
  deleteLearningPath: mocks.deleteLearningPath,
  getCourseIdsInPath: mocks.getCourseIdsInPath,
  reorderLearningPathCourses: mocks.reorderLearningPathCourses,
  getPathsContainingCourseForMember: mocks.getPathsContainingCourseForMember,
  hasLiveNonPathGrant: mocks.hasLiveNonPathGrant,
  getCourseCompletionStatsForProfile: mocks.getCourseCompletionStatsForProfile,
  listCourseCompletionStatsForProfile: async (courseIds: string[], profileId: string) => {
    const entries = await Promise.all(
      courseIds.map(
        async (courseId) => [courseId, await mocks.getCourseCompletionStatsForProfile(courseId, profileId)] as const
      )
    );

    return new Map(entries);
  },
  listLearningPathCourses: mocks.listLearningPathCourses,
  enrollMember: mocks.enrollMember,
  initializeMemberCourseProgress: mocks.initializeMemberCourseProgress,
  grantCourseAccess: mocks.grantCourseAccess,
  ensureLearningPathCourseGrants: mocks.ensureLearningPathCourseGrants,
  revokeLearningPathGrants: mocks.revokeLearningPathGrants,
  updateMemberRole: mocks.updateMemberRole,
  getMemberById: mocks.getMemberById,
  revokeLearningPathGrantsForPath: mocks.revokeLearningPathGrantsForPath,
  listPublicLearningPaths: mocks.listPublicLearningPaths,
  getMemberCourseProgress: mocks.getMemberCourseProgress,
  getLearningPathCertificate: mocks.getLearningPathCertificate
}));

vi.mock('@cio/core/services/learning-path/path-course-state', () => ({
  evaluateMemberPathCourses: mocks.evaluateMemberPathCourses
}));

vi.mock('@cio/core/services/learning-path/duration', () => ({
  getCourseMinutes: mocks.getCourseMinutes,
  getPathDurations: mocks.getPathDurations
}));

vi.mock('@cio/db/queries/group', () => ({
  isCourseTeamMemberOrOrgAdmin: mocks.isCourseTeamMemberOrOrgAdmin,
  getGroupMemberIdByGroupAndProfile: mocks.getGroupMemberIdByGroupAndProfile,
  insertGroupMembersOnConflictDoNothing: mocks.insertGroupMembersOnConflictDoNothing
}));

vi.mock('@cio/db/queries/course/course', () => ({
  getCourseGroupIds: mocks.getCourseGroupIds,
  getCourseById: mocks.getCourseById
}));

vi.mock('@cio/db/queries/organization', () => ({
  getOrganizationMemberIdByOrgAndProfile: mocks.getOrganizationMemberIdByOrgAndProfile,
  getUserOrgRolesMap: mocks.getUserOrgRolesMap,
  createOrganizationMember: mocks.createOrganizationMember,
  getOrganizationById: mocks.getOrganizationById,
  createOrganizationMembers: mocks.createOrganizationMembers,
  createOrganizationInvites: mocks.createOrganizationInvites,
  createOrganizationInviteAudits: mocks.createOrganizationInviteAudits,
  getOrganizationMembersByNormalizedEmails: mocks.getOrganizationMembersByNormalizedEmails,
  revokeActiveOrganizationInvitesByEmails: mocks.revokeActiveOrganizationInvitesByEmails
}));

vi.mock('@cio/db/queries/auth', () => ({
  getProfilesByEmails: mocks.getProfilesByEmails,
  getProfileById: mocks.getProfileById
}));

vi.mock('@cio/db/queries/limits', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@cio/db/queries/limits')>();

  return { ...actual, lockAccountRoot: vi.fn().mockResolvedValue('org-1') };
});

vi.mock('@api/services/organization/student-limit', () => ({
  assertStudentCapacityOrThrow: mocks.assertStudentCapacityOrThrow
}));

vi.mock('@api/services/course/compliance', () => ({
  ensureComplianceEnrollmentRecordsForProfiles: mocks.ensureComplianceEnrollmentRecordsForProfiles
}));

vi.mock('@cio/core/utils/redis/org-stats-cache', () => ({
  invalidateOrgStats: mocks.invalidateOrgStats
}));

vi.mock('@api/services/jobs', () => ({
  enqueueTransactionalEmail: mocks.enqueueTransactionalEmail
}));

vi.mock('@api/utils/plan-features', () => ({
  orgHasCertificatesEnabled: mocks.orgHasCertificatesEnabled
}));

vi.mock('../progress-sync-jobs', () => ({
  scheduleLearningPathProgressSync: vi.fn()
}));

const planGate = vi.hoisted(() => ({ assertLearningPathsEnabled: vi.fn() }));

vi.mock('../plan', () => planGate);

vi.mock('../publish-courses', () => ({
  publishPathCourses: mocks.publishPathCourses
}));

vi.mock('@cio/core/services/organization/supersede-invites', () => ({
  getStaffInvitedEmails: mocks.getStaffInvitedEmails,
  supersedeStudentOrgInvites: mocks.supersedeStudentOrgInvites,
  recordSupersedeAudits: mocks.recordSupersedeAudits,
  listIssuedStudentOrgInvites: (result: {
    created: { id: string; email: string; expiresAt: string }[];
    tokenByEmail: Map<string, string>;
  }) =>
    result.created.map((invite) => ({
      email: invite.email,
      inviteId: invite.id,
      token: result.tokenByEmail.get(invite.email)!,
      expiresAt: invite.expiresAt
    }))
}));

function supersedeResult(emails: string[], skippedStaff: string[] = []) {
  const created = emails.map((email) => ({ id: 'inv-1', email, expiresAt: '2026-03-01T00:00:00.000Z' }));

  return {
    revoked: [],
    created,
    unchanged: [],
    inviteByEmail: new Map(created.map((invite) => [invite.email, invite])),
    tokenByEmail: new Map(emails.map((email) => [email, 'token-1'])),
    addedCourseIdsByEmail: new Map(),
    removedCourseIdsByEmail: new Map(),
    skippedStaff
  };
}

import {
  resolveLearningPath,
  assertCanManageLearningPath,
  createLearningPathService,
  listOrgLearningPaths,
  listPublicLearningPathsService,
  getLearningPathDetail,
  updateLearningPathService,
  updateLearningPathSettingsService,
  deleteLearningPathService,
  getPublicLearningPathBySlug
} from '../learning-path';
import { assertCourseNotLockedForStudent } from '../unlock';
import { reorderPathCoursesService } from '../course-management';
import { scheduleLearningPathProgressSync } from '../progress-sync-jobs';
import { addPathMembersService, enrollProfileInLearningPath, updatePathMemberRoleService } from '../member-management';

describe('learning-path services', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback(transactionClient)
    );
    mocks.pathHasPrivateCourse.mockResolvedValue(false);
    mocks.lockLearningPathStateForUpdate.mockResolvedValue(null);
    mocks.lockLearningPathMemberSources.mockResolvedValue(undefined);
    mocks.addMemberSource.mockResolvedValue(true);
    mocks.getLearningPathTagIds.mockResolvedValue([]);
    mocks.getLearningPathTagsByPathIds.mockImplementation(
      async (pathIds: string[]) => new Map(pathIds.map((id) => [id, []]))
    );
    mocks.getCourseAuthors.mockResolvedValue(new Map());
    mocks.listLiveMemberSources.mockResolvedValue(new Map());
    mocks.getCourseMinutes.mockResolvedValue(new Map());
    mocks.getPathDurations.mockResolvedValue(new Map());
    mocks.getMemberPathLinksForCourse.mockResolvedValue([]);
    mocks.getLinkedCourseIdsInPath.mockImplementation((...args: unknown[]) => mocks.getCourseIdsInPath(...args));
    mocks.getOrganizationMemberIdByOrgAndProfile.mockResolvedValue(1);
    mocks.getUserOrgRolesMap.mockResolvedValue({});
    mocks.assertStudentCapacityOrThrow.mockResolvedValue(null);
    mocks.createOrganizationMember.mockResolvedValue({ id: 1 });
    mocks.invalidateOrgStats.mockResolvedValue(undefined);
    mocks.getProfilesByEmails.mockResolvedValue([]);
    mocks.getProfileById.mockResolvedValue(null);
    mocks.getOrganizationById.mockResolvedValue({ id: 'org-1', name: 'Org', siteName: 'org' });
    mocks.getOrganizationMembersByNormalizedEmails.mockResolvedValue([]);
    mocks.createOrganizationMembers.mockResolvedValue([]);
    mocks.createOrganizationInvites.mockResolvedValue([]);
    mocks.createOrganizationInviteAudits.mockResolvedValue([]);
    mocks.revokeActiveOrganizationInvitesByEmails.mockResolvedValue([]);
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.enqueueTransactionalEmail.mockResolvedValue(undefined);
    mocks.getStaffInvitedEmails.mockResolvedValue(new Set<string>());
    mocks.supersedeStudentOrgInvites.mockImplementation(async (_tx: unknown, input: { emails: string[] }) =>
      supersedeResult(input.emails)
    );
  });

  describe('resolveLearningPath', () => {
    it('resolves by UUID when given a 36-character UUID string', async () => {
      const mockUuid = '12345678-1234-1234-1234-123456789abc';
      const mockPath = { id: mockUuid, publicId: 'abc12345', name: 'Path 1' };
      mocks.getLearningPathById.mockResolvedValue(mockPath);

      const result = await resolveLearningPath(mockUuid);

      expect(mocks.getLearningPathById).toHaveBeenCalledWith(mockUuid, undefined);
      expect(mocks.getLearningPathByPublicId).not.toHaveBeenCalled();
      expect(result).toEqual(mockPath);
    });

    it('resolves by publicId when given an 8-character string', async () => {
      const mockPublicId = 'path8chr';
      const mockPath = { id: 'uuid-1', publicId: mockPublicId, name: 'Path 1' };
      mocks.getLearningPathByPublicId.mockResolvedValue(mockPath);

      const result = await resolveLearningPath(mockPublicId);

      expect(mocks.getLearningPathByPublicId).toHaveBeenCalledWith(mockPublicId, undefined);
      expect(mocks.getLearningPathById).not.toHaveBeenCalled();
      expect(result).toEqual(mockPath);
    });

    it('throws 404 AppError when path does not exist', async () => {
      mocks.getLearningPathByPublicId.mockResolvedValue(null);

      await expect(resolveLearningPath('nonexist')).rejects.toMatchObject({
        code: ErrorCodes.LEARNING_PATH_NOT_FOUND,
        statusCode: 404
      });
    });

    it.each(['path8chr', 'abcd1234', 'PATH8CHR'])(
      'resolves publicId %s via getLearningPathByPublicId',
      async (publicId) => {
        const mockPath = { id: 'uuid-1', publicId, name: 'Path 1' };
        mocks.getLearningPathByPublicId.mockResolvedValue(mockPath);

        const result = await resolveLearningPath(publicId);

        expect(mocks.getLearningPathByPublicId).toHaveBeenCalledWith(publicId, undefined);
        expect(result).toEqual(mockPath);
      }
    );
  });

  describe('transaction rollback', () => {
    it('surfaces INTERNAL_ERROR when transaction fails mid-way without partial persist', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: '12345678-1234-1234-1234-123456789abc',
        organizationId: 'org-1',
        isPublished: true
      });
      mocks.transaction.mockRejectedValueOnce(new Error('db connection lost'));

      await expect(
        deleteLearningPathService('12345678-1234-1234-1234-123456789abc', { 'org-1': ROLE.ADMIN })
      ).rejects.toMatchObject({ code: ErrorCodes.INTERNAL_ERROR, statusCode: 500 });
    });
  });

  describe('getPublicLearningPathBySlug', () => {
    it('resolves published paths with courses and certificate counts', async () => {
      const mockPath = {
        id: 'path-1',
        organizationId: 'org-1',
        name: 'Published Path',
        description: 'Desc',
        slug: 'published-path',
        isPublished: true
      };
      mocks.getLearningPathBySlug.mockResolvedValue(mockPath);
      mocks.listLearningPathCourses.mockResolvedValue([]);
      mocks.countIssuedCertificates.mockResolvedValue(0);
      mocks.countActivePathStudents.mockResolvedValue(7);

      const result = await getPublicLearningPathBySlug('org-1', 'published-path');

      expect(mocks.getLearningPathBySlug).toHaveBeenCalledWith('org-1', 'published-path', transactionClient);
      expect(result).toMatchObject({ id: 'path-1', courses: [], certificatesIssued: 0, totalStudents: 7 });
    });

    it('strips internal fields and the certificate email copy from public responses', async () => {
      mocks.getLearningPathBySlug.mockResolvedValue({
        id: 'path-1',
        organizationId: 'org-1',
        name: 'Published Path',
        description: 'Desc',
        slug: 'published-path',
        isPublished: true,
        createdByProfileId: 'creator-1',
        certificate: { isDownloadable: true, emailMessage: 'Congrats, completer!' }
      });
      mocks.listLearningPathCourses.mockResolvedValue([]);
      mocks.countIssuedCertificates.mockResolvedValue(0);

      const result = await getPublicLearningPathBySlug('org-1', 'published-path');

      expect(result).not.toHaveProperty('createdByProfileId');
      expect(result.certificate).toEqual({ isDownloadable: true });
    });

    it('strips the post-enrollment welcome message from public responses', async () => {
      mocks.getLearningPathBySlug.mockResolvedValue({
        id: 'path-1',
        organizationId: 'org-1',
        name: 'Published Path',
        description: 'Desc',
        slug: 'published-path',
        isPublished: true,
        welcomeEmailMessage: 'Welcome, enrolled learner!'
      });
      mocks.listLearningPathCourses.mockResolvedValue([]);
      mocks.countIssuedCertificates.mockResolvedValue(0);

      const result = await getPublicLearningPathBySlug('org-1', 'published-path');

      expect(result).not.toHaveProperty('welcomeEmailMessage');
      expect(result).toMatchObject({ id: 'path-1', name: 'Published Path' });
    });

    it('throws 404 for unpublished paths', async () => {
      mocks.getLearningPathBySlug.mockResolvedValue({
        id: 'path-1',
        organizationId: 'org-1',
        name: 'Draft Path',
        description: 'Desc',
        slug: 'draft-path',
        isPublished: false
      });

      await expect(getPublicLearningPathBySlug('org-1', 'draft-path')).rejects.toMatchObject({
        code: ErrorCodes.LEARNING_PATH_NOT_FOUND,
        statusCode: 404
      });
    });

    it('throws 404 for private paths even when published', async () => {
      mocks.getLearningPathBySlug.mockResolvedValue({
        id: 'path-1',
        organizationId: 'org-1',
        name: 'Private Path',
        description: 'Desc',
        slug: 'private-path',
        isPublished: true,
        isPrivate: true
      });

      await expect(getPublicLearningPathBySlug('org-1', 'private-path')).rejects.toMatchObject({
        code: ErrorCodes.LEARNING_PATH_NOT_FOUND,
        statusCode: 404
      });
      expect(mocks.listLearningPathCourses).not.toHaveBeenCalled();
    });

    it('throws 404 when the slug does not exist', async () => {
      mocks.getLearningPathBySlug.mockResolvedValue(null);

      await expect(getPublicLearningPathBySlug('org-1', 'missing')).rejects.toMatchObject({
        code: ErrorCodes.LEARNING_PATH_NOT_FOUND,
        statusCode: 404
      });
    });
  });

  describe('listPublicLearningPathsService', () => {
    const paginatedResult = {
      data: [{ id: 'path-1', publicId: 'AbC123Xy', name: 'Path 1', courseCount: 3 }],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 }
    };

    it('passes org, page, limit and search through to the public query', async () => {
      mocks.listPublicLearningPaths.mockResolvedValue(paginatedResult);

      const result = await listPublicLearningPathsService('org-1', {
        organizationId: 'org-1',
        page: 2,
        limit: 10,
        search: 'react'
      });

      expect(mocks.listPublicLearningPaths).toHaveBeenCalledWith(
        'org-1',
        { page: 2, limit: 10, search: 'react' },
        expect.anything()
      );
      expect(result).toEqual({
        ...paginatedResult,
        data: paginatedResult.data.map((item) => ({ ...item, tags: [], durationMinutes: null }))
      });
    });
  });

  describe('updateLearningPathService', () => {
    const mockUuid = '12345678-1234-1234-1234-123456789abc';
    const adminRoles = { 'org-1': ROLE.ADMIN };

    it('mints a public slug when a path without one is published', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI at Work',
        slug: null
      });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({ id, ...data }));

      await updateLearningPathService(mockUuid, 'user-admin', { isPublished: true }, adminRoles);

      const [, data] = mocks.updateLearningPath.mock.calls[0];
      expect(data.slug).toMatch(/^ai-at-work-\d+$/);
    });

    it('rejects enabling self-enrollment while the path includes a private course', async () => {
      mocks.getLearningPathById.mockResolvedValue({ id: mockUuid, organizationId: 'org-1', name: 'AI', slug: 'ai' });
      mocks.pathHasPrivateCourse.mockResolvedValue(true);

      await expect(
        updateLearningPathService(mockUuid, 'user-admin', { selfEnrollment: true }, adminRoles)
      ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION_ERROR, statusCode: 400 });

      expect(mocks.updateLearningPath).not.toHaveBeenCalled();
    });

    it('turns self-enrollment off when the path is made private', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        isPrivate: false,
        selfEnrollment: true
      });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({ id, ...data }));

      await updateLearningPathService(mockUuid, 'user-admin', { isPrivate: true }, adminRoles);

      const [, data] = mocks.updateLearningPath.mock.calls[0];
      expect(data).toMatchObject({ isPrivate: true, selfEnrollment: false });
    });

    it('rejects enabling self-enrollment while the path is private', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        isPrivate: true
      });

      await expect(
        updateLearningPathService(mockUuid, 'user-admin', { selfEnrollment: true }, adminRoles)
      ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION_ERROR, statusCode: 400, field: 'selfEnrollment' });

      expect(mocks.updateLearningPath).not.toHaveBeenCalled();
    });

    it('checks self-enrollment against the locked row, not the earlier read', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        isPrivate: false
      });
      mocks.lockLearningPathStateForUpdate.mockResolvedValue({ isPrivate: true, isPublished: false });

      await expect(
        updateLearningPathService(mockUuid, 'user-admin', { selfEnrollment: true }, adminRoles)
      ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION_ERROR, statusCode: 400, field: 'selfEnrollment' });

      expect(mocks.lockLearningPathStateForUpdate).toHaveBeenCalledWith(mockUuid, transactionClient);
      expect(mocks.updateLearningPath).not.toHaveBeenCalled();
    });

    it('rejects making a path private and self-enrollable in one update', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        isPrivate: false
      });

      await expect(
        updateLearningPathService(mockUuid, 'user-admin', { isPrivate: true, selfEnrollment: true }, adminRoles)
      ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION_ERROR, statusCode: 400 });
    });

    it('keeps self-enrollment off when a private path is made public again', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        isPrivate: true,
        selfEnrollment: false
      });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({ id, ...data }));

      await updateLearningPathService(mockUuid, 'user-admin', { isPrivate: false }, adminRoles);

      const [, data] = mocks.updateLearningPath.mock.calls[0];
      expect(data.isPrivate).toBe(false);
      expect(data.selfEnrollment).toBeUndefined();
    });

    it('strips unsafe markup from the welcome and certificate email HTML before storing it', async () => {
      mocks.getLearningPathById.mockResolvedValue({ id: mockUuid, organizationId: 'org-1', name: 'AI', slug: 'ai' });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({ id, ...data }));

      await updateLearningPathService(
        mockUuid,
        'user-admin',
        {
          welcomeEmailMessage: '<p>Hi</p><script>alert(1)</script>',
          certificate: { emailMessage: '<p>Done</p><img src=x onerror="alert(1)">' }
        },
        adminRoles
      );

      const [, data] = mocks.updateLearningPath.mock.calls[0];
      expect(data.welcomeEmailMessage).toContain('<p>Hi</p>');
      expect(data.welcomeEmailMessage).not.toContain('<script');
      expect(data.certificate.emailMessage).toContain('<p>Done</p>');
      expect(data.certificate.emailMessage).not.toContain('onerror');
    });

    it('keeps the existing slug when publishing', async () => {
      mocks.getLearningPathById.mockResolvedValue({ id: mockUuid, organizationId: 'org-1', name: 'AI', slug: 'ai' });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({ id, ...data }));

      await updateLearningPathService(mockUuid, 'user-admin', { isPublished: true }, adminRoles);

      const [, data] = mocks.updateLearningPath.mock.calls[0];
      expect(data.slug).toBeUndefined();
    });

    it('refuses to edit a path when the plan does not include learning paths', async () => {
      mocks.getLearningPathById.mockResolvedValue({ id: mockUuid, organizationId: 'org-1', name: 'AI', slug: 'ai' });
      planGate.assertLearningPathsEnabled.mockRejectedValueOnce(
        new AppError('Learning paths require the Growth plan or higher', ErrorCodes.UPGRADE_REQUIRED, 403)
      );

      await expect(
        updateLearningPathService(mockUuid, 'user-admin', { isPublished: true }, adminRoles)
      ).rejects.toMatchObject({ code: ErrorCodes.UPGRADE_REQUIRED, statusCode: 403 });

      expect(planGate.assertLearningPathsEnabled).toHaveBeenCalledWith('org-1');
      expect(mocks.updateLearningPath).not.toHaveBeenCalled();
    });

    it('publishes the courses in the path when an unpublished path is published', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        isPublished: false
      });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({ id, ...data }));

      await updateLearningPathService(mockUuid, 'user-admin', { isPublished: true }, adminRoles, {
        eventSource: 'public_api',
        publishCourses: true
      });

      expect(mocks.publishPathCourses).toHaveBeenCalledWith(mockUuid, 'user-admin', 'public_api');
    });

    it('saves the rest of the update, then publishes the courses, then the path', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        isPublished: false
      });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({ id, ...data }));

      const updated = await updateLearningPathService(
        mockUuid,
        'user-admin',
        { isPublished: true, name: 'AI 2' },
        adminRoles
      );

      const [firstUpdate, pathPublish] = mocks.updateLearningPath.mock.calls;
      const [savedAt, publishedPathAt] = mocks.updateLearningPath.mock.invocationCallOrder;
      const publishedCoursesAt = mocks.publishPathCourses.mock.invocationCallOrder[0];

      expect(firstUpdate[1]).toMatchObject({ name: 'AI 2', isPublished: undefined });
      expect(pathPublish[1]).toEqual({ isPublished: true });
      expect(savedAt).toBeLessThan(publishedCoursesAt);
      expect(publishedCoursesAt).toBeLessThan(publishedPathAt);
      expect(updated.isPublished).toBe(true);
    });

    it('decides whether to publish the courses first from the locked row, not the earlier read', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        isPublished: true
      });
      mocks.lockLearningPathStateForUpdate.mockResolvedValue({ isPrivate: false, isPublished: false });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({ id, ...data }));

      await updateLearningPathService(mockUuid, 'user-admin', { isPublished: true }, adminRoles);

      expect(mocks.publishPathCourses).toHaveBeenCalledWith(mockUuid, 'user-admin', 'dashboard');
      expect(mocks.updateLearningPath.mock.calls.at(-1)?.[1]).toEqual({ isPublished: true });
    });

    it('publishes no course when the rest of the update is refused', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        isPublished: false,
        isPrivate: true
      });
      mocks.lockLearningPathStateForUpdate.mockResolvedValue({ isPrivate: true, isPublished: false });

      await expect(
        updateLearningPathService(mockUuid, 'user-admin', { isPublished: true, selfEnrollment: true }, adminRoles)
      ).rejects.toMatchObject({ statusCode: 400 });

      expect(mocks.publishPathCourses).not.toHaveBeenCalled();
    });

    it('publishes only the path when the caller may not publish courses', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        isPublished: false
      });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({ id, ...data }));

      const updated = await updateLearningPathService(mockUuid, 'user-admin', { isPublished: true }, adminRoles, {
        eventSource: 'public_api',
        publishCourses: false
      });

      expect(updated.isPublished).toBe(true);
      expect(mocks.publishPathCourses).not.toHaveBeenCalled();
    });

    it('leaves course publish states alone when the path was already published', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        isPublished: true
      });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({ id, ...data }));

      await updateLearningPathService(mockUuid, 'user-admin', { isPublished: true, name: 'AI 2' }, adminRoles);

      expect(mocks.publishPathCourses).not.toHaveBeenCalled();
    });

    it('reads the publish transition from the locked row, not the earlier read', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        isPublished: false
      });
      mocks.lockLearningPathStateForUpdate.mockResolvedValue({ isPrivate: false, isPublished: true });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({
        id,
        isPublished: true,
        ...data
      }));

      await updateLearningPathService(mockUuid, 'user-admin', { name: 'AI 2' }, adminRoles);

      expect(mocks.publishPathCourses).not.toHaveBeenCalled();
    });

    it('does not publish courses when a path is unpublished or left unpublished', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        isPublished: false
      });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({
        id,
        isPublished: false,
        ...data
      }));

      await updateLearningPathService(mockUuid, 'user-admin', { name: 'AI 2' }, adminRoles);

      expect(mocks.publishPathCourses).not.toHaveBeenCalled();
    });

    it('keeps the stored certificate choice when a certificate update leaves it out', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        certificate: { isDownloadable: true, replacesCourseCertificates: true }
      });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({ id, ...data }));

      await updateLearningPathService(
        mockUuid,
        'user-admin',
        { certificate: { isDownloadable: true, theme: 'classic' } },
        adminRoles
      );

      const [, data] = mocks.updateLearningPath.mock.calls[0];
      expect(data.certificate).toEqual({ isDownloadable: true, theme: 'classic', replacesCourseCertificates: true });
    });

    it('lets a certificate update change the certificate choice', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        certificate: { isDownloadable: true, replacesCourseCertificates: true }
      });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({ id, ...data }));

      await updateLearningPathService(
        mockUuid,
        'user-admin',
        { certificate: { isDownloadable: true, replacesCourseCertificates: false } },
        adminRoles
      );

      const [, data] = mocks.updateLearningPath.mock.calls[0];
      expect(data.certificate.replacesCourseCertificates).toBe(false);
    });

    it('merges a choice-only settings update into the locked certificate, not the earlier read', async () => {
      mocks.getLearningPathById.mockResolvedValue({
        id: mockUuid,
        organizationId: 'org-1',
        name: 'AI',
        slug: 'ai',
        certificate: { isDownloadable: true, theme: 'stale', replacesCourseCertificates: false }
      });
      mocks.lockLearningPathStateForUpdate.mockResolvedValue({
        isPrivate: false,
        isPublished: false,
        certificate: { isDownloadable: true, theme: 'classic', replacesCourseCertificates: false }
      });
      mocks.updateLearningPath.mockImplementation(async (id: string, data: object) => ({ id, ...data }));

      await updateLearningPathSettingsService(mockUuid, 'user-admin', { replacesCourseCertificates: true }, adminRoles);

      const [, data] = mocks.updateLearningPath.mock.calls[0];
      expect(data.certificate).toEqual({ isDownloadable: true, theme: 'classic', replacesCourseCertificates: true });
      expect(data).not.toHaveProperty('replacesCourseCertificates');
    });
  });

  describe('deleteLearningPathService', () => {
    const mockUuid = '12345678-1234-1234-1234-123456789abc';

    it('soft-deletes via the query layer and returns the row', async () => {
      const mockPath = { id: mockUuid, organizationId: 'org-1', status: 'ACTIVE' };
      const deletedRow = { ...mockPath, status: 'DELETED' };
      mocks.getLearningPathById.mockResolvedValue(mockPath);
      mocks.deleteLearningPath.mockResolvedValue(deletedRow);
      mocks.revokeLearningPathGrantsForPath.mockResolvedValue(undefined);

      const result = await deleteLearningPathService(mockUuid, { 'org-1': ROLE.ADMIN });

      expect(mocks.deleteLearningPath).toHaveBeenCalledWith(mockUuid, transactionClient);
      expect(mocks.revokeLearningPathGrantsForPath).toHaveBeenCalledWith(mockUuid, transactionClient);
      expect(result).toEqual(deletedRow);
    });

    it('rejects non-admins', async () => {
      mocks.getLearningPathById.mockResolvedValue({ id: mockUuid, organizationId: 'org-1' });

      await expect(deleteLearningPathService(mockUuid, { 'org-1': ROLE.TUTOR })).rejects.toMatchObject({
        code: ErrorCodes.UNAUTHORIZED,
        statusCode: 403
      });
      expect(mocks.deleteLearningPath).not.toHaveBeenCalled();
      expect(mocks.revokeLearningPathGrantsForPath).not.toHaveBeenCalled();
    });

    it('surfaces grant-revocation failures instead of a half-deleted path', async () => {
      const mockPath = { id: mockUuid, organizationId: 'org-1', status: 'ACTIVE' };
      mocks.getLearningPathById.mockResolvedValue(mockPath);
      mocks.deleteLearningPath.mockResolvedValue({ ...mockPath, status: 'DELETED' });
      mocks.revokeLearningPathGrantsForPath.mockRejectedValue(new Error('grant store unavailable'));

      // Both writes share one transaction: with a real database the throw
      // rolls back the soft-delete too, so callers never observe a deleted
      // path whose grants are still live.
      await expect(deleteLearningPathService(mockUuid, { 'org-1': ROLE.ADMIN })).rejects.toMatchObject({
        code: ErrorCodes.INTERNAL_ERROR,
        statusCode: 500
      });

      expect(mocks.transaction).toHaveBeenCalledOnce();
      expect(mocks.deleteLearningPath).toHaveBeenCalledWith(mockUuid, transactionClient);
      expect(mocks.revokeLearningPathGrantsForPath).toHaveBeenCalledWith(mockUuid, transactionClient);
    });
  });

  describe('assertCanManageLearningPath', () => {
    const samplePath = {
      id: 'path-uuid-1',
      organizationId: 'org-1',
      createdByProfileId: 'author-1'
    } as import('@cio/db/types').TLearningPath;

    it('allows org admin directly without querying memberships', async () => {
      await expect(
        assertCanManageLearningPath(samplePath, 'user-admin', { 'org-1': ROLE.ADMIN })
      ).resolves.toBeUndefined();

      expect(mocks.getMemberByPathAndProfile).not.toHaveBeenCalled();
    });

    it('rejects tutor if they are path creator but not assigned as a TUTOR member', async () => {
      mocks.getMemberByPathAndProfile.mockResolvedValue(null);

      await expect(assertCanManageLearningPath(samplePath, 'author-1', { 'org-1': ROLE.TUTOR })).rejects.toThrowError(
        new AppError(
          'Only assigned tutors or organization admins can manage this learning path',
          ErrorCodes.UNAUTHORIZED,
          403
        )
      );

      expect(mocks.getMemberByPathAndProfile).toHaveBeenCalledWith('path-uuid-1', 'author-1', undefined);
    });

    it('allows tutor who is assigned as a TUTOR member of the path', async () => {
      mocks.getMemberByPathAndProfile.mockResolvedValue({
        id: 'member-1',
        roleId: ROLE.TUTOR,
        removedAt: null
      });

      await expect(
        assertCanManageLearningPath(samplePath, 'assigned-tutor', { 'org-1': ROLE.TUTOR })
      ).resolves.toBeUndefined();

      expect(mocks.getMemberByPathAndProfile).toHaveBeenCalledWith('path-uuid-1', 'assigned-tutor', undefined);
    });

    it('rejects unassigned tutor without membership lookup bypass', async () => {
      mocks.getMemberByPathAndProfile.mockResolvedValue(null);

      await expect(
        assertCanManageLearningPath(samplePath, 'random-tutor', { 'org-1': ROLE.TUTOR })
      ).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED, statusCode: 403 });
    });

    it('rejects non-team members', async () => {
      await expect(
        assertCanManageLearningPath(samplePath, 'student-user', { 'org-1': ROLE.STUDENT })
      ).rejects.toThrowError(
        new AppError('Only organization team members can manage learning paths', ErrorCodes.UNAUTHORIZED, 403)
      );
    });
  });

  describe('createLearningPathService', () => {
    it('requires organization admin role', async () => {
      await expect(
        createLearningPathService(
          'org-1',
          'tutor-1',
          { name: 'New Path', description: 'Desc' },
          { 'org-1': ROLE.TUTOR }
        )
      ).rejects.toThrowError(
        new AppError('Only organization admins can create learning paths', ErrorCodes.UNAUTHORIZED, 403)
      );
    });

    it('rejects an admin of another organization', async () => {
      await expect(
        createLearningPathService(
          'org-2',
          'admin-1',
          { name: 'New Path', description: 'Desc' },
          { 'org-1': ROLE.ADMIN }
        )
      ).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED, statusCode: 403 });
      expect(mocks.createLearningPath).not.toHaveBeenCalled();
    });

    it('trims name and description and sets isPublished to false', async () => {
      const createdPath = { id: 'new-path-id', name: 'Trimmed Path', isPublished: false };
      mocks.createLearningPath.mockResolvedValue(createdPath);
      mocks.enrollMember.mockResolvedValue({ id: 'creator-member-id' });

      const result = await createLearningPathService(
        'org-1',
        'admin-1',
        { name: '   Trimmed Path   ', description: '   Trimmed Desc   ' },
        { 'org-1': ROLE.ADMIN }
      );

      expect(mocks.createLearningPath).toHaveBeenCalledWith(
        {
          organizationId: 'org-1',
          createdByProfileId: 'admin-1',
          name: 'Trimmed Path',
          description: 'Trimmed Desc',
          isPublished: false
        },
        transactionClient
      );
      expect(mocks.enrollMember).toHaveBeenCalledWith(
        {
          learningPathId: 'new-path-id',
          profileId: 'admin-1',
          email: null,
          roleId: ROLE.TUTOR,
          status: 'NOT_STARTED'
        },
        transactionClient
      );
      expect(mocks.addMemberSource).toHaveBeenCalledWith(
        { memberId: 'creator-member-id', source: 'DIRECT' },
        transactionClient
      );
      expect(result).toEqual(createdPath);
    });

    it('refuses to create a path when the plan does not include learning paths', async () => {
      planGate.assertLearningPathsEnabled.mockRejectedValueOnce(
        new AppError('Learning paths require the Growth plan or higher', ErrorCodes.UPGRADE_REQUIRED, 403)
      );

      await expect(
        createLearningPathService(
          'org-1',
          'admin-1',
          { name: 'New Path', description: 'Desc' },
          { 'org-1': ROLE.ADMIN }
        )
      ).rejects.toMatchObject({ code: ErrorCodes.UPGRADE_REQUIRED, statusCode: 403 });

      expect(planGate.assertLearningPathsEnabled).toHaveBeenCalledWith('org-1');
      expect(mocks.createLearningPath).not.toHaveBeenCalled();
    });
  });

  describe('updatePathMemberRoleService', () => {
    const validPath = {
      id: '11111111-1111-1111-1111-111111111111',
      organizationId: 'org-1'
    };
    const studentMember = {
      id: 'member-1',
      learningPathId: validPath.id,
      profileId: 'profile-1',
      roleId: ROLE.STUDENT
    };

    it('changes a student to tutor as org admin and refreshes stats', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getMemberById.mockResolvedValue(studentMember);
      mocks.updateMemberRole.mockResolvedValue({ ...studentMember, roleId: ROLE.TUTOR });

      const result = await updatePathMemberRoleService(validPath.id, 'member-1', ROLE.TUTOR, 'admin-1', {
        'org-1': ROLE.ADMIN
      });

      expect(mocks.updateMemberRole).toHaveBeenCalledWith(
        'member-1',
        ROLE.TUTOR,
        transactionClient,
        validPath.id,
        ROLE.STUDENT
      );
      expect(result).toMatchObject({ id: 'member-1', roleId: ROLE.TUTOR });
      expect(mocks.invalidateOrgStats).toHaveBeenCalledWith('org-1');
    });

    it('rejects tutor assignment by non-admins', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getMemberById.mockResolvedValue(studentMember);
      // An assigned tutor gets past the manage check, so the tutor-role rule is what rejects.
      mocks.getMemberByPathAndProfile.mockResolvedValue({
        id: 'm-tutor-1',
        learningPathId: validPath.id,
        profileId: 'tutor-1',
        roleId: ROLE.TUTOR,
        removedAt: null
      });

      await expect(
        updatePathMemberRoleService(validPath.id, 'member-1', ROLE.TUTOR, 'tutor-1', { 'org-1': ROLE.TUTOR })
      ).rejects.toMatchObject({
        message: 'Only organization admins can assign tutor roles',
        code: ErrorCodes.UNAUTHORIZED,
        statusCode: 403
      });

      expect(mocks.updateMemberRole).not.toHaveBeenCalled();
    });

    it('throws 404 for members outside the path', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getMemberById.mockResolvedValue({ ...studentMember, learningPathId: 'other-path' });

      await expect(
        updatePathMemberRoleService(validPath.id, 'member-1', ROLE.TUTOR, 'admin-1', { 'org-1': ROLE.ADMIN })
      ).rejects.toMatchObject({ code: ErrorCodes.LEARNING_PATH_MEMBER_NOT_FOUND, statusCode: 404 });
    });

    it('a tutor demoting a tutor gets 403', async () => {
      const tutorMember = { ...studentMember, roleId: ROLE.TUTOR };
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getMemberById.mockResolvedValue(tutorMember);
      mocks.getMemberByPathAndProfile.mockResolvedValue({
        id: 'm-tutor-1',
        learningPathId: validPath.id,
        profileId: 'tutor-1',
        roleId: ROLE.TUTOR,
        removedAt: null
      });

      await expect(
        updatePathMemberRoleService(validPath.id, 'member-1', ROLE.STUDENT, 'tutor-1', { 'org-1': ROLE.TUTOR })
      ).rejects.toMatchObject({
        message: 'Only organization admins can assign tutor roles',
        code: ErrorCodes.UNAUTHORIZED,
        statusCode: 403
      });

      expect(mocks.updateMemberRole).not.toHaveBeenCalled();
    });

    it('a tutor changing an ADMIN-role member gets 403', async () => {
      const adminMember = { ...studentMember, roleId: ROLE.ADMIN };
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getMemberById.mockResolvedValue(adminMember);
      mocks.getMemberByPathAndProfile.mockResolvedValue({
        id: 'm-tutor-1',
        learningPathId: validPath.id,
        profileId: 'tutor-1',
        roleId: ROLE.TUTOR,
        removedAt: null
      });

      await expect(
        updatePathMemberRoleService(validPath.id, 'member-1', ROLE.STUDENT, 'tutor-1', { 'org-1': ROLE.TUTOR })
      ).rejects.toMatchObject({
        message: 'Only STUDENT or TUTOR roles can be changed',
        code: ErrorCodes.UNAUTHORIZED,
        statusCode: 403
      });

      expect(mocks.updateMemberRole).not.toHaveBeenCalled();
    });

    it('an org admin demoting a tutor succeeds', async () => {
      const tutorMember = { ...studentMember, roleId: ROLE.TUTOR };
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getMemberById.mockResolvedValue(tutorMember);
      mocks.updateMemberRole.mockResolvedValue({ ...tutorMember, roleId: ROLE.STUDENT });
      mocks.listLearningPathCourses.mockResolvedValue([{ id: 'pc-1', courseId: 'c-1', order: 0 }]);

      const result = await updatePathMemberRoleService(validPath.id, 'member-1', ROLE.STUDENT, 'admin-1', {
        'org-1': ROLE.ADMIN
      });

      expect(result).toMatchObject({ id: 'member-1', roleId: ROLE.STUDENT });
      expect(mocks.updateMemberRole).toHaveBeenCalledWith(
        'member-1',
        ROLE.STUDENT,
        transactionClient,
        validPath.id,
        ROLE.TUTOR
      );
      expect(mocks.invalidateOrgStats).toHaveBeenCalledWith('org-1');
    });

    it('an org admin promoting a student succeeds', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getMemberById.mockResolvedValue(studentMember);
      mocks.updateMemberRole.mockResolvedValue({ ...studentMember, roleId: ROLE.TUTOR });

      const result = await updatePathMemberRoleService(validPath.id, 'member-1', ROLE.TUTOR, 'admin-1', {
        'org-1': ROLE.ADMIN
      });

      expect(result).toMatchObject({ id: 'member-1', roleId: ROLE.TUTOR });
      expect(mocks.invalidateOrgStats).toHaveBeenCalledWith('org-1');
    });

    it('a concurrent role change gets 409 and writes no grants', async () => {
      const tutorMember = { ...studentMember, roleId: ROLE.TUTOR };
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getMemberById
        .mockResolvedValueOnce(tutorMember)
        .mockResolvedValueOnce({ ...tutorMember, roleId: ROLE.STUDENT, removedAt: null });
      mocks.updateMemberRole.mockResolvedValue(null);

      await expect(
        updatePathMemberRoleService(validPath.id, 'member-1', ROLE.STUDENT, 'admin-1', { 'org-1': ROLE.ADMIN })
      ).rejects.toMatchObject({ code: ErrorCodes.CONFLICT, statusCode: 409 });

      expect(mocks.ensureLearningPathCourseGrants).not.toHaveBeenCalled();
      expect(mocks.revokeLearningPathGrants).not.toHaveBeenCalled();
    });

    it('a tutor promoting a student gets 403', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getMemberById.mockResolvedValue(studentMember);
      mocks.getMemberByPathAndProfile.mockResolvedValue({
        id: 'm-tutor-1',
        learningPathId: validPath.id,
        profileId: 'tutor-1',
        roleId: ROLE.TUTOR,
        removedAt: null
      });

      await expect(
        updatePathMemberRoleService(validPath.id, 'member-1', ROLE.TUTOR, 'tutor-1', { 'org-1': ROLE.TUTOR })
      ).rejects.toMatchObject({
        message: 'Only organization admins can assign tutor roles',
        code: ErrorCodes.UNAUTHORIZED,
        statusCode: 403
      });

      expect(mocks.updateMemberRole).not.toHaveBeenCalled();
    });

    it('a removed member gets 404', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getMemberById.mockResolvedValue({ ...studentMember, removedAt: '2026-01-02T00:00:00.000Z' });

      await expect(
        updatePathMemberRoleService(validPath.id, 'member-1', ROLE.TUTOR, 'admin-1', { 'org-1': ROLE.ADMIN })
      ).rejects.toMatchObject({ code: ErrorCodes.LEARNING_PATH_MEMBER_NOT_FOUND, statusCode: 404 });

      expect(mocks.updateMemberRole).not.toHaveBeenCalled();
    });

    it('demoting a tutor to student writes course grants', async () => {
      const tutorMember = { ...studentMember, roleId: ROLE.TUTOR };
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getMemberById.mockResolvedValue(tutorMember);
      mocks.updateMemberRole.mockResolvedValue({ ...tutorMember, roleId: ROLE.STUDENT });
      mocks.getLinkedCourseIdsInPath.mockResolvedValue(['c-1']);

      await updatePathMemberRoleService(validPath.id, 'member-1', ROLE.STUDENT, 'admin-1', {
        'org-1': ROLE.ADMIN
      });

      expect(mocks.ensureLearningPathCourseGrants).toHaveBeenCalledWith(
        validPath.id,
        'profile-1',
        'admin-1',
        transactionClient,
        ['c-1']
      );
    });
  });

  describe('assertCourseNotLockedForStudent transaction scope', () => {
    it('passes the caller transaction to the team check and the path lookup', async () => {
      mocks.isCourseTeamMemberOrOrgAdmin.mockResolvedValue(false);

      await assertCourseNotLockedForStudent('course-1', 'profile-1', transactionClient as never);

      expect(mocks.isCourseTeamMemberOrOrgAdmin).toHaveBeenCalledWith('course-1', 'profile-1', transactionClient);
      expect(mocks.getMemberPathLinksForCourse).toHaveBeenCalledWith('course-1', 'profile-1', transactionClient);
    });
  });

  describe('listOrgLearningPaths pagination', () => {
    const paginatedResult = {
      data: [{ id: 'path-1', name: 'Path 1' }],
      pagination: { page: 2, limit: 10, total: 25, totalPages: 3 }
    };

    it('passes page, limit and search through for org admins', async () => {
      mocks.listLearningPaths.mockResolvedValue(paginatedResult);

      const result = await listOrgLearningPaths(
        'org-1',
        'admin-1',
        { 'org-1': ROLE.ADMIN },
        { page: 2, limit: 10, search: 'react' }
      );

      expect(mocks.listLearningPaths).toHaveBeenCalledWith('org-1', { page: 2, limit: 10, search: 'react' });
      expect(result).toEqual(paginatedResult);
    });

    it('scopes tutor listings to assigned paths', async () => {
      mocks.listLearningPaths.mockResolvedValue({
        data: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 }
      });

      await listOrgLearningPaths('org-1', 'tutor-1', { 'org-1': ROLE.TUTOR }, { page: 1, limit: 20 });

      expect(mocks.listLearningPaths).toHaveBeenCalledWith(
        'org-1',
        expect.objectContaining({ tutorProfileId: 'tutor-1', page: 1, limit: 20 })
      );
    });

    it('rejects non-team members', async () => {
      await expect(listOrgLearningPaths('org-1', 'student-1', { 'org-1': ROLE.STUDENT })).rejects.toMatchObject({
        code: ErrorCodes.UNAUTHORIZED,
        statusCode: 403
      });
      expect(mocks.listLearningPaths).not.toHaveBeenCalled();
    });

    it('rejects an admin of another organization', async () => {
      await expect(listOrgLearningPaths('org-2', 'admin-1', { 'org-1': ROLE.ADMIN })).rejects.toMatchObject({
        code: ErrorCodes.UNAUTHORIZED,
        statusCode: 403
      });
      expect(mocks.listLearningPaths).not.toHaveBeenCalled();
    });

    it('passes status, enrollment, completion, sort and order through for org admins', async () => {
      mocks.listLearningPaths.mockResolvedValue(paginatedResult);

      await listOrgLearningPaths(
        'org-1',
        'admin-1',
        { 'org-1': ROLE.ADMIN },
        {
          page: 1,
          limit: 20,
          search: 'react',
          status: 'published',
          enrollment: '1-49',
          completion: 'low',
          sort: 'courses',
          order: 'asc'
        }
      );

      expect(mocks.listLearningPaths).toHaveBeenCalledWith(
        'org-1',
        expect.objectContaining({
          status: 'published',
          enrollment: '1-49',
          completion: 'low',
          sort: 'courses',
          order: 'asc'
        })
      );
    });
  });

  describe('assertCourseNotLockedForStudent', () => {
    const member = { id: 'member-1', profileId: 'profile-1', enrolledAt: '2026-01-01T00:00:00.000Z' };

    function link(pathId: string, overrides: { pausedAt?: string | null; isVisible?: boolean } = {}) {
      return {
        path: { id: pathId, sequentialUnlock: true, pausedAt: overrides.pausedAt ?? null },
        member: { ...member, id: `member-${pathId}` },
        isVisible: overrides.isVisible ?? true
      };
    }

    function unlockState(isUnlocked: boolean) {
      return [{ slot: { courseId: 'course-1' }, isUnlocked }];
    }

    beforeEach(() => {
      mocks.isCourseTeamMemberOrOrgAdmin.mockResolvedValue(false);
      mocks.hasLiveNonPathGrant.mockResolvedValue(false);
    });

    it('exempts course team members and org admins', async () => {
      mocks.isCourseTeamMemberOrOrgAdmin.mockResolvedValue(true);

      await expect(assertCourseNotLockedForStudent('course-1', 'profile-1')).resolves.toBeUndefined();
      expect(mocks.getMemberPathLinksForCourse).not.toHaveBeenCalled();
    });

    it('allows access if student is not enrolled in any path containing the course', async () => {
      await expect(assertCourseNotLockedForStudent('course-1', 'profile-1')).resolves.toBeUndefined();
      expect(mocks.hasLiveNonPathGrant).not.toHaveBeenCalled();
    });

    it('allows access if student has a standalone (non-learning-path) enrollment grant', async () => {
      mocks.getMemberPathLinksForCourse.mockResolvedValue([link('path-1', { pausedAt: '2026-02-01T00:00:00.000Z' })]);
      mocks.hasLiveNonPathGrant.mockResolvedValue(true);

      await expect(assertCourseNotLockedForStudent('course-1', 'profile-1')).resolves.toBeUndefined();
      expect(mocks.evaluateMemberPathCourses).not.toHaveBeenCalled();
    });

    it('allows access when the course is unlocked in the path', async () => {
      mocks.getMemberPathLinksForCourse.mockResolvedValue([link('path-1')]);
      mocks.evaluateMemberPathCourses.mockResolvedValue(unlockState(true));

      await expect(assertCourseNotLockedForStudent('course-1', 'profile-1')).resolves.toBeUndefined();
    });

    it('throws 403 COURSE_LOCKED when the path has not unlocked the course yet', async () => {
      mocks.getMemberPathLinksForCourse.mockResolvedValue([link('path-1')]);
      mocks.evaluateMemberPathCourses.mockResolvedValue(unlockState(false));

      await expect(assertCourseNotLockedForStudent('course-1', 'profile-1')).rejects.toMatchObject({
        code: ErrorCodes.COURSE_LOCKED,
        statusCode: 403
      });
    });

    it('throws 403 LEARNING_PATH_PAUSED when every path holding the course is paused', async () => {
      mocks.getMemberPathLinksForCourse.mockResolvedValue([link('path-1', { pausedAt: '2026-02-01T00:00:00.000Z' })]);

      await expect(assertCourseNotLockedForStudent('course-1', 'profile-1')).rejects.toMatchObject({
        code: ErrorCodes.LEARNING_PATH_PAUSED,
        statusCode: 403
      });
      expect(mocks.evaluateMemberPathCourses).not.toHaveBeenCalled();
    });

    it('throws 403 LEARNING_PATH_COURSE_HIDDEN when the course is hidden in the path', async () => {
      mocks.getMemberPathLinksForCourse.mockResolvedValue([link('path-1', { isVisible: false })]);

      await expect(assertCourseNotLockedForStudent('course-1', 'profile-1')).rejects.toMatchObject({
        code: ErrorCodes.LEARNING_PATH_COURSE_HIDDEN,
        statusCode: 403
      });
    });

    it('allows access through another path that is open even when one path is paused', async () => {
      mocks.getMemberPathLinksForCourse.mockResolvedValue([
        link('path-1', { pausedAt: '2026-02-01T00:00:00.000Z' }),
        link('path-2')
      ]);
      mocks.evaluateMemberPathCourses.mockResolvedValue(unlockState(true));

      await expect(assertCourseNotLockedForStudent('course-1', 'profile-1')).resolves.toBeUndefined();
    });

    it('opens a course the learner already completed even when an earlier course is unfinished', async () => {
      mocks.getMemberPathLinksForCourse.mockResolvedValue([link('path-1')]);
      mocks.evaluateMemberPathCourses.mockResolvedValue(unlockState(true));

      await expect(assertCourseNotLockedForStudent('course-1', 'profile-1')).resolves.toBeUndefined();
    });

    it('evaluates the locking path once when the course is locked', async () => {
      mocks.getMemberPathLinksForCourse.mockResolvedValue([link('path-1')]);
      mocks.evaluateMemberPathCourses.mockResolvedValue(unlockState(false));

      await expect(assertCourseNotLockedForStudent('course-1', 'profile-1')).rejects.toMatchObject({
        code: ErrorCodes.COURSE_LOCKED
      });
      expect(mocks.evaluateMemberPathCourses).toHaveBeenCalledTimes(1);
    });
  });

  describe('reorderPathCoursesService', () => {
    const validPath = {
      id: '11111111-1111-1111-1111-111111111111',
      organizationId: 'org-1'
    };

    it('throws 400 INVALID_COURSE_IN_PATH if submitted courseIds do not match existing courses in path', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getLinkedCourseIdsInPath.mockResolvedValue(['c1', 'c2', 'c3']);

      await expect(
        reorderPathCoursesService(validPath.id, ['c1', 'c2'], 'admin-1', { 'org-1': ROLE.ADMIN })
      ).rejects.toThrowError(new AppError('Invalid course in path', ErrorCodes.INVALID_COURSE_IN_PATH, 400));
    });

    it('reorders courses and updates courseOrderSetAt in a transaction', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getLinkedCourseIdsInPath.mockResolvedValue(['c1', 'c2', 'c3']);

      const result = await reorderPathCoursesService(validPath.id, ['c3', 'c1', 'c2'], 'admin-1', {
        'org-1': ROLE.ADMIN
      });

      expect(mocks.transaction).toHaveBeenCalledOnce();
      expect(mocks.reorderLearningPathCourses).toHaveBeenCalledWith(
        validPath.id,
        ['c3', 'c1', 'c2'],
        transactionClient
      );
      expect(mocks.updateLearningPath).toHaveBeenCalledWith(
        validPath.id,
        expect.objectContaining({ courseOrderSetAt: expect.any(String) }),
        transactionClient
      );
      expect(result).toEqual({ reordered: true });
      // With sequential unlock, the new order changes which courses are locked.
      expect(vi.mocked(scheduleLearningPathProgressSync)).toHaveBeenCalledWith({ pathId: validPath.id });
    });
  });

  describe('addPathMembersService', () => {
    const validPath = {
      id: '11111111-1111-1111-1111-111111111111',
      organizationId: 'org-1',
      sequentialUnlock: false
    };

    it('rejects tutor trying to assign ROLE.TUTOR to a member', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getMemberByPathAndProfile.mockResolvedValue({
        id: 'caller-member',
        roleId: ROLE.TUTOR,
        removedAt: null
      });

      await expect(
        addPathMembersService(
          validPath.id,
          { members: [{ profileId: '00000000-0000-0000-0000-000000000002', roleId: ROLE.TUTOR }] },
          'caller-tutor',
          { 'org-1': ROLE.TUTOR }
        )
      ).rejects.toThrowError(
        new AppError('Only organization admins can assign tutor roles', ErrorCodes.UNAUTHORIZED, 403)
      );
    });

    it('rejects a tutor re-adding an existing co-tutor as a student', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getMemberByPathAndProfile.mockImplementation(async (_pathId: string, profileId: string) =>
        profileId === 'caller-tutor'
          ? { id: 'caller-member', roleId: ROLE.TUTOR, removedAt: null }
          : { id: 'co-tutor-member', roleId: ROLE.TUTOR, removedAt: null }
      );

      await expect(
        addPathMembersService(
          validPath.id,
          { members: [{ profileId: '00000000-0000-0000-0000-000000000002', roleId: ROLE.STUDENT }] },
          'caller-tutor',
          { 'org-1': ROLE.TUTOR }
        )
      ).rejects.toMatchObject({ statusCode: 403 });

      expect(mocks.enrollMember).not.toHaveBeenCalled();
    });

    it('allows org admin to assign ROLE.TUTOR on the path without granting course access', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.listLearningPathCourses.mockResolvedValue([{ id: 'pc-1', courseId: 'c-1', order: 0 }]);
      mocks.enrollMember.mockResolvedValue({ id: 'm-2', roleId: ROLE.TUTOR });

      const result = await addPathMembersService(
        validPath.id,
        { members: [{ profileId: '00000000-0000-0000-0000-000000000002', roleId: ROLE.TUTOR }] },
        'admin-1',
        { 'org-1': ROLE.ADMIN }
      );

      expect(mocks.enrollMember).toHaveBeenCalledWith(
        expect.objectContaining({ roleId: ROLE.TUTOR }),
        transactionClient
      );
      expect(mocks.ensureLearningPathCourseGrants).not.toHaveBeenCalled();
      expect(result).toMatchObject({ mode: 'completed', requested: 1 });
      expect(result.mode === 'completed' ? result.members : []).toHaveLength(1);
    });

    it('invites email-only members without a profile via org invite instead of throwing', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getProfilesByEmails.mockResolvedValue([]);
      mocks.getOrganizationById.mockResolvedValue({ id: 'org-1', name: 'Org', siteName: 'org' });
      mocks.getOrganizationMembersByNormalizedEmails.mockResolvedValue([]);
      mocks.createOrganizationInvites.mockResolvedValue([{ id: 'inv-1', email: 'pending@test.dev' }]);

      const result = await addPathMembersService(
        validPath.id,
        { members: [{ email: 'pending@test.dev', roleId: ROLE.STUDENT }] },
        'admin-1',
        { 'org-1': ROLE.ADMIN }
      );

      expect(mocks.enrollMember).not.toHaveBeenCalled();
      expect(mocks.supersedeStudentOrgInvites).toHaveBeenCalledWith(
        transactionClient,
        expect.objectContaining({
          orgId: 'org-1',
          emails: ['pending@test.dev'],
          invitedByProfileId: 'admin-1',
          source: 'LEARNING_PATH_MANUAL_ADD',
          pathIds: [validPath.id]
        })
      );
      expect(mocks.enqueueTransactionalEmail).toHaveBeenCalledWith(
        'studentLearningPathInvite',
        expect.objectContaining({
          to: 'pending@test.dev',
          idempotencyKey: 'learning-path-manual-invite:inv-1'
        })
      );
      expect(result).toMatchObject({ mode: 'completed', requested: 1 });
      expect(result.mode === 'completed' ? result.members : []).toHaveLength(0);
    });

    it('writes no student member row for an email with a pending staff invite', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getProfilesByEmails.mockResolvedValue([]);
      mocks.getOrganizationMembersByNormalizedEmails.mockResolvedValue([]);
      // Both the up-front seat count and the invite transaction see the staff invite.
      mocks.getStaffInvitedEmails.mockResolvedValue(new Set(['staff@test.dev']));
      mocks.supersedeStudentOrgInvites.mockResolvedValueOnce(supersedeResult([], ['staff@test.dev']));

      await addPathMembersService(
        validPath.id,
        { members: [{ email: 'staff@test.dev', roleId: ROLE.STUDENT }] },
        'admin-1',
        { 'org-1': ROLE.ADMIN }
      );

      expect(mocks.createOrganizationMembers).not.toHaveBeenCalled();
      expect(mocks.enqueueTransactionalEmail).not.toHaveBeenCalled();
    });

    it('resolves email-only members to an existing profile and enrolls directly', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);
      mocks.getProfilesByEmails.mockResolvedValue([{ id: 'profile-found', email: 'found@test.dev' }]);
      mocks.getMemberByPathAndProfile.mockResolvedValue(null);
      mocks.listLearningPathCourses.mockResolvedValue([]);
      mocks.getLinkedCourseIdsInPath.mockResolvedValue([]);
      mocks.enrollMember.mockResolvedValue({ id: 'm-found', roleId: ROLE.STUDENT });

      const result = await addPathMembersService(
        validPath.id,
        { members: [{ email: 'found@test.dev', roleId: ROLE.STUDENT }] },
        'admin-1',
        { 'org-1': ROLE.ADMIN }
      );

      expect(mocks.enrollMember).toHaveBeenCalledWith(
        expect.objectContaining({ profileId: 'profile-found' }),
        transactionClient
      );
      expect(mocks.createOrganizationInvites).not.toHaveBeenCalled();
      expect(mocks.ensureComplianceEnrollmentRecordsForProfiles).toHaveBeenCalledWith([], ['profile-found']);
      expect(result).toMatchObject({ mode: 'completed', requested: 1 });
      expect(result.mode === 'completed' ? result.members : []).toHaveLength(1);
    });

    it('rejects email-only tutor adds without an account', async () => {
      mocks.getLearningPathById.mockResolvedValue(validPath);

      await expect(
        addPathMembersService(validPath.id, { members: [{ email: 'tutor@test.dev', roleId: ROLE.TUTOR }] }, 'admin-1', {
          'org-1': ROLE.ADMIN
        })
      ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION_ERROR, statusCode: 400 });

      expect(mocks.enrollMember).not.toHaveBeenCalled();
      expect(mocks.createOrganizationInvites).not.toHaveBeenCalled();
    });
  });

  describe('enrollProfileInLearningPath', () => {
    const alwaysGrantPath = {
      id: '11111111-1111-1111-1111-111111111111',
      organizationId: 'org-1',
      sequentialUnlock: true
    };

    it('enrolls the profile, initializes progress and always grants courses as STUDENT', async () => {
      mocks.listLearningPathCourses.mockResolvedValue([{ id: 'pc-1', courseId: 'c-1', order: 0 }]);
      mocks.enrollMember.mockResolvedValue({ id: 'm-9', roleId: ROLE.STUDENT });

      const member = await enrollProfileInLearningPath(
        alwaysGrantPath,
        { profileId: 'profile-9', email: 'nine@test.dev', roleId: ROLE.STUDENT, grantedByProfileId: 'admin-1' },
        transactionClient as never
      );

      expect(member).toEqual({ id: 'm-9', roleId: ROLE.STUDENT });
      expect(mocks.enrollMember).toHaveBeenCalledWith(
        expect.objectContaining({
          learningPathId: alwaysGrantPath.id,
          profileId: 'profile-9',
          email: 'nine@test.dev',
          roleId: ROLE.STUDENT
        }),
        transactionClient
      );
      expect(mocks.initializeMemberCourseProgress).toHaveBeenCalledWith(
        'm-9',
        [{ id: 'pc-1', order: 0 }],
        true,
        transactionClient
      );
      expect(mocks.ensureLearningPathCourseGrants).toHaveBeenCalledWith(
        alwaysGrantPath.id,
        'profile-9',
        'admin-1',
        transactionClient,
        ['c-1']
      );
    });

    it('always grants path courses to students', async () => {
      mocks.listLearningPathCourses.mockResolvedValue([{ id: 'pc-1', courseId: 'c-1', order: 0 }]);
      mocks.enrollMember.mockResolvedValue({ id: 'm-10', roleId: ROLE.STUDENT });

      await enrollProfileInLearningPath(
        { ...alwaysGrantPath },
        { profileId: 'profile-10', roleId: ROLE.STUDENT },
        transactionClient as never
      );

      expect(mocks.initializeMemberCourseProgress).toHaveBeenCalled();
      expect(mocks.ensureLearningPathCourseGrants).toHaveBeenCalledWith(
        alwaysGrantPath.id,
        'profile-10',
        undefined,
        transactionClient,
        ['c-1']
      );
    });

    it('never grants path courses to tutors', async () => {
      mocks.listLearningPathCourses.mockResolvedValue([{ id: 'pc-1', courseId: 'c-1', order: 0 }]);
      mocks.enrollMember.mockResolvedValue({ id: 'm-14', roleId: ROLE.TUTOR });

      await enrollProfileInLearningPath(
        alwaysGrantPath,
        { profileId: 'profile-14', roleId: ROLE.TUTOR },
        transactionClient as never
      );

      expect(mocks.initializeMemberCourseProgress).toHaveBeenCalled();
      expect(mocks.ensureLearningPathCourseGrants).not.toHaveBeenCalled();
    });

    it('creates org membership with quota check for new STUDENT profiles', async () => {
      mocks.getOrganizationMemberIdByOrgAndProfile.mockResolvedValue(null);
      mocks.getUserOrgRolesMap.mockResolvedValue({});
      mocks.listLearningPathCourses.mockResolvedValue([]);
      mocks.enrollMember.mockResolvedValue({ id: 'm-11', roleId: ROLE.STUDENT });

      await enrollProfileInLearningPath(
        alwaysGrantPath,
        { profileId: 'profile-11', roleId: ROLE.STUDENT },
        transactionClient as never
      );

      expect(mocks.assertStudentCapacityOrThrow).toHaveBeenCalledWith(
        'org-1',
        [{ profileId: 'profile-11' }],
        transactionClient
      );
      expect(mocks.createOrganizationMember).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: 'org-1', profileId: 'profile-11', roleId: ROLE.STUDENT }),
        transactionClient
      );
    });

    it('checks the quota for the profile it stores, not a submitted email', async () => {
      mocks.getOrganizationMemberIdByOrgAndProfile.mockResolvedValue(null);
      mocks.getUserOrgRolesMap.mockResolvedValue({});
      mocks.listLearningPathCourses.mockResolvedValue([]);
      mocks.enrollMember.mockResolvedValue({ id: 'm-15', roleId: ROLE.STUDENT });

      await enrollProfileInLearningPath(
        alwaysGrantPath,
        { profileId: 'profile-15', email: 'pending-seat@example.com', roleId: ROLE.STUDENT },
        transactionClient as never
      );

      expect(mocks.assertStudentCapacityOrThrow).toHaveBeenCalledWith(
        'org-1',
        [{ profileId: 'profile-15' }],
        transactionClient
      );
    });

    it('self-hosted skips STUDENT org membership when the profile is already an org team member', async () => {
      mocks.env.PUBLIC_IS_SELFHOSTED = 'true';
      mocks.getOrganizationMemberIdByOrgAndProfile.mockResolvedValue(null);
      mocks.getUserOrgRolesMap.mockResolvedValue({ 'other-org': ROLE.ADMIN });
      mocks.listLearningPathCourses.mockResolvedValue([]);
      mocks.enrollMember.mockResolvedValue({ id: 'm-12', roleId: ROLE.STUDENT });

      try {
        await enrollProfileInLearningPath(
          alwaysGrantPath,
          { profileId: 'profile-12', roleId: ROLE.STUDENT },
          transactionClient as never
        );

        expect(mocks.getUserOrgRolesMap).toHaveBeenCalledWith('profile-12', transactionClient);
        expect(mocks.createOrganizationMember).not.toHaveBeenCalled();
        expect(mocks.assertStudentCapacityOrThrow).not.toHaveBeenCalled();
        expect(mocks.enrollMember).toHaveBeenCalled();
      } finally {
        mocks.env.PUBLIC_IS_SELFHOSTED = undefined;
      }
    });

    it('self-hosted creates the STUDENT org row for a normal student, after the student-limit check', async () => {
      mocks.env.PUBLIC_IS_SELFHOSTED = 'true';
      mocks.getOrganizationMemberIdByOrgAndProfile.mockResolvedValue(null);
      mocks.getUserOrgRolesMap.mockResolvedValue({});
      mocks.listLearningPathCourses.mockResolvedValue([]);
      mocks.enrollMember.mockResolvedValue({ id: 'm-14', roleId: ROLE.STUDENT });

      try {
        await enrollProfileInLearningPath(
          alwaysGrantPath,
          { profileId: 'profile-14', roleId: ROLE.STUDENT },
          transactionClient as never
        );

        expect(mocks.assertStudentCapacityOrThrow).toHaveBeenCalledWith(
          'org-1',
          [{ profileId: 'profile-14' }],
          transactionClient
        );
        expect(mocks.createOrganizationMember).toHaveBeenCalledWith(
          expect.objectContaining({ organizationId: 'org-1', profileId: 'profile-14', roleId: ROLE.STUDENT }),
          transactionClient
        );
        expect(mocks.assertStudentCapacityOrThrow.mock.invocationCallOrder[0]).toBeLessThan(
          mocks.createOrganizationMember.mock.invocationCallOrder[0]
        );
      } finally {
        mocks.env.PUBLIC_IS_SELFHOSTED = undefined;
      }
    });

    it('cloud creates the student org row even for org team members elsewhere', async () => {
      mocks.env.PUBLIC_IS_SELFHOSTED = undefined;
      mocks.getOrganizationMemberIdByOrgAndProfile.mockResolvedValue(null);
      mocks.getUserOrgRolesMap.mockResolvedValue({ 'other-org': ROLE.ADMIN });
      mocks.listLearningPathCourses.mockResolvedValue([]);
      mocks.enrollMember.mockResolvedValue({ id: 'm-12', roleId: ROLE.STUDENT });

      await enrollProfileInLearningPath(
        alwaysGrantPath,
        { profileId: 'profile-12', roleId: ROLE.STUDENT },
        transactionClient as never
      );

      expect(mocks.getUserOrgRolesMap).not.toHaveBeenCalled();
      expect(mocks.createOrganizationMember).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: 'org-1', profileId: 'profile-12', roleId: ROLE.STUDENT }),
        transactionClient
      );
    });

    it('skips org membership entirely for TUTOR enrollments', async () => {
      mocks.listLearningPathCourses.mockResolvedValue([]);
      mocks.enrollMember.mockResolvedValue({ id: 'm-13', roleId: ROLE.TUTOR });

      await enrollProfileInLearningPath(
        alwaysGrantPath,
        { profileId: 'profile-13', roleId: ROLE.TUTOR },
        transactionClient as never
      );

      expect(mocks.getOrganizationMemberIdByOrgAndProfile).not.toHaveBeenCalled();
      expect(mocks.createOrganizationMember).not.toHaveBeenCalled();
    });
  });

  describe('getLearningPathDetail and updateLearningPathService', () => {
    const testPath = {
      id: '550e8400-e29b-41d4-a716-446655440000',
      publicId: 'LP123456',
      organizationId: 'org-1',
      name: 'Test Path',
      isPublished: true
    };

    it('returns path detail with courses and certificatesIssued count', async () => {
      mocks.getLearningPathById.mockResolvedValue(testPath);
      mocks.listLearningPathCourses.mockResolvedValue([{ id: 'c-1', title: 'Course 1' }]);
      mocks.countIssuedCertificates.mockResolvedValue(5);
      mocks.countActivePathStudents.mockResolvedValue(12);

      const result = await getLearningPathDetail(testPath.id, 'user-1', { 'org-1': ROLE.ADMIN });

      expect(mocks.listLearningPathCourses).toHaveBeenCalledWith(testPath.id, transactionClient, {
        includeHidden: true
      });
      expect(result.certificatesIssued).toBe(5);
      expect(result.courses).toHaveLength(1);
      expect(result.totalStudents).toBe(12);
      expect(mocks.countIssuedCertificates).toHaveBeenCalledWith(testPath.id, transactionClient);
      expect(mocks.countActivePathStudents).toHaveBeenCalledWith(testPath.id, transactionClient);
    });

    it('returns certificatesIssued for an assigned path tutor', async () => {
      mocks.getLearningPathById.mockResolvedValue(testPath);
      mocks.listLearningPathCourses.mockResolvedValue([]);
      mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'tutor-m', roleId: ROLE.TUTOR, removedAt: null });
      mocks.countIssuedCertificates.mockResolvedValue(3);

      const result = await getLearningPathDetail(testPath.id, 'tutor-1', { 'org-1': ROLE.TUTOR });

      expect(result.certificatesIssued).toBe(3);
      expect(mocks.countIssuedCertificates).toHaveBeenCalled();
    });

    it('hides certificatesIssued from enrolled students', async () => {
      mocks.getLearningPathById.mockResolvedValue(testPath);
      mocks.listLearningPathCourses.mockResolvedValue([]);

      const result = await getLearningPathDetail(testPath.id, 'student-1', { 'org-1': ROLE.STUDENT });

      expect(result.certificatesIssued).toBe(0);
      expect(mocks.countIssuedCertificates).not.toHaveBeenCalled();
      expect(mocks.listLearningPathCourses).toHaveBeenCalledWith(testPath.id, transactionClient, {
        includeHidden: false
      });
    });

    it('hides a private path from students who are not members', async () => {
      mocks.getLearningPathById.mockResolvedValue({ ...testPath, isPrivate: true });
      mocks.getMemberByPathAndProfile.mockResolvedValue(null);

      await expect(getLearningPathDetail(testPath.id, 'student-1', { 'org-1': ROLE.STUDENT })).rejects.toMatchObject({
        code: ErrorCodes.LEARNING_PATH_NOT_FOUND,
        statusCode: 404
      });
      expect(mocks.listLearningPathCourses).not.toHaveBeenCalled();
    });

    it('hides a private path from tutors who are not assigned to it', async () => {
      mocks.getLearningPathById.mockResolvedValue({ ...testPath, isPrivate: true });
      mocks.getMemberByPathAndProfile.mockResolvedValue(null);

      await expect(getLearningPathDetail(testPath.id, 'tutor-2', { 'org-1': ROLE.TUTOR })).rejects.toMatchObject({
        code: ErrorCodes.LEARNING_PATH_NOT_FOUND,
        statusCode: 404
      });
    });

    it('shows a private path to its enrolled students', async () => {
      mocks.getLearningPathById.mockResolvedValue({ ...testPath, isPrivate: true });
      mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', roleId: ROLE.STUDENT, removedAt: null });
      mocks.listLearningPathCourses.mockResolvedValue([]);

      const result = await getLearningPathDetail(testPath.id, 'student-1', { 'org-1': ROLE.STUDENT });

      expect(result.id).toBe(testPath.id);
    });

    it('shows a private path to an org tutor enrolled in it as a student, without team counts', async () => {
      mocks.getLearningPathById.mockResolvedValue({ ...testPath, isPrivate: true });
      mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-2', roleId: ROLE.STUDENT, removedAt: null });
      mocks.listLearningPathCourses.mockResolvedValue([]);

      const result = await getLearningPathDetail(testPath.id, 'tutor-3', { 'org-1': ROLE.TUTOR });

      expect(result.id).toBe(testPath.id);
      expect(result.certificatesIssued).toBe(0);
      expect(mocks.countIssuedCertificates).not.toHaveBeenCalled();
    });

    it('hides a private path from removed members', async () => {
      mocks.getLearningPathById.mockResolvedValue({ ...testPath, isPrivate: true });
      mocks.getMemberByPathAndProfile.mockResolvedValue({
        id: 'm-3',
        roleId: ROLE.STUDENT,
        removedAt: '2026-01-01T00:00:00.000Z'
      });

      await expect(getLearningPathDetail(testPath.id, 'student-2', { 'org-1': ROLE.STUDENT })).rejects.toMatchObject({
        statusCode: 404
      });
    });

    it('hides an unpublished path from its student members, as for an unpublished course', async () => {
      mocks.getLearningPathById.mockResolvedValue({ ...testPath, isPublished: false });
      mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-1', roleId: ROLE.STUDENT, removedAt: null });

      await expect(getLearningPathDetail(testPath.id, 'student-1', { 'org-1': ROLE.STUDENT })).rejects.toMatchObject({
        code: ErrorCodes.LEARNING_PATH_NOT_FOUND,
        statusCode: 404
      });
      expect(mocks.listLearningPathCourses).not.toHaveBeenCalled();
    });

    it('hides an unpublished path from an org tutor enrolled in it as a student', async () => {
      mocks.getLearningPathById.mockResolvedValue({ ...testPath, isPublished: false });
      mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'm-2', roleId: ROLE.STUDENT, removedAt: null });

      await expect(getLearningPathDetail(testPath.id, 'tutor-3', { 'org-1': ROLE.TUTOR })).rejects.toMatchObject({
        statusCode: 404
      });
    });

    it('shows an unpublished path to an org admin with every course', async () => {
      mocks.getLearningPathById.mockResolvedValue({ ...testPath, isPublished: false });
      mocks.listLearningPathCourses.mockResolvedValue([]);

      const result = await getLearningPathDetail(testPath.id, 'user-1', { 'org-1': ROLE.ADMIN });

      expect(result.id).toBe(testPath.id);
      expect(mocks.getMemberByPathAndProfile).not.toHaveBeenCalled();
      expect(mocks.listLearningPathCourses).toHaveBeenCalledWith(testPath.id, transactionClient, {
        includeHidden: true
      });
    });

    it('shows an unpublished path to its assigned tutor', async () => {
      mocks.getLearningPathById.mockResolvedValue({ ...testPath, isPublished: false });
      mocks.getMemberByPathAndProfile.mockResolvedValue({ id: 'tutor-m', roleId: ROLE.TUTOR, removedAt: null });
      mocks.listLearningPathCourses.mockResolvedValue([]);
      mocks.countIssuedCertificates.mockResolvedValue(2);

      const result = await getLearningPathDetail(testPath.id, 'tutor-1', { 'org-1': ROLE.TUTOR });

      expect(result.id).toBe(testPath.id);
      expect(result.certificatesIssued).toBe(2);
    });

    it('hides certificatesIssued from unassigned tutors', async () => {
      mocks.getLearningPathById.mockResolvedValue(testPath);
      mocks.listLearningPathCourses.mockResolvedValue([]);
      mocks.getMemberByPathAndProfile.mockResolvedValue(null);

      const result = await getLearningPathDetail(testPath.id, 'tutor-2', { 'org-1': ROLE.TUTOR });

      expect(result.certificatesIssued).toBe(0);
      expect(mocks.countIssuedCertificates).not.toHaveBeenCalled();
    });

    it('rejects landingPage update containing disallowed javascript: href', async () => {
      mocks.getLearningPathById.mockResolvedValue(testPath);

      await expect(
        updateLearningPathService(
          testPath.id,
          'user-1',
          {
            landingPage: {
              title: 'XSS attempt',
              reviews: [
                {
                  id: 1,
                  hide: false,
                  name: 'Attacker',
                  rating: 5,
                  description: 'Click here',
                  avatar_url: 'javascript:alert(1)',
                  created_at: 1000
                }
              ]
            }
          },
          { 'org-1': ROLE.ADMIN }
        )
      ).rejects.toMatchObject({ code: ErrorCodes.VALIDATION_ERROR, statusCode: 400 });
    });

    it('allows valid landingPage update and calls updateLearningPath', async () => {
      mocks.getLearningPathById.mockResolvedValue(testPath);
      mocks.updateLearningPath.mockResolvedValue({ ...testPath, name: 'Updated' });

      const updated = await updateLearningPathService(
        testPath.id,
        'user-1',
        {
          landingPage: {
            title: 'Valid title',
            goals: '<p>Learn React</p>'
          }
        },
        { 'org-1': ROLE.ADMIN }
      );

      expect(updated.name).toBe('Updated');
      expect(mocks.updateLearningPath).toHaveBeenCalled();
      expect(vi.mocked(scheduleLearningPathProgressSync)).not.toHaveBeenCalled();
    });

    it('resyncs member progress only when sequential unlock changes', async () => {
      const sequentialPath = { ...testPath, sequentialUnlock: true };
      mocks.getLearningPathById.mockResolvedValue(sequentialPath);
      mocks.updateLearningPath.mockResolvedValue({ ...sequentialPath, sequentialUnlock: false });

      await updateLearningPathService(testPath.id, 'user-1', { sequentialUnlock: true }, { 'org-1': ROLE.ADMIN });
      expect(vi.mocked(scheduleLearningPathProgressSync)).not.toHaveBeenCalled();

      await updateLearningPathService(testPath.id, 'user-1', { sequentialUnlock: false }, { 'org-1': ROLE.ADMIN });
      expect(vi.mocked(scheduleLearningPathProgressSync)).toHaveBeenCalledWith({ pathId: testPath.id });
    });

    it('resyncs every student once when the path is published', async () => {
      mocks.getLearningPathById.mockResolvedValue({ ...testPath, isPublished: false });
      mocks.updateLearningPath.mockResolvedValue({ ...testPath, isPublished: true });

      await updateLearningPathService(testPath.id, 'user-1', { isPublished: true }, { 'org-1': ROLE.ADMIN });

      expect(vi.mocked(scheduleLearningPathProgressSync)).toHaveBeenCalledTimes(1);
      expect(vi.mocked(scheduleLearningPathProgressSync)).toHaveBeenCalledWith({ pathId: testPath.id });
    });

    it('resyncs once when publishing also changes sequential unlock and switches the certificate on', async () => {
      const draftPath = {
        ...testPath,
        isPublished: false,
        sequentialUnlock: true,
        certificate: { isDownloadable: false }
      };
      mocks.getLearningPathById.mockResolvedValue(draftPath);
      mocks.updateLearningPath.mockResolvedValue({
        ...draftPath,
        isPublished: true,
        sequentialUnlock: false,
        certificate: { isDownloadable: true }
      });

      await updateLearningPathService(
        testPath.id,
        'user-1',
        { isPublished: true, sequentialUnlock: false, certificate: { isDownloadable: true } },
        { 'org-1': ROLE.ADMIN }
      );

      expect(vi.mocked(scheduleLearningPathProgressSync)).toHaveBeenCalledTimes(1);
    });

    it('does not resync when a path is unpublished or a published path is renamed', async () => {
      mocks.getLearningPathById.mockResolvedValue(testPath);
      mocks.updateLearningPath.mockResolvedValue({ ...testPath, isPublished: false });

      await updateLearningPathService(testPath.id, 'user-1', { isPublished: false }, { 'org-1': ROLE.ADMIN });

      mocks.updateLearningPath.mockResolvedValue({ ...testPath, name: 'Renamed' });

      await updateLearningPathService(testPath.id, 'user-1', { name: 'Renamed' }, { 'org-1': ROLE.ADMIN });

      expect(vi.mocked(scheduleLearningPathProgressSync)).not.toHaveBeenCalled();
    });

    it('allows certificate changes on plans with certificates enabled', async () => {
      mocks.getLearningPathById.mockResolvedValue(testPath);
      mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
      mocks.updateLearningPath.mockResolvedValue({ ...testPath, certificate: { isDownloadable: true } });

      const updated = await updateLearningPathService(
        testPath.id,
        'user-1',
        { certificate: { isDownloadable: true } },
        { 'org-1': ROLE.ADMIN }
      );

      expect(mocks.orgHasCertificatesEnabled).toHaveBeenCalledWith('org-1');
      expect(updated.certificate).toMatchObject({ isDownloadable: true });
    });

    it('resyncs members when the certificate is switched on, so earlier finishers receive theirs', async () => {
      mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
      mocks.getLearningPathById.mockResolvedValue({ ...testPath, certificate: { isDownloadable: false } });
      mocks.updateLearningPath.mockResolvedValue({ ...testPath, certificate: { isDownloadable: true } });

      await updateLearningPathService(
        testPath.id,
        'user-1',
        { certificate: { isDownloadable: true } },
        { 'org-1': ROLE.ADMIN }
      );

      expect(vi.mocked(scheduleLearningPathProgressSync)).toHaveBeenCalledWith({ pathId: testPath.id });
    });

    it('does not resync when the certificate was already on', async () => {
      mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
      mocks.getLearningPathById.mockResolvedValue({ ...testPath, certificate: { isDownloadable: true } });
      mocks.updateLearningPath.mockResolvedValue({ ...testPath, certificate: { isDownloadable: true } });

      await updateLearningPathService(
        testPath.id,
        'user-1',
        { certificate: { isDownloadable: true } },
        { 'org-1': ROLE.ADMIN }
      );

      expect(vi.mocked(scheduleLearningPathProgressSync)).not.toHaveBeenCalled();
    });

    it('rejects certificate changes with UPGRADE_REQUIRED when the plan lacks certificates', async () => {
      mocks.getLearningPathById.mockResolvedValue(testPath);
      mocks.orgHasCertificatesEnabled.mockResolvedValue(false);

      await expect(
        updateLearningPathService(
          testPath.id,
          'user-1',
          { certificate: { isDownloadable: true } },
          { 'org-1': ROLE.ADMIN }
        )
      ).rejects.toMatchObject({ code: ErrorCodes.UPGRADE_REQUIRED, statusCode: 403 });
      expect(mocks.updateLearningPath).not.toHaveBeenCalled();
    });

    it('returns a slug conflict when the update hits the slug unique constraint', async () => {
      mocks.getLearningPathById.mockResolvedValue({ ...testPath, slug: 'old-slug' });
      const postgresError = Object.assign(
        new Error('duplicate key value violates unique constraint "learning_path_slug_key"'),
        {
          code: '23505',
          constraint_name: 'learning_path_slug_key'
        }
      );
      mocks.updateLearningPath.mockRejectedValue(Object.assign(new Error('Failed query'), { cause: postgresError }));

      await expect(
        updateLearningPathService(testPath.id, 'user-1', { slug: 'taken-slug' }, { 'org-1': ROLE.ADMIN })
      ).rejects.toMatchObject({
        message: 'A learning path with this URL slug already exists',
        code: ErrorCodes.LEARNING_PATH_SLUG_TAKEN,
        statusCode: 409
      });

      expect(mocks.updateLearningPath).toHaveBeenCalled();
    });

    it('skips the plan check when the update does not touch the certificate', async () => {
      mocks.getLearningPathById.mockResolvedValue(testPath);
      mocks.updateLearningPath.mockResolvedValue({ ...testPath, name: 'Renamed' });

      await updateLearningPathService(testPath.id, 'user-1', { name: 'Renamed' }, { 'org-1': ROLE.ADMIN });

      expect(mocks.orgHasCertificatesEnabled).not.toHaveBeenCalled();
      expect(mocks.updateLearningPath).toHaveBeenCalled();
    });
  });
});
