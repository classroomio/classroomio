import type { TLearningPathCourseRow } from '@cio/db/queries/learning-path/learning-path';
import { describe, expect, it } from 'vitest';

import { learningPathFacts } from '../facts';

function course(overrides: Partial<TLearningPathCourseRow>): TLearningPathCourseRow {
  return {
    pathCourseId: 'pc',
    order: 1,
    courseId: 'c',
    title: 'Course',
    description: null,
    logo: '',
    bannerImage: null,
    slug: null,
    groupId: null,
    isPublished: true,
    status: 'ACTIVE',
    metadata: {},
    addedAt: '2026-01-01T00:00:00.000Z',
    cost: 0,
    currency: 'USD',
    lessonCount: 1,
    exerciseCount: 0,
    videoSeconds: 0,
    ...overrides
  };
}

describe('learningPathFacts', () => {
  it('sums set durations and video lengths, and takes the hardest level', () => {
    const facts = learningPathFacts([
      course({ metadata: { durationMinutes: 50, level: 'beginner' } as TLearningPathCourseRow['metadata'] }),
      course({ videoSeconds: 1800, metadata: { level: 'advanced' } as TLearningPathCourseRow['metadata'] }),
      course({ metadata: { level: 'intermediate' } as TLearningPathCourseRow['metadata'] })
    ]);

    expect(facts).toEqual({ durationMinutes: 80, level: 'advanced' });
  });

  it('ignores unpublished courses', () => {
    const facts = learningPathFacts([
      course({
        isPublished: false,
        metadata: { durationMinutes: 90, level: 'advanced' } as TLearningPathCourseRow['metadata']
      }),
      course({ metadata: { durationMinutes: 20 } as TLearningPathCourseRow['metadata'] })
    ]);

    expect(facts).toEqual({ durationMinutes: 20, level: null });
  });

  it('returns nulls when no course has a duration or level', () => {
    expect(learningPathFacts([course({})])).toEqual({ durationMinutes: null, level: null });
  });
});
