import type { TCourse, TCourseActivity, TCourseSection, TExercise, TLesson, TLessonLanguage } from '@db/types';
import type { DbOrTxClient, TxClient } from '@db/drizzle';
import { db } from '@db/drizzle';
import {
  closeOpenAttemptsForActivity,
  countSubmissionsByExerciseIds,
  createActivities,
  createCourseSections,
  createExerciseSections,
  createExercises,
  createLessonLanguage,
  createLessons,
  createOptions,
  createQuestions,
  deleteAssetUsagesByTarget,
  deleteExerciseChildren,
  getActivitiesByCourseId,
  getActivityScormByActivityId,
  getAssetById,
  createAssetUsage,
  getCourseById,
  getCourseOrganizationId,
  getCourseSectionsByCourseId,
  getCurrentPackageVersion,
  getExerciseSectionsByExerciseIds,
  getExercisesByCourseId,
  getLessonLanguagesByLessonIds,
  getLessonsByCourseId,
  getOptionsByQuestionIds,
  getQuestionsByExerciseIds,
  listCurrentPackageVersionsForActivities,
  listTemplateSettingSync,
  shiftCourseRootOrders,
  setCurrentPackageVersion,
  shiftActivityOrders,
  shiftExerciseOrders,
  shiftLessonOrders,
  stampCopiedTemplateUnits,
  updateActivity,
  updateCourse,
  updateCourseSection,
  updateExercise,
  updateExerciseSection,
  updateLesson,
  updateLessonLanguage,
  upsertActivityScorm,
  upsertTemplateSettingSync,
  canReadLinkedTemplate,
  listTemplateLinkedCopies,
  lockCourseForUpdate
} from '@db/queries';
import { getOrganizationFamilyRootId } from '@cio/db/queries/account';
import { env } from '@cio/core/config/env';
import { pullLessonBlocksFromSource } from '@cio/core/services/block/copy';
import { ACTIVITY_PROVIDERS } from '@cio/core/services/activity/providers';
import { ACTIVITY_PACKAGE_SLOT } from '@cio/utils/validation/assets/assets';
import type { TActivityKind } from '@cio/utils/constants/activity';
import {
  copyPackageVersionToAsset,
  transferScormPackageAsset,
  withAssetStorageRollback
} from '@cio/core/services/assets/asset-transfer';
import {
  applySettingChanges,
  detectSettingChanges,
  detectTemplateContentChanges,
  insertionOrder,
  readSettingValue,
  SYNCABLE_SETTING_KEYS,
  preparePullSelection,
  type DetectedSettingChange,
  type DetectedTemplateUnit,
  selectTemplatePushUnits,
  type SettingCarrier,
  type SettingCertificate,
  type SettingMetadata,
  type SyncableSettingKey,
  type SyncActivity,
  type SyncExercise,
  type SyncLesson,
  type SyncSection
} from '@cio/utils/validation/course';

import { invalidateOrgStats } from '@cio/core/utils/redis/org-stats-cache';
import { invalidateAnalyticsCourseStructure } from '@cio/core/utils/redis/analytics-cache';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { notifyTemplateShared } from '@api/services/course/template-sharing-notify';
import { listLessonAssetRefs, syncLessonAssetUsages, remapContentAssets } from '@api/services/course/clone';
import { runSettingsCompletionSideEffects } from '@api/services/activity/activity-settings';

type SyncGraph = {
  sections: TCourseSection[];
  lessons: TLesson[];
  languages: TLessonLanguage[];
  exercises: TExercise[];
  activities: TCourseActivity[];
  activityPackages: Map<string, { versionId: string | null; versionUpdatedAt: string | null }>;
  exerciseSections: Awaited<ReturnType<typeof getExerciseSectionsByExerciseIds>>;
  questions: Awaited<ReturnType<typeof getQuestionsByExerciseIds>>;
  options: Awaited<ReturnType<typeof getOptionsByQuestionIds>>;
  submissionCounts: Map<string, number>;
};

function latestIso(values: (string | null | undefined)[]) {
  let latest: string | null = null;
  for (const value of values) {
    if (!value) continue;
    if (!latest || Date.parse(value) > Date.parse(latest)) latest = value;
  }

  return latest;
}

function toCarrier(course: TCourse): SettingCarrier {
  return {
    description: course.description,
    bannerImage: course.bannerImage,
    cost: course.cost,
    currency: course.currency,
    updatedAt: course.updatedAt,
    isPrivate: course.isPrivate,
    metadata: (course.metadata ?? null) as SettingMetadata | null,
    certificate: (course.certificate ?? null) as SettingCertificate | null
  };
}

function sourceOrders(items: { sourceId: string | null; order: number }[]) {
  const orders = new Map<string, { order: number }>();
  for (const item of items) {
    if (item.sourceId) orders.set(item.sourceId, { order: item.order });
  }

  return orders;
}

function bumpOrders<T extends { order: number }>(items: T[], fromOrder: number) {
  for (const item of items) {
    if (item.order >= fromOrder) item.order += 1;
  }
}

/**
 * Every top-level item a section holds, in the one 1-based order sequence
 * they share. New sections insert against the whole list so a pulled item
 * lands where the template places it relative to lessons, exercises and
 * activities alike.
 */
function sectionOrderEntries(graph: SyncGraph, sectionId: string | null) {
  if (!sectionId) return [];

  return [
    ...graph.lessons.filter((item) => item.sectionId === sectionId),
    ...graph.exercises.filter((item) => item.sectionId === sectionId),
    ...graph.activities.filter((item) => item.sectionId === sectionId)
  ];
}

async function claimSectionLessonOrder(
  templateGraph: SyncGraph,
  courseGraph: SyncGraph,
  lesson: TLesson,
  parentId: string,
  courseId: string,
  client: DbOrTxClient
) {
  const templateSiblings = sectionOrderEntries(templateGraph, lesson.sectionId);
  const sectionEntries = sectionOrderEntries(courseGraph, parentId);
  const order = insertionOrder(templateSiblings, lesson.id, sourceOrders(sectionEntries), sectionEntries);
  await shiftLessonOrders(courseId, parentId, order, client);
  await shiftExerciseOrders(courseId, { sectionId: parentId }, order, client);
  await shiftActivityOrders(courseId, parentId, order, client);
  bumpOrders(sectionEntries, order);

  return order;
}

async function claimSectionActivityOrder(
  templateGraph: SyncGraph,
  courseGraph: SyncGraph,
  activity: TCourseActivity,
  parentId: string,
  courseId: string,
  client: DbOrTxClient
) {
  const templateSiblings = sectionOrderEntries(templateGraph, activity.sectionId);
  const sectionEntries = sectionOrderEntries(courseGraph, parentId);
  const order = insertionOrder(templateSiblings, activity.id, sourceOrders(sectionEntries), sectionEntries);
  await shiftLessonOrders(courseId, parentId, order, client);
  await shiftExerciseOrders(courseId, { sectionId: parentId }, order, client);
  await shiftActivityOrders(courseId, parentId, order, client);
  bumpOrders(sectionEntries, order);

  return order;
}

async function claimNestedExerciseOrder(
  templateGraph: SyncGraph,
  courseGraph: SyncGraph,
  exercise: TExercise,
  parent: { sectionId: string | null; lessonId: string | null },
  courseId: string,
  client: DbOrTxClient
) {
  const templateSiblings = parent.lessonId
    ? templateGraph.exercises.filter((sibling) => sibling.lessonId === exercise.lessonId && !sibling.sectionId)
    : sectionOrderEntries(templateGraph, exercise.sectionId);
  const placed = courseGraph.exercises.filter((sibling) =>
    parent.sectionId
      ? sibling.sectionId === parent.sectionId
      : sibling.lessonId === parent.lessonId && !sibling.sectionId
  );
  const sectionEntries = parent.lessonId ? placed : sectionOrderEntries(courseGraph, parent.sectionId);
  const order = insertionOrder(templateSiblings, exercise.id, sourceOrders(sectionEntries), sectionEntries);
  await shiftExerciseOrders(
    courseId,
    { sectionId: parent.sectionId, lessonId: parent.sectionId ? null : parent.lessonId },
    order,
    client
  );
  if (!parent.lessonId) {
    await shiftLessonOrders(courseId, parent.sectionId, order, client);
    await shiftActivityOrders(courseId, parent.sectionId, order, client);
    bumpOrders(sectionEntries, order);
  } else {
    bumpOrders(placed, order);
  }

  return order;
}

function rootEntries(graph: SyncGraph): { id: string; sourceId: string | null; order: number }[] {
  const rootLessons = graph.lessons.filter((lesson) => !lesson.sectionId);
  const rootExercises = graph.exercises.filter((exercise) => !exercise.sectionId && !exercise.lessonId);
  const rootActivities = graph.activities.filter((activity) => !activity.sectionId);

  return [...graph.sections, ...rootLessons, ...rootExercises, ...rootActivities];
}

/**
 * Picks the course order for a new top-level template entry and shifts every later top-level entry down one.
 */
async function claimRootOrder(
  templateGraph: SyncGraph,
  courseGraph: SyncGraph,
  templateEntryId: string,
  courseId: string,
  client: DbOrTxClient
) {
  const placed = rootEntries(courseGraph);
  const order = insertionOrder(rootEntries(templateGraph), templateEntryId, sourceOrders(placed), placed);
  await shiftCourseRootOrders(courseId, order, client);
  bumpOrders(placed, order);

  return order;
}

async function loadGraph(courseId: string, client: DbOrTxClient): Promise<SyncGraph> {
  const sections = await getCourseSectionsByCourseId(courseId, client);
  const lessons = await getLessonsByCourseId(courseId, client);
  const exercises = await getExercisesByCourseId(courseId, {}, client);
  const activities = await getActivitiesByCourseId(courseId, client);
  const lessonIds = lessons.map((lesson) => lesson.id);
  const exerciseIds = exercises.map((exercise) => exercise.id);
  const languages = lessonIds.length > 0 ? await getLessonLanguagesByLessonIds(lessonIds, client) : [];
  const exerciseSections = await getExerciseSectionsByExerciseIds(exerciseIds, client);
  const questions = await getQuestionsByExerciseIds(exerciseIds, client);
  const questionIds = questions.map((question) => question.id).filter((id): id is number => id !== undefined);
  const options = questionIds.length > 0 ? await getOptionsByQuestionIds(questionIds, client) : [];
  const submissionCounts = await countSubmissionsByExerciseIds(exerciseIds, client);
  const packageVersions = await listCurrentPackageVersionsForActivities(
    activities.map((activity) => activity.id),
    client
  );
  const activityPackages = new Map(
    packageVersions.map((entry) => [
      entry.activityId,
      { versionId: entry.versionId, versionUpdatedAt: entry.versionUpdatedAt }
    ])
  );

  return {
    sections,
    lessons,
    languages,
    exercises,
    activities,
    activityPackages,
    exerciseSections,
    questions,
    options,
    submissionCounts
  };
}

function snapshotSections(sections: TCourseSection[]): SyncSection[] {
  return sections.map((section) => ({
    id: section.id,
    title: section.title,
    createdAt: section.createdAt,
    updatedAt: section.updatedAt,
    order: section.order,
    sourceId: section.sourceId,
    sourceSyncedAt: section.sourceSyncedAt
  }));
}

function snapshotLessons(lessons: TLesson[], languages: TLessonLanguage[]): SyncLesson[] {
  return lessons.map((lesson) => ({
    id: lesson.id,
    title: lesson.title,
    createdAt: lesson.createdAt,
    updatedAt: lesson.updatedAt,
    order: lesson.order,
    sectionId: lesson.sectionId,
    sourceId: lesson.sourceId,
    sourceSyncedAt: lesson.sourceSyncedAt,
    locales: languages.flatMap((language) => {
      if (language.lessonId !== lesson.id || !language.locale) return [];

      return [{ locale: language.locale, updatedAt: language.updatedAt }];
    })
  }));
}

function snapshotActivities(graph: SyncGraph): SyncActivity[] {
  return graph.activities.map((activity) => ({
    id: activity.id,
    title: activity.title,
    createdAt: activity.createdAt,
    updatedAt: activity.updatedAt,
    order: activity.order,
    sectionId: activity.sectionId,
    sourceId: activity.sourceId,
    sourceSyncedAt: activity.sourceSyncedAt,
    packageVersionId: graph.activityPackages.get(activity.id)?.versionId ?? null,
    packageUpdatedAt: graph.activityPackages.get(activity.id)?.versionUpdatedAt ?? null
  }));
}

function snapshotExercises(graph: SyncGraph): SyncExercise[] {
  return graph.exercises.map((exercise) => {
    const sections = graph.exerciseSections.filter((section) => section.exerciseId === exercise.id);
    const questions = graph.questions.filter((question) => question.exerciseId === exercise.id);
    const questionIds = new Set(questions.map((question) => question.id));
    const options = graph.options.filter((option) => questionIds.has(option.questionId));

    return {
      id: exercise.id,
      title: exercise.title,
      createdAt: exercise.createdAt,
      updatedAt: exercise.updatedAt,
      order: exercise.order,
      sectionId: exercise.sectionId,
      lessonId: exercise.lessonId,
      sourceId: exercise.sourceId,
      sourceSyncedAt: exercise.sourceSyncedAt,
      childUpdatedAt: [
        ...sections.map((section) => section.updatedAt),
        ...questions.map((question) => question.updatedAt),
        ...options.map((option) => option.updatedAt)
      ].filter((updatedAt): updatedAt is string => typeof updatedAt === 'string'),
      submissionCount: graph.submissionCounts.get(exercise.id) ?? 0
    };
  });
}

async function requireOwnedTemplate(templateId: string, orgId: string) {
  const [template] = await getCourseById(templateId);
  if (!template || template.status === 'DELETED') {
    throw new AppError('Template not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const templateOrgId = await getCourseOrganizationId(templateId);
  if (templateOrgId !== orgId) {
    throw new AppError('Template not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  if (!template.isTemplate) {
    throw new AppError('Course is not a template', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return template;
}

async function requireLinkedCourse(courseId: string, orgId: string, client: DbOrTxClient = db) {
  const [course] = await getCourseById(courseId, client);
  if (!course || course.status === 'DELETED' || !course.templateId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const courseOrgId = await getCourseOrganizationId(courseId, client);
  if (courseOrgId !== orgId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const [template] = await getCourseById(course.templateId, client);
  const templateOrgId = template ? await getCourseOrganizationId(template.id, client) : null;
  if (template && templateOrgId) {
    const [courseFamilyRootId, requesterFamilyRootId] = await Promise.all([
      getOrganizationFamilyRootId(templateOrgId, client),
      getOrganizationFamilyRootId(orgId, client)
    ]);
    const allowed = canReadLinkedTemplate(template, templateOrgId, orgId, env.PLATFORM_TEMPLATES_ORG_ID, {
      courseFamilyRootId,
      requesterFamilyRootId
    });
    if (!allowed) {
      throw new AppError('Template not found', ErrorCodes.COURSE_NOT_FOUND, 404);
    }
  }

  return { course, template: template ?? null, templateOrgId, courseOrgId };
}

function detectFromGraphs(course: TCourse, templateGraph: SyncGraph, courseGraph: SyncGraph) {
  return detectTemplateContentChanges({
    courseCreatedAt: course.createdAt,
    templateSections: snapshotSections(templateGraph.sections),
    templateLessons: snapshotLessons(templateGraph.lessons, templateGraph.languages),
    templateExercises: snapshotExercises(templateGraph),
    templateActivities: snapshotActivities(templateGraph),
    courseSections: snapshotSections(courseGraph.sections),
    courseLessons: snapshotLessons(courseGraph.lessons, courseGraph.languages),
    courseExercises: snapshotExercises(courseGraph),
    courseActivities: snapshotActivities(courseGraph)
  });
}

type SettingSyncRow = Awaited<ReturnType<typeof listTemplateSettingSync>>[number];

function settingChangesFor(template: TCourse, course: TCourse, syncRows: SettingSyncRow[]) {
  const syncedValueByKey: Partial<Record<SyncableSettingKey, unknown>> = {};
  for (const row of syncRows) {
    if (row.syncedValue) syncedValueByKey[row.settingKey as SyncableSettingKey] = row.syncedValue.value;
  }

  return detectSettingChanges({
    template: toCarrier(template),
    course: toCarrier(course),
    syncedValueByKey
  });
}

function templateSettingValues(template: TCourse, keys: readonly SyncableSettingKey[]) {
  const carrier = toCarrier(template);

  return keys.map((key) => ({ settingKey: key, value: readSettingValue(carrier, key) ?? null }));
}

/** Records the template's current settings as the baseline a new copy is compared against. */
export async function seedTemplateSettingBaseline(courseId: string, templateId: string) {
  const [template] = await getCourseById(templateId);
  if (!template) return;

  await upsertTemplateSettingSync(
    courseId,
    templateSettingValues(template, SYNCABLE_SETTING_KEYS),
    new Date().toISOString()
  );
}

export async function getCourseTemplateUpdates(courseId: string, orgId: string, preloadedTemplateGraph?: SyncGraph) {
  const { course, template, templateOrgId } = await requireLinkedCourse(courseId, orgId);
  const global = Boolean(templateOrgId && templateOrgId !== orgId);
  if (!template || template.status === 'DELETED') {
    return {
      template: template
        ? {
            id: template.id,
            title: template.title,
            deleted: true,
            global,
            bannerImage: template.bannerImage
          }
        : null,
      lastPulledAt: course.createdAt,
      units: [] as DetectedTemplateUnit[],
      settings: [] as DetectedSettingChange[]
    };
  }

  const [templateGraph, courseGraph, syncRows] = await Promise.all([
    preloadedTemplateGraph ?? loadGraph(template.id, db),
    loadGraph(course.id, db),
    listTemplateSettingSync(course.id)
  ]);
  const units = detectFromGraphs(course, templateGraph, courseGraph);
  const settings = settingChangesFor(template, course, syncRows);
  const lastPulledAt = latestIso([
    course.createdAt,
    ...courseGraph.sections.map((section) => section.sourceSyncedAt),
    ...courseGraph.lessons.map((lesson) => lesson.sourceSyncedAt),
    ...courseGraph.exercises.map((exercise) => exercise.sourceSyncedAt),
    ...courseGraph.activities.map((activity) => activity.sourceSyncedAt),
    ...syncRows.map((row) => row.syncedAt)
  ]);

  return {
    template: {
      id: template.id,
      title: template.title,
      deleted: false,
      global,
      bannerImage: template.bannerImage
    },
    lastPulledAt,
    units,
    settings
  };
}

function copyBySource<T extends { id: string; sourceId: string | null }>(items: T[], sourceId: string) {
  return items.find((item) => item.sourceId === sourceId) ?? null;
}

async function copyExerciseBody(
  templateExerciseId: string,
  courseExerciseId: string,
  templateGraph: SyncGraph,
  templateOrgId: string | null,
  courseOrgId: string | null,
  userId: string,
  client: DbOrTxClient
) {
  await deleteExerciseChildren(courseExerciseId, client);
  const sections = templateGraph.exerciseSections.filter((section) => section.exerciseId === templateExerciseId);
  const remappedSections = await remapContentAssets(sections, templateOrgId, courseOrgId, userId, client);
  const createdSections =
    remappedSections.length > 0
      ? await createExerciseSections(
          remappedSections.map((section) => ({
            title: section.title,
            description: section.description,
            order: section.order,
            colorTheme: section.colorTheme,
            afterBehavior: section.afterBehavior,
            exerciseId: courseExerciseId,
            createdVia: 'template'
          })),
          client
        )
      : [];
  const sectionIds = new Map<string, string>();
  sections.forEach((section, index) => {
    const created = createdSections[index];
    if (created) sectionIds.set(section.id, created.id);
  });

  await Promise.all(
    createdSections.map((section) => {
      const behavior = section.afterBehavior as { action?: string; exerciseSectionId?: string };
      if (behavior.action !== 'go_to_section' || !behavior.exerciseSectionId) return null;

      const remappedId = sectionIds.get(behavior.exerciseSectionId);
      if (!remappedId) return null;

      return updateExerciseSection(
        section.id,
        { afterBehavior: { action: 'go_to_section', exerciseSectionId: remappedId } },
        client
      );
    })
  );

  const questions = templateGraph.questions.filter((question) => question.exerciseId === templateExerciseId);
  const remappedQuestions = await remapContentAssets(questions, templateOrgId, courseOrgId, userId, client);
  const createdQuestions =
    remappedQuestions.length > 0
      ? await createQuestions(
          remappedQuestions.map((question) => ({
            name: question.name,
            title: question.title,
            points: question.points,
            order: question.order,
            questionTypeId: question.questionTypeId,
            settings: question.settings,
            exerciseSectionId: question.exerciseSectionId ? (sectionIds.get(question.exerciseSectionId) ?? null) : null,
            exerciseId: courseExerciseId
          })),
          client
        )
      : [];
  const questionIds = new Map<number, number>();
  questions.forEach((question, index) => {
    const createdId = createdQuestions[index]?.id;
    if (question.id !== undefined && createdId !== undefined) questionIds.set(question.id, createdId);
  });

  const options = templateGraph.options.filter((option) => questionIds.has(option.questionId));
  const remappedOptions = await remapContentAssets(options, templateOrgId, courseOrgId, userId, client);
  const optionsToCreate = remappedOptions
    .map((option) => {
      const questionId = questionIds.get(option.questionId);
      if (questionId === undefined) return null;

      return {
        value: option.value,
        label: option.label,
        isCorrect: option.isCorrect,
        settings: option.settings,
        questionId
      };
    })
    .filter((option) => option !== null);

  if (optionsToCreate.length > 0) {
    await createOptions(optionsToCreate, client);
  }
}

async function pullActivityDetails(
  templateActivityId: string,
  courseActivityId: string,
  templateOrgId: string | null,
  courseOrgId: string | null,
  userId: string,
  client: TxClient
): Promise<string[]> {
  const templateDetails = await getActivityScormByActivityId(templateActivityId, client);
  const courseDetails = await getActivityScormByActivityId(courseActivityId, client);

  if (!templateDetails) {
    if (!courseDetails) return [];

    await upsertActivityScorm({ activityId: courseActivityId, assetId: null }, client);
    await deleteAssetUsagesByTarget('activity', courseActivityId, client);
    return [];
  }

  const settings = {
    completionRule: templateDetails.completionRule,
    minScorePercent: templateDetails.minScorePercent,
    allowRetakes: templateDetails.allowRetakes,
    moduleOrder: templateDetails.moduleOrder,
    completionModules: templateDetails.completionModules
  };
  const crossOrg = Boolean(templateOrgId && courseOrgId && templateOrgId !== courseOrgId);
  const applySettings = async (): Promise<string[]> => {
    const { newlyCompletedProfileIds } = await ACTIVITY_PROVIDERS.scorm.updateSettings(
      courseActivityId,
      settings,
      client
    );

    return newlyCompletedProfileIds;
  };

  if (!templateDetails.assetId) {
    if (!courseDetails) return [];

    await upsertActivityScorm({ activityId: courseActivityId, assetId: null }, client);
    await deleteAssetUsagesByTarget('activity', courseActivityId, client);
    return applySettings();
  }

  if (!crossOrg) {
    if (courseDetails?.assetId === templateDetails.assetId) {
      return applySettings();
    }

    if (courseDetails?.assetId) {
      await closeOpenAttemptsForActivity(courseActivityId, 'replaced', client);
    }
    await deleteAssetUsagesByTarget('activity', courseActivityId, client);
    await upsertActivityScorm({ activityId: courseActivityId, assetId: templateDetails.assetId }, client);

    if (courseOrgId) {
      await createAssetUsage(
        {
          organizationId: courseOrgId,
          assetId: templateDetails.assetId,
          targetType: 'activity',
          targetId: courseActivityId,
          slotType: ACTIVITY_PACKAGE_SLOT,
          createdByProfileId: userId
        },
        client
      );
    }

    return applySettings();
  }

  if (!courseDetails?.assetId) {
    const templateAsset = await getAssetById(templateDetails.assetId, templateOrgId ?? undefined);
    if (!templateAsset || !courseOrgId) return [];

    const transfer = await transferScormPackageAsset(templateAsset, courseOrgId, userId, client);
    await upsertActivityScorm({ activityId: courseActivityId, assetId: transfer.asset.id }, client);
    await createAssetUsage(
      {
        organizationId: courseOrgId,
        assetId: transfer.asset.id,
        targetType: 'activity',
        targetId: courseActivityId,
        slotType: ACTIVITY_PACKAGE_SLOT,
        createdByProfileId: userId
      },
      client
    );

    return applySettings();
  }

  await upsertActivityScorm({ activityId: courseActivityId, assetId: courseDetails.assetId }, client);

  if (!templateDetails.assetId || templateDetails.assetId === courseDetails.assetId || !courseOrgId) {
    return applySettings();
  }

  const [templateCurrent, courseCurrent] = await Promise.all([
    getCurrentPackageVersion(templateDetails.assetId, client),
    getCurrentPackageVersion(courseDetails.assetId, client)
  ]);
  if (!templateCurrent || templateCurrent.status !== 'ready') {
    return applySettings();
  }
  if (courseCurrent && templateCurrent.contentSha256 && courseCurrent.contentSha256 === templateCurrent.contentSha256) {
    return applySettings();
  }

  const copied = await copyPackageVersionToAsset(
    templateCurrent.id,
    courseDetails.assetId,
    courseOrgId,
    userId,
    client
  );
  await setCurrentPackageVersion(copied.id, client);
  return applySettings();
}

export async function pullCourseTemplateUpdates(
  courseId: string,
  orgId: string,
  userId: string,
  requestedUnitIds: string[],
  requestedSettingKeys: SyncableSettingKey[],
  preloadedTemplateGraph?: SyncGraph
) {
  const completedProfilesByActivity = new Map<string, string[]>();
  const pulled = await withAssetStorageRollback(() =>
    db.transaction(async (tx) => {
      let groupingChanged = false;
      await lockCourseForUpdate(courseId, tx);
      const { course, template, templateOrgId, courseOrgId } = await requireLinkedCourse(courseId, orgId, tx);
      if (!template || template.status === 'DELETED') {
        throw new AppError('Template not found', ErrorCodes.COURSE_NOT_FOUND, 404);
      }

      const templateGraph = preloadedTemplateGraph ?? (await loadGraph(template.id, tx));
      const courseGraph = await loadGraph(course.id, tx);
      const syncRows = await listTemplateSettingSync(course.id, tx);
      const units = detectFromGraphs(course, templateGraph, courseGraph);
      const settings = settingChangesFor(template, course, syncRows);
      const selection = preparePullSelection(units, settings, requestedUnitIds, requestedSettingKeys);
      if (!selection.ok) {
        const message =
          selection.reason === 'locked'
            ? 'An exercise with submissions cannot be updated'
            : selection.reason === 'empty'
              ? 'Choose at least one change'
              : 'Template changes are out of date';
        throw new AppError(
          message,
          selection.reason === 'empty' ? ErrorCodes.VALIDATION_ERROR : ErrorCodes.CONFLICT,
          selection.reason === 'empty' ? 400 : 409
        );
      }

      const selected = new Set(selection.unitIds);
      const syncedAt = new Date().toISOString();
      const crossOrg = Boolean(templateOrgId && courseOrgId && templateOrgId !== courseOrgId);
      const stamped = {
        sectionIds: [] as string[],
        lessonIds: [] as string[],
        exerciseIds: [] as string[],
        activityIds: [] as string[]
      };

      const templateSections = templateGraph.sections.slice().sort((left, right) => left.order - right.order);
      for (const section of templateSections) {
        if (!selected.has(section.id)) continue;

        const existing = copyBySource(courseGraph.sections, section.id);
        if (existing) {
          await updateCourseSection(existing.id, { title: section.title, updatedAt: syncedAt }, tx);
          stamped.sectionIds.push(existing.id);
          continue;
        }

        const order = await claimRootOrder(templateGraph, courseGraph, section.id, course.id, tx);
        const createdSections = await createCourseSections(
          [
            {
              title: section.title,
              order,
              courseId: course.id,
              sourceId: section.id,
              sourceSyncedAt: syncedAt,
              createdVia: 'template'
            }
          ],
          tx
        );
        const created = createdSections[0];
        if (!created) throw new AppError('Failed to pull section', ErrorCodes.INTERNAL_ERROR, 500);

        courseGraph.sections.push(created);
        stamped.sectionIds.push(created.id);
      }

      const templateLessons = templateGraph.lessons.slice().sort((left, right) => left.order - right.order);
      const pulledLessons = new Map<string, (typeof courseGraph.lessons)[number]>();
      for (const lesson of templateLessons) {
        if (!selected.has(lesson.id)) continue;

        const existing = copyBySource(courseGraph.lessons, lesson.id);
        const {
          note: _note,
          videos: _videos,
          documents: _documents,
          slides: _slides,
          lessonLanguages: _lessonLanguages,
          ...lessonFields
        } = lesson as typeof lesson & { lessonLanguages?: unknown };
        const remapped = await remapContentAssets(lessonFields, templateOrgId, courseOrgId, userId, tx);
        if (existing) {
          await updateLesson(
            existing.id,
            {
              title: remapped.title,
              public: remapped.public,
              lessonAt: remapped.lessonAt,
              teacherId: crossOrg ? null : remapped.teacherId,
              callUrl: crossOrg ? null : remapped.callUrl,
              sessionDurationMinutes: remapped.sessionDurationMinutes,
              recordingUrl: crossOrg ? null : remapped.recordingUrl,
              isUnlocked: remapped.isUnlocked,
              completionPolicy: remapped.completionPolicy,
              videoWatchThreshold: remapped.videoWatchThreshold,
              commentsEnabled: remapped.commentsEnabled,
              slug: remapped.slug,
              updatedAt: syncedAt
            },
            tx
          );
          pulledLessons.set(lesson.id, existing);
          stamped.lessonIds.push(existing.id);
          continue;
        }

        const parentId = lesson.sectionId ? (copyBySource(courseGraph.sections, lesson.sectionId)?.id ?? null) : null;
        if (lesson.sectionId && !parentId) {
          throw new AppError('Template changes are out of date', ErrorCodes.CONFLICT, 409);
        }

        const order = parentId
          ? await claimSectionLessonOrder(templateGraph, courseGraph, lesson, parentId, course.id, tx)
          : await claimRootOrder(templateGraph, courseGraph, lesson.id, course.id, tx);
        const createdLessons = await createLessons(
          [
            {
              courseId: course.id,
              title: remapped.title,
              public: remapped.public,
              lessonAt: remapped.lessonAt,
              teacherId: crossOrg ? null : remapped.teacherId,
              isComplete: false,
              callUrl: crossOrg ? null : remapped.callUrl,
              sessionDurationMinutes: remapped.sessionDurationMinutes,
              recordingUrl: crossOrg ? null : remapped.recordingUrl,
              order,
              isUnlocked: remapped.isUnlocked,
              completionPolicy: remapped.completionPolicy,
              videoWatchThreshold: remapped.videoWatchThreshold,
              commentsEnabled: remapped.commentsEnabled,
              sectionId: parentId,
              slug: remapped.slug,
              sourceId: lesson.id,
              sourceSyncedAt: syncedAt,
              createdVia: 'template'
            }
          ],
          tx
        );
        const created = createdLessons[0];
        if (!created) throw new AppError('Failed to pull lesson', ErrorCodes.INTERNAL_ERROR, 500);

        courseGraph.lessons.push(created);
        pulledLessons.set(lesson.id, created);
        stamped.lessonIds.push(created.id);
      }

      const blockOrganizationId = courseOrgId ?? templateOrgId;
      if (blockOrganizationId && pulledLessons.size > 0) {
        const lessonIdMap = new Map(
          [...pulledLessons].map(([templateLessonId, lesson]) => [templateLessonId, lesson.id])
        );
        const courseLessonIds = courseGraph.lessons.map((lesson) => lesson.id);
        await pullLessonBlocksFromSource({
          lessonIdMap,
          courseLessonIds,
          organizationId: blockOrganizationId,
          actorProfileId: userId,
          transform: (value) => remapContentAssets(value, templateOrgId, courseOrgId, userId, tx),
          dbClient: tx
        });
        const courseLessonAssets = await listLessonAssetRefs(courseLessonIds, tx);
        await syncLessonAssetUsages(courseLessonAssets, courseOrgId, userId, tx);
      }

      const templateExercises = templateGraph.exercises.slice().sort((left, right) => left.order - right.order);
      for (const exercise of templateExercises) {
        if (!selected.has(exercise.id)) continue;

        const existing = copyBySource(courseGraph.exercises, exercise.id);
        const remapped = await remapContentAssets(exercise, templateOrgId, courseOrgId, userId, tx);
        if (existing) {
          await updateExercise(
            existing.id,
            {
              title: remapped.title,
              description: remapped.description,
              dueBy: remapped.dueBy,
              sectionDisplayMode: remapped.sectionDisplayMode,
              isUnlocked: remapped.isUnlocked,
              allowMultipleAttempts: remapped.allowMultipleAttempts,
              randomizeQuestionOrder: remapped.randomizeQuestionOrder,
              randomizeOptionOrder: remapped.randomizeOptionOrder,
              completionPolicy: remapped.completionPolicy,
              passThreshold: remapped.passThreshold,
              slug: remapped.slug,
              updatedAt: syncedAt
            },
            tx
          );
          await copyExerciseBody(exercise.id, existing.id, templateGraph, templateOrgId, courseOrgId, userId, tx);
          stamped.exerciseIds.push(existing.id);
          continue;
        }

        const parentSectionId = exercise.sectionId
          ? (copyBySource(courseGraph.sections, exercise.sectionId)?.id ?? null)
          : null;
        const parentLessonId = exercise.lessonId
          ? (copyBySource(courseGraph.lessons, exercise.lessonId)?.id ?? null)
          : null;
        if ((exercise.sectionId && !parentSectionId) || (exercise.lessonId && !parentLessonId)) {
          throw new AppError('Template changes are out of date', ErrorCodes.CONFLICT, 409);
        }

        const order =
          parentSectionId || parentLessonId
            ? await claimNestedExerciseOrder(
                templateGraph,
                courseGraph,
                exercise,
                { sectionId: parentSectionId, lessonId: parentLessonId },
                course.id,
                tx
              )
            : await claimRootOrder(templateGraph, courseGraph, exercise.id, course.id, tx);
        const createdExercises = await createExercises(
          [
            {
              title: remapped.title,
              description: remapped.description,
              dueBy: remapped.dueBy,
              lessonId: parentLessonId,
              courseId: course.id,
              sectionId: parentSectionId,
              sectionDisplayMode: remapped.sectionDisplayMode,
              order,
              isUnlocked: remapped.isUnlocked,
              allowMultipleAttempts: remapped.allowMultipleAttempts,
              randomizeQuestionOrder: remapped.randomizeQuestionOrder,
              randomizeOptionOrder: remapped.randomizeOptionOrder,
              completionPolicy: remapped.completionPolicy,
              passThreshold: remapped.passThreshold,
              slug: remapped.slug,
              sourceId: exercise.id,
              sourceSyncedAt: syncedAt,
              createdVia: 'template'
            }
          ],
          tx
        );
        const created = createdExercises[0];
        if (!created) throw new AppError('Failed to pull exercise', ErrorCodes.INTERNAL_ERROR, 500);

        courseGraph.exercises.push(created);
        await copyExerciseBody(exercise.id, created.id, templateGraph, templateOrgId, courseOrgId, userId, tx);
        stamped.exerciseIds.push(created.id);
      }

      const templateActivities = templateGraph.activities.slice().sort((left, right) => left.order - right.order);
      for (const activity of templateActivities) {
        if (!selected.has(activity.id)) continue;

        const existing = copyBySource(courseGraph.activities, activity.id);
        if (existing) {
          await updateActivity(
            existing.id,
            {
              title: activity.title,
              instructions: activity.instructions,
              isUnlocked: activity.isUnlocked,
              slug: activity.slug
            },
            tx
          );
          const completedProfiles = await pullActivityDetails(
            activity.id,
            existing.id,
            templateOrgId,
            courseOrgId,
            userId,
            tx
          );
          if (completedProfiles.length > 0) {
            completedProfilesByActivity.set(existing.id, completedProfiles);
          }
          stamped.activityIds.push(existing.id);
          continue;
        }

        if (course.type === 'PUBLIC') {
          throw new AppError('Activities cannot be added to Public courses', ErrorCodes.VALIDATION_ERROR, 400);
        }

        const parentId = activity.sectionId
          ? (copyBySource(courseGraph.sections, activity.sectionId)?.id ?? null)
          : null;
        if (activity.sectionId && !parentId) {
          throw new AppError('Template changes are out of date', ErrorCodes.CONFLICT, 409);
        }

        const order = parentId
          ? await claimSectionActivityOrder(templateGraph, courseGraph, activity, parentId, course.id, tx)
          : await claimRootOrder(templateGraph, courseGraph, activity.id, course.id, tx);
        const createdActivities = await createActivities(
          [
            {
              kind: activity.kind,
              title: activity.title,
              instructions: activity.instructions,
              slug: activity.slug,
              order,
              isUnlocked: activity.isUnlocked,
              courseId: course.id,
              sectionId: parentId,
              sourceId: activity.id,
              sourceSyncedAt: syncedAt,
              createdByProfileId: userId
            }
          ],
          tx
        );
        const created = createdActivities[0];
        if (!created) throw new AppError('Failed to pull activity', ErrorCodes.INTERNAL_ERROR, 500);

        const provider = ACTIVITY_PROVIDERS[activity.kind as TActivityKind];
        if (!provider) {
          throw new AppError(`Unknown activity kind "${activity.kind}"`, ErrorCodes.VALIDATION_ERROR, 400);
        }

        await provider.copy(
          { activityId: activity.id, organizationId: templateOrgId },
          { activityId: created.id, organizationId: courseOrgId, userId },
          tx
        );
        courseGraph.activities.push(created);
        stamped.activityIds.push(created.id);
      }

      if (selection.settingKeys.length > 0) {
        const patch = applySettingChanges(toCarrier(course), toCarrier(template), selection.settingKeys);
        const remappedPatch = await remapContentAssets(patch, templateOrgId, courseOrgId, userId, tx);
        const updateResult = await updateCourse(course.id, remappedPatch as Partial<TCourse>, tx);
        const beforeGrouping = course.metadata?.isContentGroupingEnabled ?? false;
        const afterGrouping = updateResult?.metadata?.isContentGroupingEnabled ?? false;
        groupingChanged = beforeGrouping !== afterGrouping;
        await upsertTemplateSettingSync(
          course.id,
          templateSettingValues(template, selection.settingKeys),
          syncedAt,
          tx
        );
      }

      await stampCopiedTemplateUnits({ ...stamped, syncedAt }, tx);

      return {
        unitIds: selection.unitIds,
        settingKeys: selection.settingKeys,
        groupingChanged
      };
    })
  );

  await invalidateOrgStats(orgId);

  if (pulled.groupingChanged || pulled.unitIds.length > 0) {
    void invalidateAnalyticsCourseStructure(courseId);
  }

  for (const [activityId, profileIds] of completedProfilesByActivity) {
    await runSettingsCompletionSideEffects(activityId, profileIds);
  }
  return pulled;
}

export type TemplatePushPlanning = {
  copies: Array<{
    courseId: string;
    courseTitle: string;
    organizationId: string;
    organizationName: string;
    unitCount: number;
    settingCount: number;
    skippedTitles: string[];
  }>;
};

async function planTemplatePush(templateId: string, orgId: string) {
  const template = await requireOwnedTemplate(templateId, orgId);
  if (env.PLATFORM_TEMPLATES_ORG_ID && orgId === env.PLATFORM_TEMPLATES_ORG_ID) {
    throw new AppError('Platform templates cannot be pushed to copies', ErrorCodes.FORBIDDEN, 403);
  }

  const familyRootId = await getOrganizationFamilyRootId(orgId);
  const copies = await listTemplateLinkedCopies(templateId, familyRootId);
  const templateGraph = await loadGraph(templateId, db);
  const planned: Array<{
    copy: TemplatePushPlanning['copies'][number];
    unitIds: string[];
    settingKeys: SyncableSettingKey[];
  }> = [];

  for (const copy of copies) {
    const updates = await getCourseTemplateUpdates(copy.courseId, copy.organizationId, templateGraph);
    const selection = selectTemplatePushUnits(updates);

    planned.push({
      copy: {
        courseId: copy.courseId,
        courseTitle: copy.courseTitle,
        organizationId: copy.organizationId,
        organizationName: copy.organizationName,
        unitCount: selection.unitIds.length,
        settingCount: selection.settingKeys.length,
        skippedTitles: selection.skippedTitles
      },
      unitIds: selection.unitIds,
      settingKeys: selection.settingKeys
    });
  }

  return { template, templateGraph, planned };
}

/** What a push would change in every linked copy, for the confirmation dialog before it runs. */
export async function previewTemplatePush(templateId: string, orgId: string): Promise<TemplatePushPlanning> {
  const { planned } = await planTemplatePush(templateId, orgId);

  return { copies: planned.map(({ copy }) => copy) };
}

/**
 * Applies a template's changes to every linked copy in the owner's account. Locked
 * units (those with submissions) are skipped and reported rather than failing the
 * whole push: a copy that took some changes counts as updated and still names what
 * it left alone, and `skipped` holds copies with nothing it could take.
 */
export async function pushTemplateUpdates(templateId: string, orgId: string, actor: { userId: string; name: string }) {
  const { template, templateGraph, planned } = await planTemplatePush(templateId, orgId);
  const updated: TemplatePushPlanning['copies'] = [];
  const skipped: TemplatePushPlanning['copies'] = [];
  let failed = 0;

  for (const { copy, unitIds, settingKeys } of planned) {
    if (unitIds.length === 0 && settingKeys.length === 0) {
      if (copy.skippedTitles.length > 0) skipped.push(copy);

      continue;
    }

    try {
      await pullCourseTemplateUpdates(
        copy.courseId,
        copy.organizationId,
        actor.userId,
        unitIds,
        settingKeys,
        templateGraph
      );
      updated.push(copy);
    } catch (error) {
      failed += 1;
      skipped.push(copy);
      console.error('pushTemplateUpdates failed for copy:', { templateId, courseId: copy.courseId, error });
    }
  }

  const updatedOrganizationIds = [...new Set(updated.map((copy) => copy.organizationId))].filter(
    (organizationId) => organizationId !== orgId
  );
  if (updatedOrganizationIds.length > 0) {
    await notifyTemplateShared({
      templateId,
      templateTitle: template.title,
      templateUpdatedAt: template.updatedAt,
      sourceOrgId: orgId,
      actorUserId: actor.userId,
      actorName: actor.name,
      action: 'updated',
      recipientOrganizationIds: updatedOrganizationIds
    });
  }

  return { updated, skipped, failed };
}
