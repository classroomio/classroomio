import {
  countCourseActivity,
  getMergeCoursesByIds,
  listCohortLinksByCourseIds,
  listCohortRosterProfileIds,
  listGroupMembersByGroupIds,
  listItemsWithActivity,
  listLessonBlockContent,
  listLessonTitlesByCourseIds,
  listMergeableOrgCourses,
  listMergeExercises,
  listMergeLessons,
  listMergeQuestions,
  listMergeSections,
  listStudentProfileIdsByCourseIds,
  type TMergeCourse
} from '@cio/db/queries/course';
import type { DbOrTxClient } from '@cio/db/drizzle';
import { db } from '@cio/db/drizzle';
import { ROLE } from '@cio/utils/constants';
import type { TCourseMergeActions, TCourseMergeItemType, TCourseMergeSelection } from '@cio/utils/validation/course';

import {
  baseCourseTitle,
  contentSignature,
  emptyListToNull,
  isDueByStampedByDuplication,
  isEmptyRichText,
  isSimilarTitle,
  normalizeTitle,
  setOverlap,
  titleOverlap
} from './matching';

/** Share of lesson titles two courses must have in common to be suggested as copies. */
const COPY_LESSON_OVERLAP = 0.6;

/** Share of the smaller course's students also in the other at which two courses stop being suggested as copies. */
const COPY_MAX_SHARED_STUDENTS = 0.2;

export type TMergeItemClass = 'same' | 'schedule' | 'differs' | 'missing';
export type TMergeMatchedBy = 'lineage' | 'title' | 'similar_title';

type TLessonRow = Awaited<ReturnType<typeof listMergeLessons>>[number];
type TExerciseRow = Awaited<ReturnType<typeof listMergeExercises>>[number];
type TSectionRow = Awaited<ReturnType<typeof listMergeSections>>[number];
type TQuestionRows = Awaited<ReturnType<typeof listMergeQuestions>>;

/** Schedule fields a cohort override can carry, per item type. */
const LESSON_SCHEDULE_FIELDS = ['lessonAt', 'callUrl', 'recordingUrl', 'sessionDurationMinutes', 'isUnlocked'] as const;
const EXERCISE_SCHEDULE_FIELDS = ['dueBy', 'isUnlocked'] as const;

export type TMergeScheduleValues = Partial<Record<string, string | number | boolean>>;

/** What one copy's item becomes in the merge. */
export type TMergeCell = {
  class: TMergeItemClass;
  copyItemId: string | null;
  matchedBy: TMergeMatchedBy | null;
  /** The cohort override the copy's schedule turns into. */
  override: { values: TMergeScheduleValues; clearedFields: string[] } | null;
  locked: boolean;
};

export type TMergePlanItem = {
  itemType: TCourseMergeItemType;
  itemId: string;
  title: string;
  sectionId: string | null;
  sectionTitle: string | null;
  /** True when the primary's own due date was stamped by duplication and the merge clears it. */
  clearsStampedDueBy: boolean;
  cells: Record<string, TMergeCell>;
};

export type TMergeOnlyInCopyItem = {
  copyCourseId: string;
  itemType: TCourseMergeItemType;
  itemId: string;
  title: string;
  sectionTitle: string | null;
  hasActivity: boolean;
  addToPrimary: boolean;
  /** A rejected similar-title match, shown so the admin can undo the rejection. */
  rejectedMatchItemId: string | null;
};

export type TMergeCohortLink = {
  linkId: string;
  cohortId: string;
  cohortName: string;
  groupId: string | null;
  startsAt: string | null;
  studentCount: number;
  rosterMissing: number;
};

export type TMergePlanCourse = {
  id: string;
  title: string;
  slug: string | null;
  /** The course's Direct enrollment group. */
  groupId: string | null;
  createdAt: string;
  lessonCount: number;
  exerciseCount: number;
  studentCount: number;
  directStudentCount: number;
  cohorts: TMergeCohortLink[];
};

/** Something that stops the merge until the admin resolves it (unlinks a cohort or deselects a copy). */
export type TMergeConflict =
  | { code: 'COHORT_LINKED_TWICE'; cohortId: string; cohortName: string; courseIds: string[] }
  | { code: 'STUDENT_ALREADY_ENROLLED'; courseId: string; targetGroupId: string; profileIds: string[] }
  | { code: 'COURSE_NOT_MERGEABLE'; courseId: string; reason: 'NOT_FOUND' | 'TEMPLATE' | 'NOT_ACTIVE' };

export type TMergeCopyPlan = {
  courseId: string;
  /** True when the copy has no cohort link, so the admin must pick or create one. */
  needsCohort: boolean;
  /** Where the copy's Direct students go: a link group, the primary's Direct group, or nowhere (the group moves whole). */
  directStudentsTarget: 'link' | 'primary_direct' | 'moves_with_group';
  directStudentCount: number;
  gainedItemCount: number;
};

export type TCourseMergePlan = {
  primaryCourseId: string;
  recommendedPrimaryId: string;
  recommendedReason: { lessonCount: number; exerciseCount: number };
  suggestedTitle: string;
  courses: TMergePlanCourse[];
  items: TMergePlanItem[];
  onlyInCopy: TMergeOnlyInCopyItem[];
  copies: TMergeCopyPlan[];
  summary: Record<TMergeItemClass | 'only_in_copy', number>;
  conflicts: TMergeConflict[];
  activity: { submissions: number; answers: number; completions: number };
  /** Question id maps per copy exercise id (copy question id → primary question id), used by the run. */
  questionMaps: Record<string, Record<string, string>>;
  /** Copy option id → primary option id, and copy option value → primary option value, for matched questions. */
  /** Copy option id to primary option id, per copy course id. */
  optionMaps: Record<string, Record<string, string>>;
  /** Copy option value to primary option value, per copy course id. */
  optionValueMaps: Record<string, Record<string, string>>;
};

/** A group of likely copies. `recommendedPrimaryId` is a first guess by lesson count; the plan recommends the primary. */
export type TCourseMergeSuggestion = {
  title: string;
  courseIds: string[];
  recommendedPrimaryId: string;
};

type TGraph = {
  courses: TMergeCourse[];
  sections: TSectionRow[];
  lessons: TLessonRow[];
  exercises: TExerciseRow[];
  questions: TQuestionRows['questions'];
  options: TQuestionRows['options'];
  blocksByLesson: Map<string, string>;
};

async function loadGraph(courses: TMergeCourse[], client: DbOrTxClient): Promise<TGraph> {
  const courseIds = courses.map((course) => course.id);
  const [sections, lessons, exercises] = await Promise.all([
    listMergeSections(courseIds, client),
    listMergeLessons(courseIds, client),
    listMergeExercises(courseIds, client)
  ]);
  const { questions, options } = await listMergeQuestions(
    exercises.map((exercise) => exercise.id),
    client
  );
  const blocks = await listLessonBlockContent(
    lessons.map((lesson) => lesson.id),
    client
  );

  const blockRowsByLesson = new Map<string, unknown[]>();
  for (const block of blocks) {
    const rows = blockRowsByLesson.get(block.lessonId) ?? [];
    rows.push({ type: block.type, data: block.data });
    blockRowsByLesson.set(block.lessonId, rows);
  }
  const blocksByLesson = new Map(
    [...blockRowsByLesson.entries()].map(([lessonId, rows]) => [lessonId, contentSignature(rows)])
  );

  return { courses, sections, lessons, exercises, questions, options, blocksByLesson };
}

function lessonSignature(lesson: TLessonRow, graph: TGraph): string {
  return contentSignature({
    blocks: graph.blocksByLesson.get(lesson.id) ?? null,
    note: isEmptyRichText(lesson.note) ? null : lesson.note,
    videos: emptyListToNull(lesson.videos),
    slides: emptyListToNull(lesson.slides),
    documents: emptyListToNull(lesson.documents),
    videoUrl: lesson.videoUrl || null,
    slideUrl: lesson.slideUrl || null
  });
}

function exerciseSignature(exercise: TExerciseRow, graph: TGraph): string {
  const questions = graph.questions
    .filter((question) => question.exerciseId === exercise.id)
    .map((question) => ({
      title: normalizeTitle(question.title),
      type: question.questionTypeId,
      points: question.points,
      settings: question.settings,
      options: graph.options
        .filter((option) => option.questionId === question.id)
        .map((option) => ({ label: option.label, isCorrect: option.isCorrect }))
    }));

  return contentSignature({
    description: isEmptyRichText(exercise.description) ? null : exercise.description,
    completionPolicy: exercise.completionPolicy,
    passThreshold: exercise.passThreshold,
    allowMultipleAttempts: exercise.allowMultipleAttempts,
    questions
  });
}

function itemCount(graph: TGraph, courseId: string) {
  return {
    lessonCount: graph.lessons.filter((lesson) => lesson.courseId === courseId).length,
    exerciseCount: graph.exercises.filter((exercise) => exercise.courseId === courseId).length
  };
}

function lastContentEdit(graph: TGraph, courseId: string): number {
  const stamps = [
    ...graph.lessons.filter((lesson) => lesson.courseId === courseId).map((lesson) => lesson.updatedAt),
    ...graph.exercises.filter((exercise) => exercise.courseId === courseId).map((exercise) => exercise.updatedAt)
  ];

  return Math.max(0, ...stamps.map((stamp) => (stamp ? new Date(stamp).getTime() : 0)));
}

/** The most complete course (most lessons and exercises), ties broken by the most recent content edit. */
function recommendPrimary(graph: TGraph, courseIds: string[]) {
  const ranked = [...courseIds].sort((first, second) => {
    const a = itemCount(graph, first);
    const b = itemCount(graph, second);
    const sizeDifference = b.lessonCount + b.exerciseCount - (a.lessonCount + a.exerciseCount);
    if (sizeDifference !== 0) return sizeDifference;

    return lastContentEdit(graph, second) - lastContentEdit(graph, first);
  });
  const recommendedPrimaryId = ranked[0]!;

  return { recommendedPrimaryId, recommendedReason: itemCount(graph, recommendedPrimaryId) };
}

type TComparable = { id: string; title: string; sectionId: string | null; sourceId: string | null };

function sectionTitleOf(item: TComparable, sections: Map<string, TSectionRow>): string {
  return item.sectionId ? normalizeTitle(sections.get(item.sectionId)?.title) : '';
}

/**
 * Pairs each copy item with at most one primary item: by lineage, then by section and title, then by a similar title
 * in the same section. Returns copy item id → { primary item id, how }.
 */
function matchItems<T extends TComparable>(
  primaryItems: T[],
  copyItems: T[],
  sections: Map<string, TSectionRow>,
  rejected: Set<string>
): Map<string, { primaryId: string; matchedBy: TMergeMatchedBy }> {
  const matches = new Map<string, { primaryId: string; matchedBy: TMergeMatchedBy }>();
  const takenPrimary = new Set<string>();

  const claim = (copyItem: T, primaryItem: T | undefined, matchedBy: TMergeMatchedBy) => {
    if (!primaryItem || matches.has(copyItem.id) || takenPrimary.has(primaryItem.id)) return;

    matches.set(copyItem.id, { primaryId: primaryItem.id, matchedBy });
    takenPrimary.add(primaryItem.id);
  };

  for (const copyItem of copyItems) {
    const lineageMatch = primaryItems.find(
      (primaryItem) =>
        !takenPrimary.has(primaryItem.id) &&
        (copyItem.sourceId === primaryItem.id ||
          primaryItem.sourceId === copyItem.id ||
          (copyItem.sourceId !== null && copyItem.sourceId === primaryItem.sourceId))
    );
    claim(copyItem, lineageMatch, 'lineage');
  }

  for (const copyItem of copyItems) {
    if (matches.has(copyItem.id)) continue;

    const key = `${sectionTitleOf(copyItem, sections)}|${normalizeTitle(copyItem.title)}`;
    const titleMatch = primaryItems.find(
      (primaryItem) =>
        !takenPrimary.has(primaryItem.id) &&
        `${sectionTitleOf(primaryItem, sections)}|${normalizeTitle(primaryItem.title)}` === key
    );
    claim(copyItem, titleMatch, 'title');
  }

  for (const copyItem of copyItems) {
    if (matches.has(copyItem.id) || rejected.has(copyItem.id)) continue;

    const section = sectionTitleOf(copyItem, sections);
    const similarMatch = primaryItems.find(
      (primaryItem) =>
        !takenPrimary.has(primaryItem.id) &&
        sectionTitleOf(primaryItem, sections) === section &&
        isSimilarTitle(primaryItem.title, copyItem.title)
    );
    claim(copyItem, similarMatch, 'similar_title');
  }

  return matches;
}

function scheduleOverride(
  fields: readonly string[],
  primaryValues: Record<string, unknown>,
  copyValues: Record<string, unknown>
): TMergeCell['override'] {
  const values: TMergeScheduleValues = {};
  const clearedFields: string[] = [];

  for (const field of fields) {
    const base = primaryValues[field] ?? null;
    const own = copyValues[field] ?? null;
    if (String(base) === String(own)) continue;

    if (own === null) {
      clearedFields.push(field);
    } else {
      values[field] = own as string | number | boolean;
    }
  }

  return Object.keys(values).length === 0 && clearedFields.length === 0 ? null : { values, clearedFields };
}

function lessonScheduleValues(lesson: TLessonRow): Record<string, unknown> {
  return Object.fromEntries(LESSON_SCHEDULE_FIELDS.map((field) => [field, lesson[field] ?? null]));
}

function exerciseScheduleValues(exercise: TExerciseRow, course: TMergeCourse): Record<string, unknown> {
  const stamped = isDueByStampedByDuplication(exercise.dueBy, course.createdAt);

  return { dueBy: stamped ? null : (exercise.dueBy ?? null), isUnlocked: exercise.isUnlocked ?? null };
}

function questionMapFor(primaryExerciseId: string, copyExerciseId: string, graph: TGraph): Record<string, string> {
  const primaryQuestions = graph.questions.filter((question) => question.exerciseId === primaryExerciseId);
  const copyQuestions = graph.questions.filter((question) => question.exerciseId === copyExerciseId);
  const map: Record<string, string> = {};
  const taken = new Set<number>();

  copyQuestions.forEach((copyQuestion, index) => {
    const title = normalizeTitle(copyQuestion.title);
    const byPosition = primaryQuestions[index];
    const target =
      byPosition && !taken.has(byPosition.id) && normalizeTitle(byPosition.title) === title
        ? byPosition
        : primaryQuestions.find((question) => !taken.has(question.id) && normalizeTitle(question.title) === title);
    if (!target) return;

    taken.add(target.id);
    map[String(copyQuestion.id)] = String(target.id);
  });

  return map;
}

/** Pairs the options of matched questions by position when labels agree, else by label. */
function addOptionPairs(
  questionMap: Record<string, string>,
  graph: TGraph,
  optionMap: Record<string, string>,
  optionValueMap: Record<string, string>
) {
  for (const [copyQuestionId, primaryQuestionId] of Object.entries(questionMap)) {
    const copyOptions = graph.options.filter((option) => String(option.questionId) === copyQuestionId);
    const primaryOptions = graph.options.filter((option) => String(option.questionId) === primaryQuestionId);
    const taken = new Set<number>();
    copyOptions.forEach((copyOption, index) => {
      const label = normalizeTitle(copyOption.label);
      const byPosition = primaryOptions[index];
      const target =
        byPosition && !taken.has(byPosition.id) && normalizeTitle(byPosition.label) === label
          ? byPosition
          : primaryOptions.find((option) => !taken.has(option.id) && normalizeTitle(option.label) === label);
      if (!target) return;

      taken.add(target.id);
      optionMap[String(copyOption.id)] = String(target.id);
      if (copyOption.value && target.value) optionValueMap[copyOption.value] = target.value;
    });
  }
}

function refKey(copyCourseId: string, itemType: string, itemId: string) {
  return `${copyCourseId}:${itemType}:${itemId}`;
}

/**
 * Builds the merge plan for a primary course and its copies: how every item matches, the cohort overrides schedules
 * become, where enrollments go, and anything that blocks the merge. Reads only.
 */
export async function buildCourseMergePlan(
  organizationId: string,
  selection: TCourseMergeSelection,
  actions: TCourseMergeActions = { addToPrimary: [], lockForCohort: [], rejectMatches: [] },
  client: DbOrTxClient = db
): Promise<TCourseMergePlan> {
  const courseIds = [selection.primaryCourseId, ...selection.copyCourseIds];
  const courses = await getMergeCoursesByIds(organizationId, courseIds, client);
  const conflicts: TMergeConflict[] = [];

  for (const courseId of courseIds) {
    const course = courses.find((candidate) => candidate.id === courseId);
    if (!course) {
      conflicts.push({ code: 'COURSE_NOT_MERGEABLE', courseId, reason: 'NOT_FOUND' });
    } else if (course.isTemplate) {
      conflicts.push({ code: 'COURSE_NOT_MERGEABLE', courseId, reason: 'TEMPLATE' });
    } else if (course.status !== 'ACTIVE') {
      conflicts.push({ code: 'COURSE_NOT_MERGEABLE', courseId, reason: 'NOT_ACTIVE' });
    }
  }

  const ordered = courseIds
    .map((courseId) => courses.find((course) => course.id === courseId))
    .filter((course): course is TMergeCourse => Boolean(course));
  const graph = await loadGraph(ordered, client);
  const sections = new Map(graph.sections.map((section) => [section.id, section]));
  const primary = ordered.find((course) => course.id === selection.primaryCourseId);
  const copies = ordered.filter((course) => course.id !== selection.primaryCourseId);

  const links = await listCohortLinksByCourseIds(courseIds, client);
  const groupIds = [...ordered.map((course) => course.groupId), ...links.map((link) => link.groupId)].filter(
    (id): id is string => Boolean(id)
  );
  const members = await listGroupMembersByGroupIds(groupIds, client);
  const students = members.filter((member) => Number(member.roleId) === ROLE.STUDENT);
  const rosters = await listCohortRosterProfileIds([...new Set(links.map((link) => link.cohortId))], client);
  const rosterByCohort = new Map<string, Set<string>>();
  for (const row of rosters) {
    if (!row.profileId) continue;

    const roster = rosterByCohort.get(row.cohortId) ?? new Set<string>();
    roster.add(row.profileId);
    rosterByCohort.set(row.cohortId, roster);
  }
  const studentsInGroup = (groupId: string | null) =>
    groupId ? students.filter((member) => member.groupId === groupId) : [];

  const cohortCourses = new Map<string, string[]>();
  for (const link of links)
    cohortCourses.set(link.cohortId, [...(cohortCourses.get(link.cohortId) ?? []), link.courseId]);
  for (const [cohortId, linkedCourseIds] of cohortCourses) {
    if (linkedCourseIds.length < 2) continue;

    conflicts.push({
      code: 'COHORT_LINKED_TWICE',

      cohortId,
      cohortName: links.find((link) => link.cohortId === cohortId)?.cohortName ?? '',
      courseIds: linkedCourseIds
    });
  }

  const planCourses: TMergePlanCourse[] = ordered.map((course) => {
    const courseLinks = links.filter((link) => link.courseId === course.id);
    const directStudents = studentsInGroup(course.groupId);

    return {
      id: course.id,
      title: course.title,
      slug: course.slug,
      groupId: course.groupId,
      createdAt: course.createdAt,
      ...itemCount(graph, course.id),
      studentCount:
        directStudents.length + courseLinks.reduce((sum, link) => sum + studentsInGroup(link.groupId).length, 0),
      directStudentCount: directStudents.length,
      cohorts: courseLinks.map((link) => {
        const linkStudents = studentsInGroup(link.groupId);
        const roster = rosterByCohort.get(link.cohortId) ?? new Set<string>();

        return {
          linkId: link.id,
          cohortId: link.cohortId,
          cohortName: link.cohortName,
          groupId: link.groupId,
          startsAt: link.startsAt,
          studentCount: linkStudents.length,
          rosterMissing: linkStudents.filter((member) => member.profileId && !roster.has(member.profileId)).length
        };
      })
    };
  });

  const recommendation = recommendPrimary(
    graph,
    ordered.map((course) => course.id)
  );
  const rejected = new Set(actions.rejectMatches.map((ref) => refKey(ref.copyCourseId, ref.itemType, ref.itemId)));
  const added = new Set(actions.addToPrimary.map((ref) => refKey(ref.copyCourseId, ref.itemType, ref.itemId)));
  const locked = new Set(actions.lockForCohort.map((ref) => refKey(ref.copyCourseId, ref.itemType, ref.itemId)));

  const primaryLessons = graph.lessons.filter((lesson) => lesson.courseId === primary?.id);
  const primaryExercises = graph.exercises.filter((exercise) => exercise.courseId === primary?.id);
  const items: TMergePlanItem[] = [
    ...primaryLessons.map((lesson) => ({
      itemType: 'lesson' as const,
      itemId: lesson.id,
      title: lesson.title,
      sectionId: lesson.sectionId,
      sectionTitle: lesson.sectionId ? (sections.get(lesson.sectionId)?.title ?? null) : null,
      clearsStampedDueBy: false,
      cells: {}
    })),
    ...primaryExercises.map((exercise) => ({
      itemType: 'exercise' as const,
      itemId: exercise.id,
      title: exercise.title,
      sectionId: exercise.sectionId,
      sectionTitle: exercise.sectionId ? (sections.get(exercise.sectionId)?.title ?? null) : null,
      clearsStampedDueBy: Boolean(primary && isDueByStampedByDuplication(exercise.dueBy, primary.createdAt)),
      cells: {}
    }))
  ];
  const itemById = new Map(items.map((item) => [item.itemId, item]));
  const onlyInCopy: TMergeOnlyInCopyItem[] = [];
  const questionMaps: Record<string, Record<string, string>> = {};
  const optionMaps: Record<string, Record<string, string>> = {};
  const optionValueMaps: Record<string, Record<string, string>> = {};
  const copyPlans: TMergeCopyPlan[] = [];
  const profilesByTargetGroup = new Map<string, Set<string | null>>();

  const copyItemIds = copies.flatMap((copy) => [
    ...graph.lessons.filter((lesson) => lesson.courseId === copy.id).map((lesson) => lesson.id),
    ...graph.exercises.filter((exercise) => exercise.courseId === copy.id).map((exercise) => exercise.id)
  ]);
  const withActivity = await listItemsWithActivity(
    copyItemIds.filter((id) => graph.lessons.some((lesson) => lesson.id === id)),
    copyItemIds.filter((id) => graph.exercises.some((exercise) => exercise.id === id)),
    client
  );

  for (const copy of copies) {
    const copyLessons = graph.lessons.filter((lesson) => lesson.courseId === copy.id);
    const copyExercises = graph.exercises.filter((exercise) => exercise.courseId === copy.id);
    const rejectedForCopy = new Set(
      [...copyLessons, ...copyExercises]
        .map((item) => item.id)
        .filter((id) => rejected.has(refKey(copy.id, 'lesson', id)) || rejected.has(refKey(copy.id, 'exercise', id)))
    );
    const lessonMatches = matchItems(primaryLessons, copyLessons, sections, rejectedForCopy);
    const exerciseMatches = matchItems(primaryExercises, copyExercises, sections, rejectedForCopy);

    const recordCell = (
      itemType: TCourseMergeItemType,
      copyItem: TLessonRow | TExerciseRow,
      match: { primaryId: string; matchedBy: TMergeMatchedBy }
    ) => {
      const item = itemById.get(match.primaryId);
      if (!item || !primary) return;

      if (itemType === 'lesson') {
        const primaryLesson = primaryLessons.find((lesson) => lesson.id === match.primaryId)!;
        const lesson = copyItem as TLessonRow;
        const sameContent = lessonSignature(primaryLesson, graph) === lessonSignature(lesson, graph);
        const override = scheduleOverride(
          LESSON_SCHEDULE_FIELDS,
          lessonScheduleValues(primaryLesson),
          lessonScheduleValues(lesson)
        );
        item.cells[copy.id] = {
          class: !sameContent ? 'differs' : override ? 'schedule' : 'same',
          copyItemId: lesson.id,
          matchedBy: match.matchedBy,
          override,
          locked: false
        };
        return;
      }

      const primaryExercise = primaryExercises.find((exercise) => exercise.id === match.primaryId)!;
      const exercise = copyItem as TExerciseRow;
      const sameContent = exerciseSignature(primaryExercise, graph) === exerciseSignature(exercise, graph);
      const override = scheduleOverride(
        EXERCISE_SCHEDULE_FIELDS,
        exerciseScheduleValues(primaryExercise, primary),
        exerciseScheduleValues(exercise, copy)
      );
      item.cells[copy.id] = {
        class: !sameContent ? 'differs' : override ? 'schedule' : 'same',
        copyItemId: exercise.id,
        matchedBy: match.matchedBy,
        override,
        locked: false
      };
      questionMaps[exercise.id] = questionMapFor(primaryExercise.id, exercise.id, graph);
      optionMaps[copy.id] ??= {};
      optionValueMaps[copy.id] ??= {};
      addOptionPairs(questionMaps[exercise.id]!, graph, optionMaps[copy.id]!, optionValueMaps[copy.id]!);
    };

    for (const lesson of copyLessons) {
      const match = lessonMatches.get(lesson.id);
      if (match) recordCell('lesson', lesson, match);
    }
    for (const exercise of copyExercises) {
      const match = exerciseMatches.get(exercise.id);
      if (match) recordCell('exercise', exercise, match);
    }

    let gainedItemCount = 0;
    for (const item of items) {
      if (item.cells[copy.id]) continue;

      gainedItemCount += 1;
      const isLocked = locked.has(refKey(copy.id, item.itemType, item.itemId));
      item.cells[copy.id] = {
        class: 'missing',
        copyItemId: null,
        matchedBy: null,
        override: isLocked ? { values: { isUnlocked: false }, clearedFields: [] } : null,
        locked: isLocked
      };
    }

    const unmatched = [
      ...copyLessons
        .filter((lesson) => !lessonMatches.has(lesson.id))
        .map((lesson) => ({ itemType: 'lesson' as const, row: lesson })),
      ...copyExercises
        .filter((exercise) => !exerciseMatches.has(exercise.id))
        .map((exercise) => ({ itemType: 'exercise' as const, row: exercise }))
    ];
    for (const { itemType, row } of unmatched) {
      onlyInCopy.push({
        copyCourseId: copy.id,
        itemType,
        itemId: row.id,
        title: row.title,
        sectionTitle: row.sectionId ? (sections.get(row.sectionId)?.title ?? null) : null,
        hasActivity: withActivity.has(row.id),
        addToPrimary: added.has(refKey(copy.id, itemType, row.id)),
        rejectedMatchItemId: rejectedForCopy.has(row.id) ? row.id : null
      });
    }

    const copyLinks = links.filter((link) => link.courseId === copy.id);
    const directStudents = studentsInGroup(copy.groupId);
    const directStudentsTarget: TMergeCopyPlan['directStudentsTarget'] =
      copyLinks.length === 0 ? 'moves_with_group' : copyLinks.length === 1 ? 'link' : 'primary_direct';
    const targetGroupId =
      directStudentsTarget === 'link'
        ? copyLinks[0]!.groupId
        : directStudentsTarget === 'primary_direct'
          ? (primary?.groupId ?? null)
          : null;
    if (targetGroupId && directStudents.length > 0) {
      const targetProfiles =
        profilesByTargetGroup.get(targetGroupId) ??
        new Set(members.filter((member) => member.groupId === targetGroupId).map((member) => member.profileId));
      profilesByTargetGroup.set(targetGroupId, targetProfiles);
      const clashing = directStudents
        .map((member) => member.profileId)
        .filter((profileId): profileId is string => Boolean(profileId) && targetProfiles.has(profileId));
      if (clashing.length > 0) {
        conflicts.push({ code: 'STUDENT_ALREADY_ENROLLED', courseId: copy.id, targetGroupId, profileIds: clashing });
      }
      for (const member of directStudents) targetProfiles.add(member.profileId);
    }

    copyPlans.push({
      courseId: copy.id,
      needsCohort: copyLinks.length === 0,
      directStudentsTarget,
      directStudentCount: directStudents.length,
      gainedItemCount
    });
  }

  const summary: TCourseMergePlan['summary'] = {
    same: 0,
    schedule: 0,
    differs: 0,
    missing: 0,
    only_in_copy: onlyInCopy.length
  };
  for (const item of items) for (const cell of Object.values(item.cells)) summary[cell.class] += 1;

  const activity = await countCourseActivity(
    copies.map((copy) => copy.id),
    client
  );

  return {
    primaryCourseId: selection.primaryCourseId,
    ...recommendation,
    suggestedTitle: primary ? suggestedMergedTitle(primary.title) : '',
    courses: planCourses,
    items,
    onlyInCopy,
    copies: copyPlans,
    summary,
    conflicts,
    activity,
    questionMaps,
    optionMaps,
    optionValueMaps
  };
}

/** The primary's title without a trailing date or batch suffix, keeping its original casing. */
export function suggestedMergedTitle(title: string): string {
  const base = baseCourseTitle(title);
  const words = title.trim().split(/\s+/);
  for (let length = words.length; length > 0; length -= 1) {
    const candidate = words
      .slice(0, length)
      .join(' ')
      .replace(/[\s\-–—|:(]+$/, '');
    if (normalizeTitle(candidate) === base) return candidate;
  }

  return title.trim();
}

/**
 * Groups of org courses that look like separate runs of one course: linked by lineage or by title and lesson
 * overlap, and with mostly different students in every pair of the group.
 */
export async function suggestCourseMergeGroups(
  organizationId: string,
  client: DbOrTxClient = db
): Promise<TCourseMergeSuggestion[]> {
  const courses = await listMergeableOrgCourses(organizationId, client);
  if (courses.length < 2) return [];

  const lessonTitles = await listLessonTitlesByCourseIds(
    courses.map((course) => course.id),
    client
  );
  const titlesByCourse = new Map<string, string[]>();
  for (const row of lessonTitles) {
    if (!row.courseId) continue;

    titlesByCourse.set(row.courseId, [...(titlesByCourse.get(row.courseId) ?? []), row.title ?? '']);
  }

  const studentRows = await listStudentProfileIdsByCourseIds(
    courses.map((course) => course.id),
    client
  );
  const studentsByCourse = new Map<string, Set<string>>();
  for (const row of studentRows) {
    if (!row.profileId) continue;

    const students = studentsByCourse.get(row.courseId) ?? new Set<string>();
    students.add(row.profileId);
    studentsByCourse.set(row.courseId, students);
  }
  const noStudents = new Set<string>();
  const teachDifferentStudents = (firstId: string, secondId: string) => {
    const sharedStudents = setOverlap(
      studentsByCourse.get(firstId) ?? noStudents,
      studentsByCourse.get(secondId) ?? noStudents
    );

    return sharedStudents < COPY_MAX_SHARED_STUDENTS;
  };

  const groupOf = new Map(courses.map((course) => [course.id, [course.id]]));
  const join = (firstId: string, secondId: string) => {
    const firstGroup = groupOf.get(firstId)!;
    const secondGroup = groupOf.get(secondId)!;
    if (firstGroup === secondGroup) return;

    const everyPairDiffers = firstGroup.every((left) =>
      secondGroup.every((right) => teachDifferentStudents(left, right))
    );
    if (!everyPairDiffers) return;

    firstGroup.push(...secondGroup);
    for (const courseId of secondGroup) groupOf.set(courseId, firstGroup);
  };

  const byId = new Map(courses.map((course) => [course.id, course]));
  for (const course of courses) {
    if (course.sourceCourseId && byId.has(course.sourceCourseId)) join(course.id, course.sourceCourseId);
  }

  const byBaseTitle = new Map<string, TMergeCourse[]>();
  for (const course of courses) {
    const base = baseCourseTitle(course.title);
    if (!base) continue;

    byBaseTitle.set(base, [...(byBaseTitle.get(base) ?? []), course]);
  }
  for (const sameTitle of byBaseTitle.values()) {
    for (let firstIndex = 0; firstIndex < sameTitle.length; firstIndex += 1) {
      for (let secondIndex = firstIndex + 1; secondIndex < sameTitle.length; secondIndex += 1) {
        const first = sameTitle[firstIndex]!;
        const second = sameTitle[secondIndex]!;
        const lessonOverlap = titleOverlap(titlesByCourse.get(first.id) ?? [], titlesByCourse.get(second.id) ?? []);
        if (lessonOverlap >= COPY_LESSON_OVERLAP) join(first.id, second.id);
      }
    }
  }

  const suggestions: TCourseMergeSuggestion[] = [];
  for (const courseIds of new Set(groupOf.values())) {
    if (courseIds.length < 2) continue;

    const ranked = [...courseIds].sort((first, second) => {
      const sizeDifference = (titlesByCourse.get(second)?.length ?? 0) - (titlesByCourse.get(first)?.length ?? 0);
      if (sizeDifference !== 0) return sizeDifference;

      return new Date(byId.get(second)!.updatedAt ?? 0).getTime() - new Date(byId.get(first)!.updatedAt ?? 0).getTime();
    });
    const recommendedPrimaryId = ranked[0]!;
    suggestions.push({
      title: suggestedMergedTitle(byId.get(recommendedPrimaryId)!.title),
      courseIds: ranked,
      recommendedPrimaryId
    });
  }

  return suggestions.sort((first, second) => second.courseIds.length - first.courseIds.length);
}
