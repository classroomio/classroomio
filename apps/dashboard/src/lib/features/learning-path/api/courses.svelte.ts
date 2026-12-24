import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { generateSlug } from '@cio/utils/functions';
import type {
  AddPathCoursesRequest,
  CourseExerciseOption,
  ListCourseExercisesRequest,
  LearningPathCourseItem,
  RemovePathCourseRequest,
  ReorderPathCoursesRequest,
  UpdatePathCourseInput,
  UpdatePathCourseRequest
} from '../utils/types';
import type { UpdateCourseRequest } from '$features/course/utils/types';
import { ZUpdateLearningPathCourse } from '@cio/utils/validation/learning-path';
import { mapZodErrorsToTranslations } from '$lib/utils/validation';
import { snackbar } from '$features/ui/snackbar/store';
import { learningPathApi } from './learning-path.svelte';
import { SvelteSet } from 'svelte/reactivity';

class PathCoursesApi extends BaseApiWithErrors {
  publishingCourseIds = new SvelteSet<string>();

  /** Course fields are shared by every path, so the open path is updated whichever path started the request. */
  private updateCourseInCurrentPath(courseId: string, fields: Partial<LearningPathCourseItem>) {
    const currentPath = learningPathApi.currentPath;
    if (!currentPath) return;

    currentPath.courses = currentPath.courses.map((course) =>
      course.courseId === courseId ? { ...course, ...fields } : course
    );
  }

  private async requestCoursePublished(course: LearningPathCourseItem, isPublished: boolean): Promise<boolean> {
    const slug = course.slug?.trim() || generateSlug(course.title, { appendTimestamp: true });
    const json = isPublished ? { isPublished, slug } : { isPublished };

    this.publishingCourseIds.add(course.courseId);

    const res = await this.execute<UpdateCourseRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].$put({
          param: { courseId: course.courseId },
          json
        }),
      logContext: isPublished ? 'publishing course in learning path' : 'unpublishing course in learning path',
      onSuccess: (result) => {
        learningPathApi.markCourseChanged();
        this.updateCourseInCurrentPath(course.courseId, {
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
  async setCoursePublished(course: LearningPathCourseItem, isPublished: boolean): Promise<boolean> {
    const updated = await this.requestCoursePublished(course, isPublished);

    if (updated) {
      snackbar.success(
        isPublished ? 'learningPath.snackbar.course_published' : 'learningPath.snackbar.course_unpublished'
      );
    }

    return updated;
  }

  /**
   * Publishes each unpublished course of a path; a course that fails keeps its toast and stays unpublished.
   * Every queued course is marked as updating up front, so its own actions stay disabled until its turn ends.
   */
  async publishCourses(courses: LearningPathCourseItem[]): Promise<void> {
    const queuedCourses = courses.filter(
      (course) => !course.isPublished && !this.publishingCourseIds.has(course.courseId)
    );
    let publishedCount = 0;

    for (const course of queuedCourses) {
      this.publishingCourseIds.add(course.courseId);
    }

    for (const course of queuedCourses) {
      const published = await this.requestCoursePublished(course, true);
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

  /** The exercises of a course in a path, for picking the one the path requires. */
  async listCourseExercises(pathId: string, courseId: string): Promise<CourseExerciseOption[]> {
    const res = await this.execute<ListCourseExercisesRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId']['courses'][':courseId']['exercises'].$get({
          param: { pathId, courseId }
        }),
      logContext: 'listing path course exercises for a learning path requirement'
    });

    const exercises = res?.data ?? [];
    const options = exercises.map((exercise) => ({ id: exercise.id, title: exercise.title }));

    return options;
  }

  /**
   * Saves a course's requirement, due date or visibility in one path and merges the saved slot into
   * the loaded path. Returns whether it saved.
   */
  async updateCourseSettings(pathId: string, courseId: string, input: UpdatePathCourseInput): Promise<boolean> {
    this.errors = {};

    const validation = ZUpdateLearningPathCourse.safeParse(input);
    if (!validation.success) {
      this.errors = mapZodErrorsToTranslations(validation.error);
      return false;
    }

    const res = await this.execute<UpdatePathCourseRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId']['courses'][':courseId'].$patch({
          param: { pathId, courseId },
          json: validation.data
        }),
      logContext: 'updating a course in a learning path',
      onSuccess: async (result) => {
        const currentPath = learningPathApi.currentPath;
        if (currentPath && (currentPath.id === pathId || currentPath.publicId === pathId)) {
          currentPath.courses = currentPath.courses.map((course) =>
            course.courseId === courseId ? { ...course, ...result.data } : course
          );
        }
        if (validation.data.isActive !== undefined) {
          await learningPathApi.refreshPath(pathId);
        }
        snackbar.success('learningPath.snackbar.course_settings_saved');
      },
      onError: (error) => {
        if (error.field) {
          this.errors[error.field] = error.message;
        } else {
          this.errors = { ...this.errors, general: error.message };
        }
      }
    });

    return Boolean(res?.success);
  }
}

export const pathCoursesApi = new PathCoursesApi();
