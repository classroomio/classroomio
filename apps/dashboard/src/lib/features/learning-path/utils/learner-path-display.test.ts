import { describe, expect, it } from 'vitest';
import {
  collectPathTags,
  formatAuthorNames,
  getDueLabel,
  getDurationLabel,
  getRequirementLabel,
  isRequirementBlocked,
  parseTagSlugs,
  type LearnerRequirement
} from './learner-path-display';

const NOW = new Date('2026-12-09T12:00:00Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function at(offsetMs: number) {
  return new Date(NOW.getTime() + offsetMs).toISOString();
}

function exerciseRequirement(overrides: Partial<NonNullable<LearnerRequirement['exercise']>> = {}): LearnerRequirement {
  return {
    kind: 'exercise',
    minProgressPercent: null,
    exercise: { title: 'Final quiz', passThreshold: 70, passed: false, attemptsExhausted: false, ...overrides }
  };
}

describe('getDurationLabel', () => {
  it('hides empty durations', () => {
    expect(getDurationLabel(null)).toBeNull();
    expect(getDurationLabel(0)).toBeNull();
  });

  it('uses minutes, hours, or both', () => {
    expect(getDurationLabel(45)).toEqual({ key: 'learningPath.learner.duration.minutes', params: { minutes: 45 } });
    expect(getDurationLabel(120)).toEqual({ key: 'learningPath.learner.duration.hours', params: { hours: 2 } });
    expect(getDurationLabel(150)).toEqual({
      key: 'learningPath.learner.duration.hours_minutes',
      params: { hours: 2, minutes: 30 }
    });
  });
});

describe('getRequirementLabel', () => {
  it('shows nothing for plain course completion', () => {
    expect(getRequirementLabel({ kind: 'course_completion', minProgressPercent: null, exercise: null })).toBeNull();
  });

  it('describes progress, exercise and optional requirements', () => {
    expect(getRequirementLabel({ kind: 'progress', minProgressPercent: 80, exercise: null })).toEqual({
      key: 'learningPath.learner.requirement.progress',
      params: { progress: 80 }
    });
    expect(getRequirementLabel(exerciseRequirement())).toEqual({
      key: 'learningPath.learner.requirement.exercise',
      params: { title: 'Final quiz', passThreshold: 70 }
    });
    expect(
      getRequirementLabel({ ...exerciseRequirement({ passThreshold: null }), kind: 'progress_and_exercise' })
    ).toEqual({
      key: 'learningPath.learner.requirement.progress_and_exercise',
      params: { progress: 100, title: 'Final quiz', passThreshold: 100 }
    });
    expect(getRequirementLabel({ kind: 'none', minProgressPercent: null, exercise: null })).toEqual({
      key: 'learningPath.learner.requirement.none'
    });
  });
});

describe('isRequirementBlocked', () => {
  it('is true only when attempts ran out without a pass on an exercise requirement', () => {
    expect(isRequirementBlocked(exerciseRequirement({ attemptsExhausted: true }))).toBe(true);
    expect(isRequirementBlocked(exerciseRequirement({ attemptsExhausted: true, passed: true }))).toBe(false);
    expect(
      isRequirementBlocked({ ...exerciseRequirement({ attemptsExhausted: true }), kind: 'course_completion' })
    ).toBe(false);
  });
});

describe('getDueLabel', () => {
  it('shows nothing when met or without a date', () => {
    expect(getDueLabel(at(2 * DAY), true, NOW)).toBeNull();
    expect(getDueLabel(null, false, NOW)).toBeNull();
  });

  it('counts days, then hours, then overdue time', () => {
    expect(getDueLabel(at(3 * DAY + HOUR), false, NOW)).toEqual({
      key: 'learningPath.learner.due.in_days',
      params: { count: 3 },
      tone: 'upcoming'
    });
    expect(getDueLabel(at(5 * HOUR), false, NOW)).toEqual({
      key: 'learningPath.learner.due.in_hours',
      params: { count: 5 },
      tone: 'due_soon'
    });
    expect(getDueLabel(at(-3 * HOUR), false, NOW)).toEqual({
      key: 'learningPath.learner.due.overdue_hours',
      params: { count: 3 },
      tone: 'overdue'
    });
    expect(getDueLabel(at(-2 * DAY - HOUR), false, NOW)).toEqual({
      key: 'learningPath.learner.due.overdue_days',
      params: { count: 2 },
      tone: 'overdue'
    });
  });
});

describe('formatAuthorNames', () => {
  it('joins trimmed names', () => {
    expect(formatAuthorNames([{ name: ' Ada ' }, { name: '' }, { name: 'Grace' }])).toBe('Ada, Grace');
    expect(formatAuthorNames(null)).toBe('');
  });
});

describe('collectPathTags', () => {
  it('dedupes tags by slug and sorts by name', () => {
    const tags = collectPathTags([
      { tags: [{ slug: 'sec', name: 'Security' }] },
      {
        tags: [
          { slug: 'ai', name: 'AI' },
          { slug: 'sec', name: 'Security' }
        ]
      },
      { tags: null }
    ]);

    expect(tags.map((tag) => tag.slug)).toEqual(['ai', 'sec']);
  });
});

describe('parseTagSlugs', () => {
  it('splits, trims and dedupes', () => {
    expect(parseTagSlugs(' ai, sec,,ai ')).toEqual(['ai', 'sec']);
    expect(parseTagSlugs(null)).toEqual([]);
  });
});
