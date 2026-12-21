import { describe, expect, it } from 'vitest';
import { isCourseAlreadyImported } from './migration-data';
import type { MigrationPlanCourse } from './types';

function planCourse(action: MigrationPlanCourse['action'], created: number, updated: number): MigrationPlanCourse {
  return { sourceId: '1', title: 'Biology', action, counts: { created, updated, unchanged: 3 }, warnings: [] };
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
