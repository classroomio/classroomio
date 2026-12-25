import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ErrorCodes } from '@api/utils/errors';
import { Hono } from '@api/utils/hono';

import { sectionInCourseMiddleware } from './section-in-course';

const mocks = vi.hoisted(() => ({
  getCourseSectionById: vi.fn()
}));

vi.mock('@cio/db/queries/course', () => ({
  getCourseSectionById: (sectionId: string) => mocks.getCourseSectionById(sectionId)
}));

const COURSE_A = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const COURSE_B = '9a1c3e5f-2b4d-4f6a-8c0e-1d3f5a7b9c2e';
const SECTION_ID = 'b2f0a5d4-8c1e-4a6b-9d3f-2e7c8a1b4d5e';

function buildApp() {
  return new Hono().put('/course/:courseId/section/:sectionId', sectionInCourseMiddleware, (c) =>
    c.json({ success: true })
  );
}

describe('sectionInCourseMiddleware', () => {
  beforeEach(() => {
    mocks.getCourseSectionById.mockReset();
  });

  it('allows a section that belongs to the course in the URL', async () => {
    mocks.getCourseSectionById.mockResolvedValue({ id: SECTION_ID, courseId: COURSE_A });

    const response = await buildApp().request(`/course/${COURSE_A}/section/${SECTION_ID}`, { method: 'PUT' });

    expect(response.status).toBe(200);
  });

  it('rejects a section from another course', async () => {
    mocks.getCourseSectionById.mockResolvedValue({ id: SECTION_ID, courseId: COURSE_B });

    const response = await buildApp().request(`/course/${COURSE_A}/section/${SECTION_ID}`, { method: 'PUT' });

    expect(response.status).toBe(404);
    expect((await response.json()).code).toBe(ErrorCodes.COURSE_SECTION_NOT_FOUND);
  });

  it('rejects a section that does not exist', async () => {
    mocks.getCourseSectionById.mockResolvedValue(null);

    const response = await buildApp().request(`/course/${COURSE_A}/section/${SECTION_ID}`, { method: 'PUT' });

    expect(response.status).toBe(404);
  });

  it('rejects a malformed section id without querying', async () => {
    const response = await buildApp().request(`/course/${COURSE_A}/section/not-a-uuid`, { method: 'PUT' });

    expect(response.status).toBe(400);
    expect(mocks.getCourseSectionById).not.toHaveBeenCalled();
  });
});
