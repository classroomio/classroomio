import type { DataQueryColumnType } from '@cio/utils/constants/data-query';
import { isJoinKey, isQueryableName, type DataQueryColumn, type DataQueryDataset } from '@cio/utils/query-language';

export type { DataQueryColumnClass, DataQueryColumnType } from '@cio/utils/constants/data-query';
export type { DataQueryAnchors, DataQueryColumn, DataQueryDataset } from '@cio/utils/query-language';

export const DATA_QUERY_SCHEMA = 'query_api';
export const DATA_QUERY_ROLE = 'cio_query';
export const DATA_QUERY_VIEW_OWNER_ROLE = 'cio_query_owner';
export const DATA_QUERY_ACCESS_VIEWS = ['access_courses', 'access_members'] as const;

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

export const DATA_QUERY_CATALOG: readonly DataQueryDataset[] = [
  {
    name: 'courses',
    view: 'courses',
    anchors: { course: 'course_id' },
    columns: [
      id('course_id'),
      basic('title', 'text'),
      basic('slug', 'text'),
      basic('status', 'text'),
      basic('is_published', 'boolean'),
      basic('is_private', 'boolean'),
      basic('cost', 'number'),
      basic('currency', 'text'),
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
    name: 'submissions',
    view: 'submissions',
    anchors: { course: 'course_id', member: 'person_id' },
    columns: [
      id('submission_id'),
      id('course_id'),
      id('exercise_id'),
      id('person_id'),
      basic('status', 'text'),
      basic('score', 'number'),
      basic('submitted_at', 'timestamp'),
      basic('updated_at', 'timestamp')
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
