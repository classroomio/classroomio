import type { DataQueryColumnClass, DataQueryColumnType, DataQueryScope } from '../constants/data-query';
import { isReservedWord } from './tokenizer';

export type DataQueryColumn = {
  name: string;
  type: DataQueryColumnType;
  class: DataQueryColumnClass;
};

/**
 * Columns that tie each row to an access set: `course` to `access_courses.id`, `member` to
 * `access_members.profile_id`, `cohort` to `access_cohorts.id` and `path` to `access_paths.id`.
 */
export type DataQueryAnchors = {
  course?: string;
  member?: string;
  cohort?: string;
  path?: string;
};

export type DataQueryDataset = {
  name: string;
  view: string;
  anchors: DataQueryAnchors;
  columns: readonly DataQueryColumn[];
};

/** Columns two datasets can be joined on, when both have them. */
export const DATA_QUERY_JOIN_KEYS = [
  'course_id',
  'person_id',
  'section_id',
  'lesson_id',
  'exercise_id',
  'cohort_id',
  'path_id'
] as const;

/** The scope each column class needs. */
export const DATA_QUERY_CLASS_SCOPES: Record<DataQueryColumnClass, DataQueryScope> = {
  id: 'data:read',
  basic: 'data:read',
  pii: 'data:read:pii',
  content: 'data:read:pii'
};

const NAME = /^[a-z_][a-z0-9_]*$/;

/** Whether the language can name it: lower-case letters, digits and underscores, and no word the tokenizer refuses. */
export function isQueryableName(name: string): boolean {
  return NAME.test(name) && !isReservedWord(name);
}

export function isJoinKey(name: string): boolean {
  return (DATA_QUERY_JOIN_KEYS as readonly string[]).includes(name);
}

/** The join keys both datasets have. */
export function joinKeysBetween(left: DataQueryDataset, right: DataQueryDataset): string[] {
  const rightColumns = new Set(right.columns.map((column) => column.name));
  return left.columns.map((column) => column.name).filter((name) => isJoinKey(name) && rightColumns.has(name));
}

export function canReadColumn(column: DataQueryColumn, scopes: readonly DataQueryScope[]): boolean {
  return scopes.includes(DATA_QUERY_CLASS_SCOPES[column.class]);
}
