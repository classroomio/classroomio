import { describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/learner/goals', () => ({
  getLearnerGoal: vi.fn(),
  listLearnerActivity: vi.fn(),
  upsertLearnerGoal: vi.fn()
}));

import { summarizeLearnerActivity } from '@cio/core/services/learner/goals';

describe('summarizeLearnerActivity', () => {
  it('counts lesson completions on each of the recent days', () => {
    const summary = summarizeLearnerActivity({
      activity: [
        { kind: 'lesson', at: '2026-12-10T09:00:00.000Z' },
        { kind: 'lesson', at: '2026-12-10T15:00:00.000Z' },
        { kind: 'exercise', at: '2026-12-11T10:00:00.000Z' },
        { kind: 'lesson', at: '2026-12-12T08:00:00.000Z' }
      ] as Parameters<typeof summarizeLearnerActivity>[0]['activity'],
      weeklyLessonTarget: 5,
      timeZone: 'UTC',
      now: new Date('2026-12-12T12:00:00.000Z')
    });
    const lessonsByDate = Object.fromEntries(summary.streak.days.map((day) => [day.date, day.lessons]));

    expect(lessonsByDate['2026-12-10']).toBe(2);
    expect(lessonsByDate['2026-12-11']).toBe(0);
    expect(lessonsByDate['2026-12-12']).toBe(1);
    expect(summary.streak.days.find((day) => day.date === '2026-12-11')?.active).toBe(true);
  });
});
