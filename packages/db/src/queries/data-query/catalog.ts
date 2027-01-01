import type { DataQueryColumnType } from '@cio/utils/constants/data-query';
import { isJoinKey, isQueryableName, type DataQueryColumn, type DataQueryDataset } from '@cio/utils/query-language';

export type { DataQueryColumnClass, DataQueryColumnType } from '@cio/utils/constants/data-query';
export type { DataQueryAnchors, DataQueryColumn, DataQueryDataset } from '@cio/utils/query-language';

export const DATA_QUERY_SCHEMA = 'query_api';
export const DATA_QUERY_ROLE = 'cio_query';
export const DATA_QUERY_VIEW_OWNER_ROLE = 'cio_query_owner';
export const DATA_QUERY_ACCESS_VIEWS = ['access_courses', 'access_members', 'access_cohorts', 'access_paths'] as const;

/** Tables no view may read. Names ending in `*` are prefixes. */
export const DATA_QUERY_DENIED_TABLES = [
  'user',
  'session',
  'account',
  'verification',
  'jwks',
  'oauth_*',
  'organization_api_key',
  'organization_sso_config',
  'sso_provider',
  'organization_token_auth*',
  'organization_auth_policy',
  'invite_link',
  'course_invite',
  'organization_invite',
  'webhook_*',
  'organization_plan',
  'ai_*',
  'dead_letter_job',
  'job_step',
  'media_job',
  'instance',
  'test_tenant',
  'early_adopter_claim',
  'waitinglist',
  'analytics_login_events',
  'automation_change_log',
  '*_audit'
] as const;

/** The only `profile` columns a view may read. */
export const DATA_QUERY_PROFILE_COLUMNS = ['id', 'fullname', 'email', 'avatar_url'] as const;

const id = (name: string): DataQueryColumn => ({ name, type: 'uuid', class: 'id' });
const basic = (name: string, type: DataQueryColumnType): DataQueryColumn => ({ name, type, class: 'basic' });
const pii = (name: string): DataQueryColumn => ({ name, type: 'text', class: 'pii' });

const course = { course: 'course_id' };
const courseAndMember = { course: 'course_id', member: 'person_id' };

/** The datasets in the order the PRD lists them. Each view in `query_api` returns exactly these columns. */
export const DATA_QUERY_CATALOG: readonly DataQueryDataset[] = [
  {
    name: 'courses',
    view: 'courses',
    anchors: course,
    columns: [
      id('course_id'),
      basic('title', 'text'),
      basic('slug', 'text'),
      basic('status', 'text'),
      basic('is_published', 'boolean'),
      basic('is_private', 'boolean'),
      basic('cost', 'integer'),
      basic('currency', 'text'),
      basic('created_at', 'timestamp')
    ]
  },
  {
    name: 'sections',
    view: 'sections',
    anchors: course,
    columns: [
      id('section_id'),
      id('course_id'),
      basic('title', 'text'),
      basic('position', 'integer'),
      basic('created_at', 'timestamp')
    ]
  },
  {
    name: 'lessons',
    view: 'lessons',
    anchors: course,
    columns: [
      id('lesson_id'),
      id('course_id'),
      id('section_id'),
      basic('title', 'text'),
      basic('position', 'integer'),
      basic('lesson_at', 'timestamp'),
      basic('created_at', 'timestamp')
    ]
  },
  {
    name: 'exercises',
    view: 'exercises',
    anchors: course,
    columns: [
      id('exercise_id'),
      id('course_id'),
      id('section_id'),
      basic('title', 'text'),
      basic('due_by', 'timestamp'),
      basic('pass_threshold', 'integer'),
      basic('created_at', 'timestamp')
    ]
  },
  {
    name: 'people',
    view: 'people',
    anchors: { member: 'person_id' },
    columns: [
      id('person_id'),
      basic('role', 'text'),
      basic('status', 'text'),
      basic('joined_at', 'timestamp'),
      basic('last_active_at', 'timestamp'),
      pii('name'),
      pii('email'),
      pii('avatar_url')
    ]
  },
  {
    name: 'enrollments',
    view: 'enrollments',
    anchors: courseAndMember,
    columns: [
      id('course_id'),
      id('person_id'),
      basic('role', 'text'),
      basic('enrolled_at', 'timestamp'),
      basic('completed_at', 'timestamp'),
      basic('certificate_earned_at', 'timestamp'),
      basic('access_revoked_at', 'timestamp')
    ]
  },
  {
    name: 'lesson_completions',
    view: 'lesson_completions',
    anchors: courseAndMember,
    columns: [
      id('lesson_id'),
      id('course_id'),
      id('person_id'),
      basic('is_complete', 'boolean'),
      basic('updated_at', 'timestamp')
    ]
  },
  {
    name: 'video_progress',
    view: 'video_progress',
    anchors: courseAndMember,
    columns: [
      id('lesson_id'),
      id('course_id'),
      id('person_id'),
      basic('video_id', 'text'),
      basic('duration_seconds', 'integer'),
      basic('watched_seconds', 'integer'),
      basic('is_complete', 'boolean'),
      basic('completed_at', 'timestamp')
    ]
  },
  {
    name: 'submissions',
    view: 'submissions',
    anchors: courseAndMember,
    columns: [
      id('submission_id'),
      id('course_id'),
      id('exercise_id'),
      id('person_id'),
      basic('status', 'text'),
      basic('score', 'integer'),
      basic('submitted_at', 'timestamp'),
      basic('updated_at', 'timestamp')
    ]
  },
  {
    name: 'attendance',
    view: 'attendance',
    anchors: courseAndMember,
    columns: [
      id('course_id'),
      id('lesson_id'),
      id('person_id'),
      basic('is_present', 'boolean'),
      basic('created_at', 'timestamp')
    ]
  },
  {
    name: 'certificates',
    view: 'certificates',
    anchors: courseAndMember,
    columns: [
      id('certificate_id'),
      id('course_id'),
      id('person_id'),
      basic('status', 'text'),
      basic('issued_at', 'timestamp'),
      basic('expires_at', 'timestamp'),
      basic('revoked_at', 'timestamp')
    ]
  },
  {
    name: 'course_completions',
    view: 'course_completions',
    anchors: courseAndMember,
    columns: [
      id('course_id'),
      id('person_id'),
      basic('cycle_number', 'integer'),
      basic('status', 'text'),
      basic('due_date', 'timestamp'),
      basic('started_at', 'timestamp'),
      basic('completed_at', 'timestamp'),
      basic('valid_until', 'timestamp'),
      basic('score', 'integer'),
      basic('attempts', 'integer'),
      basic('time_spent_minutes', 'integer')
    ]
  },
  {
    name: 'cohorts',
    view: 'cohorts',
    anchors: { cohort: 'cohort_id' },
    columns: [id('cohort_id'), basic('name', 'text'), basic('status', 'text'), basic('created_at', 'timestamp')]
  },
  {
    name: 'cohort_courses',
    view: 'cohort_courses',
    anchors: { cohort: 'cohort_id', course: 'course_id' },
    columns: [id('cohort_id'), id('course_id'), basic('added_at', 'timestamp')]
  },
  {
    name: 'cohort_members',
    view: 'cohort_members',
    anchors: { cohort: 'cohort_id', member: 'person_id' },
    columns: [id('cohort_id'), id('person_id'), basic('role', 'text'), basic('joined_at', 'timestamp')]
  },
  {
    name: 'learning_paths',
    view: 'learning_paths',
    anchors: { path: 'path_id' },
    columns: [
      id('path_id'),
      basic('name', 'text'),
      basic('status', 'text'),
      basic('is_published', 'boolean'),
      basic('created_at', 'timestamp')
    ]
  },
  {
    name: 'path_members',
    view: 'path_members',
    anchors: { path: 'path_id', member: 'person_id' },
    columns: [
      id('path_id'),
      id('person_id'),
      basic('status', 'text'),
      basic('progress_percent', 'integer'),
      basic('completed_course_count', 'integer'),
      basic('enrolled_at', 'timestamp'),
      basic('completed_at', 'timestamp'),
      basic('removed_at', 'timestamp')
    ]
  }
];

/**
 * Throws unless every dataset has a unique name and view, unique columns, and at least one anchor that is an id
 * column; every dataset and column name can be written in CIOQL; and every join-key column is an id column.
 */
export function assertValidCatalog(catalog: readonly DataQueryDataset[]): void {
  const names = new Set<string>();
  const views = new Set<string>();

  for (const dataset of catalog) {
    if (!isQueryableName(dataset.name))
      throw new Error(`Data Query catalog: ${dataset.name} cannot be written in CIOQL`);
    if (names.has(dataset.name)) throw new Error(`Data Query catalog: duplicate dataset ${dataset.name}`);
    if (views.has(dataset.view)) throw new Error(`Data Query catalog: duplicate view ${dataset.view}`);
    names.add(dataset.name);
    views.add(dataset.view);

    const columns = new Map<string, DataQueryColumn>();
    for (const column of dataset.columns) {
      if (columns.has(column.name))
        throw new Error(`Data Query catalog: duplicate column ${dataset.name}.${column.name}`);
      if (!isQueryableName(column.name)) {
        throw new Error(`Data Query catalog: ${dataset.name}.${column.name} cannot be written in CIOQL`);
      }
      if (isJoinKey(column.name) && column.class !== 'id') {
        throw new Error(`Data Query catalog: join key ${dataset.name}.${column.name} is not an id column`);
      }
      columns.set(column.name, column);
    }

    const anchors = Object.values(dataset.anchors).filter((anchor): anchor is string => Boolean(anchor));
    if (anchors.length === 0) throw new Error(`Data Query catalog: ${dataset.name} has no anchor column`);

    for (const anchor of anchors) {
      if (columns.get(anchor)?.class !== 'id') {
        throw new Error(`Data Query catalog: anchor ${dataset.name}.${anchor} is not an id column`);
      }
    }
  }
}

assertValidCatalog(DATA_QUERY_CATALOG);

export function getDataQueryDataset(name: string): DataQueryDataset | undefined {
  return DATA_QUERY_CATALOG.find((dataset) => dataset.name === name);
}

export function isDataQueryDeniedTable(table: string): boolean {
  return DATA_QUERY_DENIED_TABLES.some((pattern) => {
    if (pattern.startsWith('*')) return table.endsWith(pattern.slice(1));
    if (pattern.endsWith('*')) return table.startsWith(pattern.slice(0, -1));

    return table === pattern;
  });
}
