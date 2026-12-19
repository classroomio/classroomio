import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fakeTx } = vi.hoisted(() => ({ fakeTx: { tx: true } }));

vi.mock('@cio/db/drizzle', () => ({
  db: { transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback(fakeTx)) }
}));

vi.mock('@cio/db/queries/tag', () => ({
  getCourseOrganizationId: vi.fn()
}));

vi.mock('@cio/db/queries/group', () => ({
  isCourseTeamMemberOrOrgAdmin: vi.fn(),
  isUserCourseMemberOrOrgAdmin: vi.fn()
}));

vi.mock('@cio/db/queries/course/course', () => ({
  getCourseById: vi.fn(),
  getCourseByIdForUpdate: vi.fn()
}));

vi.mock('@cio/db/queries/course/people', () => ({
  getCourseMember: vi.fn(),
  getPaginatedCourseMembers: vi.fn()
}));

vi.mock('@cio/core/services/course/course', () => ({
  ensureProgramCourseAccess: vi.fn(),
  updateCourse: vi.fn()
}));

vi.mock('@api/services/course/certificate', () => ({
  assembleCertificateRender: vi.fn()
}));

vi.mock('@api/services/course/certificate-plan', () => ({
  assertCertificatesEnabled: vi.fn(),
  assertCertificateExpiryChangeAllowed: vi.fn()
}));

vi.mock('@cio/db/queries/certificate/certificate', () => ({
  getCertificateById: vi.fn(),
  getLatestCertificateByCourseProfile: vi.fn(),
  getLatestCertificatesByCourseProfiles: vi.fn(),
  updateCertificateMetadata: vi.fn(),
  revokeCertificate: vi.fn(),
  reinstateCertificate: vi.fn(),
  insertCertificateIssueEvent: vi.fn(),
  listCertificateIssueEvents: vi.fn().mockResolvedValue([])
}));

vi.mock('@cio/db/queries', () => ({
  getOrganizationById: vi.fn(),
  getProfileById: vi.fn()
}));

vi.mock('@api/services/certificate/ensure-certificate', () => ({
  ensureCertificateIssue: vi.fn(),
  computeStandardCertificateExpiresAt: vi.fn(() => null)
}));

vi.mock('@api/services/certificate/verify', () => ({
  getVerifyCertificatePublicView: vi.fn()
}));

vi.mock('@api/utils/certificate', async () => {
  const certificates = await import('@cio/certificates');

  return {
    resolveCertificateDesign: certificates.resolveCertificateDesign,
    generateCertificatePdf: vi.fn(),
    generateCertificatePng: vi.fn()
  };
});

import { DEFAULT_CERTIFICATE_DESIGN, resolveCertificateDesign } from '@cio/certificates';
import { ROLE } from '@cio/utils/constants';
import { db } from '@cio/db/drizzle';
import { getCourseOrganizationId } from '@cio/db/queries/tag';
import { isCourseTeamMemberOrOrgAdmin, isUserCourseMemberOrOrgAdmin } from '@cio/db/queries/group';
import { getCourseById, getCourseByIdForUpdate } from '@cio/db/queries/course/course';
import { getCourseMember, getPaginatedCourseMembers } from '@cio/db/queries/course/people';
import { ensureProgramCourseAccess, updateCourse } from '@cio/core/services/course/course';
import { assembleCertificateRender } from '@api/services/course/certificate';
import { assertCertificatesEnabled } from '@api/services/course/certificate-plan';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { generateCertificatePdf, generateCertificatePng } from '@api/utils/certificate';
import {
  downloadPublicApiCourseCertificateService,
  getPublicApiCourseCertificateService,
  listPublicApiCourseCertificatesService,
  updatePublicApiCourseCertificateService
} from '@api/services/v1/courses/certificates';
import { toEffectiveCertificateSettings } from '@api/services/course/certificate-settings';
import {
  getCertificateById,
  getLatestCertificateByCourseProfile,
  getLatestCertificatesByCourseProfiles,
  updateCertificateMetadata,
  revokeCertificate,
  insertCertificateIssueEvent,
  listCertificateIssueEvents,
  reinstateCertificate
} from '@cio/db/queries/certificate/certificate';
import { getOrganizationById, getProfileById } from '@cio/db/queries';
import { ensureCertificateIssue } from '@api/services/certificate/ensure-certificate';
import { getVerifyCertificatePublicView } from '@api/services/certificate/verify';
import {
  getPublicApiCertificateDetailsService,
  reinstatePublicApiCertificateService,
  revokePublicApiCertificateService,
  updatePublicApiCertificateMetadataService,
  verifyPublicApiCertificateService
} from '@api/services/v1/courses/certificates';

const ORG_ID = 'org-1';
const COURSE_ID = 'course-1';
const ACTOR_ID = 'actor-1';
const MEMBER_ID = 'member-1';
const params = { courseId: COURSE_ID };
const memberParams = { courseId: COURSE_ID, memberId: MEMBER_ID };
const firstPage = { page: 1, limit: 20 };
const pdfQuery = { format: 'pdf' as const };

const storedDesign = {
  templateId: 'classique' as const,
  accentColor: '#112233',
  subtitle: 'With distinction',
  signatories: [
    { name: 'A', role: 'Dean', enabled: true },
    { name: 'B', role: 'Tutor', enabled: true }
  ] as [{ name: string; role: string; enabled: boolean }, { name: string; role: string; enabled: boolean }],
  idFormat: 'N° {seq}'
};

const storedCertificate = {
  isDownloadable: true,
  theme: 'classique',
  design: storedDesign,
  emailMessage: 'Well done'
};

const storedCourse = {
  id: COURSE_ID,
  status: 'ACTIVE',
  type: 'SELF_PACED',
  compliance: null,
  certificate: storedCertificate
};

const effectiveStored = {
  isDownloadable: true,
  theme: 'classique',
  design: resolveCertificateDesign(storedCertificate),
  deadline: null,
  emailMessage: 'Well done',
  expiresAfterMonths: null
};

const earnedMember = {
  id: MEMBER_ID,
  roleId: ROLE.STUDENT,
  profileId: 'profile-1',
  certificateEarnedAt: '2026-03-04T05:06:07+00:00',
  profile: { fullname: 'Ada Lovelace' }
};

type TGetCourseByIdResult = Awaited<ReturnType<typeof getCourseById>>;
type TUpdateCourseResult = Awaited<ReturnType<typeof updateCourse>>;
type TListResult = Awaited<ReturnType<typeof getPaginatedCourseMembers>>;
type TMemberResult = Awaited<ReturnType<typeof getCourseMember>>;
type TRenderInput = Awaited<ReturnType<typeof assembleCertificateRender>>;
type TCertificateCourse = Parameters<typeof toEffectiveCertificateSettings>[0];

type TCertificateRow = NonNullable<Awaited<ReturnType<typeof getCertificateById>>>;
type TOrganizationResult = Awaited<ReturnType<typeof getOrganizationById>>;
type TProfileResult = Awaited<ReturnType<typeof getProfileById>>;

const emptyPage = { items: [], page: 1, limit: 20, total: 0, totalPages: 0 } as unknown as TListResult;

const CERTIFICATE_ID = '00000000-0000-4000-8000-00000000c001';
const certificateParams = { courseId: COURSE_ID, certificateId: CERTIFICATE_ID };
const organization = { id: ORG_ID, siteName: 'acme', customDomain: null, isCustomDomainVerified: false };
const issuedCertificate = {
  id: CERTIFICATE_ID,
  courseId: COURSE_ID,
  profileId: 'profile-1',
  cycleNumber: 1,
  verifyCode: '7KQM4XH2',
  issuedAt: '2026-01-01T00:00:00Z',
  expiresAt: null,
  revokedAt: null,
  metadata: { employeeId: 'EMP-1' }
};

const mockCourse = (course: Record<string, unknown>) =>
  vi.mocked(getCourseById).mockResolvedValue([course] as unknown as TGetCourseByIdResult);

describe('services/v1/courses/certificates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCourseOrganizationId).mockResolvedValue(ORG_ID);
    vi.mocked(isCourseTeamMemberOrOrgAdmin).mockResolvedValue(true);
    vi.mocked(isUserCourseMemberOrOrgAdmin).mockResolvedValue(true);
    vi.mocked(ensureProgramCourseAccess).mockResolvedValue(false);
    mockCourse(storedCourse);
    vi.mocked(getCourseByIdForUpdate).mockResolvedValue([storedCourse] as unknown as TGetCourseByIdResult);
    vi.mocked(updateCourse).mockImplementation(
      async (_courseId, data) =>
        ({ course: { ...storedCourse, certificate: data.certificate } }) as unknown as TUpdateCourseResult
    );
    vi.mocked(getCourseMember).mockResolvedValue(earnedMember as unknown as TMemberResult);
    vi.mocked(getPaginatedCourseMembers).mockResolvedValue(emptyPage);
    vi.mocked(assembleCertificateRender).mockResolvedValue({
      design: DEFAULT_CERTIFICATE_DESIGN,
      data: { courseName: 'Intro Course' }
    } as unknown as TRenderInput);
    vi.mocked(generateCertificatePdf).mockResolvedValue(Buffer.from('pdf'));
    vi.mocked(generateCertificatePng).mockResolvedValue(Buffer.from('png'));
    vi.mocked(getLatestCertificatesByCourseProfiles).mockResolvedValue([]);
    vi.mocked(getLatestCertificateByCourseProfile).mockResolvedValue(issuedCertificate as unknown as TCertificateRow);
    vi.mocked(getCertificateById).mockResolvedValue(issuedCertificate as unknown as TCertificateRow);
    vi.mocked(getOrganizationById).mockResolvedValue(organization as unknown as TOrganizationResult);
    vi.mocked(getProfileById).mockResolvedValue({
      id: 'profile-1',
      fullname: 'Ada Lovelace',
      email: 'ada@example.com'
    } as unknown as TProfileResult);
  });

  const everyCall = [
    ['get', (actorId: string | null) => getPublicApiCourseCertificateService(ORG_ID, actorId, params)],
    [
      'update',
      (actorId: string | null) =>
        updatePublicApiCourseCertificateService(ORG_ID, actorId, params, { isDownloadable: false })
    ],
    ['list', (actorId: string | null) => listPublicApiCourseCertificatesService(ORG_ID, actorId, params, firstPage)],
    [
      'download',
      (actorId: string | null) => downloadPublicApiCourseCertificateService(ORG_ID, actorId, memberParams, pdfQuery)
    ]
  ] as const;

  const teamCalls = everyCall.filter(([name]) => name !== 'get');

  describe('tenant isolation and actor', () => {
    it.each(everyCall)('%s returns 404 for a course in another organization', async (_name, call) => {
      vi.mocked(getCourseOrganizationId).mockResolvedValue('other-org');

      await expect(call(ACTOR_ID)).rejects.toMatchObject({ statusCode: 404 });
      expect(getCourseById).not.toHaveBeenCalled();
      expect(updateCourse).not.toHaveBeenCalled();
      expect(getPaginatedCourseMembers).not.toHaveBeenCalled();
      expect(getCourseMember).not.toHaveBeenCalled();
    });

    it.each(everyCall)('%s returns 404 for a course that does not exist', async (_name, call) => {
      vi.mocked(getCourseOrganizationId).mockResolvedValue(null);

      await expect(call(ACTOR_ID)).rejects.toMatchObject({ statusCode: 404 });
    });

    it.each(everyCall)('%s returns 401 without an actor', async (_name, call) => {
      await expect(call(null)).rejects.toMatchObject({ statusCode: 401 });
    });
  });

  describe('member vs team authorization', () => {
    it('lets a course member who is not on the team read the settings, like courseMemberMiddleware', async () => {
      vi.mocked(isCourseTeamMemberOrOrgAdmin).mockResolvedValue(false);

      await expect(getPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params)).resolves.toEqual(effectiveStored);
    });

    it('lets program access read the settings, like courseMemberMiddleware', async () => {
      vi.mocked(isUserCourseMemberOrOrgAdmin).mockResolvedValue(false);
      vi.mocked(ensureProgramCourseAccess).mockResolvedValue(true);

      await expect(getPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params)).resolves.toEqual(effectiveStored);
    });

    it('rejects a read from an actor outside the course with 403', async () => {
      vi.mocked(isUserCourseMemberOrOrgAdmin).mockResolvedValue(false);

      await expect(getPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params)).rejects.toMatchObject({
        statusCode: 403
      });
      expect(getCourseById).not.toHaveBeenCalled();
    });

    it.each(teamCalls)('%s rejects a course member who is not on the team with 403', async (_name, call) => {
      vi.mocked(isCourseTeamMemberOrOrgAdmin).mockResolvedValue(false);

      await expect(call(ACTOR_ID)).rejects.toMatchObject({ statusCode: 403 });
      expect(updateCourse).not.toHaveBeenCalled();
      expect(getPaginatedCourseMembers).not.toHaveBeenCalled();
      expect(generateCertificatePdf).not.toHaveBeenCalled();
      expect(assertCertificatesEnabled).not.toHaveBeenCalled();
    });
  });

  describe('API-key creator permission changes', () => {
    it.each(teamCalls)(
      '%s re-checks the creator role on every call, so a creator removed from the team loses access',
      async (_name, call) => {
        await expect(call(ACTOR_ID)).resolves.toBeDefined();

        vi.mocked(isCourseTeamMemberOrOrgAdmin).mockResolvedValue(false);

        await expect(call(ACTOR_ID)).rejects.toMatchObject({ statusCode: 403 });
        expect(isCourseTeamMemberOrOrgAdmin).toHaveBeenCalledTimes(2);
      }
    );

    it('stops reads once the creator leaves the course', async () => {
      await expect(getPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params)).resolves.toBeDefined();

      vi.mocked(isUserCourseMemberOrOrgAdmin).mockResolvedValue(false);

      await expect(getPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params)).rejects.toMatchObject({
        statusCode: 403
      });
    });

    it('grants access once the creator is added to the team', async () => {
      vi.mocked(isCourseTeamMemberOrOrgAdmin).mockResolvedValueOnce(false).mockResolvedValueOnce(true);

      await expect(listPublicApiCourseCertificatesService(ORG_ID, ACTOR_ID, params, firstPage)).rejects.toMatchObject({
        statusCode: 403
      });
      await expect(listPublicApiCourseCertificatesService(ORG_ID, ACTOR_ID, params, firstPage)).resolves.toBeDefined();
    });
  });

  describe('effective settings', () => {
    const course = (certificate: Record<string, unknown> | null) => ({ certificate }) as unknown as TCertificateCourse;

    it('returns the dashboard defaults when nothing is stored', () => {
      expect(toEffectiveCertificateSettings(course(null))).toEqual({
        isDownloadable: false,
        theme: DEFAULT_CERTIFICATE_DESIGN.templateId,
        design: { ...DEFAULT_CERTIFICATE_DESIGN, descriptionOverride: undefined },
        deadline: null,
        emailMessage: null,
        expiresAfterMonths: null
      });
      expect(toEffectiveCertificateSettings(course({}))).toEqual(toEffectiveCertificateSettings(course(null)));
    });

    it('maps a legacy theme-only record to a full design and keeps the stored theme', () => {
      const effective = toEffectiveCertificateSettings(course({ theme: 'noir' }));

      expect(effective.theme).toBe('noir');
      expect(effective.design.templateId).toBe('noir');
      expect(effective.design.signatories).toHaveLength(2);
    });

    it('returns 404 from get for a course that is no longer active', async () => {
      mockCourse({ ...storedCourse, status: 'DELETED' });

      await expect(getPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params)).rejects.toMatchObject({
        statusCode: 404
      });
    });
  });

  describe('update', () => {
    it('checks the certificate plan for the key org before saving', async () => {
      await updatePublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params, { isDownloadable: false });

      expect(assertCertificatesEnabled).toHaveBeenCalledWith(ORG_ID);
    });

    it('returns 403 UPGRADE_REQUIRED on the Basic plan without opening the transaction', async () => {
      vi.mocked(assertCertificatesEnabled).mockRejectedValueOnce(
        new AppError('Certificates require a paid plan', ErrorCodes.UPGRADE_REQUIRED, 403)
      );

      await expect(
        updatePublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params, { isDownloadable: true })
      ).rejects.toMatchObject({ statusCode: 403, code: ErrorCodes.UPGRADE_REQUIRED });
      expect(db.transaction).not.toHaveBeenCalled();
      expect(updateCourse).not.toHaveBeenCalled();
    });

    it('does not gate reads or the issued list on the plan', async () => {
      await getPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params);
      await listPublicApiCourseCertificatesService(ORG_ID, ACTOR_ID, params, firstPage);

      expect(assertCertificatesEnabled).not.toHaveBeenCalled();
    });

    it('locks the course row and saves through the dashboard updateCourse in the same transaction', async () => {
      const result = await updatePublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params, { isDownloadable: false });

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(getCourseByIdForUpdate).toHaveBeenCalledWith(COURSE_ID, fakeTx);
      expect(updateCourse).toHaveBeenCalledWith(
        COURSE_ID,
        { certificate: { ...storedCertificate, isDownloadable: false } },
        fakeTx
      );
      expect(result).toEqual({ ...effectiveStored, isDownloadable: false });
    });

    it('clears a nullable field when null is sent', async () => {
      vi.mocked(getCourseByIdForUpdate).mockResolvedValue([
        { ...storedCourse, certificate: { ...storedCertificate, deadline: '2026-12-31T23:59:59Z' } }
      ] as unknown as TGetCourseByIdResult);

      const result = await updatePublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params, { deadline: null });

      expect(updateCourse).toHaveBeenCalledWith(
        COURSE_ID,
        { certificate: { ...storedCertificate, deadline: null } },
        fakeTx
      );
      expect(result.deadline).toBeNull();
    });

    it('replaces the design and sets theme to the new templateId, like the dashboard editor', async () => {
      const design = { ...storedDesign, templateId: 'noir' as const };

      await updatePublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params, { design });

      expect(updateCourse).toHaveBeenCalledWith(
        COURSE_ID,
        { certificate: { ...storedCertificate, design, theme: 'noir' } },
        fakeTx
      );
    });

    it('keeps an explicit theme when one is sent', async () => {
      const design = { ...storedDesign, templateId: 'noir' as const };

      await updatePublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params, { design, theme: 'professional' });

      expect(updateCourse).toHaveBeenCalledWith(
        COURSE_ID,
        { certificate: { ...storedCertificate, design, theme: 'professional' } },
        fakeTx
      );
    });

    it('is idempotent: the same body twice saves the same certificate', async () => {
      let stored: unknown = storedCertificate;
      vi.mocked(getCourseByIdForUpdate).mockImplementation(
        async () => [{ ...storedCourse, certificate: stored }] as unknown as TGetCourseByIdResult
      );
      vi.mocked(updateCourse).mockImplementation(async (_courseId, data) => {
        stored = data.certificate;
        return { course: { ...storedCourse, certificate: data.certificate } } as unknown as TUpdateCourseResult;
      });
      const payload = { emailMessage: null };

      const first = await updatePublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params, payload);
      const second = await updatePublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params, payload);

      expect(second).toEqual(first);
    });

    it('returns 404 without saving for a course that is no longer active', async () => {
      vi.mocked(getCourseByIdForUpdate).mockResolvedValue([
        { ...storedCourse, status: 'DELETED' }
      ] as unknown as TGetCourseByIdResult);

      await expect(
        updatePublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params, { isDownloadable: false })
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(updateCourse).not.toHaveBeenCalled();
    });

    it('returns 404 when the course row is gone', async () => {
      vi.mocked(getCourseByIdForUpdate).mockResolvedValue([] as unknown as TGetCourseByIdResult);

      await expect(
        updatePublicApiCourseCertificateService(ORG_ID, ACTOR_ID, params, { isDownloadable: false })
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(updateCourse).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('queries the members page for students with an earned certificate and maps it', async () => {
      vi.mocked(getPaginatedCourseMembers).mockResolvedValue({
        items: [
          {
            id: 'member-1',
            profileId: 'profile-1',
            email: null,
            certificateEarnedAt: '2026-01-01T00:00:00Z',
            certificationEmailSentAt: null,
            profile: { fullname: 'Ada', email: 'ada@example.com' }
          }
        ],
        page: 2,
        limit: 10,
        total: 11,
        totalPages: 2
      } as unknown as TListResult);

      vi.mocked(getLatestCertificatesByCourseProfiles).mockResolvedValue([issuedCertificate] as unknown as Awaited<
        ReturnType<typeof getLatestCertificatesByCourseProfiles>
      >);

      const result = await listPublicApiCourseCertificatesService(ORG_ID, ACTOR_ID, params, {
        page: 2,
        limit: 10,
        search: 'ada'
      });

      expect(getPaginatedCourseMembers).toHaveBeenCalledWith(COURSE_ID, {
        page: 2,
        limit: 10,
        search: 'ada',
        roleId: ROLE.STUDENT,
        certificateEarned: true
      });
      expect(result).toEqual({
        items: [
          {
            memberId: 'member-1',
            profileId: 'profile-1',
            fullname: 'Ada',
            email: 'ada@example.com',
            certificateEarnedAt: '2026-01-01T00:00:00Z',
            certificationEmailSentAt: null,
            certificateId: CERTIFICATE_ID,
            verifyCode: '7KQM-4XH2',
            verifyUrl: expect.stringMatching(/\/verify\?code=7KQM-4XH2$/),
            status: 'valid',
            expiresAt: null,
            revokedAt: null
          }
        ],
        pagination: { page: 2, limit: 10, total: 11, totalPages: 2 }
      });
    });
  });

  describe('download', () => {
    it('renders the student certificate as the student would download it', async () => {
      const result = await downloadPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, memberParams, pdfQuery);

      expect(assertCertificatesEnabled).toHaveBeenCalledWith(ORG_ID);
      expect(getCourseMember).toHaveBeenCalledWith(COURSE_ID, MEMBER_ID);
      expect(assembleCertificateRender).toHaveBeenCalledWith(
        COURSE_ID,
        {
          studentName: 'Ada Lovelace',
          studentId: 'profile-1',
          issuedAt: '2026-03-04T05:06:07.000Z'
        },
        undefined,
        'profile-1'
      );
      expect(generateCertificatePng).not.toHaveBeenCalled();
      expect(result).toEqual({ file: Buffer.from('pdf'), format: 'pdf', courseName: 'Intro Course' });
    });

    it('rejects downloads when the organization is on a plan without certificates', async () => {
      vi.mocked(assertCertificatesEnabled).mockRejectedValueOnce(
        new AppError('Certificates require a paid plan', ErrorCodes.UPGRADE_REQUIRED, 403)
      );

      await expect(
        downloadPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, memberParams, pdfQuery)
      ).rejects.toMatchObject({ statusCode: 403, code: ErrorCodes.UPGRADE_REQUIRED });
      expect(getCourseMember).not.toHaveBeenCalled();
      expect(assembleCertificateRender).not.toHaveBeenCalled();
    });

    it('renders a PNG when asked', async () => {
      const result = await downloadPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, memberParams, {
        format: 'png'
      });

      expect(generateCertificatePdf).not.toHaveBeenCalled();
      expect(result.file).toEqual(Buffer.from('png'));
    });

    it('falls back to a generic recipient name like the student download', async () => {
      vi.mocked(getCourseMember).mockResolvedValue({ ...earnedMember, profile: null } as unknown as TMemberResult);

      await downloadPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, memberParams, pdfQuery);

      expect(assembleCertificateRender).toHaveBeenCalledWith(
        COURSE_ID,
        expect.objectContaining({ studentName: 'Recipient' }),
        undefined,
        'profile-1'
      );
    });

    it.each([
      ['a member of another course', null],
      ['a tutor', { ...earnedMember, roleId: ROLE.TUTOR }],
      ['a student who has not earned it', { ...earnedMember, certificateEarnedAt: null }]
    ])('returns 404 for %s', async (_name, member) => {
      vi.mocked(getCourseMember).mockResolvedValue(member as unknown as TMemberResult);

      await expect(
        downloadPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, memberParams, pdfQuery)
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(generateCertificatePdf).not.toHaveBeenCalled();
    });

    it('returns 404 for a course that is no longer active', async () => {
      mockCourse({ ...storedCourse, status: 'DELETED' });

      await expect(
        downloadPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, memberParams, pdfQuery)
      ).rejects.toMatchObject({ statusCode: 404 });
      expect(getCourseMember).not.toHaveBeenCalled();
    });
  });

  describe('download issuance', () => {
    it('issues a verify code before rendering when the stored certificate has none', async () => {
      vi.mocked(getLatestCertificateByCourseProfile).mockResolvedValue({
        ...issuedCertificate,
        verifyCode: null,
        cycleNumber: 2
      } as unknown as TCertificateRow);

      await downloadPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, memberParams, pdfQuery);

      expect(ensureCertificateIssue).toHaveBeenCalledWith(
        expect.objectContaining({ courseId: COURSE_ID, profileId: 'profile-1', cycleNumber: 2 })
      );
    });

    it('does not reissue a certificate that already has a verify code', async () => {
      await downloadPublicApiCourseCertificateService(ORG_ID, ACTOR_ID, memberParams, pdfQuery);

      expect(ensureCertificateIssue).not.toHaveBeenCalled();
    });
  });

  describe('verify by code', () => {
    it('scopes the lookup to the key organization and returns the public view', async () => {
      const view = { status: 'valid', recipientName: 'Ada Lovelace', certificateCode: '7KQM-4XH2' };
      vi.mocked(getVerifyCertificatePublicView).mockResolvedValue(
        view as unknown as Awaited<ReturnType<typeof getVerifyCertificatePublicView>>
      );

      await expect(verifyPublicApiCertificateService(ORG_ID, '7kqm-4xh2')).resolves.toEqual(view);
      expect(getVerifyCertificatePublicView).toHaveBeenCalledWith('7kqm-4xh2', ORG_ID);
    });

    it('returns 404 for an unknown, malformed or other-organization code', async () => {
      vi.mocked(getVerifyCertificatePublicView).mockResolvedValue(null);

      await expect(verifyPublicApiCertificateService(ORG_ID, 'ZZZZ-ZZZZ')).rejects.toMatchObject({
        statusCode: 404,
        code: ErrorCodes.NOT_FOUND
      });
    });
  });

  describe('certificate details and actions', () => {
    const actions = [
      [
        'details',
        (actorId: string | null) => getPublicApiCertificateDetailsService(ORG_ID, actorId, certificateParams)
      ],
      [
        'revoke',
        (actorId: string | null) =>
          revokePublicApiCertificateService(ORG_ID, actorId as string, certificateParams, {
            reason: 'Issued by mistake'
          })
      ],
      [
        'reinstate',
        (actorId: string | null) => reinstatePublicApiCertificateService(ORG_ID, actorId, certificateParams)
      ],
      [
        'metadata',
        (actorId: string | null) =>
          updatePublicApiCertificateMetadataService(ORG_ID, actorId, certificateParams, { metadata: { site: 'Lagos' } })
      ]
    ] as const;

    it.each(actions)('%s returns 404 for a course in another organization', async (_name, call) => {
      vi.mocked(getCourseOrganizationId).mockResolvedValue('other-org');

      await expect(call(ACTOR_ID)).rejects.toMatchObject({ statusCode: 404 });
      expect(getCertificateById).not.toHaveBeenCalled();
    });

    it.each(actions)('%s rejects an actor who is not on the course team with 403', async (_name, call) => {
      vi.mocked(isCourseTeamMemberOrOrgAdmin).mockResolvedValue(false);

      await expect(call(ACTOR_ID)).rejects.toMatchObject({ statusCode: 403 });
      expect(revokeCertificate).not.toHaveBeenCalled();
      expect(reinstateCertificate).not.toHaveBeenCalled();
      expect(updateCertificateMetadata).not.toHaveBeenCalled();
    });

    it.each(actions)('%s returns 404 for a certificate of another course', async (_name, call) => {
      vi.mocked(getCertificateById).mockResolvedValue({
        ...issuedCertificate,
        courseId: 'course-2',
        revokedAt: '2026-02-01T00:00:00Z'
      } as unknown as TCertificateRow);

      await expect(call(ACTOR_ID)).rejects.toMatchObject({ statusCode: 404 });
      expect(revokeCertificate).not.toHaveBeenCalled();
      expect(reinstateCertificate).not.toHaveBeenCalled();
      expect(updateCertificateMetadata).not.toHaveBeenCalled();
    });

    it('returns the verify code, url and status in the details', async () => {
      const details = await getPublicApiCertificateDetailsService(ORG_ID, ACTOR_ID, certificateParams);

      expect(details).toMatchObject({
        certificateId: CERTIFICATE_ID,
        verifyCode: '7KQM-4XH2',
        verifyUrl: expect.stringMatching(/\/verify\?code=7KQM-4XH2$/),
        status: 'valid',
        metadata: { employeeId: 'EMP-1' },
        events: []
      });
    });

    it('returns the revoke and reinstate history in the details', async () => {
      vi.mocked(listCertificateIssueEvents).mockResolvedValueOnce([
        {
          id: 'event-2',
          action: 'reinstated',
          actorId: ACTOR_ID,
          actorName: 'Grace Hopper',
          reason: null,
          createdAt: '2026-02-02T00:00:00Z'
        },
        {
          id: 'event-1',
          action: 'revoked',
          actorId: ACTOR_ID,
          actorName: 'Grace Hopper',
          reason: 'Issued by mistake',
          createdAt: '2026-02-01T00:00:00Z'
        }
      ]);

      const details = await getPublicApiCertificateDetailsService(ORG_ID, ACTOR_ID, certificateParams);

      expect(listCertificateIssueEvents).toHaveBeenCalledWith(CERTIFICATE_ID);
      expect(details.events).toEqual([
        {
          action: 'reinstated',
          actorId: ACTOR_ID,
          actorName: 'Grace Hopper',
          reason: null,
          createdAt: '2026-02-02T00:00:00Z'
        },
        {
          action: 'revoked',
          actorId: ACTOR_ID,
          actorName: 'Grace Hopper',
          reason: 'Issued by mistake',
          createdAt: '2026-02-01T00:00:00Z'
        }
      ]);
    });

    it('records the key creator as the revoker and joins the reason and note', async () => {
      vi.mocked(revokeCertificate).mockResolvedValue({
        ...issuedCertificate,
        revokedAt: '2026-02-01T00:00:00Z'
      } as unknown as Awaited<ReturnType<typeof revokeCertificate>>);

      const result = await revokePublicApiCertificateService(ORG_ID, ACTOR_ID, certificateParams, {
        reason: 'Issued by mistake',
        note: 'Wrong learner'
      });

      expect(revokeCertificate).toHaveBeenCalledWith(
        CERTIFICATE_ID,
        {
          revokedAt: expect.any(String),
          revokedBy: ACTOR_ID,
          revokeReason: 'Issued by mistake · Wrong learner'
        },
        fakeTx
      );
      expect(insertCertificateIssueEvent).toHaveBeenCalledWith(
        {
          certificateIssueId: CERTIFICATE_ID,
          action: 'revoked',
          actorId: ACTOR_ID,
          reason: 'Issued by mistake · Wrong learner',
          createdAt: expect.any(String)
        },
        fakeTx
      );
      expect(result.status).toBe('revoked');
    });

    it('records the key creator in the history when reinstating', async () => {
      vi.mocked(getCertificateById).mockResolvedValue({
        ...issuedCertificate,
        revokedAt: '2026-02-01T00:00:00Z'
      } as unknown as TCertificateRow);
      vi.mocked(reinstateCertificate).mockResolvedValue(issuedCertificate as unknown as TCertificateRow);

      await reinstatePublicApiCertificateService(ORG_ID, ACTOR_ID, certificateParams);

      expect(reinstateCertificate).toHaveBeenCalledWith(CERTIFICATE_ID, fakeTx);
      expect(insertCertificateIssueEvent).toHaveBeenCalledWith(
        { certificateIssueId: CERTIFICATE_ID, action: 'reinstated', actorId: ACTOR_ID },
        fakeTx
      );
    });

    it('refuses to revoke a certificate twice or reinstate one that is not revoked', async () => {
      vi.mocked(reinstateCertificate).mockResolvedValue(null);

      await expect(reinstatePublicApiCertificateService(ORG_ID, ACTOR_ID, certificateParams)).rejects.toMatchObject({
        statusCode: 400
      });

      vi.mocked(getCertificateById).mockResolvedValue({
        ...issuedCertificate,
        revokedAt: '2026-02-01T00:00:00Z'
      } as unknown as TCertificateRow);

      await expect(
        revokePublicApiCertificateService(ORG_ID, ACTOR_ID, certificateParams, { reason: 'Again' })
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(revokeCertificate).not.toHaveBeenCalled();
    });

    it('refuses to edit the metadata of a revoked certificate', async () => {
      vi.mocked(getCertificateById).mockResolvedValue({
        ...issuedCertificate,
        revokedAt: '2026-02-01T00:00:00Z'
      } as unknown as TCertificateRow);

      await expect(
        updatePublicApiCertificateMetadataService(ORG_ID, ACTOR_ID, certificateParams, { metadata: { site: 'Lagos' } })
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(updateCertificateMetadata).not.toHaveBeenCalled();
    });

    it('gates custom field values on the certificate plan', async () => {
      vi.mocked(assertCertificatesEnabled).mockRejectedValue(
        new AppError('Certificates require a paid plan', ErrorCodes.UPGRADE_REQUIRED, 403)
      );

      await expect(
        updatePublicApiCertificateMetadataService(ORG_ID, ACTOR_ID, certificateParams, { metadata: { site: 'Lagos' } })
      ).rejects.toMatchObject({ code: ErrorCodes.UPGRADE_REQUIRED });
      expect(updateCertificateMetadata).not.toHaveBeenCalled();
    });

    it('lets an organization revoke and reinstate after a downgrade', async () => {
      vi.mocked(assertCertificatesEnabled).mockRejectedValue(
        new AppError('Certificates require a paid plan', ErrorCodes.UPGRADE_REQUIRED, 403)
      );
      const revoked = { ...issuedCertificate, revokedAt: '2026-02-01T00:00:00Z' };
      vi.mocked(revokeCertificate).mockResolvedValue(revoked as unknown as TCertificateRow);
      vi.mocked(reinstateCertificate).mockResolvedValue(issuedCertificate as unknown as TCertificateRow);

      await expect(
        revokePublicApiCertificateService(ORG_ID, ACTOR_ID, certificateParams, { reason: 'Issued by mistake' })
      ).resolves.toMatchObject({ status: 'revoked' });

      vi.mocked(getCertificateById).mockResolvedValue(revoked as unknown as TCertificateRow);

      await expect(reinstatePublicApiCertificateService(ORG_ID, ACTOR_ID, certificateParams)).resolves.toMatchObject({
        status: 'valid'
      });
    });

    it('returns 400 when another request revoked the certificate first', async () => {
      vi.mocked(revokeCertificate).mockResolvedValue(null);

      await expect(
        revokePublicApiCertificateService(ORG_ID, ACTOR_ID, certificateParams, { reason: 'Issued by mistake' })
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(insertCertificateIssueEvent).not.toHaveBeenCalled();
    });
  });
});
