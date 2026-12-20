import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSubmission: vi.fn(),
  getCourseWithOrgData: vi.fn(),
  canAccessCourseSubmissions: vi.fn(),
  returnSubmission: vi.fn(),
  notifySubmissionReturned: vi.fn()
}));

vi.mock('@api/services/submission/submission', () => ({
  getSubmission: mocks.getSubmission,
  resolveSubmissionGradingState: vi.fn()
}));
vi.mock('@api/services/course/compliance', () => ({ getCourseComplianceOverview: vi.fn() }));
vi.mock('@cio/db/queries/course', () => ({ getCourseWithOrgData: mocks.getCourseWithOrgData }));
vi.mock('@cio/db/queries/group', () => ({ canAccessCourseSubmissions: mocks.canAccessCourseSubmissions }));
vi.mock('@cio/db/queries/submission/submission', () => ({ returnSubmission: mocks.returnSubmission }));
vi.mock('@cio/core/services/notification/course-events', () => ({
  notifySubmissionReturned: mocks.notifySubmissionReturned
}));

import { returnGradingQueueSubmission } from '@api/services/account/teaching';

const submission = { id: 'submission-1', courseId: 'course-1', exerciseId: 'exercise-1', submittedBy: 'member-1' };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSubmission.mockResolvedValue(submission);
  mocks.getCourseWithOrgData.mockResolvedValue({ id: 'course-1', orgId: 'org-1' });
  mocks.canAccessCourseSubmissions.mockResolvedValue(true);
  mocks.returnSubmission.mockResolvedValue({ id: 'submission-1' });
});

describe('returnGradingQueueSubmission', () => {
  it('marks the submission returned with the feedback and notifies the learner after the write', async () => {
    const result = await returnGradingQueueSubmission('org-1', 'tutor-1', 'submission-1', { feedback: 'Add sources' });

    expect(mocks.returnSubmission).toHaveBeenCalledWith('submission-1', {
      feedback: 'Add sources',
      returnedAt: result.returnedAt
    });
    expect(mocks.notifySubmissionReturned).toHaveBeenCalledWith({
      submissionId: 'submission-1',
      exerciseId: 'exercise-1',
      courseId: 'course-1',
      submittedByGroupMemberId: 'member-1',
      returnedAt: result.returnedAt,
      actorProfileId: 'tutor-1'
    });
    expect(mocks.returnSubmission.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.notifySubmissionReturned.mock.invocationCallOrder[0]!
    );
  });

  it('leaves the feedback untouched when none is given', async () => {
    await returnGradingQueueSubmission('org-1', 'tutor-1', 'submission-1', { feedback: '' });

    expect(mocks.returnSubmission).toHaveBeenCalledWith(
      'submission-1',
      expect.objectContaining({ feedback: undefined })
    );
  });

  it('returns 404 for a submission in another organization', async () => {
    mocks.getCourseWithOrgData.mockResolvedValue({ id: 'course-1', orgId: 'org-2' });

    await expect(returnGradingQueueSubmission('org-1', 'tutor-1', 'submission-1', {})).rejects.toMatchObject({
      statusCode: 404
    });
    expect(mocks.returnSubmission).not.toHaveBeenCalled();
  });

  it('returns 403 when the caller cannot grade the course and sends nothing', async () => {
    mocks.canAccessCourseSubmissions.mockResolvedValue(false);

    await expect(returnGradingQueueSubmission('org-1', 'tutor-1', 'submission-1', {})).rejects.toMatchObject({
      statusCode: 403
    });
    expect(mocks.returnSubmission).not.toHaveBeenCalled();
    expect(mocks.notifySubmissionReturned).not.toHaveBeenCalled();
  });
});
