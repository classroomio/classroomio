import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';

import { anchoredDataset } from '@cio/db/queries/data-query/anchor';
import {
  assertValidCatalog,
  DATA_QUERY_CATALOG,
  getDataQueryDataset,
  isDataQueryDeniedTable,
  type DataQueryDataset
} from '@cio/db/queries/data-query/catalog';
import { parseQuery, validateQuery } from '@cio/utils/query-language';

const dialect = new PgDialect();

const valid: DataQueryDataset = {
  name: 'things',
  view: 'things',
  anchors: { course: 'course_id' },
  columns: [
    { name: 'course_id', type: 'uuid', class: 'id' },
    { name: 'title', type: 'text', class: 'basic' }
  ]
};

describe('data query catalog', () => {
  it('loads the v1 catalog', () => {
    expect(() => assertValidCatalog(DATA_QUERY_CATALOG)).not.toThrow();
    expect(DATA_QUERY_CATALOG.map((dataset) => dataset.name)).toEqual(['courses', 'people', 'submissions']);
  });

  it('lets CIOQL select every column of every dataset', () => {
    for (const dataset of DATA_QUERY_CATALOG) {
      const { output } = validateQuery(parseQuery(`SELECT * FROM ${dataset.name}`), {
        catalog: DATA_QUERY_CATALOG,
        scopes: ['data:read', 'data:read:pii'],
        maxRows: 1000
      });

      expect(output.map((column) => [column.name, column.type])).toEqual(
        dataset.columns.map((column) => [column.name, column.type])
      );
    }
  });

  it.each([
    ['a dataset without an anchor', [{ ...valid, anchors: {} }], /has no anchor column/],
    ['an anchor that is not a column', [{ ...valid, anchors: { member: 'person_id' } }], /is not an id column/],
    [
      'an anchor that is not an id column',
      [{ ...valid, anchors: { course: 'title' } }],
      /anchor things\.title is not an id column/
    ],
    ['a duplicate dataset', [valid, { ...valid, view: 'other' }], /duplicate dataset things/],
    ['a duplicate view', [valid, { ...valid, name: 'other' }], /duplicate view things/],
    [
      'a duplicate column',
      [{ ...valid, columns: [...valid.columns, valid.columns[1]] }],
      /duplicate column things\.title/
    ],
    ['a dataset name CIOQL cannot write', [{ ...valid, name: 'Things' }], /Things cannot be written in CIOQL/],
    [
      'a column named after a reserved word',
      [{ ...valid, columns: [...valid.columns, { name: 'end', type: 'text', class: 'basic' }] }],
      /things\.end cannot be written in CIOQL/
    ],
    [
      'a join key that is not an id column',
      [{ ...valid, columns: [...valid.columns, { name: 'person_id', type: 'text', class: 'basic' }] }],
      /join key things\.person_id is not an id column/
    ]
  ])('refuses %s', (_label, catalog, message) => {
    expect(() => assertValidCatalog(catalog as DataQueryDataset[])).toThrow(message);
  });

  it.each([
    ['user', true],
    ['oauth_access_token', true],
    ['organization_token_auth_identity', true],
    ['organization_member_audit', true],
    ['ai_agent_run', true],
    ['webhook_delivery', true],
    ['analytics_login_events', true],
    ['course', false],
    ['organizationmember', false],
    ['submission', false]
  ])('treats %s as denied: %s', (table, denied) => {
    expect(isDataQueryDeniedTable(table)).toBe(denied);
  });

  it('joins a dataset again to each access set on its anchor columns', () => {
    const query = dialect.sqlToQuery(anchoredDataset(getDataQueryDataset('submissions')!));

    expect(query).toEqual({
      sql:
        '(SELECT v.* FROM "query_api"."submissions" v' +
        ' JOIN "query_api"."access_courses" anchor_course ON anchor_course.id = v."course_id"' +
        ' JOIN "query_api"."access_members" anchor_member ON anchor_member.profile_id = v."person_id")',
      params: []
    });
  });

  it('joins only the access sets a dataset is anchored on', () => {
    const query = dialect.sqlToQuery(anchoredDataset(getDataQueryDataset('people')!));

    expect(query.sql).toBe(
      '(SELECT v.* FROM "query_api"."people" v' +
        ' JOIN "query_api"."access_members" anchor_member ON anchor_member.profile_id = v."person_id")'
    );
  });
});
