import { describe, expect, it, vi } from 'vitest';

vi.mock('@cio/core/services/course-import/course-import', () => ({
  createCourseImportDraftService: vi.fn(async () => ({ id: 'draft-1' })),
  publishCourseImportDraftToExistingCourseService: vi.fn(async () => undefined)
}));
vi.mock('@cio/core/services/course/course', () => ({
  createCourse: vi.fn(async () => ({ course: { id: 'course-1' } })),
  deleteCourse: vi.fn(async () => {
    throw new Error('delete failed');
  })
}));
vi.mock('@cio/core/services/course/content', () => ({ reorderCourseContent: vi.fn() }));
vi.mock('@cio/core/services/exercise/exercise', () => ({ listExercises: vi.fn(async () => []) }));
vi.mock('@cio/core/services/lesson/lesson', () => ({ listLessons: vi.fn(async () => []) }));

import { deleteCourse, createCourse } from '@cio/core/services/course/course';
import { publishImportDraft } from '@cio/core/services/course-builder/publish';
import { buildOutlineDraft } from '@cio/core/services/course-builder/last-resort';
import { getCourseBySeedKey } from '@cio/db/queries';

vi.mock('@cio/db/queries', () => ({ getCourseBySeedKey: vi.fn(async () => null) }));

describe('publishImportDraft', () => {
  it('keeps the error that stopped it when the course whose id could not be recorded cannot be deleted either', async () => {
    const draft = buildOutlineDraft({ productName: 'Acme', locale: 'en' });

    await expect(
      publishImportDraft({
        organizationId: 'org-1',
        profileId: 'profile-1',
        draft,
        sourceArtifacts: [],
        idempotencyKey: 'course-build:row-1',
        createdVia: 'onboarding',
        onCourseCreated: async () => {
          throw new Error('could not record the course');
        }
      })
    ).rejects.toThrow('could not record the course');
    expect(deleteCourse).toHaveBeenCalledWith('course-1');
  });

  it('reuses the course an earlier attempt created when creation runs twice', async () => {
    const draft = buildOutlineDraft({ productName: 'Acme', locale: 'en' });
    vi.mocked(deleteCourse).mockClear();
    vi.mocked(createCourse).mockRejectedValueOnce(new Error('duplicate seed key'));
    vi.mocked(getCourseBySeedKey).mockResolvedValueOnce({ id: 'course-9', slug: 'acme', title: 'Acme' } as never);
    const recorded: string[] = [];

    const published = await publishImportDraft({
      organizationId: 'org-1',
      profileId: 'profile-1',
      draft,
      sourceArtifacts: [],
      idempotencyKey: 'course-build:row-1',
      createdVia: 'onboarding',
      courseSeedKey: 'course-build:row-1',
      onCourseCreated: async (courseId) => {
        recorded.push(courseId);
      }
    });

    expect(published.courseId).toBe('course-9');
    expect(recorded).toEqual(['course-9']);
    expect(deleteCourse).not.toHaveBeenCalled();
  });
});
