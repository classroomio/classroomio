import type { TCourseSection } from '@cio/db/types';
import {
  createCourseSections,
  deleteCourseSection,
  getCourseSectionById,
  getCourseSectionsByCourseId,
  updateCourseSection,
  updateUngroupedLessonsSectionId
} from '@cio/db/queries/course';
import type { TCreatedVia } from '@cio/utils/constants/created-via';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import type {
  TCourseSectionCreate,
  TCourseSectionPromoteUngrouped,
  TCourseSectionReorder,
  TCourseSectionUpdate
} from '@cio/utils/validation/course/section';
import { updateUngroupedExercisesSectionId } from '@cio/db/queries/exercise/exercise';
import { ContentType } from '@cio/utils/constants';
import { assertCourseAcceptsContent } from './content';
import {
  countActivitiesInSection,
  getActivitiesBySectionId,
  updateUngroupedActivitiesSectionId
} from '@cio/db/queries/activity';
import { db } from '@cio/db/drizzle';
import { invalidateAnalyticsCourseStructure } from '../../utils/redis/analytics-cache';
import { afterCommit, joinClient, type TJoinTransaction } from '../../utils/join-transaction';
import { claimSectionOrder } from './root-order';

/**
 * Creates a new course section
 * @param courseId Course ID
 * @param data Section creation data
 * @param createdVia Channel the section was created through
 * @param join A caller's transaction to write in; side effects are queued on it
 * @returns Created section
 */
export async function createCourseSection(
  courseId: string,
  data: TCourseSectionCreate,
  createdVia: TCreatedVia = 'dashboard',
  join?: TJoinTransaction
): Promise<TCourseSection> {
  try {
    const client = joinClient(join);
    await assertCourseAcceptsContent(courseId, ContentType.Section, client);

    const [section] = await client.transaction(async (tx) => {
      const order = await claimSectionOrder(courseId, data.order, null, tx);
      return createCourseSections([{ ...data, order, courseId, createdVia }], tx);
    });
    if (!section) {
      throw new AppError('Failed to create course section', ErrorCodes.INTERNAL_ERROR, 500);
    }

    await afterCommit(join, () => {
      void invalidateAnalyticsCourseStructure(courseId);
    });

    return section;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to create course section',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Promotes synthetic "Ungrouped" content into a real persisted section.
 * Creates a section and reassigns all ungrouped lessons/exercises to it transactionally.
 */
export async function promoteUngroupedSection(
  courseId: string,
  data: TCourseSectionPromoteUngrouped,
  createdVia: TCreatedVia = 'dashboard'
): Promise<{ section: TCourseSection; movedLessons: number; movedExercises: number; movedActivities: number }> {
  try {
    await assertCourseAcceptsContent(courseId, ContentType.Section);

    const existingSections = await getCourseSectionsByCourseId(courseId);
    const nextOrder = Math.max(...existingSections.map((section) => section.order ?? 0), 0) + 1;

    const result = await db.transaction(async (tx) => {
      const [section] = await createCourseSections(
        [
          {
            title: data.title,
            courseId,
            order: nextOrder,
            createdVia
          }
        ],
        tx
      );

      if (!section) {
        throw new AppError('Failed to create course section', ErrorCodes.INTERNAL_ERROR, 500);
      }

      const [movedLessons, movedExercises, movedActivities] = await Promise.all([
        updateUngroupedLessonsSectionId(courseId, section.id, tx),
        updateUngroupedExercisesSectionId(courseId, section.id, tx),
        updateUngroupedActivitiesSectionId(courseId, section.id, tx)
      ]);

      if (movedLessons + movedExercises + movedActivities === 0) {
        throw new AppError('No ungrouped content found', ErrorCodes.VALIDATION_ERROR, 400);
      }

      return {
        section,
        movedLessons,
        movedExercises,
        movedActivities
      };
    });

    void invalidateAnalyticsCourseStructure(courseId);

    return result;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to promote ungrouped content',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Gets a course section by ID
 * @param sectionId Section ID
 * @returns Section or throws error if not found
 */
export async function getCourseSection(sectionId: string): Promise<TCourseSection> {
  try {
    const section = await getCourseSectionById(sectionId);
    if (!section) {
      throw new AppError('Course section not found', ErrorCodes.COURSE_SECTION_NOT_FOUND, 404);
    }

    return section;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to fetch course section',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Updates a course section
 * @param sectionId Section ID
 * @param data Partial section update data
 * @param join A caller's transaction to write in; side effects are queued on it
 * @returns Updated section
 */
export async function updateCourseSectionService(
  sectionId: string,
  data: TCourseSectionUpdate,
  join?: TJoinTransaction
): Promise<TCourseSection> {
  try {
    const client = joinClient(join);
    const section = await getCourseSectionById(sectionId, client);
    if (!section) {
      throw new AppError('Course section not found', ErrorCodes.COURSE_SECTION_NOT_FOUND, 404);
    }

    const courseId = section.courseId;
    const updated =
      data.order !== undefined && courseId
        ? await client.transaction(async (tx) => {
            const order = await claimSectionOrder(courseId, data.order, sectionId, tx);
            return updateCourseSection(sectionId, { ...data, order }, tx);
          })
        : await updateCourseSection(sectionId, data, client);
    if (!updated) {
      throw new AppError('Failed to update course section', ErrorCodes.INTERNAL_ERROR, 500);
    }

    if (courseId) {
      await afterCommit(join, () => {
        void invalidateAnalyticsCourseStructure(courseId);
      });
    }

    return updated;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to update course section',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Deletes a course section
 * @param sectionId Section ID
 * @returns Deleted section
 */
export async function deleteCourseSectionService(sectionId: string): Promise<TCourseSection> {
  try {
    const section = await getCourseSectionById(sectionId);
    if (!section) {
      throw new AppError('Course section not found', ErrorCodes.COURSE_SECTION_NOT_FOUND, 404);
    }

    const activityCount = await countActivitiesInSection(sectionId);
    if (activityCount > 0) {
      const activities = await getActivitiesBySectionId(sectionId);
      const names = activities.map((activity) => activity.title).join(', ');

      throw new AppError(
        `This section holds ${activityCount} SCORM ${activityCount === 1 ? 'item' : 'items'} (${names}). Move or delete them first.`,
        ErrorCodes.SECTION_HAS_ACTIVITIES,
        409
      );
    }

    const deleted = await deleteCourseSection(sectionId);
    if (!deleted) {
      throw new AppError('Failed to delete course section', ErrorCodes.INTERNAL_ERROR, 500);
    }

    if (section.courseId) {
      void invalidateAnalyticsCourseStructure(section.courseId);
    }

    return deleted;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to delete course section',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Lists course sections for a course
 * @param courseId Course ID
 * @returns Array of sections
 */
export async function listCourseSections(courseId: string): Promise<TCourseSection[]> {
  try {
    return await getCourseSectionsByCourseId(courseId);
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Failed to list course sections',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}

/**
 * Reorders sections of one course
 * @param courseId Course the sections must belong to
 * @param sections Array of section IDs and orders
 * @returns Updated sections
 * @throws 404 when any section belongs to another course
 */
export async function reorderCourseSections(
  courseId: string,
  sections: TCourseSectionReorder['sections']
): Promise<TCourseSection[]> {
  try {
    const courseSections = await getCourseSectionsByCourseId(courseId);
    const courseSectionIds = new Set(courseSections.map((section) => section.id));
    const hasForeignSection = sections.some(({ id }) => !courseSectionIds.has(id));
    if (hasForeignSection) {
      throw new AppError('Course section not found', ErrorCodes.COURSE_SECTION_NOT_FOUND, 404);
    }

    const updated = await Promise.all(sections.map(({ id, order }) => updateCourseSection(id, { order })));
    void invalidateAnalyticsCourseStructure(courseId);

    return updated.filter((section): section is TCourseSection => section !== null);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(
      error instanceof Error ? error.message : 'Failed to reorder course sections',
      ErrorCodes.INTERNAL_ERROR,
      500
    );
  }
}
