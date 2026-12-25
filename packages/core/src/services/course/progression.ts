import { ContentType, ROLE } from '@cio/utils/constants';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import {
  computeProgressionAccess,
  flattenNavigableItems,
  type CourseProgressionMode,
  type ProgressionLockReason
} from '@cio/utils/functions/course-progression';
import type { CourseContentItemRow } from '@cio/db/queries/course/content';
import {
  getCompletedActivityIdsForProfile,
  getCompletedExerciseIdsForMember,
  getCompletedLessonIdsForProfile,
  getExerciseProgressionPolicies,
  getLessonProgressionPolicies,
  type ExerciseProgressionPolicy,
  type LessonProgressionPolicy
} from '@cio/db/queries/course/progression';
import { getGroupMemberIdByCourseAndProfile } from '@cio/db/queries/group';

import { buildCourseContent, type CourseContent, type CourseContentItem } from './utils';

export type AnnotatedCourseContentItem = CourseContentItem & {
  accessible?: boolean;
  lockReason?: ProgressionLockReason | null;
  completionPolicy?: string | null;
  videoWatchThreshold?: number | null;
  passThreshold?: number | null;
};

export type AnnotatedCourseContent = {
  grouped: boolean;
  sections: Array<{
    id: string;
    title: string;
    order: number | null;
    items: AnnotatedCourseContentItem[];
  }>;
  items: AnnotatedCourseContentItem[];
};

export function annotateNavigableAccess(params: {
  navigableItems: CourseContentItem[];
  lessonPolicyById: Map<string, LessonProgressionPolicy>;
  exercisePolicyById: Map<string, ExerciseProgressionPolicy>;
  progressionMode: CourseProgressionMode;
  completedLessonIds: Set<string>;
  completedExerciseIds: Set<string>;
  completedActivityIds?: Set<string>;
}): Map<string, { accessible: boolean; lockReason: ProgressionLockReason | null }> {
  return computeProgressionAccess({
    navigableItems: params.navigableItems,
    progressionMode: params.progressionMode,
    isComplete: (item) => {
      switch (item.type) {
        case ContentType.Lesson:
          return params.completedLessonIds.has(item.id);
        case ContentType.Exercise:
          return params.completedExerciseIds.has(item.id) || Boolean(item.isComplete);
        case ContentType.Activity:
          return params.completedActivityIds?.has(item.id) === true || Boolean(item.isComplete);
        case ContentType.Section:
          return true;
        default:
          return false;
      }
    },
    getCompletionPolicy: (item) => {
      if (item.type === ContentType.Activity) {
        return null;
      }

      if (item.type === ContentType.Exercise) {
        return params.exercisePolicyById.get(item.id)?.completionPolicy ?? 'submitted';
      }

      return params.lessonPolicyById.get(item.id)?.completionPolicy ?? 'manual';
    }
  });
}

function applyAccessToContent(
  content: CourseContent,
  accessById: Map<string, { accessible: boolean; lockReason: ProgressionLockReason | null }>,
  lessonPolicyById: Map<string, LessonProgressionPolicy>,
  exercisePolicyById: Map<string, ExerciseProgressionPolicy>
): AnnotatedCourseContent {
  const annotateItem = (item: CourseContentItem): AnnotatedCourseContentItem => {
    const access = accessById.get(item.id);
    const lessonPolicy = lessonPolicyById.get(item.id);
    const exercisePolicy = exercisePolicyById.get(item.id);
    const accessible = access?.accessible ?? true;
    const recordingUrl = accessible ? item.recordingUrl : null;

    return {
      ...item,
      recordingUrl,
      accessible,
      lockReason: access?.lockReason ?? null,
      completionPolicy: lessonPolicy?.completionPolicy ?? exercisePolicy?.completionPolicy ?? null,
      videoWatchThreshold: lessonPolicy?.videoWatchThreshold ?? null,
      passThreshold: exercisePolicy?.passThreshold ?? null
    };
  };

  if (!content.grouped) {
    return {
      grouped: false,
      sections: [],
      items: content.items.map(annotateItem)
    };
  }

  return {
    grouped: true,
    sections: content.sections.map((section) => ({
      ...section,
      items: section.items.map(annotateItem)
    })),
    items: []
  };
}

export async function annotateCourseContentWithProgression(params: {
  courseId: string;
  profileId: string;
  roleId: number | null;
  progressionMode?: CourseProgressionMode;
  contentRows: CourseContentItemRow[];
  isContentGroupingEnabled: boolean;
  isPathLocked?: boolean;
}): Promise<AnnotatedCourseContent> {
  const content = buildCourseContent(params.contentRows, params.isContentGroupingEnabled);

  if (params.roleId !== ROLE.STUDENT) {
    const [lessonPolicies, exercisePolicies] = await Promise.all([
      getLessonProgressionPolicies(params.courseId),
      getExerciseProgressionPolicies(params.courseId)
    ]);

    const lessonPolicyById = new Map(lessonPolicies.map((policy) => [policy.id, policy]));
    const exercisePolicyById = new Map(exercisePolicies.map((policy) => [policy.id, policy]));
    const accessById = new Map<string, { accessible: boolean; lockReason: ProgressionLockReason | null }>();

    for (const item of flattenNavigableItems(content)) {
      accessById.set(item.id, { accessible: true, lockReason: null });
    }

    return applyAccessToContent(content, accessById, lessonPolicyById, exercisePolicyById);
  }

  const progressionMode = params.progressionMode ?? 'free';
  const groupMemberId = await getGroupMemberIdByCourseAndProfile(params.courseId, params.profileId);

  const [lessonPolicies, exercisePolicies, completedLessonIds, completedExerciseIds, completedActivityIds] =
    await Promise.all([
      getLessonProgressionPolicies(params.courseId),
      getExerciseProgressionPolicies(params.courseId),
      getCompletedLessonIdsForProfile(params.courseId, params.profileId),
      groupMemberId
        ? getCompletedExerciseIdsForMember(params.courseId, groupMemberId)
        : Promise.resolve(new Set<string>()),
      getCompletedActivityIdsForProfile(params.courseId, params.profileId)
    ]);

  const lessonPolicyById = new Map(lessonPolicies.map((policy) => [policy.id, policy]));
  const exercisePolicyById = new Map(exercisePolicies.map((policy) => [policy.id, policy]));

  if (params.isPathLocked) {
    const pathLockedById = new Map<string, { accessible: boolean; lockReason: ProgressionLockReason | null }>();
    for (const item of flattenNavigableItems(content)) {
      pathLockedById.set(item.id, { accessible: false, lockReason: 'path_locked' });
    }

    return applyAccessToContent(content, pathLockedById, lessonPolicyById, exercisePolicyById);
  }

  const accessById = annotateNavigableAccess({
    navigableItems: flattenNavigableItems(content),
    lessonPolicyById,
    exercisePolicyById,
    progressionMode,
    completedLessonIds,
    completedExerciseIds,
    completedActivityIds
  });

  return applyAccessToContent(content, accessById, lessonPolicyById, exercisePolicyById);
}

export async function assertStudentCanAccessContent(params: {
  courseId: string;
  profileId: string;
  roleId: number | null;
  contentId: string;
  type: ContentType.Lesson | ContentType.Exercise | ContentType.Activity;
  progressionMode?: CourseProgressionMode;
  contentRows: CourseContentItemRow[];
  isContentGroupingEnabled: boolean;
}): Promise<void> {
  if (params.roleId !== ROLE.STUDENT) {
    return;
  }

  const annotated = await annotateCourseContentWithProgression({
    courseId: params.courseId,
    profileId: params.profileId,
    roleId: params.roleId,
    progressionMode: params.progressionMode,
    contentRows: params.contentRows,
    isContentGroupingEnabled: params.isContentGroupingEnabled
  });

  const items = annotated.grouped ? annotated.sections.flatMap((section) => section.items) : annotated.items;
  const target = items.find((item) => item.id === params.contentId && item.type === params.type);

  if (!target) {
    throw new AppError('Content not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  if (target.accessible === false) {
    throw new AppError('Content is locked', ErrorCodes.VALIDATION_ERROR, 403);
  }
}
