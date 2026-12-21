import { db, type DbOrTxClient } from '@db/drizzle';
import {
  countCourseStudents,
  countOrgTemplates,
  canUseCourseTemplate,
  isAccountSharedCourseTemplate,
  getActivitiesByCourseId,
  getCourseById,
  getCourseOrganizationId,
  getCourseSectionsByCourseId,
  getExercisesByCourseId,
  getLessonsByCourseId,
  getQuestionsByExerciseIds,
  listAccountTemplateCards,
  listGlobalTemplateCards,
  listOrgTemplateCards,
  listUsableTemplateCards,
  listTemplateHighlights,
  lockOrganizationForUpdate,
  setCourseTemplateShareScope,
  updateCourse
} from '@db/queries';
import { invalidateOrgStats } from '@cio/core/utils/redis/org-stats-cache';
import { getOrganizationFamilyRootId } from '@cio/db/queries/account';
import { generateUniqueCourseSlug } from '@cio/core/services/course/landing-page';
import { scheduleCoursePathsProgressSync } from '@cio/core/services/learning-path/progress-sync-jobs';
import { env } from '@cio/core/config/env';
import { getActiveOrganizationPlan } from '@cio/db/queries/organization';
import { isSelfEnrollmentAllowed } from '@cio/utils/functions';
import type { CourseProgressionMode } from '@cio/utils/functions/course-progression';
import { getPlanLimit } from '@cio/utils/plans';
import { capturePlanLimitReached } from '@cio/core/services/posthog';
import { slugifyTitle } from '@cio/utils/validation';

import { AppError, ErrorCodes } from '@api/utils/errors';
import { cloneCourse } from '@api/services/course/clone';
import { seedTemplateSettingBaseline } from '@api/services/course/template-sync';
import { notifyTemplateShared } from '@api/services/course/template-sharing-notify';

async function assertTemplateCapacity(orgId: string, dbClient: DbOrTxClient = db) {
  const plan = await getActiveOrganizationPlan(orgId, dbClient);
  const limit = getPlanLimit('templates', plan?.planName);
  if (!Number.isFinite(limit)) return;

  const used = await countOrgTemplates(orgId, dbClient);
  if (used >= limit) {
    capturePlanLimitReached({
      orgId,
      limitType: 'templates',
      plan: plan?.planName,
      limit,
      current: used,
      blocked: true
    });

    throw new AppError(
      `Your plan includes ${limit} template${limit === 1 ? '' : 's'}`,
      ErrorCodes.UPGRADE_REQUIRED,
      403,
      'templates'
    );
  }
}

async function requireOrgCourse(courseId: string, orgId: string, dbClient: DbOrTxClient = db) {
  const [course] = await getCourseById(courseId, dbClient);
  if (!course || course.status === 'DELETED') {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const courseOrgId = await getCourseOrganizationId(courseId, dbClient);
  if (courseOrgId !== orgId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  return course;
}

async function requireUsableTemplate(templateId: string, orgId: string) {
  const [template] = await getCourseById(templateId);
  if (!template) {
    throw new AppError('Template not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const templateOrgId = await getCourseOrganizationId(templateId);
  const [courseFamilyRootId, requesterFamilyRootId] = await Promise.all([
    templateOrgId ? getOrganizationFamilyRootId(templateOrgId) : Promise.resolve(null),
    getOrganizationFamilyRootId(orgId)
  ]);
  const familyScope = { courseFamilyRootId, requesterFamilyRootId };
  const allowed = canUseCourseTemplate(template, templateOrgId, orgId, env.PLATFORM_TEMPLATES_ORG_ID, familyScope);
  if (!allowed) {
    throw new AppError('Template not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const platformOrgId = env.PLATFORM_TEMPLATES_ORG_ID;
  const curated = Boolean(platformOrgId && templateOrgId === platformOrgId && template.publicForAll);
  const shared = templateOrgId !== orgId && isAccountSharedCourseTemplate(template, familyScope);

  return { template, templateOrgId, global: templateOrgId !== orgId, curated, shared };
}

export async function listCourseTemplates(orgId: string) {
  const platformOrgId = env.PLATFORM_TEMPLATES_ORG_ID;
  const familyRootId = await getOrganizationFamilyRootId(orgId);
  const [orgCards, globalCards, accountCards] = await Promise.all([
    listOrgTemplateCards(orgId),
    platformOrgId ? listGlobalTemplateCards(platformOrgId) : Promise.resolve([]),
    listAccountTemplateCards(familyRootId, orgId)
  ]);
  const globalIds = new Set(globalCards.map((card) => card.id));
  const account = accountCards.filter((card) => !globalIds.has(card.id)).map(accountTemplateCard);

  return {
    org: orgCards.filter((card) => !globalIds.has(card.id)),
    account,
    global: globalCards
  };
}

function accountTemplateCard(card: {
  id: string;
  title: string;
  description: string | null;
  type: string | null;
  bannerImage: string | null;
  createdAt: string | null;
  templateShareScope: 'ORGANIZATION' | 'ACCOUNT';
  lastUsedAt: string | null;
  sourceOrganizationId: string;
  sourceOrganizationName: string;
  sourceOrganizationAvatarUrl: string | null;
}) {
  return {
    id: card.id,
    title: card.title,
    description: card.description,
    type: card.type,
    bannerImage: card.bannerImage,
    createdAt: card.createdAt,
    templateShareScope: card.templateShareScope,
    lastUsedAt: card.lastUsedAt,
    sourceOrg: {
      id: card.sourceOrganizationId,
      name: card.sourceOrganizationName,
      avatarUrl: card.sourceOrganizationAvatarUrl
    }
  };
}

export type AvailableTemplatesQuery = { search?: string; page: number; limit: number };

/** One page of the templates the organization can start a course from, for the create-course picker. */
export async function listAvailableTemplates(orgId: string, query: AvailableTemplatesQuery) {
  const familyRootId = await getOrganizationFamilyRootId(orgId);
  const { items, total } = await listUsableTemplateCards({
    familyRootId,
    requesterOrgId: orgId,
    platformOrgId: env.PLATFORM_TEMPLATES_ORG_ID,
    search: query.search,
    page: query.page,
    limit: query.limit
  });

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit)
    }
  };
}

/** Publishes a template to the account library, or withdraws it back to its own organization. */
export async function setTemplateSharing(
  courseId: string,
  orgId: string,
  scope: 'ORGANIZATION' | 'ACCOUNT',
  actor: { userId: string; name: string }
) {
  const course = await requireOrgCourse(courseId, orgId);
  if (!course.isTemplate) {
    throw new AppError('Only templates can be shared', ErrorCodes.VALIDATION_ERROR, 400);
  }

  const updated = await setCourseTemplateShareScope(courseId, scope);
  if (!updated) {
    throw new AppError('Template not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  if (course.templateShareScope !== scope) {
    await notifyTemplateShared({
      templateId: courseId,
      templateTitle: course.title,
      templateUpdatedAt: course.updatedAt,
      sourceOrgId: orgId,
      actorUserId: actor.userId,
      actorName: actor.name,
      action: scope === 'ACCOUNT' ? 'shared' : 'unshared'
    });
  }

  return { id: updated.id, shareScope: updated.templateShareScope };
}

function templatePreviewSettings(template: {
  type: string | null;
  certificate: {
    isDownloadable?: boolean;
    deadline?: string | null;
  } | null;
  metadata: {
    progressionMode?: CourseProgressionMode;
    grading?: boolean;
    commentsEnabled?: boolean;
    lessonDownload?: boolean;
    allowSelfEnrollment?: boolean | null;
    allowNewStudent?: boolean | null;
    aiTutor?: { enabled?: boolean };
  } | null;
  compliance: {
    retakeIntervalMonths: number;
    isMandatory?: boolean;
  } | null;
}) {
  const certificate = template.certificate ?? {};
  const metadata = template.metadata ?? {};
  const certificateOn = certificate.isDownloadable === true;
  const compliance =
    template.type === 'COMPLIANCE' && template.compliance
      ? {
          months: template.compliance.retakeIntervalMonths,
          mandatory: template.compliance.isMandatory === true
        }
      : null;

  return {
    certificate: certificateOn,
    deadline: certificate.deadline ?? null,
    sequential: metadata.progressionMode === 'sequential',
    grading: metadata.grading === true,
    commentsOff: metadata.commentsEnabled === false,
    lessonDownload: metadata.lessonDownload === true,
    selfEnrollment: isSelfEnrollmentAllowed(metadata),
    aiTutor: metadata.aiTutor?.enabled === true,
    compliance
  };
}

export async function getCourseTemplatePreview(templateId: string, orgId: string) {
  const { template, global, curated } = await requireUsableTemplate(templateId, orgId);
  const [sections, lessons, exercises, activities, highlights] = await Promise.all([
    getCourseSectionsByCourseId(templateId),
    getLessonsByCourseId(templateId),
    getExercisesByCourseId(templateId),
    getActivitiesByCourseId(templateId),
    global ? listTemplateHighlights([templateId]) : Promise.resolve([])
  ]);
  const questions =
    exercises.length > 0 ? await getQuestionsByExerciseIds(exercises.map((exercise) => exercise.id)) : [];
  const questionCountByExercise = new Map<string, number>();
  for (const question of questions) {
    questionCountByExercise.set(question.exerciseId, (questionCountByExercise.get(question.exerciseId) ?? 0) + 1);
  }

  const toPreviewLesson = (lesson: (typeof lessons)[number]) => ({ id: lesson.id, title: lesson.title });
  const toPreviewExercise = (exercise: (typeof exercises)[number]) => ({
    id: exercise.id,
    title: exercise.title,
    questionCount: questionCountByExercise.get(exercise.id) ?? 0
  });
  const toPreviewActivity = (activity: (typeof activities)[number]) => ({
    id: activity.id,
    title: activity.title,
    kind: activity.kind
  });
  const byOrder = <T extends { order: number }>(items: T[]) =>
    items.slice().sort((left, right) => left.order - right.order);

  type PreviewBlock = {
    id: string;
    title: string | null;
    lessons: ReturnType<typeof toPreviewLesson>[];
    exercises: ReturnType<typeof toPreviewExercise>[];
    activities: ReturnType<typeof toPreviewActivity>[];
  };
  type PreviewRootEntry =
    | { kind: 'section'; rank: 0; order: number; section: (typeof sections)[number] }
    | { kind: 'lesson'; rank: 1; order: number; lesson: (typeof lessons)[number] }
    | { kind: 'exercise'; rank: 2; order: number; exercise: (typeof exercises)[number] }
    | { kind: 'activity'; rank: 3; order: number; activity: (typeof activities)[number] };

  const rootEntries: PreviewRootEntry[] = [
    ...sections.map((section) => ({ kind: 'section' as const, rank: 0 as const, order: section.order, section })),
    ...lessons
      .filter((lesson) => !lesson.sectionId)
      .map((lesson) => ({ kind: 'lesson' as const, rank: 1 as const, order: lesson.order, lesson })),
    ...exercises
      .filter((exercise) => !exercise.sectionId)
      .map((exercise) => ({ kind: 'exercise' as const, rank: 2 as const, order: exercise.order, exercise })),
    ...activities
      .filter((activity) => !activity.sectionId)
      .map((activity) => ({ kind: 'activity' as const, rank: 3 as const, order: activity.order, activity }))
  ].sort((left, right) => left.order - right.order || left.rank - right.rank);

  const outline: PreviewBlock[] = [];
  let standaloneBlock: PreviewBlock | null = null;
  for (const entry of rootEntries) {
    if (entry.kind === 'section') {
      const sectionId = entry.section.id;
      const sectionLessons = byOrder(lessons.filter((lesson) => lesson.sectionId === sectionId)).map(toPreviewLesson);
      const sectionExercises = byOrder(exercises.filter((exercise) => exercise.sectionId === sectionId)).map(
        toPreviewExercise
      );
      const sectionActivities = byOrder(activities.filter((activity) => activity.sectionId === sectionId)).map(
        toPreviewActivity
      );
      standaloneBlock = null;
      outline.push({
        id: sectionId,
        title: entry.section.title,
        lessons: sectionLessons,
        exercises: sectionExercises,
        activities: sectionActivities
      });
      continue;
    }

    const lessonAfterExercise = entry.kind === 'lesson' && (standaloneBlock?.exercises.length ?? 0) > 0;
    if (!standaloneBlock || lessonAfterExercise) {
      const firstItemId =
        entry.kind === 'lesson' ? entry.lesson.id : entry.kind === 'exercise' ? entry.exercise.id : entry.activity.id;
      standaloneBlock = { id: `standalone-${firstItemId}`, title: null, lessons: [], exercises: [], activities: [] };
      outline.push(standaloneBlock);
    }

    if (entry.kind === 'lesson') {
      standaloneBlock.lessons.push(toPreviewLesson(entry.lesson));
    } else if (entry.kind === 'exercise') {
      standaloneBlock.exercises.push(toPreviewExercise(entry.exercise));
    } else {
      standaloneBlock.activities.push(toPreviewActivity(entry.activity));
    }
  }

  return {
    id: template.id,
    title: template.title,
    description: template.description,
    type: template.type,
    bannerImage: template.bannerImage,
    shareScope: template.templateShareScope,
    global,
    curated,
    counts: {
      sections: sections.length,
      lessons: lessons.length,
      exercises: exercises.length,
      activities: activities.length
    },
    highlights: highlights.map((highlight) => ({
      title: highlight.title,
      description: highlight.description
    })),
    settings: templatePreviewSettings(template),
    outline
  };
}

export async function saveCourseAsTemplate(courseId: string, orgId: string, userId: string, title: string) {
  const slug = await generateUniqueCourseSlug(slugifyTitle(title));
  const course = await db.transaction(async (tx) => {
    await lockOrganizationForUpdate(orgId, tx);
    await requireOrgCourse(courseId, orgId, tx);
    await assertTemplateCapacity(orgId, tx);

    return cloneCourse(
      courseId,
      {
        title,
        userId,
        slug,
        organizationId: orgId,
        isTemplate: true,
        isPublished: false
      },
      tx
    );
  });
  await invalidateOrgStats(orgId);

  return course;
}

export async function duplicateCourseTemplate(templateId: string, orgId: string, userId: string) {
  const template = await requireOrgCourse(templateId, orgId);
  if (!template.isTemplate) {
    throw new AppError('Course is not a template', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return saveCourseAsTemplate(templateId, orgId, userId, template.title);
}

/**
 * Turns a course with no students into an unpublished template. When the course was published, schedules
 * the progress sync of the learning paths holding it once the change has committed.
 */
export async function convertCourseToTemplate(courseId: string, orgId: string) {
  const { updated, wasPublished } = await db.transaction(async (tx) => {
    await lockOrganizationForUpdate(orgId, tx);
    const current = await requireOrgCourse(courseId, orgId, tx);
    if (current.isTemplate) {
      throw new AppError('Course is already a template', ErrorCodes.VALIDATION_ERROR, 400);
    }

    const students = await countCourseStudents(courseId, tx);
    if (students > 0) {
      throw new AppError(`Has ${students} students — save a copy instead`, ErrorCodes.VALIDATION_ERROR, 400);
    }

    await assertTemplateCapacity(orgId, tx);
    const saved = await updateCourse(
      courseId,
      {
        isTemplate: true,
        isPublished: false,
        templateId: null
      },
      tx
    );
    if (!saved) {
      throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
    }

    const wasPublished = Boolean(current.isPublished);

    return { updated: saved, wasPublished };
  });
  await invalidateOrgStats(orgId);

  if (wasPublished) {
    scheduleCoursePathsProgressSync(courseId);
  }

  return updated;
}

export async function createCourseFromTemplate(templateId: string, orgId: string, userId: string, title: string) {
  await requireUsableTemplate(templateId, orgId);
  const slug = await generateUniqueCourseSlug(slugifyTitle(title));

  const created = await cloneCourse(templateId, {
    title,
    userId,
    slug,
    organizationId: orgId,
    isTemplate: false,
    isPublished: false,
    templateId,
    setSourceIds: true
  });
  await seedTemplateSettingBaseline(created.id, templateId);

  return created;
}
