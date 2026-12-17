import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE } from '@cio/utils/constants';
import { ErrorCodes } from '@api/utils/errors';
import type { TLearningPath, TLearningPathMember } from '@cio/db/types';
import type { TPathJourneyCourse } from '@cio/db/queries/learning-path';

const mocks = vi.hoisted(() => ({
  getMemberByPathAndProfile: vi.fn(),
  getPathJourney: vi.fn(),
  getLearningPathCertificate: vi.fn(),
  orgHasCertificatesEnabled: vi.fn()
}));

vi.mock('@cio/db/queries/learning-path', () => ({
  getMemberByPathAndProfile: mocks.getMemberByPathAndProfile,
  getPathJourney: mocks.getPathJourney,
  getLearningPathCertificate: mocks.getLearningPathCertificate
}));

vi.mock('@api/utils/plan-features', () => ({
  orgHasCertificatesEnabled: mocks.orgHasCertificatesEnabled
}));

import { getPathJourneyService, summarizeJourney } from '../journey';

const path = {
  id: 'path-1',
  publicId: 'Ab12Cd34',
  organizationId: 'org-1',
  name: 'Data Science',
  slug: 'data-science',
  description: 'Learn data',
  coverImage: null,
  sequentialUnlock: true,
  certificate: { isDownloadable: true },
  isPublished: true
} as unknown as TLearningPath;

const unpublishedPath = { ...path, isPublished: false } as TLearningPath;

const member = {
  id: 'member-1',
  roleId: ROLE.STUDENT,
  status: 'COMPLETED',
  enrolledAt: '2026-09-01 00:00:00+00',
  completedAt: '2026-09-20 00:00:00+00'
} as unknown as TLearningPathMember;

function course(courseId: string, isComplete: boolean): TPathJourneyCourse {
  return {
    courseId,
    position: 0,
    title: courseId,
    description: '',
    slug: null,
    logo: '',
    coverImage: '',
    type: 'SELF_PACED',
    status: isComplete ? 'COMPLETED' : 'NOT_STARTED',
    isUnlocked: true,
    isComplete,
    hasRequiredItems: true,
    certificateAvailable: false,
    progress: isComplete ? 100 : 0,
    lessonsCompleted: 0,
    lessonsTotal: 0,
    exercisesCompleted: 0,
    exercisesTotal: 0,
    lastProgressAt: null
  };
}

function journeyRows(courses: TPathJourneyCourse[]) {
  return { courses, lastProgressAt: '2026-09-18 10:00:00+00' };
}

describe('getPathJourneyService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.getLearningPathCertificate.mockResolvedValue({ certificateId: 'CERT-1' });
  });

  it('summarises live course completion the way evaluatePathCompletion does', async () => {
    mocks.getPathJourney.mockResolvedValue(journeyRows([course('a', true), course('b', false), course('c', false)]));

    const journey = await getPathJourneyService(path, { ...member, status: 'IN_PROGRESS' }, 'ada');

    expect(mocks.getPathJourney).toHaveBeenCalledWith({
      pathId: 'path-1',
      profileId: 'ada',
      sequentialUnlock: true,
      certificatesEnabled: true
    });
    expect(journey).toMatchObject({
      status: 'IN_PROGRESS',
      isComplete: false,
      progress: 33,
      completedCourses: 1,
      totalCourses: 3,
      currentCourseId: 'b',
      completedAt: null,
      lastProgressAt: '2026-09-18 10:00:00+00',
      certificateEnabled: true,
      certificateAvailable: false
    });
    expect(journey.path).toEqual({
      id: 'path-1',
      publicId: 'Ab12Cd34',
      name: 'Data Science',
      slug: 'data-science',
      description: 'Learn data',
      coverImage: null,
      sequentialUnlock: true
    });
  });

  it('points a finished path at its last course and offers the downloadable certificate', async () => {
    mocks.getPathJourney.mockResolvedValue(journeyRows([course('a', true), course('b', true)]));

    const journey = await getPathJourneyService(path, member, 'ada');

    expect(journey).toMatchObject({
      status: 'COMPLETED',
      isComplete: true,
      progress: 100,
      currentCourseId: 'b',
      completedAt: '2026-09-20 00:00:00+00',
      certificateEnabled: true,
      certificateAvailable: true
    });
    expect(mocks.orgHasCertificatesEnabled).toHaveBeenCalledWith('org-1');
  });

  it('keeps a completed member complete when the path gained a course they have not done', async () => {
    mocks.getPathJourney.mockResolvedValue(journeyRows([course('a', true), course('b', true), course('new', false)]));

    const journey = await getPathJourneyService(path, member, 'ada');

    expect(journey).toMatchObject({
      status: 'COMPLETED',
      isComplete: true,
      progress: 100,
      completedCourses: 2,
      totalCourses: 3,
      currentCourseId: 'new',
      completedAt: '2026-09-20 00:00:00+00',
      certificateAvailable: true
    });
  });

  it('never counts a path with no courses as complete', async () => {
    mocks.getPathJourney.mockResolvedValue(journeyRows([]));

    const journey = await getPathJourneyService(path, { ...member, status: 'NOT_STARTED' }, 'ada');

    expect(journey).toMatchObject({
      status: 'NOT_STARTED',
      isComplete: false,
      progress: 0,
      totalCourses: 0,
      currentCourseId: null,
      completedAt: null
    });
  });

  it('reports the certificate unavailable when the plan has no certificates', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(false);
    mocks.getPathJourney.mockResolvedValue(journeyRows([course('a', true)]));

    const journey = await getPathJourneyService(path, member, 'ada');

    expect(journey.certificateEnabled).toBe(false);
    expect(journey.certificateAvailable).toBe(false);
  });

  it('reports the certificate unavailable when the path certificate is not downloadable', async () => {
    mocks.getPathJourney.mockResolvedValue(journeyRows([course('a', true)]));

    const journey = await getPathJourneyService({ ...path, certificate: {} } as TLearningPath, member, 'ada');

    expect(journey.certificateEnabled).toBe(false);
    expect(journey.certificateAvailable).toBe(false);
    expect(mocks.getLearningPathCertificate).not.toHaveBeenCalled();
  });

  it("reads course certificates by the org plan, even when the path's own certificate is off", async () => {
    mocks.getPathJourney.mockResolvedValue(journeyRows([course('a', true)]));

    await getPathJourneyService({ ...path, certificate: {} } as TLearningPath, member, 'ada');

    expect(mocks.getPathJourney).toHaveBeenCalledWith(expect.objectContaining({ certificatesEnabled: true }));
  });

  it('reads course certificates as unavailable when the plan has no certificates', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(false);
    mocks.getPathJourney.mockResolvedValue(journeyRows([course('a', true)]));

    await getPathJourneyService(path, member, 'ada');

    expect(mocks.getPathJourney).toHaveBeenCalledWith(expect.objectContaining({ certificatesEnabled: false }));
  });

  it('reports the certificate unavailable until one is issued, as the download guard requires', async () => {
    mocks.getLearningPathCertificate.mockResolvedValue(null);
    mocks.getPathJourney.mockResolvedValue(journeyRows([course('a', true)]));

    const journey = await getPathJourneyService(path, member, 'ada');

    expect(journey.isComplete).toBe(true);
    expect(journey.certificateAvailable).toBe(false);
    expect(mocks.getLearningPathCertificate).toHaveBeenCalledWith('member-1');
  });

  it('reports the certificate unavailable while the path is still in progress', async () => {
    mocks.getPathJourney.mockResolvedValue(journeyRows([course('a', true), course('b', false)]));

    const journey = await getPathJourneyService(path, { ...member, status: 'IN_PROGRESS' }, 'ada');

    expect(journey.certificateEnabled).toBe(true);
    expect(journey.certificateAvailable).toBe(false);
  });

  it('finds the enrollment of an org admin, whom the middleware passes without one', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue(member);
    mocks.getPathJourney.mockResolvedValue(journeyRows([course('a', true)]));

    await getPathJourneyService(path, null, 'admin-1');

    expect(mocks.getMemberByPathAndProfile).toHaveBeenCalledWith('path-1', 'admin-1');
    expect(mocks.getPathJourney).toHaveBeenCalledWith(expect.objectContaining({ profileId: 'admin-1' }));
  });

  it('returns 404 for an org admin who is not enrolled', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue(null);

    await expect(getPathJourneyService(path, null, 'admin-1')).rejects.toMatchObject({
      code: ErrorCodes.LEARNING_PATH_MEMBER_NOT_FOUND,
      statusCode: 404
    });
    expect(mocks.getPathJourney).not.toHaveBeenCalled();
  });

  it('returns 404 to a student member of an unpublished path, as for an unpublished course', async () => {
    await expect(getPathJourneyService(unpublishedPath, member, 'ada')).rejects.toMatchObject({
      code: ErrorCodes.LEARNING_PATH_NOT_FOUND,
      statusCode: 404
    });
    expect(mocks.getPathJourney).not.toHaveBeenCalled();
  });

  it('shows an unpublished path to its tutor', async () => {
    const tutor = { ...member, roleId: ROLE.TUTOR, status: 'NOT_STARTED', completedAt: null } as TLearningPathMember;
    mocks.getPathJourney.mockResolvedValue(journeyRows([course('a', false)]));

    const journey = await getPathJourneyService(unpublishedPath, tutor, 'tutor-1');

    expect(journey.path.id).toBe('path-1');
    expect(mocks.getPathJourney).toHaveBeenCalledWith(expect.objectContaining({ profileId: 'tutor-1' }));
  });

  it('shows an unpublished path to an org admin who is enrolled in it', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue(member);
    mocks.getPathJourney.mockResolvedValue(journeyRows([course('a', true)]));

    const journey = await getPathJourneyService(unpublishedPath, null, 'admin-1');

    expect(journey.path.id).toBe('path-1');
  });
});

describe('summarizeJourney', () => {
  it('summarises live completion when the member has not completed the path', () => {
    expect(
      summarizeJourney([
        { courseId: 'a', isComplete: true },
        { courseId: 'b', isComplete: false }
      ])
    ).toMatchObject({
      status: 'IN_PROGRESS',
      isComplete: false,
      progressPercent: 50,
      currentCourseId: 'b'
    });
  });

  it('keeps a completed member at 100% while later courses are still open', () => {
    const summary = summarizeJourney(
      [
        { courseId: 'a', isComplete: true },
        { courseId: 'b', isComplete: false }
      ],
      { memberCompleted: true }
    );

    expect(summary).toMatchObject({
      status: 'COMPLETED',
      isComplete: true,
      progressPercent: 100,
      completedCourses: 1,
      totalCourses: 2,
      currentCourseId: 'b'
    });
  });
});
