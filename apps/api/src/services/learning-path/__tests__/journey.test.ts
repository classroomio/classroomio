import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE } from '@cio/utils/constants';
import { ErrorCodes } from '@api/utils/errors';
import type { TLearningPath, TLearningPathMember } from '@cio/db/types';
import type { TPathJourneyCourse } from '@cio/db/queries/learning-path';

const mocks = vi.hoisted(() => ({
  getMemberByPathAndProfile: vi.fn(),
  getPathJourney: vi.fn(),
  getLearningPathCertificate: vi.fn(),
  getCourseAuthors: vi.fn(),
  getLearningPathCourseSlot: vi.fn(),
  markMemberCourseOpened: vi.fn(),
  orgHasCertificatesEnabled: vi.fn(),
  evaluateMemberPathCourses: vi.fn(),
  getCourseMinutes: vi.fn(),
  syncPathProgressForMember: vi.fn()
}));

vi.mock('@cio/db/queries/learning-path', () => ({
  getMemberByPathAndProfile: mocks.getMemberByPathAndProfile,
  getPathJourney: mocks.getPathJourney,
  getLearningPathCertificate: mocks.getLearningPathCertificate,
  getCourseAuthors: mocks.getCourseAuthors,
  getLearningPathCourseSlot: mocks.getLearningPathCourseSlot,
  markMemberCourseOpened: mocks.markMemberCourseOpened
}));

vi.mock('@cio/core/services/learning-path/path-course-state', () => ({
  evaluateMemberPathCourses: mocks.evaluateMemberPathCourses
}));

vi.mock('@cio/core/services/learning-path/duration', () => ({
  getCourseMinutes: mocks.getCourseMinutes
}));

vi.mock('@cio/core/services/learning-path/progress-sync', () => ({
  syncPathProgressForMember: mocks.syncPathProgressForMember
}));

vi.mock('@api/utils/plan-features', () => ({
  orgHasCertificatesEnabled: mocks.orgHasCertificatesEnabled
}));

import { getPathJourneyService, markPathCourseOpenedService, nextDueAt, summarizeJourney } from '../journey';

const path = {
  id: 'path-1',
  publicId: 'Ab12Cd34',
  organizationId: 'org-1',
  name: 'Data Science',
  slug: 'data-science',
  description: 'Learn data',
  coverImage: null,
  coverImageAlt: 'A chart',
  sequentialUnlock: true,
  pausedAt: null,
  showDuration: false,
  showAuthors: false,
  durationMinutesOverride: null,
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
    coverImageAlt: '',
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

type TStateOverrides = { isMet?: boolean; isUnlocked?: boolean; dueAt?: string | null; progressPercent?: number };

/** Path-rule state per course; by default a course's requirement is met exactly when the course is complete. */
function statesFor(courses: TPathJourneyCourse[], overrides: Record<string, TStateOverrides> = {}) {
  return courses.map((journeyCourse) => ({
    slot: { courseId: journeyCourse.courseId, requiredExercise: null },
    requirement: { kind: 'course_completion' },
    requiredPassThreshold: null,
    requiredExercise: null,
    isMet: journeyCourse.isComplete,
    isUnlocked: true,
    progressPercent: journeyCourse.progress,
    dueAt: null,
    ...overrides[journeyCourse.courseId]
  }));
}

function givenJourney(courses: TPathJourneyCourse[], overrides: Record<string, TStateOverrides> = {}) {
  mocks.getPathJourney.mockResolvedValue(journeyRows(courses));
  mocks.evaluateMemberPathCourses.mockResolvedValue(statesFor(courses, overrides));
}

describe('getPathJourneyService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.orgHasCertificatesEnabled.mockResolvedValue(true);
    mocks.getLearningPathCertificate.mockResolvedValue({ certificateId: 'CERT-1' });
  });

  it('summarises live course completion the way evaluatePathCompletion does', async () => {
    givenJourney([course('a', true), course('b', false), course('c', false)]);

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
      coverImageAlt: 'A chart',
      sequentialUnlock: true,
      pausedAt: null,
      durationMinutes: null
    });
  });

  it('marks an activity-only course in progress once any activity is done', async () => {
    givenJourney([{ ...course('a', false), progress: 50 }], { a: { isMet: false, progressPercent: 50 } });

    const journey = await getPathJourneyService(path, { ...member, status: 'IN_PROGRESS' }, 'ada');

    expect(journey.courses[0]).toMatchObject({ courseId: 'a', status: 'IN_PROGRESS', progress: 50 });
  });

  it('points a finished path at its last course and offers the downloadable certificate', async () => {
    givenJourney([course('a', true), course('b', true)]);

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

  it('never counts a path with no courses as complete', async () => {
    givenJourney([]);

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
    givenJourney([course('a', true)]);

    const journey = await getPathJourneyService(path, member, 'ada');

    expect(journey.certificateEnabled).toBe(false);
    expect(journey.certificateAvailable).toBe(false);
  });

  it('reports the certificate unavailable when the path certificate is not downloadable', async () => {
    givenJourney([course('a', true)]);

    const journey = await getPathJourneyService({ ...path, certificate: {} } as TLearningPath, member, 'ada');

    expect(journey.certificateEnabled).toBe(false);
    expect(journey.certificateAvailable).toBe(false);
  });

  it('reports the certificate unavailable until one is issued, as the download guard requires', async () => {
    mocks.getLearningPathCertificate.mockResolvedValue(null);
    givenJourney([course('a', true)]);

    const journey = await getPathJourneyService(path, member, 'ada');

    expect(journey.isComplete).toBe(true);
    expect(journey.certificateAvailable).toBe(false);
    expect(mocks.getLearningPathCertificate).toHaveBeenCalledWith('member-1');
  });

  it('reports the certificate unavailable while the path is still in progress', async () => {
    givenJourney([course('a', true), course('b', false)]);

    const journey = await getPathJourneyService(path, { ...member, status: 'IN_PROGRESS' }, 'ada');

    expect(journey.certificateEnabled).toBe(true);
    expect(journey.certificateAvailable).toBe(false);
  });

  it('finds the enrollment of an org admin, whom the middleware passes without one', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue(member);
    givenJourney([course('a', true)]);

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

  it('counts a course as done in the path once its requirement is met, even before the course is complete', async () => {
    givenJourney([course('a', false), course('b', false)], { a: { isMet: true } });

    const journey = await getPathJourneyService(path, { ...member, status: 'IN_PROGRESS' }, 'ada');

    expect(journey.courses[0]).toMatchObject({
      courseId: 'a',
      isComplete: true,
      isCourseComplete: false,
      status: 'COMPLETED'
    });
    expect(journey).toMatchObject({ completedCourses: 1, currentCourseId: 'b' });
  });

  it('locks every course while the path is paused', async () => {
    givenJourney([course('a', false), course('b', false)]);

    const journey = await getPathJourneyService(
      { ...path, pausedAt: '2026-09-10 00:00:00+00' } as TLearningPath,
      { ...member, status: 'IN_PROGRESS' },
      'ada'
    );

    expect(journey.isPaused).toBe(true);
    expect(journey.courses.map((journeyCourse) => [journeyCourse.isUnlocked, journeyCourse.status])).toEqual([
      [false, 'LOCKED'],
      [false, 'LOCKED']
    ]);
  });

  it('reports the earliest due date among courses not yet done', async () => {
    givenJourney([course('a', true), course('b', false), course('c', false)], {
      a: { dueAt: '2026-09-01T00:00:00.000Z' },
      b: { dueAt: '2026-10-05T00:00:00.000Z' },
      c: { dueAt: '2026-10-01T00:00:00.000Z' }
    });

    const journey = await getPathJourneyService(path, { ...member, status: 'IN_PROGRESS' }, 'ada');

    expect(journey.nextDueAt).toBe('2026-10-01T00:00:00.000Z');
    expect(journey.courses[1].dueAt).toBe('2026-10-05T00:00:00.000Z');
  });

  it('adds durations and authors only when the path shows them', async () => {
    givenJourney([course('a', false), course('b', false)]);
    mocks.getCourseMinutes.mockResolvedValue(
      new Map([
        ['a', 30],
        ['b', 45]
      ])
    );
    mocks.getCourseAuthors.mockResolvedValue(new Map([['a', [{ name: 'Ada', avatarUrl: null }]]]));

    const hidden = await getPathJourneyService(path, member, 'ada');

    expect(hidden.path.durationMinutes).toBeNull();
    expect(hidden.courses[0]).toMatchObject({ durationMinutes: null, authors: null });
    expect(mocks.getCourseMinutes).not.toHaveBeenCalled();

    const shown = await getPathJourneyService(
      { ...path, showDuration: true, showAuthors: true } as TLearningPath,
      member,
      'ada'
    );

    expect(shown.path.durationMinutes).toBe(75);
    expect(shown.courses[0]).toMatchObject({ durationMinutes: 30, authors: [{ name: 'Ada', avatarUrl: null }] });
  });

  it('keeps a completed member complete when the path gained a course they have not done', async () => {
    givenJourney([course('a', true), course('b', true), course('new', false)]);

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

  it("reads course certificates by the org plan, even when the path's own certificate is off", async () => {
    givenJourney([course('a', true)]);

    await getPathJourneyService({ ...path, certificate: {} } as TLearningPath, member, 'ada');

    expect(mocks.getPathJourney).toHaveBeenCalledWith(expect.objectContaining({ certificatesEnabled: true }));
  });
  it('reads course certificates as unavailable when the plan has no certificates', async () => {
    mocks.orgHasCertificatesEnabled.mockResolvedValue(false);
    givenJourney([course('a', true)]);

    await getPathJourneyService(path, member, 'ada');

    expect(mocks.getPathJourney).toHaveBeenCalledWith(expect.objectContaining({ certificatesEnabled: false }));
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
    givenJourney([course('a', false)]);

    const journey = await getPathJourneyService(unpublishedPath, tutor, 'tutor-1');

    expect(journey.path.id).toBe('path-1');
    expect(mocks.getPathJourney).toHaveBeenCalledWith(expect.objectContaining({ profileId: 'tutor-1' }));
  });
  it('shows an unpublished path to an org admin who is enrolled in it', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue(member);
    givenJourney([course('a', true)]);

    const journey = await getPathJourneyService(unpublishedPath, null, 'admin-1');

    expect(journey.path.id).toBe('path-1');
  });

  it('uses the duration override as the path total', async () => {
    givenJourney([course('a', false)]);
    mocks.getCourseMinutes.mockResolvedValue(new Map([['a', 30]]));

    const journey = await getPathJourneyService(
      { ...path, showDuration: true, durationMinutesOverride: 120 } as TLearningPath,
      member,
      'ada'
    );

    expect(journey.path.durationMinutes).toBe(120);
  });
});

describe('nextDueAt', () => {
  it('ignores finished courses and courses without a due date', () => {
    expect(
      nextDueAt([
        { dueAt: null, isComplete: false },
        { dueAt: '2026-01-01T00:00:00.000Z', isComplete: true },
        { dueAt: '2026-03-01T00:00:00.000Z', isComplete: false }
      ])
    ).toBe('2026-03-01T00:00:00.000Z');
    expect(nextDueAt([])).toBeNull();
  });
});

describe('markPathCourseOpenedService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.evaluateMemberPathCourses.mockResolvedValue([{ slot: { id: 'slot-1', courseId: 'a' }, isUnlocked: true }]);
  });

  it('re-syncs the path on the first open of a course whose requirement is none', async () => {
    mocks.getLearningPathCourseSlot.mockResolvedValue({ id: 'slot-1', requirement: { kind: 'none' } });
    mocks.markMemberCourseOpened.mockResolvedValue(true);

    await expect(markPathCourseOpenedService(path, member, 'ada', 'a')).resolves.toEqual({ opened: true });

    expect(mocks.markMemberCourseOpened).toHaveBeenCalledWith('member-1', 'slot-1');
    expect(mocks.syncPathProgressForMember).toHaveBeenCalled();
  });

  it('does not re-sync for other requirements', async () => {
    mocks.getLearningPathCourseSlot.mockResolvedValue({ id: 'slot-1', requirement: { kind: 'course_completion' } });
    mocks.markMemberCourseOpened.mockResolvedValue(true);

    await markPathCourseOpenedService(path, member, 'ada', 'a');

    expect(mocks.syncPathProgressForMember).not.toHaveBeenCalled();
  });

  it('re-syncs on a repeat open of a none requirement so a failed first sync can recover', async () => {
    mocks.getLearningPathCourseSlot.mockResolvedValue({ id: 'slot-1', requirement: { kind: 'none' } });
    mocks.markMemberCourseOpened.mockResolvedValue(false);

    await markPathCourseOpenedService(path, member, 'ada', 'a');

    expect(mocks.syncPathProgressForMember).toHaveBeenCalledTimes(1);
  });

  it('does not record an open for a locked course', async () => {
    mocks.evaluateMemberPathCourses.mockResolvedValue([{ slot: { id: 'slot-1', courseId: 'a' }, isUnlocked: false }]);
    mocks.getLearningPathCourseSlot.mockResolvedValue({ id: 'slot-1', requirement: { kind: 'none' } });

    await expect(markPathCourseOpenedService(path, member, 'ada', 'a')).resolves.toEqual({ opened: false });

    expect(mocks.markMemberCourseOpened).not.toHaveBeenCalled();
    expect(mocks.syncPathProgressForMember).not.toHaveBeenCalled();
  });

  it('rejects opens while the path is paused', async () => {
    mocks.getLearningPathCourseSlot.mockResolvedValue({ id: 'slot-1', requirement: { kind: 'none' } });

    await expect(
      markPathCourseOpenedService({ ...path, pausedAt: '2026-09-10 00:00:00+00' } as TLearningPath, member, 'ada', 'a')
    ).rejects.toMatchObject({ code: ErrorCodes.LEARNING_PATH_PAUSED, statusCode: 403 });

    expect(mocks.markMemberCourseOpened).not.toHaveBeenCalled();
  });

  it('ignores team members who are not enrolled', async () => {
    mocks.getMemberByPathAndProfile.mockResolvedValue(null);

    await expect(markPathCourseOpenedService(path, null, 'admin-1', 'a')).resolves.toEqual({ opened: false });
    expect(mocks.getLearningPathCourseSlot).not.toHaveBeenCalled();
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
