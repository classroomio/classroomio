import {
  cloneExerciseForUndo,
  cloneLessonForUndo,
  deleteMergeChanges,
  getCourseMerge,
  listGroupMembersByGroupIds,
  listItemsWithMemberActivity,
  listMergeChanges,
  listMergeSections,
  listMergesPastUndoWindow,
  remapMergeColumn,
  restoreMergeChange,
  transitionCourseMerge,
  type TMergeTable
} from '@cio/db/queries/course';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { sql, type SQL } from 'drizzle-orm';

import { remapAnswerOptions } from './answers';
import { normalizeTitle } from './matching';
import { CourseMergeError, type TCourseMergeRecord, type TMergeCopyResult } from './run';

export type TCourseMergeRevertPreview = {
  mergeId: string;
  copyCourseIds: string[];
  movedMemberCount: number;
  /** Gained items with activity since the merge, cloned into the restored copy, per copy. */
  restoredItems: { copyCourseId: string; itemType: 'lesson' | 'exercise'; itemId: string }[];
  undoUntil: string | null;
};

const UNDOABLE_STATUSES = ['COMPLETED', 'FAILED'] as const;
export type TCourseMergeUndoableStatus = (typeof UNDOABLE_STATUSES)[number];

function inIds(table: TMergeTable, column: string, ids: string[]): SQL {
  return sql`${sql.identifier(table)}.${sql.identifier(column)} in (${sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `
  )})`;
}

async function loadUndoableMerge(mergeId: string, organizationId: string) {
  const merge = await getCourseMerge(mergeId);
  if (!merge || merge.organizationId !== organizationId) {
    throw new CourseMergeError('MERGE_NOT_FOUND', 'Merge not found');
  }
  if (!(UNDOABLE_STATUSES as readonly string[]).includes(merge.status)) {
    throw new CourseMergeError('MERGE_NOT_UNDOABLE', 'This merge can no longer be undone', { status: merge.status });
  }
  if (merge.undoUntil && new Date(merge.undoUntil).getTime() < Date.now()) {
    throw new CourseMergeError('MERGE_NOT_UNDOABLE', 'The undo window for this merge has closed');
  }

  return merge;
}

/** Members whose activity follows the copy back: those the merge moved, and anyone who joined a moved group since. */
async function membersOfCopy(copy: TMergeCopyResult, client: DbOrTxClient): Promise<string[]> {
  const groupMembers = await listGroupMembersByGroupIds(copy.movedGroupIds ?? [], client);

  return [...new Set([...copy.movedMemberIds, ...groupMembers.map((member) => member.id)])];
}

async function gainedItemsWithActivity(copy: TMergeCopyResult, memberIds: string[], client: DbOrTxClient) {
  const active = await listItemsWithMemberActivity(
    copy.gainedItems.map((item) => item.itemId),
    memberIds,
    client
  );

  return copy.gainedItems.filter((item) => active.has(item.itemId));
}

/** What undoing a merge brings back, without changing anything. */
export async function previewCourseMergeRevert(
  organizationId: string,
  mergeId: string
): Promise<TCourseMergeRevertPreview> {
  const merge = await loadUndoableMerge(mergeId, organizationId);
  const record = merge.plan as unknown as TCourseMergeRecord;
  const restoredItems: TCourseMergeRevertPreview['restoredItems'] = [];
  const memberIds = new Set<string>();
  for (const copy of record.copies ?? []) {
    const members = await membersOfCopy(copy, db);
    for (const member of members) memberIds.add(member);
    for (const item of await gainedItemsWithActivity(copy, members, db)) {
      restoredItems.push({ copyCourseId: copy.copyCourseId, itemType: item.itemType, itemId: item.itemId });
    }
  }

  return {
    mergeId,
    copyCourseIds: (record.copies ?? []).map((copy) => copy.copyCourseId),
    movedMemberCount: memberIds.size,
    restoredItems,
    undoUntil: merge.undoUntil
  };
}

/**
 * Moves activity created after the merge by a copy's members from primary items back to the copy's items, cloning
 * gained items that carry such activity into the restored copy first.
 */
async function returnPostMergeActivity(copy: TMergeCopyResult, primaryCourseId: string, tx: DbOrTxClient) {
  const moved = await membersOfCopy(copy, tx);
  if (moved.length === 0) return;

  const lessonMap = new Map<string, string>();
  const exerciseMap = new Map<string, string>();
  const questionMap = new Map(Object.entries(copy.questionMap));
  const optionMap = new Map(Object.entries(copy.optionMap ?? {}));
  const optionValueMap = new Map(Object.entries(copy.optionValueMap ?? {}));
  for (const [primaryItemId, copyItemId] of Object.entries(copy.itemMap)) {
    lessonMap.set(primaryItemId, copyItemId);
    exerciseMap.set(primaryItemId, copyItemId);
  }

  const copySections = await listMergeSections([copy.copyCourseId], tx);
  const sectionByTitle = new Map(copySections.map((section) => [normalizeTitle(section.title), section.id]));
  for (const item of await gainedItemsWithActivity(copy, moved, tx)) {
    const target = {
      courseId: copy.copyCourseId,
      sectionId: sectionByTitle.get(normalizeTitle(item.sectionTitle)) ?? null
    };
    if (item.itemType === 'lesson') {
      lessonMap.set(item.itemId, await cloneLessonForUndo(item.itemId, target, tx));
      continue;
    }

    const clone = await cloneExerciseForUndo(item.itemId, target, tx);
    exerciseMap.set(item.itemId, clone.exerciseId);
    for (const [primaryQuestionId, cloneQuestionId] of clone.questionMap)
      questionMap.set(primaryQuestionId, cloneQuestionId);
    for (const [primaryOptionId, cloneOptionId] of clone.optionMap) optionMap.set(primaryOptionId, cloneOptionId);
  }

  await remapAnswerOptions([...questionMap.keys()], moved, optionMap, optionValueMap, tx);

  const courseMap = new Map([[primaryCourseId, copy.copyCourseId]]);
  const submissionFilter = inIds('submission', 'submitted_by', moved);
  await remapMergeColumn(
    {
      table: 'question_answer',
      column: 'question_id',
      valueType: 'bigint',
      idMap: questionMap,
      extraWhere: sql`${sql.identifier('question_answer')}.submission_id in (select id from submission where ${submissionFilter})`
    },
    tx
  );
  await remapMergeColumn(
    { table: 'submission', column: 'exercise_id', valueType: 'uuid', idMap: exerciseMap, extraWhere: submissionFilter },
    tx
  );
  await remapMergeColumn(
    { table: 'submission', column: 'course_id', valueType: 'uuid', idMap: courseMap, extraWhere: submissionFilter },
    tx
  );
  for (const table of ['lesson_completion', 'lesson_video_progress', 'live_session_reminder_delivery'] as const) {
    await remapMergeColumn(
      {
        table,
        column: 'lesson_id',
        valueType: 'uuid',
        idMap: lessonMap,
        extraWhere: inIds(table, 'group_member_id', moved)
      },
      tx
    );
  }
  await remapMergeColumn(
    {
      table: 'live_session_reminder_delivery',
      column: 'course_id',
      valueType: 'uuid',
      idMap: courseMap,
      extraWhere: inIds('live_session_reminder_delivery', 'group_member_id', moved)
    },
    tx
  );
  await remapMergeColumn(
    {
      table: 'group_attendance',
      column: 'lesson_id',
      valueType: 'uuid',
      idMap: lessonMap,
      extraWhere: inIds('group_attendance', 'student_id', moved)
    },
    tx
  );
  await remapMergeColumn(
    {
      table: 'group_attendance',
      column: 'course_id',
      valueType: 'uuid',
      idMap: courseMap,
      extraWhere: inIds('group_attendance', 'student_id', moved)
    },
    tx
  );
  await remapMergeColumn(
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
  );
  await remapMergeColumn(
    {
      table: 'course_completion_record',
      column: 'course_id',
      valueType: 'uuid',
      idMap: courseMap,
      extraWhere: inIds('course_completion_record', 'group_member_id', moved)
    },
    tx
  );
}

/**
 * Validates an undo and marks the merge REVERTING, so its courses lock before the job runs.
 * Returns the status to restore if the undo cannot finish.
 */
export async function claimCourseMergeRevert(
  organizationId: string,
  mergeId: string
): Promise<TCourseMergeUndoableStatus> {
  const merge = await loadUndoableMerge(mergeId, organizationId);
  const previousStatus = merge.status as TCourseMergeUndoableStatus;
  const claimed = await transitionCourseMerge(mergeId, [previousStatus], { status: 'REVERTING' });
  if (!claimed) throw new CourseMergeError('MERGE_NOT_UNDOABLE', 'This merge is already being undone');

  return previousStatus;
}

/** Returns a claimed merge to the status it had before, recording why the undo did not run. */
export async function releaseCourseMergeRevert(
  mergeId: string,
  previousStatus: TCourseMergeUndoableStatus,
  lastError: string
): Promise<void> {
  await transitionCourseMerge(mergeId, ['REVERTING'], { status: previousStatus, lastError });
}

/**
 * Undoes a merge claimed with `claimCourseMergeRevert` in one transaction: replays the change log newest first,
 * then returns activity created since the merge to the restored copies. On failure the merge goes back to
 * `previousStatus`.
 */
export async function revertCourseMerge(
  organizationId: string,
  mergeId: string,
  profileId: string,
  previousStatus: TCourseMergeUndoableStatus
): Promise<void> {
  const merge = await getCourseMerge(mergeId);
  if (!merge || merge.organizationId !== organizationId) {
    throw new CourseMergeError('MERGE_NOT_FOUND', 'Merge not found');
  }
  if (merge.status !== 'REVERTING') {
    throw new CourseMergeError('MERGE_NOT_UNDOABLE', 'This merge was not claimed for undo', { status: merge.status });
  }

  const record = merge.plan as unknown as TCourseMergeRecord;
  try {
    await db.transaction(async (tx) => {
      const changes = await listMergeChanges(mergeId, tx);
      for (const change of changes) await restoreMergeChange(change, tx);

      for (const copy of [...(record.copies ?? [])].reverse()) {
        await returnPostMergeActivity(copy, merge.primaryCourseId, tx);
      }

      await transitionCourseMerge(
        mergeId,
        ['REVERTING'],
        { status: 'REVERTED', revertedAt: new Date().toISOString(), revertedByProfileId: profileId },
        tx
      );
    });
  } catch (error) {
    console.error('revertCourseMerge error:', error);
    await releaseCourseMergeRevert(mergeId, previousStatus, error instanceof Error ? error.message : 'Undo failed');
    throw error;
  }
}

/** Closes merges past their undo window: drops the change log and marks them FINALIZED. Returns how many. */
export async function finalizeExpiredCourseMerges(): Promise<number> {
  const expired = await listMergesPastUndoWindow();
  for (const { id } of expired) {
    await db.transaction(async (tx) => {
      const finalized = await transitionCourseMerge(id, ['COMPLETED', 'FAILED'], { status: 'FINALIZED' }, tx);
      if (finalized) await deleteMergeChanges(id, tx);
    });
  }

  return expired.length;
}
