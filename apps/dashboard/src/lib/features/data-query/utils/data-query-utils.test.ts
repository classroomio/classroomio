import { describe, expect, it } from 'vitest';

import {
  applyCompletion,
  applySuggestion,
  filterDatasets,
  formatCell,
  formatDuration,
  getCompletionContext,
  getCompletions,
  getQueryAliases,
  highlightQuery,
  insertAtSelection,
  offsetAt,
  toDataQueryError
} from './data-query-utils';
import type { DataQueryDataset } from './types';

const column = (name: string, type = 'text', columnClass: 'id' | 'basic' | 'pii' = 'basic') => ({
  name,
  type,
  class: columnClass,
  readable: true,
  deprecated: false
});

const DATASETS = [
  {
    name: 'courses',
    columns: [column('course_id', 'uuid', 'id'), column('title'), column('created_at', 'timestamp')],
    joinKeys: ['course_id'],
    deprecated: false
  },
  {
    name: 'enrollments',
    columns: [
      column('course_id', 'uuid', 'id'),
      column('completed_at', 'timestamp'),
      column('enrolled_at', 'timestamp')
    ],
    joinKeys: ['course_id'],
    deprecated: false
  },
  {
    name: 'people',
    columns: [column('person_id', 'uuid', 'id'), column('email', 'text', 'pii')],
    joinKeys: ['person_id'],
    deprecated: false
  }
] as DataQueryDataset[];

describe('highlightQuery', () => {
  it('colours keywords, functions, strings and numbers and keeps every character', () => {
    const text = "SELECT count(*) FROM courses WHERE title = 'it''s' LIMIT 5";
    const segments = highlightQuery(text);

    expect(segments.map((segment) => segment.text).join('')).toBe(text);
    expect(segments).toContainEqual({ kind: 'keyword', text: 'SELECT' });
    expect(segments).toContainEqual({ kind: 'function', text: 'count' });
    expect(segments).toContainEqual({ kind: 'string', text: "'it''s'" });
    expect(segments).toContainEqual({ kind: 'number', text: '5' });
  });

  it('does not throw on a half-typed query and leaves a function name without brackets plain', () => {
    const segments = highlightQuery("SELECT count FROM x WHERE a = 'open");

    expect(segments.some((segment) => segment.kind === 'function')).toBe(false);
    expect(segments[segments.length - 1]).toEqual({ kind: 'string', text: "'open" });
  });
});

describe('completions', () => {
  it('finds the word at the caret and the alias before a dot', () => {
    expect(getCompletionContext('SELECT e.com', 12)).toEqual({ from: 9, to: 12, prefix: 'com', qualifier: 'e' });
    expect(getCompletionContext("WHERE a = 'cou", 14)).toBeNull();
  });

  it('maps aliases to datasets without taking a keyword as an alias', () => {
    const aliases = getQueryAliases('SELECT * FROM enrollments e JOIN courses AS c ON 1 = 1 JOIN people WHERE');

    expect(aliases.get('e')).toBe('enrollments');
    expect(aliases.get('c')).toBe('courses');
    expect(aliases.get('people')).toBe('people');
    expect(aliases.has('where')).toBe(false);
  });

  it('offers the columns of an aliased dataset after a dot', () => {
    const text = 'SELECT e.co FROM enrollments e';
    const completions = getCompletions(DATASETS, text, 11);

    expect(completions?.items.map((item) => item.label)).toEqual(['course_id', 'completed_at']);
  });

  it('offers only datasets after FROM and JOIN', () => {
    const completions = getCompletions(DATASETS, 'SELECT * FROM c', 15);

    expect(completions?.items).toEqual([{ label: 'courses', kind: 'dataset' }]);
  });

  it('offers columns of datasets in the query, then functions and keywords, and marks PII', () => {
    const text = 'SELECT e FROM people';
    const completions = getCompletions(DATASETS, text, 8);

    expect(completions?.items[0]).toEqual({ label: 'email', kind: 'column', detail: 'text', pii: true });
    expect(completions?.items.map((item) => item.label)).toContain('extract');
    expect(completions?.items.map((item) => item.label)).toContain('ELSE');
  });

  it('offers nothing for an empty word or an exact match', () => {
    expect(getCompletions(DATASETS, 'SELECT ', 7)).toBeNull();
    expect(getCompletions(DATASETS, 'SELECT * FROM courses', 21)).toBeNull();
  });

  it('replaces the whole word and opens a bracket after a function', () => {
    const text = 'SELECT cou FROM courses';
    const context = getCompletionContext(text, 9)!;

    expect(applyCompletion(text, context, { label: 'count', kind: 'function' })).toEqual({
      text: 'SELECT count( FROM courses',
      caret: 13
    });
  });

  it('inserts at the selection', () => {
    expect(insertAtSelection('SELECT  FROM courses', 7, 7, 'title')).toEqual({
      text: 'SELECT title FROM courses',
      caret: 12
    });
  });
});

describe('errors', () => {
  const query = 'SELECT e.completion_date\nFROM enrollments e\nWHERE titel = 1';

  it('turns a line and column into an offset', () => {
    expect(offsetAt(query, 1, 8)).toBe(7);
    expect(offsetAt(query, 3, 7)).toBe(query.indexOf('titel'));
    expect(offsetAt(query, 9, 1)).toBe(query.length);
  });

  it('replaces the column after the alias for an unknown qualified column', () => {
    const next = applySuggestion(
      query,
      { code: 'QUERY_UNKNOWN_COLUMN', message: '', line: 1, column: 8 },
      'completed_at'
    );

    expect(next?.split('\n')[0]).toBe('SELECT e.completed_at');
  });

  it('replaces the name itself for an unqualified name', () => {
    const next = applySuggestion(query, { code: 'QUERY_UNKNOWN_COLUMN', message: '', line: 3, column: 7 }, 'title');

    expect(next?.split('\n')[2]).toBe('WHERE title = 1');
  });

  it('gives up without a position', () => {
    expect(applySuggestion(query, { code: 'QUERY_UNKNOWN_COLUMN', message: '' }, 'title')).toBeNull();
  });

  it('reads a typed error body and ignores other errors', () => {
    expect(
      toDataQueryError(
        { success: false, error: 'Busy', code: 'QUERY_BUSY', retryAfterSeconds: 2, suggestions: ['a', 3] },
        'fallback'
      )
    ).toEqual({
      code: 'QUERY_BUSY',
      message: 'Busy',
      line: undefined,
      column: undefined,
      expected: undefined,
      suggestions: ['a'],
      retryAfterSeconds: 2
    });
    expect(toDataQueryError({ success: false, error: 'No', code: 'UPGRADE_REQUIRED' }, 'fallback')).toBeNull();
    expect(toDataQueryError('text', 'fallback')).toBeNull();
  });
});

describe('formatting', () => {
  it('formats cells and durations', () => {
    expect(formatCell(null)).toBe('');
    expect(formatCell({ days: 3 })).toBe('{"days":3}');
    expect(formatCell(12.5)).toBe('12.5');
    expect(formatDuration(184)).toBe('184 ms');
    expect(formatDuration(1240)).toBe('1.2 s');
  });

  it('filters datasets by dataset or column name', () => {
    expect(filterDatasets(DATASETS, 'EMAIL').map((dataset) => dataset.name)).toEqual(['people']);
    expect(filterDatasets(DATASETS, ' ')).toHaveLength(3);
  });
});
