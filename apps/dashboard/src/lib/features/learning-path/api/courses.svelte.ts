import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { generateSlug } from '@cio/utils/functions';
import type {
  AddPathCoursesRequest,
  LearningPathCourseItem,
  RemovePathCourseRequest,
  ReorderPathCoursesRequest,
  UpdatePathCourseRequest
} from '../utils/types';
import { snackbar } from '$features/ui/snackbar/store';
import { learningPathApi } from './learning-path.svelte';
import { SvelteSet } from 'svelte/reactivity';

class PathCoursesApi extends BaseApiWithErrors {
  publishingCourseIds = new SvelteSet<string>();

  private updateCourseInCurrentPath(pathId: string, courseId: string, fields: Partial<LearningPathCourseItem>) {
    const currentPath = learningPathApi.currentPath;
    if (!currentPath || (currentPath.id !== pathId && currentPath.publicId !== pathId)) return;

    currentPath.courses = currentPath.courses.map((course) =>
      course.courseId === courseId ? { ...course, ...fields } : course
    );
  }

  private async requestCoursePublished(
    pathId: string,
    course: LearningPathCourseItem,
    isPublished: boolean
  ): Promise<boolean> {
    const slug = course.slug?.trim() || generateSlug(course.title, { appendTimestamp: true });
    const json = isPublished ? { isPublished, slug } : { isPublished };

    this.publishingCourseIds.add(course.courseId);

    const res = await this.execute<UpdatePathCourseRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].$put({
          param: { courseId: course.courseId },
          json
        }),
      logContext: isPublished ? 'publishing course in learning path' : 'unpublishing course in learning path',
      onSuccess: (result) => {
        this.updateCourseInCurrentPath(pathId, course.courseId, {
          isPublished: Boolean(result.data.isPublished),
          slug: result.data.slug ?? null
        });
      },
      onError: (error) => {
        snackbar.error(error.message);
      }
    });

    this.publishingCourseIds.delete(course.courseId);

    return Boolean(res?.success);
  }

  /**
   * Publishes or unpublishes one course of a path through the course update route,
   * minting a slug when a course is published without one.
   */
  async setCoursePublished(pathId: string, course: LearningPathCourseItem, isPublished: boolean): Promise<boolean> {
    const updated = await this.requestCoursePublished(pathId, course, isPublished);

    if (updated) {
      snackbar.success(
        isPublished ? 'learningPath.snackbar.course_published' : 'learningPath.snackbar.course_unpublished'
      );
    }

    return updated;
  }

  /** Publishes each unpublished course of a path; a course that fails keeps its toast and stays unpublished. */
  async publishCourses(pathId: string, courses: LearningPathCourseItem[]): Promise<void> {
    const unpublishedCourses = courses.filter((course) => !course.isPublished);
    let publishedCount = 0;

    for (const course of unpublishedCourses) {
      const published = await this.requestCoursePublished(pathId, course, true);
      if (published) publishedCount += 1;
    }

    if (publishedCount > 0) {
      snackbar.success(
        publishedCount === 1 ? 'learningPath.snackbar.course_published' : 'learningPath.snackbar.courses_published'
      );
    }
  }

  async addCourses(pathId: string, courseIds: string[]): Promise<boolean> {
    if (courseIds.length === 0) {
      return false;
    }

    const res = await this.execute<AddPathCoursesRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId']['courses'].$post({
          param: { pathId },
          json: { courseIds }
        }),
      logContext: 'adding courses to learning path',
      onSuccess: async () => {
        await learningPathApi.refreshPath(pathId);
        snackbar.success(
          courseIds.length === 1 ? 'learningPath.snackbar.course_added' : 'learningPath.snackbar.courses_added'
        );
      }
    });

    return Boolean(res?.success);
  }

  async removeCourse(pathId: string, courseId: string): Promise<void> {
    await this.execute<RemovePathCourseRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId']['courses'][':courseId'].$delete({
          param: { pathId, courseId }
        }),
      logContext: 'removing course from learning path',
      onSuccess: () => {
        const currentPath = learningPathApi.currentPath;
        if (currentPath && (currentPath.id === pathId || currentPath.publicId === pathId)) {
          const remaining = currentPath.courses.filter((c) => c.courseId !== courseId && c.id !== courseId);
          currentPath.courses = remaining.map((c, idx) => ({ ...c, order: idx + 1 }));
        }
        learningPathApi.paths = learningPathApi.paths.map((p) => {
          if (p.id === pathId || p.publicId === pathId) {
            return { ...p, courseCount: Math.max(0, (p.courseCount || 1) - 1) };
          }
          return p;
        });
        snackbar.success('learningPath.snackbar.course_removed');
      }
    });
  }

  async reorderCourses(pathId: string, courseIds: string[]): Promise<void> {
    await this.execute<ReorderPathCoursesRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId']['courses']['order'].$put({
          param: { pathId },
          json: { courseIds }
        }),
      logContext: 'reordering courses in learning path',
      onSuccess: async () => {
        const currentPath = learningPathApi.currentPath;
        if (currentPath && (currentPath.id === pathId || currentPath.publicId === pathId)) {
          const courseMap = new Map(currentPath.courses.map((c) => [c.courseId, c]));
          const reordered: LearningPathCourseItem[] = [];
          courseIds.forEach((cid, index) => {
            const match = courseMap.get(cid);
            if (match) {
              reordered.push({ ...match, order: index + 1 });
            }
          });
          currentPath.courses = reordered;
          currentPath.courseOrderSetAt = new Date().toISOString();
        }
        await learningPathApi.refreshPath(pathId);
        snackbar.success('learningPath.snackbar.reordered');
      }
    });
  }
}

export const pathCoursesApi = new PathCoursesApi();
