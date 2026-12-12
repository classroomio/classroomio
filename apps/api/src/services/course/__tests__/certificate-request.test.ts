import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE } from '@cio/utils/constants';

const mocks = vi.hoisted(() => ({
  getCourseById: vi.fn(),
  getCourseProgress: vi.fn(),
  getCourseOrganizationId: vi.fn(),
  orgHasCertificatesEnabled: vi.fn(),
  createCourseCertificateRequest: vi.fn(),
  getCourseCertificateRequest: vi.fn(),
  listCourseCertificateRequests: vi.fn(),
  getOrganizationById: vi.fn(),
  getOrganizationAdminEmails: vi.fn(),
  getProfilesByIds: vi.fn(),
  enqueueTransactionalEmail: vi.fn()
}));

vi.mock('@cio/db/queries/course/course', () => ({
  getCourseById: mocks.getCourseById,
  getCourseProgress: mocks.getCourseProgress
}));
vi.mock('@cio/db/queries/tag', () => ({ getCourseOrganizationId: mocks.getCourseOrganizationId }));
vi.mock('@cio/db/queries/certificate', () => ({
  createCourseCertificateRequest: mocks.createCourseCertificateRequest,
  getCourseCertificateRequest: mocks.getCourseCertificateRequest,
  listCourseCertificateRequests: mocks.listCourseCertificateRequests
}));
vi.mock('@cio/db/queries/organization', () => ({
  getOrganizationById: mocks.getOrganizationById,
  getOrganizationAdminEmails: mocks.getOrganizationAdminEmails
}));
vi.mock('@cio/db/queries/auth/profile', () => ({ getProfilesByIds: mocks.getProfilesByIds }));
vi.mock('@cio/core/config/dashboard-url', () => ({ getAppBaseUrl: () => 'https://app.example.com' }));
vi.mock('@api/services/jobs/email-jobs', () => ({ enqueueTransactionalEmail: mocks.enqueueTransactionalEmail }));
vi.mock('../certificate-plan', () => ({ orgHasCertificatesEnabled: mocks.orgHasCertificatesEnabled }));

import { requestCourseCertificate } from '../certificate-request';

const COURSE_ID = '11111111-1111-4111-8111-111111111111';
const STUDENT_ID = '22222222-2222-4222-8222-222222222222';

function givenCourse(isDownloadable: boolean) {
  mocks.getCourseById.mockResolvedValue([
    { id: COURSE_ID, title: 'Intro <b>Course</b>', certificate: { isDownloadable } }
  ]);
}

describe('requestCourseCertificate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCourseProgress.mockResolvedValue({ roleId: ROLE.STUDENT });
    mocks.getCourseCertificateRequest.mockResolvedValue(null);
    mocks.getCourseOrganizationId.mockResolvedValue('org-1');
    mocks.getOrganizationById.mockResolvedValue({ id: 'org-1', name: 'Acme', siteName: 'acme' });
    mocks.getOrganizationAdminEmails.mockResolvedValue([
      { email: 'a@acme.test', fullname: 'A' },
      { email: 'b@acme.test', fullname: 'B' }
    ]);
    mocks.getProfilesByIds.mockResolvedValue([{ id: STUDENT_ID, fullname: 'Sam Student', email: 'sam@test' }]);
    mocks.createCourseCertificateRequest.mockResolvedValue({ id: 'req-1', requestedAt: '2026-12-12 10:00:00+00' });
  });

  it('records a Free plan request and emails every org admin an upgrade link', async () => {
    givenCourse(true);
    mocks.orgHasCertificatesEnabled.mockResolvedValue(false);

    const result = await requestCourseCertificate(COURSE_ID, STUDENT_ID);

    expect(result).toEqual({ requestedAt: '2026-12-12 10:00:00+00' });
    expect(mocks.createCourseCertificateRequest).toHaveBeenCalledWith({
      courseId: COURSE_ID,
      profileId: STUDENT_ID,
      reason: 'PLAN'
    });
    expect(mocks.enqueueTransactionalEmail).toHaveBeenCalledTimes(2);
    expect(mocks.enqueueTransactionalEmail).toHaveBeenCalledWith(
      'certificateRequested',
      expect.objectContaining({
        to: 'a@acme.test',
        fields: expect.objectContaining({ reason: 'PLAN', actionUrl: 'https://app.example.com/org/acme?upgrade=true' })
      })
    );
  });

  it('asks admins to turn certificates on when a paid course has them off', async () => {
    givenCourse(false);
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);

    await requestCourseCertificate(COURSE_ID, STUDENT_ID);

    expect(mocks.createCourseCertificateRequest).toHaveBeenCalledWith(expect.objectContaining({ reason: 'DISABLED' }));
    expect(mocks.enqueueTransactionalEmail).toHaveBeenCalledWith(
      'certificateRequested',
      expect.objectContaining({
        fields: expect.objectContaining({
          reason: 'DISABLED',
          actionUrl: `https://app.example.com/courses/${COURSE_ID}/certificates?tab=settings`
        })
      })
    );
  });

  it('rejects a request when the certificate is already available', async () => {
    givenCourse(true);
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);

    await expect(requestCourseCertificate(COURSE_ID, STUDENT_ID)).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.createCourseCertificateRequest).not.toHaveBeenCalled();
    expect(mocks.enqueueTransactionalEmail).not.toHaveBeenCalled();
  });

  it.each([ROLE.TUTOR, ROLE.ADMIN, null])('rejects a caller whose course role is %s', async (roleId) => {
    mocks.getCourseProgress.mockResolvedValue({ roleId });
    givenCourse(false);

    await expect(requestCourseCertificate(COURSE_ID, STUDENT_ID)).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.createCourseCertificateRequest).not.toHaveBeenCalled();
  });

  it('sends nothing when the student already asked', async () => {
    mocks.getCourseCertificateRequest.mockResolvedValue({ id: 'req-0', requestedAt: '2026-12-01 09:00:00+00' });

    const result = await requestCourseCertificate(COURSE_ID, STUDENT_ID);

    expect(result).toEqual({ requestedAt: '2026-12-01 09:00:00+00' });
    expect(mocks.createCourseCertificateRequest).not.toHaveBeenCalled();
    expect(mocks.enqueueTransactionalEmail).not.toHaveBeenCalled();
  });

  it('sends nothing when a concurrent request won the insert', async () => {
    givenCourse(false);
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.createCourseCertificateRequest.mockResolvedValue(null);
    mocks.getCourseCertificateRequest
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'req-0', requestedAt: '2026-12-01 09:00:00+00' });

    const result = await requestCourseCertificate(COURSE_ID, STUDENT_ID);

    expect(result).toEqual({ requestedAt: '2026-12-01 09:00:00+00' });
    expect(mocks.enqueueTransactionalEmail).not.toHaveBeenCalled();
  });
});
