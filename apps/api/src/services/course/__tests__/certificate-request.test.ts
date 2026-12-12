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
  markCourseCertificateRequestNotified: vi.fn(),
  getOrganizationById: vi.fn(),
  getOrganizationAdminEmails: vi.fn(),
  getProfilesByIds: vi.fn(),
  enqueueTransactionalEmail: vi.fn(),
  isRedisConfigured: vi.fn()
}));

vi.mock('@cio/db/queries/course/course', () => ({
  getCourseById: mocks.getCourseById,
  getCourseProgress: mocks.getCourseProgress
}));
vi.mock('@cio/db/queries/tag', () => ({ getCourseOrganizationId: mocks.getCourseOrganizationId }));
vi.mock('@cio/db/queries/certificate', () => ({
  createCourseCertificateRequest: mocks.createCourseCertificateRequest,
  getCourseCertificateRequest: mocks.getCourseCertificateRequest,
  listCourseCertificateRequests: mocks.listCourseCertificateRequests,
  markCourseCertificateRequestNotified: mocks.markCourseCertificateRequestNotified
}));
vi.mock('@cio/db/queries/organization', () => ({
  getOrganizationById: mocks.getOrganizationById,
  getOrganizationAdminEmails: mocks.getOrganizationAdminEmails
}));
vi.mock('@cio/db/queries/auth/profile', () => ({ getProfilesByIds: mocks.getProfilesByIds }));
vi.mock('@cio/core/config/dashboard-url', () => ({ getAppBaseUrl: () => 'https://app.example.com' }));
vi.mock('@cio/jobs', () => ({ isRedisConfigured: mocks.isRedisConfigured }));
vi.mock('@api/services/jobs/email-jobs', () => ({ enqueueTransactionalEmail: mocks.enqueueTransactionalEmail }));
vi.mock('../certificate-plan', () => ({ orgHasCertificatesEnabled: mocks.orgHasCertificatesEnabled }));

import { getCertificateRequestStatus, requestCourseCertificate } from '../certificate-request';

const COURSE_ID = '11111111-1111-4111-8111-111111111111';
const STUDENT_ID = '22222222-2222-4222-8222-222222222222';

function existingRequest(notifiedAt: string | null) {
  return {
    id: 'req-0',
    courseId: COURSE_ID,
    profileId: STUDENT_ID,
    reason: 'DISABLED',
    requestedAt: '2026-12-01 09:00:00+00',
    notifiedAt
  };
}

function givenCourse(isDownloadable: boolean) {
  mocks.getCourseById.mockResolvedValue([
    { id: COURSE_ID, title: 'Intro <b>Course</b>', certificate: { isDownloadable } }
  ]);
}

describe('requestCourseCertificate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isRedisConfigured.mockReturnValue(true);
    mocks.getCourseProgress.mockResolvedValue({ roleId: ROLE.STUDENT });
    mocks.getCourseCertificateRequest.mockResolvedValue(null);
    mocks.getCourseOrganizationId.mockResolvedValue('org-1');
    mocks.getOrganizationById.mockResolvedValue({ id: 'org-1', name: 'Acme', siteName: 'acme' });
    mocks.getOrganizationAdminEmails.mockResolvedValue([
      { email: 'a@acme.test', fullname: 'A' },
      { email: 'b@acme.test', fullname: 'B' }
    ]);
    mocks.getProfilesByIds.mockResolvedValue([{ id: STUDENT_ID, fullname: 'Sam Student', email: 'sam@test' }]);
    mocks.createCourseCertificateRequest.mockImplementation(async (values: { reason: string }) => ({
      id: 'req-1',
      courseId: COURSE_ID,
      profileId: STUDENT_ID,
      reason: values.reason,
      requestedAt: '2026-12-12 10:00:00+00',
      notifiedAt: null
    }));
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
    expect(mocks.markCourseCertificateRequestNotified).toHaveBeenCalledWith('req-1');
    expect(mocks.enqueueTransactionalEmail).toHaveBeenCalledWith(
      'certificateRequested',
      expect.objectContaining({
        to: 'a@acme.test',
        fields: expect.objectContaining({ reason: 'PLAN', actionUrl: 'https://app.example.com/org/acme?upgrade=true' })
      })
    );
  });

  it('keeps the request pending when the email queue is not configured', async () => {
    givenCourse(true);
    mocks.orgHasCertificatesEnabled.mockResolvedValue(false);
    mocks.isRedisConfigured.mockReturnValue(false);

    const result = await requestCourseCertificate(COURSE_ID, STUDENT_ID);

    expect(result).toEqual({ requestedAt: '2026-12-12 10:00:00+00' });
    expect(mocks.enqueueTransactionalEmail).not.toHaveBeenCalled();
    expect(mocks.markCourseCertificateRequestNotified).not.toHaveBeenCalled();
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

  it('sends nothing when the student already asked and the admins were emailed', async () => {
    mocks.getCourseCertificateRequest.mockResolvedValue(existingRequest('2026-12-01 09:05:00+00'));

    const result = await requestCourseCertificate(COURSE_ID, STUDENT_ID);

    expect(result).toEqual({ requestedAt: '2026-12-01 09:00:00+00' });
    expect(mocks.createCourseCertificateRequest).not.toHaveBeenCalled();
    expect(mocks.enqueueTransactionalEmail).not.toHaveBeenCalled();
  });

  it('retries the admin emails of a request whose emails were not all queued', async () => {
    givenCourse(false);
    mocks.getCourseCertificateRequest.mockResolvedValue(existingRequest(null));

    await requestCourseCertificate(COURSE_ID, STUDENT_ID);

    expect(mocks.createCourseCertificateRequest).not.toHaveBeenCalled();
    expect(mocks.enqueueTransactionalEmail).toHaveBeenCalledWith(
      'certificateRequested',
      expect.objectContaining({ idempotencyKey: 'certificate-request:req-0:a@acme.test' })
    );
    expect(mocks.markCourseCertificateRequestNotified).toHaveBeenCalledWith('req-0');
  });

  it('keeps a request pending when an admin email cannot be queued', async () => {
    givenCourse(false);
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.enqueueTransactionalEmail.mockRejectedValueOnce(new Error('redis down'));

    const result = await requestCourseCertificate(COURSE_ID, STUDENT_ID);

    expect(result).toEqual({ requestedAt: '2026-12-12 10:00:00+00' });
    expect(mocks.enqueueTransactionalEmail).toHaveBeenCalledTimes(2);
    expect(mocks.markCourseCertificateRequestNotified).not.toHaveBeenCalled();
  });

  it('retries pending admin emails when the student reopens the page', async () => {
    givenCourse(false);
    mocks.getCourseCertificateRequest.mockResolvedValue(existingRequest(null));

    const status = await getCertificateRequestStatus(COURSE_ID, STUDENT_ID);

    expect(status).toEqual({ requestedAt: '2026-12-01 09:00:00+00' });
    expect(mocks.markCourseCertificateRequestNotified).toHaveBeenCalledWith('req-0');
  });

  it('sends nothing when a concurrent request won the insert and emailed the admins', async () => {
    givenCourse(false);
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.createCourseCertificateRequest.mockResolvedValue(null);
    mocks.getCourseCertificateRequest
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existingRequest('2026-12-01 09:05:00+00'));

    const result = await requestCourseCertificate(COURSE_ID, STUDENT_ID);

    expect(result).toEqual({ requestedAt: '2026-12-01 09:00:00+00' });
    expect(mocks.enqueueTransactionalEmail).not.toHaveBeenCalled();
  });
});
