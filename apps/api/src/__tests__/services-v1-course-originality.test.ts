import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@api/services/integrity', () => ({
  getExerciseOriginalityClusters: vi.fn(),
  getExerciseOriginalityOverview: vi.fn(),
  getExerciseOriginalitySettings: vi.fn(),
  getSubmissionOriginalityReport: vi.fn(),
  getSubmissionOriginalitySource: vi.fn(),
  recheckExerciseOriginality: vi.fn(),
  recheckSubmissionOriginality: vi.fn(),
  reviewSubmissionOriginality: vi.fn(),
  updateExerciseOriginalitySettings: vi.fn()
}));
vi.mock('@api/services/v1/shared', () => ({
  assertAutomationActor: vi.fn((actorId: string | null) => {
    if (!actorId) throw new Error('no actor');
  }),
  assertCourseBelongsToOrganization: vi.fn(),
  assertCourseGrader: vi.fn(),
  assertCourseTeamAccess: vi.fn()
}));
vi.mock('@api/services/v1/courses/exercises', () => ({ assertExerciseBelongsToCourse: vi.fn() }));

import { getExerciseOriginalityClusters, getSubmissionOriginalityReport } from '@api/services/integrity';
import { assertCourseBelongsToOrganization, assertCourseGrader } from '@api/services/v1/shared';
import { assertExerciseBelongsToCourse } from '@api/services/v1/courses/exercises';
import { AppError, ErrorCodes } from '@api/utils/errors';
import {
  getExerciseOriginalityClustersService,
  getSubmissionOriginalityService
} from '@api/services/v1/courses/originality';

const ORG_ID = 'org-1';
const ACTOR_ID = 'actor-1';
const COURSE_ID = 'course-1';
const exerciseParams = { courseId: COURSE_ID, exerciseId: 'exercise-1' };
const submissionParams = { courseId: COURSE_ID, submissionId: 'submission-1' };

const writingTrace = {
  questionId: 7,
  documentId: 'document-1',
  summary: { pasteCount: 1, pastedChars: 40 },
  pasteSpans: [{ atMs: 1_000, chars: 40, start: 0, end: 40, overlapsMatch: true }],
  timeline: [{ atMs: 1_000, chars: 40 }],
  recordedAt: '2026-12-16 10:00:00+00'
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('getSubmissionOriginalityService', () => {
  it('drops the engine version and keeps the phase two fields', async () => {
    vi.mocked(getSubmissionOriginalityReport).mockResolvedValue({
      entitlement: { entitled: true, engineConfigured: true },
      check: {
        id: 'check-1',
        engineVersion: 'engine-9',
        similarityPercent: 30,
        paraphrasePercent: 12,
        webStatus: 'ok',
        webQueries: 3
      },
      documents: [],
      matches: [],
      writingTraces: [writingTrace]
    } as never);

    const report = await getSubmissionOriginalityService(ORG_ID, ACTOR_ID, submissionParams);

    expect(report.check).not.toHaveProperty('engineVersion');
    expect(report.check).toMatchObject({ paraphrasePercent: 12, webStatus: 'ok', webQueries: 3 });
    expect(report.writingTraces).toEqual([writingTrace]);
  });

  it('keeps writing traces when the submission was never checked', async () => {
    vi.mocked(getSubmissionOriginalityReport).mockResolvedValue({
      entitlement: { entitled: true, engineConfigured: true },
      check: null,
      documents: [],
      matches: [],
      writingTraces: [{ ...writingTrace, documentId: null }]
    } as never);

    const report = await getSubmissionOriginalityService(ORG_ID, ACTOR_ID, submissionParams);

    expect(report.check).toBeNull();
    expect(report.writingTraces).toHaveLength(1);
  });
});

describe('getExerciseOriginalityClustersService', () => {
  it('checks the course, the grader and the exercise before asking for clusters', async () => {
    const clusters = { entitlement: { entitled: true, engineConfigured: true }, status: 'ok', clusters: [] };
    vi.mocked(getExerciseOriginalityClusters).mockResolvedValue(clusters as never);

    const result = await getExerciseOriginalityClustersService(ORG_ID, ACTOR_ID, exerciseParams);

    expect(result).toEqual(clusters);
    expect(assertCourseBelongsToOrganization).toHaveBeenCalledWith(ORG_ID, COURSE_ID);
    expect(assertCourseGrader).toHaveBeenCalledWith(COURSE_ID, ACTOR_ID);
    expect(assertExerciseBelongsToCourse).toHaveBeenCalledWith(COURSE_ID, 'exercise-1');
    expect(getExerciseOriginalityClusters).toHaveBeenCalledWith(COURSE_ID, 'exercise-1');
  });

  it('never asks for clusters when the key creator cannot grade the course', async () => {
    vi.mocked(assertCourseGrader).mockRejectedValueOnce(new AppError('Forbidden', ErrorCodes.FORBIDDEN, 403));

    await expect(getExerciseOriginalityClustersService(ORG_ID, ACTOR_ID, exerciseParams)).rejects.toMatchObject({
      statusCode: 403
    });
    expect(getExerciseOriginalityClusters).not.toHaveBeenCalled();
  });

  it('never asks for clusters of an exercise outside the course', async () => {
    vi.mocked(assertExerciseBelongsToCourse).mockRejectedValueOnce(
      new AppError('Exercise not found', ErrorCodes.EXERCISE_NOT_FOUND, 404)
    );

    await expect(getExerciseOriginalityClustersService(ORG_ID, ACTOR_ID, exerciseParams)).rejects.toMatchObject({
      statusCode: 404
    });
    expect(getExerciseOriginalityClusters).not.toHaveBeenCalled();
  });

  it('refuses a key without a creator', async () => {
    await expect(getExerciseOriginalityClustersService(ORG_ID, null, exerciseParams)).rejects.toThrow();
    expect(getExerciseOriginalityClusters).not.toHaveBeenCalled();
  });
});
