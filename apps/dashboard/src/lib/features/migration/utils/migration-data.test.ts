import { describe, expect, it } from 'vitest';
import { getLaunchCourseErrors, getPlanLosses, isCourseAlreadyImported, parseMigrationPlan } from './migration-data';
import type { MigrationPlanCourse } from './types';

function planCourse(action: MigrationPlanCourse['action'], created: number, updated: number): MigrationPlanCourse {
  return {
    sourceId: '1',
    title: 'Biology',
    action,
    counts: { created, updated, unchanged: 3 },
    warnings: [],
    failedItems: []
  };
}

describe('isCourseAlreadyImported', () => {
  it('is true when the course exists and nothing in the file differs', () => {
    expect(isCourseAlreadyImported(planCourse('unchanged', 0, 0))).toBe(true);
  });

  it('is false when the course is the same but its content is new or changed', () => {
    expect(isCourseAlreadyImported(planCourse('unchanged', 2, 0))).toBe(false);
    expect(isCourseAlreadyImported(planCourse('unchanged', 0, 1))).toBe(false);
  });

  it('is false for a new course', () => {
    expect(isCourseAlreadyImported(planCourse('create', 0, 0))).toBe(false);
  });
});

describe('parseMigrationPlan', () => {
  const plan = {
    courses: [
      {
        ...planCourse('create', 4, 0),
        warnings: ['Two lessons are held back'],
        failedItems: [{ kind: 'question', sourceId: 'q1', title: 'Essay', reason: 'Not on your plan' }]
      }
    ],
    students: {
      staged: 1,
      newSeats: 1,
      seatsAvailable: null,
      invalid: [{ sourceId: 'u1', email: 'tutor@school.test', reason: 'STAFF_EMAIL' }]
    },
    warnings: [],
    skipped: [
      { kind: 'forum', title: 'Class forum', reason: 'Forums are not imported' },
      { kind: 'wiki', reason: 'Wikis are not imported' }
    ]
  };

  it('keeps everything the import leaves out, with its reason', () => {
    const parsed = parseMigrationPlan(plan)!;

    expect(getPlanLosses(parsed)).toEqual([
      { label: 'Essay', reason: 'Not on your plan' },
      { label: 'Class forum', reason: 'Forums are not imported' },
      { label: 'wiki', reason: 'Wikis are not imported' }
    ]);
    expect(parsed.students.invalid).toEqual([{ label: 'tutor@school.test', reason: 'STAFF_EMAIL' }]);
    expect(parsed.courses[0]!.warnings).toEqual(['Two lessons are held back']);
  });
});

describe('getLaunchCourseErrors', () => {
  it('names each course that could not be launched, even when no student failed', () => {
    const launch = {
      courses: [
        { sourceId: 'c1', error: { code: 'VALIDATION_ERROR', message: 'Templates cannot be published' } },
        { sourceId: 'c2', published: true }
      ],
      failedStudents: []
    };

    expect(getLaunchCourseErrors(launch, new Map([['c1', 'Biology']]))).toEqual([
      { label: 'Biology', reason: 'Templates cannot be published' }
    ]);
  });
});
