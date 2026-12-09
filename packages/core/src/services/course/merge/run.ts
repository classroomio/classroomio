import {
  createCourseMerge,
  findBusyMergeForCourses,
  getCourseMerge,
  getMaxCourseContentOrder,
  insertCohortCourseLink,
  insertCohortRosterStudents,
  insertMergeChanges,
  insertMergeCohort,
  insertMergeOverrides,
  insertMergeSection,
  listCohortRosterProfileIds,
  listGroupMembersByGroupIds,
  listMergeCourseInvites,
  listMergeLinkOverrides,
  listMergeNewsfeedPosts,
  listMergeSections,
  listMergeTagAssignments,
  listOrgCohortIds,
  MERGE_CREATED_ROW,
  remapMergeColumn,
  transitionCourseMerge,
  updateCourseMerge,
  updateMergeRows,
  type TMergeChange,
  type TMergeTable
} from '@cio/db/queries/course';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { sql, type SQL } from 'drizzle-orm';
import { ROLE } from '@cio/utils/constants';
import {
  COURSE_MERGE_STEPS,
  COURSE_MERGE_UNDO_WINDOW_DAYS,
  COURSE_STATUS_MERGED,
  type TCourseMergeProgress,
  type TCourseMergeStep
} from '@cio/utils/constants/course-merge';
import type { TCourseMergeCopyOptions, TStartCourseMerge } from '@cio/utils/validation/course';

import { remapAnswerOptions } from './answers';
import { normalizeTitle } from './matching';
import { buildCourseMergePlan, type TCourseMergePlan, type TMergeConflict, type TMergePlanCourse } from './plan';

/** Carries a code so the API can map it to an `AppError` without string matching. */
export class CourseMergeError extends Error {
  constructor(
    readonly code: 'MERGE_BLOCKED' | 'COURSE_BUSY' | 'MERGE_NOT_FOUND' | 'MERGE_NOT_UNDOABLE',
    message: string,
    readonly meta: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = 'CourseMergeError';
  }
}

/** What one copy's merge did, kept on the merge row so undo can find post-merge activity. */
export type TMergeCopyResult = {
  copyCourseId: string;
  /** Group members whose enrollment now points at the primary course. */
  movedMemberIds: string[];
  /** Primary item id → copy item id, for items the copy had. */
  itemMap: Record<string, string>;
  /** Primary question id → copy question id. */
  questionMap: Record<string, string>;
  /** Primary option id → copy option id, and primary option value → copy option value. */
  optionMap: Record<string, string>;
  optionValueMap: Record<string, string>;
  /** Groups that now enroll into the primary course: the copy's cohort link groups. */
  movedGroupIds: string[];
  /** Primary items the copy never had. */
  gainedItems: { itemType: 'lesson' | 'exercise'; itemId: string; sectionTitle: string | null }[];
};

/** The `course_merge.plan` column: the admin's request and, as copies finish, what each did. */
export type TCourseMergeRecord = {
  request: TStartCourseMerge;
  copies: TMergeCopyResult[];
};

type TStepCounts = Partial<Record<TCourseMergeStep, number>>;

function inIds(table: TMergeTable, column: string, ids: string[]): SQL {
  return sql`${sql.identifier(table)}.${sql.identifier(column)} in (${sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `
  )})`;
}

const HAS_TIMEZONE = /(Z|[+-]\d\d(:?\d\d)?)$/;

function toTimestamptz(value: string | number | boolean | undefined): string | null {
  if (typeof value !== 'string') return null;

  return HAS_TIMEZONE.test(value) ? value : `${value.replace(' ', 'T')}Z`;
}

const OVERRIDE_COLUMNS = {
  lessonAt: 'lesson_at',
  callUrl: 'call_url',
  recordingUrl: 'recording_url',
  sessionDurationMinutes: 'session_duration_minutes',
  dueBy: 'due_by',
  isUnlocked: 'is_unlocked'
} as const;

function invert(map: Map<string, string>): Record<string, string> {
  return Object.fromEntries([...map.entries()].map(([from, to]) => [to, from]));
}

/**
 * Adds the copy's schedule to an override the cohort already had: only fields the override leaves to the base
 * schedule are filled, so the cohort's own choices win.
 */
async function fillExistingOverride(
  existing: Awaited<ReturnType<typeof listMergeLinkOverrides>>[number],
  values: Partial<Record<string, string | number | boolean>>,
  clearedFields: string[],
  tx: DbOrTxClient
): Promise<TMergeChange[]> {
  const updates: Record<string, string | number | boolean | string[]> = {};
  const existingCleared = existing.clearedFields as string[];
  for (const [field, column] of Object.entries(OVERRIDE_COLUMNS)) {
    const value = values[field];
    const cleared = existingCleared.includes(field);
    if (value === undefined || cleared || existing[field as keyof typeof OVERRIDE_COLUMNS] !== null) continue;

    updates[column] = field === 'lessonAt' || field === 'dueBy' ? (toTimestamptz(value) ?? String(value)) : value;
  }

  const addCleared = clearedFields.filter(
    (field) =>
      !existingCleared.includes(field) &&
      field in OVERRIDE_COLUMNS &&
      existing[field as keyof typeof OVERRIDE_COLUMNS] === null
  );
  if (addCleared.length > 0) updates.cleared_fields = [...existingCleared, ...addCleared];

  return updateMergeRows({ table: 'cohort_course_item_override', rowIds: [existing.id], values: updates }, tx);
}

function createdRows(table: TMergeTable, ids: string[]): TMergeChange[] {
  return ids.map((id) => ({
    tableName: table,
    rowId: id,
    columnName: MERGE_CREATED_ROW,
    oldValue: null,
    newValue: null
  }));
}

function blockingMessage(conflict: TMergeConflict): string {
  if (conflict.code === 'COHORT_LINKED_TWICE')
    return `${conflict.cohortName} is linked to more than one selected course`;
  if (conflict.code === 'STUDENT_ALREADY_ENROLLED') return 'Some students are already enrolled where they would move';

  return 'A selected course cannot be merged';
}

/**
 * Validates a merge request and queues it: creates the PENDING merge row the job picks up.
 * Throws `MERGE_BLOCKED` when the plan has conflicts and `COURSE_BUSY` when another merge holds a course.
 */
export async function createCourseMergeRequest(organizationId: string, profileId: string, request: TStartCourseMerge) {
  const courseIds = [request.selection.primaryCourseId, ...request.selection.copyCourseIds];
  const busy = await findBusyMergeForCourses(courseIds);
  if (busy)
    throw new CourseMergeError('COURSE_BUSY', 'One of these courses is already being merged', { mergeId: busy.id });

  const plan = await buildCourseMergePlan(organizationId, request.selection, request.actions);
  if (plan.conflicts.length > 0) {
    throw new CourseMergeError('MERGE_BLOCKED', blockingMessage(plan.conflicts[0]!), { conflicts: plan.conflicts });
  }

  const linkedCohortIds = new Set(plan.courses.flatMap((course) => course.cohorts.map((link) => link.cohortId)));
  const chosenCohortIds = request.copies.flatMap((options) =>
    options.cohort && 'cohortId' in options.cohort ? [options.cohort.cohortId] : []
  );
  const reused = chosenCohortIds.find(
    (cohortId, index) => linkedCohortIds.has(cohortId) || chosenCohortIds.indexOf(cohortId) !== index
  );
  if (reused) {
    throw new CourseMergeError(
      'MERGE_BLOCKED',
      'Each copy needs a different cohort that is not already on these courses',
      {
        cohortId: reused
      }
    );
  }

  const orgCohortIds = await listOrgCohortIds(organizationId, chosenCohortIds);
  const foreign = chosenCohortIds.find((cohortId) => !orgCohortIds.has(cohortId));
  if (foreign) throw new CourseMergeError('MERGE_BLOCKED', 'Cohort not found', { cohortId: foreign });

  const record: TCourseMergeRecord = { request, copies: [] };
  const progress: TCourseMergeProgress = {
    copiesTotal: request.selection.copyCourseIds.length,
    copiesDone: 0,
    currentStep: null,
    counts: {}
  };

  return createCourseMerge({
    organizationId,
    primaryCourseId: request.selection.primaryCourseId,
    copyCourseIds: request.selection.copyCourseIds,
    plan: record as unknown as Record<string, unknown>,
    progress,
    createdByProfileId: profileId
  });
}

async function resolveSectionForAddedItem(
  primaryCourseId: string,
  sectionTitle: string | null,
  state: { sectionsByTitle: Map<string, string | null>; nextOrder: number },
  changes: TMergeChange[],
  tx: DbOrTxClient
): Promise<string | null> {
  const key = normalizeTitle(sectionTitle);
  const existing = state.sectionsByTitle.get(key);
  if (existing !== undefined) return existing;
  if (!sectionTitle) return null;

  state.nextOrder += 1;
  const section = await insertMergeSection(
    { courseId: primaryCourseId, title: sectionTitle, order: state.nextOrder },
    tx
  );
  changes.push(...createdRows('course_section', [section.id]));
  state.sectionsByTitle.set(key, section.id);

  return section.id;
}

/** Moves one copy into the primary course in a single transaction and returns what it did. */
async function mergeCopy(
  mergeId: string,
  organizationId: string,
  createdByProfileId: string,
  plan: TCourseMergePlan,
  copyCourse: TMergePlanCourse,
  primaryCourse: TMergePlanCourse,
  options: TCourseMergeCopyOptions | undefined,
  counts: TStepCounts,
  tx: DbOrTxClient
): Promise<TMergeCopyResult> {
  const changes: TMergeChange[] = [];
  const copyId = copyCourse.id;
  const primaryId = primaryCourse.id;
  const primaryGroupId = primaryCourse.groupId;
  const copyGroupId = copyCourse.groupId;
  const bump = (step: TCourseMergeStep, amount: number) => {
    counts[step] = (counts[step] ?? 0) + amount;
  };

  const lessonMap = new Map<string, string>();
  const exerciseMap = new Map<string, string>();
  const itemMap: Record<string, string> = {};
  const gainedItems: TMergeCopyResult['gainedItems'] = [];
  for (const item of plan.items) {
    const cell = item.cells[copyId];
    if (!cell) continue;

    if (cell.copyItemId) {
      (item.itemType === 'lesson' ? lessonMap : exerciseMap).set(cell.copyItemId, item.itemId);
      itemMap[item.itemId] = cell.copyItemId;
    } else {
      gainedItems.push({ itemType: item.itemType, itemId: item.itemId, sectionTitle: item.sectionTitle });
    }
  }
  const questionMap = new Map<string, string>();
  for (const copyExerciseId of exerciseMap.keys()) {
    for (const [copyQuestionId, primaryQuestionId] of Object.entries(plan.questionMaps[copyExerciseId] ?? {})) {
      questionMap.set(copyQuestionId, primaryQuestionId);
    }
  }

  const added = plan.onlyInCopy.filter((item) => item.copyCourseId === copyId && item.addToPrimary);
  if (added.length > 0) {
    const primarySections = await listMergeSections([primaryId], tx);
    const lastContentOrder = await getMaxCourseContentOrder(primaryId, tx);
    const state = {
      sectionsByTitle: new Map<string, string | null>([
        ['', null],
        ...primarySections.map((section) => [normalizeTitle(section.title), section.id] as [string, string])
      ]),
      nextOrder: lastContentOrder
    };
    for (const item of added) {
      const sectionId = await resolveSectionForAddedItem(primaryId, item.sectionTitle, state, changes, tx);
      state.nextOrder += 1;
      changes.push(
        ...(await updateMergeRows(
          {
            table: item.itemType,
            rowIds: [item.itemId],
            values: { course_id: primaryId, section_id: sectionId, order: state.nextOrder }
          },
          tx
        ))
      );
    }
    bump('matching', added.length);
  }

  const targetLinks = copyCourse.cohorts.map((link) => ({
    linkId: link.linkId,
    cohortId: link.cohortId,
    groupId: link.groupId
  }));
  if (targetLinks.length > 0) {
    changes.push(
      ...(await updateMergeRows(
        { table: 'cohort_course', rowIds: targetLinks.map((link) => link.linkId), values: { course_id: primaryId } },
        tx
      ))
    );
  } else if (copyGroupId) {
    let cohortId: string;
    if (options?.cohort && 'cohortId' in options.cohort) {
      cohortId = options.cohort.cohortId;
    } else {
      const name =
        options?.cohort && 'newCohortName' in options.cohort ? options.cohort.newCohortName : copyCourse.title;
      const cohort = await insertMergeCohort({ organizationId, name, createdByProfileId }, tx);
      changes.push(...createdRows('cohort', [cohort.id]));
      cohortId = cohort.id;
    }
    const link = await insertCohortCourseLink({ cohortId, courseId: primaryId, groupId: copyGroupId }, tx);
    if (!link) throw new Error('Failed to link the copy to a cohort');

    changes.push(...createdRows('cohort_course', [link.id]));
    targetLinks.push({ linkId: link.id, cohortId, groupId: copyGroupId });
  }

  const linkGroupIds = targetLinks.map((link) => link.groupId).filter((id): id is string => Boolean(id));
  const copyMembers = copyGroupId ? await listGroupMembersByGroupIds([copyGroupId], tx) : [];
  const linkMembers = await listGroupMembersByGroupIds(linkGroupIds, tx);
  const movedMemberIds = new Set(linkMembers.map((member) => member.id));

  if (copyCourse.cohorts.length > 0 && copyGroupId) {
    const directTargetGroupId = copyCourse.cohorts.length === 1 ? copyCourse.cohorts[0]!.groupId : primaryGroupId;
    const directStudents = copyMembers.filter((member) => Number(member.roleId) === ROLE.STUDENT);
    if (directTargetGroupId && directStudents.length > 0) {
      changes.push(
        ...(await updateMergeRows(
          {
            table: 'groupmember',
            rowIds: directStudents.map((member) => member.id),
            values: { group_id: directTargetGroupId }
          },
          tx
        ))
      );
      for (const member of directStudents) movedMemberIds.add(member.id);
      bump('enrollments', directStudents.length);
    }
  }
  bump('enrollments', linkMembers.filter((member) => Number(member.roleId) === ROLE.STUDENT).length);

  const moved = [...movedMemberIds];
  const courseMap = new Map([[copyId, primaryId]]);
  const optionMap = new Map(Object.entries(plan.optionMaps[copyId] ?? {}));
  const optionValueMap = new Map(Object.entries(plan.optionValueMaps[copyId] ?? {}));
  const activityBefore = changes.length;
  if (moved.length > 0) {
    const submissionFilter = inIds('submission', 'submitted_by', moved);
    changes.push(...(await remapAnswerOptions([...questionMap.keys()], moved, optionMap, optionValueMap, tx)));
    changes.push(
      ...(await remapMergeColumn(
        {
          table: 'question_answer',
          column: 'question_id',
          valueType: 'bigint',
          idMap: questionMap,
          extraWhere: sql`${sql.identifier('question_answer')}.submission_id in (select id from submission where ${submissionFilter})`
        },
        tx
      )),
      ...(await remapMergeColumn(
        {
          table: 'submission',
          column: 'exercise_id',
          valueType: 'uuid',
          idMap: exerciseMap,
          extraWhere: submissionFilter
        },
        tx
      )),
      ...(await remapMergeColumn(
        { table: 'submission', column: 'course_id', valueType: 'uuid', idMap: courseMap, extraWhere: submissionFilter },
        tx
      ))
    );

    for (const table of ['lesson_completion', 'lesson_video_progress', 'live_session_reminder_delivery'] as const) {
      changes.push(
        ...(await remapMergeColumn(
          {
            table,
            column: 'lesson_id',
            valueType: 'uuid',
            idMap: lessonMap,
            extraWhere: inIds(table, 'group_member_id', moved)
          },
          tx
        ))
      );
    }
    changes.push(
      ...(await remapMergeColumn(
        {
          table: 'live_session_reminder_delivery',
          column: 'course_id',
          valueType: 'uuid',
          idMap: courseMap,
          extraWhere: inIds('live_session_reminder_delivery', 'group_member_id', moved)
        },
        tx
      )),
      ...(await remapMergeColumn(
        {
          table: 'group_attendance',
          column: 'lesson_id',
          valueType: 'uuid',
          idMap: lessonMap,
          extraWhere: inIds('group_attendance', 'student_id', moved)
        },
        tx
      )),
      ...(await remapMergeColumn(
        {
          table: 'group_attendance',
          column: 'course_id',
          valueType: 'uuid',
          idMap: courseMap,
          extraWhere: inIds('group_attendance', 'student_id', moved)
        },
        tx
      )),
      ...(await remapMergeColumn(
        {
          table: 'course_certificate_issue',
          column: 'course_id',
          valueType: 'uuid',
          idMap: courseMap,
          extraWhere: sql`${sql.identifier('course_certificate_issue')}.course_completion_record_id in (
            select id from course_completion_record where ${inIds('course_completion_record', 'group_member_id', moved)}
          )`
        },
        tx
      )),
      ...(await remapMergeColumn(
        {
          table: 'course_completion_record',
          column: 'course_id',
          valueType: 'uuid',
          idMap: courseMap,
          extraWhere: inIds('course_completion_record', 'group_member_id', moved)
        },
        tx
      ))
    );
  }
  changes.push(
    ...(await remapMergeColumn(
      { table: 'lesson_comment', column: 'lesson_id', valueType: 'uuid', idMap: lessonMap },
      tx
    ))
  );

  const singleTarget = targetLinks.length === 1 ? targetLinks[0]! : null;
  const posts = await listMergeNewsfeedPosts(copyId, tx);
  const audiencePosts = posts.filter((post) => !post.groupId);
  if (singleTarget?.groupId && audiencePosts.length > 0) {
    changes.push(
      ...(await updateMergeRows(
        {
          table: 'course_newsfeed',
          rowIds: audiencePosts.map((post) => post.id),
          values: { group_id: singleTarget.groupId }
        },
        tx
      ))
    );
  }
  const postsToMove = posts.filter((post) => post.groupId || singleTarget?.groupId);
  changes.push(
    ...(await updateMergeRows(
      { table: 'course_newsfeed', rowIds: postsToMove.map((post) => post.id), values: { course_id: primaryId } },
      tx
    ))
  );

  const invites = await listMergeCourseInvites(copyId, tx);
  const directInvites = invites.filter((invite) => !invite.cohortCourseId);
  if (singleTarget && directInvites.length > 0) {
    changes.push(
      ...(await updateMergeRows(
        {
          table: 'course_invite',
          rowIds: directInvites.map((invite) => invite.id),
          values: { cohort_course_id: singleTarget.linkId }
        },
        tx
      ))
    );
  }
  const inviteChanges = await updateMergeRows(
    { table: 'course_invite', rowIds: invites.map((invite) => invite.id), values: { course_id: primaryId } },
    tx
  );
  const tagAssignmentIds = await listMergeTagAssignments(copyId, primaryId, tx);
  const tagChanges = await updateMergeRows(
    { table: 'tag_assignment', rowIds: tagAssignmentIds, values: { course_id: primaryId } },
    tx
  );
  changes.push(...inviteChanges, ...tagChanges);
  bump('activity', changes.length - activityBefore);

  const copyLinkIds = copyCourse.cohorts.map((link) => link.linkId);
  if (copyLinkIds.length > 0) {
    const ownLinks = sql`${sql.identifier('cohort_course_item_override')}.cohort_course_id in (${sql.join(
      copyLinkIds.map((id) => sql`${id}::uuid`),
      sql`, `
    )})`;
    changes.push(
      ...(await remapMergeColumn(
        {
          table: 'cohort_course_item_override',
          column: 'lesson_id',
          valueType: 'uuid',
          idMap: lessonMap,
          extraWhere: ownLinks
        },
        tx
      )),
      ...(await remapMergeColumn(
        {
          table: 'cohort_course_item_override',
          column: 'exercise_id',
          valueType: 'uuid',
          idMap: exerciseMap,
          extraWhere: ownLinks
        },
        tx
      ))
    );
  }
  const existingOverrides = await listMergeLinkOverrides(
    targetLinks.map((link) => link.linkId),
    tx
  );

  const overrideRows: Parameters<typeof insertMergeOverrides>[0] = [];
  for (const item of plan.items) {
    const override = item.cells[copyId]?.override;
    if (!override) continue;

    const { values, clearedFields } = override;
    for (const link of targetLinks) {
      const existing = existingOverrides.find(
        (row) =>
          row.cohortCourseId === link.linkId &&
          (item.itemType === 'lesson' ? row.lessonId === item.itemId : row.exerciseId === item.itemId)
      );
      if (existing) {
        changes.push(...(await fillExistingOverride(existing, values, clearedFields, tx)));
        continue;
      }

      overrideRows.push({
        cohortCourseId: link.linkId,
        lessonId: item.itemType === 'lesson' ? item.itemId : null,
        exerciseId: item.itemType === 'exercise' ? item.itemId : null,
        lessonAt: toTimestamptz(values.lessonAt),
        callUrl: typeof values.callUrl === 'string' ? values.callUrl : null,
        recordingUrl: typeof values.recordingUrl === 'string' ? values.recordingUrl : null,
        sessionDurationMinutes:
          typeof values.sessionDurationMinutes === 'number' ? values.sessionDurationMinutes : null,
        dueBy: toTimestamptz(values.dueBy),
        isUnlocked: typeof values.isUnlocked === 'boolean' ? values.isUnlocked : null,
        clearedFields: clearedFields as (typeof overrideRows)[number]['clearedFields']
      });
    }
  }
  const overrideIds = await insertMergeOverrides(overrideRows, tx);
  changes.push(...createdRows('cohort_course_item_override', overrideIds));
  bump('schedules', overrideIds.length);

  if (options?.syncRoster !== false) {
    const rosters = await listCohortRosterProfileIds(
      targetLinks.map((link) => link.cohortId),
      tx
    );
    const groups = await listGroupMembersByGroupIds(linkGroupIds, tx);
    for (const link of targetLinks) {
      const roster = new Set(rosters.filter((row) => row.cohortId === link.cohortId).map((row) => row.profileId));
      const missing = [
        ...new Set(
          groups
            .filter((member) => member.groupId === link.groupId && Number(member.roleId) === ROLE.STUDENT)
            .map((member) => member.profileId)
            .filter((profileId): profileId is string => Boolean(profileId) && !roster.has(profileId))
        )
      ];
      const rosterIds = await insertCohortRosterStudents(link.cohortId, missing, tx);
      changes.push(...createdRows('cohort_member', rosterIds));
    }
  }

  changes.push(
    ...(await updateMergeRows(
      {
        table: 'course',
        rowIds: [copyId],
        values: { status: COURSE_STATUS_MERGED, merged_into_course_id: primaryId, is_published: false }
      },
      tx
    ))
  );
  bump('archive', 1);

  await insertMergeChanges(mergeId, changes, tx);

  return {
    copyCourseId: copyId,
    movedMemberIds: moved,
    itemMap,
    questionMap: invert(questionMap),
    optionMap: invert(optionMap),
    optionValueMap: invert(optionValueMap),
    movedGroupIds: linkGroupIds,
    gainedItems
  };
}

/**
 * Runs a queued merge: recomputes the plan, clears due dates duplication stamped on the primary, then folds each
 * copy into the primary in its own transaction, logging every change for undo. Safe to call once per merge; a merge
 * that is no longer PENDING is skipped.
 */
export async function runCourseMerge(mergeId: string): Promise<void> {
  const merge = await getCourseMerge(mergeId);
  if (!merge) throw new CourseMergeError('MERGE_NOT_FOUND', 'Merge not found');

  const started = await transitionCourseMerge(mergeId, ['PENDING'], {
    status: 'RUNNING',
    progress: {
      ...(merge.progress ?? { copiesTotal: merge.copyCourseIds.length, copiesDone: 0, counts: {} }),
      currentStep: 'matching'
    }
  });
  if (!started) return;

  const record = merge.plan as unknown as TCourseMergeRecord;
  const counts: TStepCounts = {};
  const progress = (currentStep: TCourseMergeStep | null, copiesDone: number): TCourseMergeProgress => ({
    copiesTotal: merge.copyCourseIds.length,
    copiesDone,
    currentStep,
    counts: { ...counts }
  });

  try {
    const plan = await buildCourseMergePlan(merge.organizationId, record.request.selection, record.request.actions);
    if (plan.conflicts.length > 0) throw new CourseMergeError('MERGE_BLOCKED', blockingMessage(plan.conflicts[0]!));

    const primaryCourse = plan.courses.find((course) => course.id === plan.primaryCourseId);
    if (!primaryCourse) throw new CourseMergeError('MERGE_BLOCKED', 'The primary course is missing');

    const stamped = plan.items.filter((item) => item.clearsStampedDueBy).map((item) => item.itemId);
    if (stamped.length > 0) {
      await db.transaction(async (tx) => {
        const changes = await updateMergeRows({ table: 'exercise', rowIds: stamped, values: { due_by: null } }, tx);
        await insertMergeChanges(mergeId, changes, tx);
      });
    }

    const results: TMergeCopyResult[] = [];
    for (const [index, copyId] of record.request.selection.copyCourseIds.entries()) {
      const copyCourse = plan.courses.find((course) => course.id === copyId);
      if (!copyCourse) continue;

      await updateCourseMerge(mergeId, { progress: progress(COURSE_MERGE_STEPS[1], index) });
      await db.transaction(async (tx) => {
        const result = await mergeCopy(
          mergeId,
          merge.organizationId,
          merge.createdByProfileId,
          plan,
          copyCourse,
          primaryCourse,
          record.request.copies.find((options) => options.courseId === copyId),
          counts,
          tx
        );
        results.push(result);
        const nextRecord: TCourseMergeRecord = { request: record.request, copies: [...results] };
        await updateCourseMerge(
          mergeId,
          {
            plan: nextRecord as unknown as Record<string, unknown>,
            progress: progress(COURSE_MERGE_STEPS[4], index + 1)
          },
          tx
        );
      });
    }

    const title = record.request.title?.trim();
    if (title && title !== primaryCourse.title) {
      await db.transaction(async (tx) => {
        const changes = await updateMergeRows({ table: 'course', rowIds: [primaryCourse.id], values: { title } }, tx);
        await insertMergeChanges(mergeId, changes, tx);
      });
    }

    const completedAt = new Date();
    const undoUntil = new Date(completedAt.getTime() + COURSE_MERGE_UNDO_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    await transitionCourseMerge(mergeId, ['RUNNING'], {
      status: 'COMPLETED',
      completedAt: completedAt.toISOString(),
      undoUntil: undoUntil.toISOString(),
      progress: progress(null, results.length)
    });
  } catch (error) {
    console.error('runCourseMerge error:', error);
    const completedAt = new Date();
    const undoUntil = new Date(completedAt.getTime() + COURSE_MERGE_UNDO_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    await transitionCourseMerge(mergeId, ['RUNNING'], {
      status: 'FAILED',
      lastError: error instanceof Error ? error.message : 'Merge failed',
      undoUntil: undoUntil.toISOString()
    });
    throw error;
  }
}
