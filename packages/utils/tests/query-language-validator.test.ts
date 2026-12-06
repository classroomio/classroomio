import { describe, expect, it } from 'vitest';

import { DATA_QUERY_LIMITS, type DataQueryScope } from '../src/constants/data-query';
import type { DataQueryDataset } from '../src/query-language/catalog';
import { QueryLanguageError } from '../src/query-language/errors';
import { parseQuery } from '../src/query-language/parser';
import { validateQuery, type ValidateQueryOptions } from '../src/query-language/validator';

const id = (name: string) => ({ name, type: 'uuid' as const, class: 'id' as const });
const basic = (name: string, type: 'text' | 'number' | 'boolean' | 'timestamp') => ({
  name,
  type,
  class: 'basic' as const
});
const pii = (name: string) => ({ name, type: 'text' as const, class: 'pii' as const });

/** The v1 datasets' shape, plus two more to exercise joins. */
export const CATALOG: DataQueryDataset[] = [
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
  },
  {
    name: 'enrollments',
    view: 'enrollments',
    anchors: { course: 'course_id', member: 'person_id' },
    columns: [
      id('course_id'),
      id('person_id'),
      basic('role', 'text'),
      basic('enrolled_at', 'timestamp'),
      basic('completed_at', 'timestamp')
    ]
  },
  {
    name: 'lessons',
    view: 'lessons',
    anchors: { course: 'course_id' },
    columns: [id('lesson_id'), id('course_id'), id('section_id'), basic('title', 'text'), basic('position', 'number')]
  }
];

const READ: DataQueryScope[] = ['data:read'];
const PII: DataQueryScope[] = ['data:read', 'data:read:pii'];

function validate(text: string, options: Partial<ValidateQueryOptions> = {}) {
  return validateQuery(parseQuery(text), {
    catalog: CATALOG,
    scopes: PII,
    maxRows: DATA_QUERY_LIMITS.maxRows,
    ...options
  });
}

function errorOf(text: string, options: Partial<ValidateQueryOptions> = {}): QueryLanguageError {
  try {
    validate(text, options);
  } catch (error) {
    if (error instanceof QueryLanguageError) return error;
    throw error;
  }
  throw new Error(`Expected ${JSON.stringify(text)} to be rejected`);
}

const outputOf = (text: string, options: Partial<ValidateQueryOptions> = {}) =>
  validate(text, options).output.map((column) => [column.name, column.type]);

describe('CIOQL validator: accepted queries', () => {
  it('resolves every column, names and types the output, and applies the default limit', () => {
    const result = validate('SELECT title, cost AS price, created_at FROM courses');

    expect(result.output.map((column) => [column.name, column.type])).toEqual([
      ['title', 'text'],
      ['price', 'number'],
      ['created_at', 'timestamp']
    ]);
    expect(result.sources.map((source) => [source.alias, source.dataset.name])).toEqual([['courses', 'courses']]);
    expect([...result.columns.values()].map(({ source, column }) => `${source}.${column.name}`)).toEqual([
      'courses.title',
      'courses.cost',
      'courses.created_at'
    ]);
    expect([result.aggregated, result.limit, result.offset]).toEqual([false, 100, 0]);
  });

  it('expands * to the columns the scopes can read', () => {
    expect(outputOf('SELECT * FROM people', { scopes: READ }).map(([name]) => name)).toEqual([
      'person_id',
      'role',
      'status',
      'joined_at',
      'last_active_at'
    ]);
    expect(outputOf('SELECT * FROM people', { scopes: PII }).map(([name]) => name)).toContain('email');
  });

  it('prefixes the names * expands to when two joined datasets share them', () => {
    expect(
      outputOf('SELECT * FROM submissions s JOIN people p ON p.person_id = s.person_id', { scopes: READ }).map(
        ([name]) => name
      )
    ).toEqual([
      'submission_id',
      'course_id',
      'exercise_id',
      's.person_id',
      's.status',
      'score',
      'submitted_at',
      'updated_at',
      'p.person_id',
      'role',
      'p.status',
      'joined_at',
      'last_active_at'
    ]);
  });

  it('accepts joins on join keys, records their type and keys, and lets later joins use any earlier dataset', () => {
    const result = validate(
      'SELECT c.title, p.email FROM submissions s INNER JOIN courses c ON c.course_id = s.course_id LEFT JOIN people p ON s.person_id = p.person_id'
    );

    expect(result.sources.map((source) => [source.alias, source.join])).toEqual([
      ['s', undefined],
      ['c', { type: 'inner', keys: ['course_id'] }],
      ['p', { type: 'left', keys: ['person_id'] }]
    ]);
    expect(
      validate(
        'SELECT e.role FROM enrollments e JOIN submissions s ON s.course_id = e.course_id AND s.person_id = e.person_id'
      ).sources[1]?.join
    ).toEqual({ type: 'inner', keys: ['course_id', 'person_id'] });
    expect(
      validate('SELECT a.role FROM people a JOIN people b ON a.person_id = b.person_id').sources[1]?.join?.keys
    ).toEqual(['person_id']);
    expect(
      validate(
        'SELECT l.title FROM courses c JOIN enrollments e ON e.course_id = c.course_id JOIN lessons l ON l.course_id = c.course_id'
      ).sources.map((source) => source.alias)
    ).toEqual(['c', 'e', 'l']);
  });

  it('accepts aggregates with GROUP BY, HAVING and ORDER BY on columns and select aliases', () => {
    const result = validate(
      "SELECT c.title, count(*) AS learners, avg(CASE WHEN e.completed_at IS NOT NULL THEN 1 ELSE 0 END) AS rate FROM enrollments e JOIN courses c ON c.course_id = e.course_id WHERE e.role = 'STUDENT' AND e.enrolled_at >= now() - INTERVAL '90 days' GROUP BY c.title HAVING count(*) > 5 ORDER BY learners DESC, c.title LIMIT 50"
    );

    expect(result.aggregated).toBe(true);
    expect(result.output.map((column) => [column.name, column.type])).toEqual([
      ['title', 'text'],
      ['learners', 'number'],
      ['rate', 'number']
    ]);
    expect([...result.aliases.values()]).toEqual([1]);
    expect(result.limit).toBe(50);
  });

  it('accepts a GROUP BY on a select alias', () => {
    const result = validate(
      "SELECT date_trunc('month', created_at) AS month, count(*) AS n FROM courses GROUP BY month ORDER BY month"
    );
    expect([...result.aliases.values()]).toEqual([0, 0]);
  });

  it('accepts an aggregate over the whole dataset without GROUP BY', () => {
    expect(outputOf('SELECT count(*), max(cost) AS top FROM courses')).toEqual([
      ['count', 'number'],
      ['top', 'number']
    ]);
  });

  it('types functions, arithmetic and CASE', () => {
    expect(
      outputOf(
        'SELECT count(DISTINCT course_id) AS a, sum(score) AS b, min(submitted_at) AS c, max(status) AS d, round(avg(score), 2) AS e, coalesce(max(score), 0) AS f FROM submissions'
      )
    ).toEqual([
      ['a', 'number'],
      ['b', 'number'],
      ['c', 'timestamp'],
      ['d', 'text'],
      ['e', 'number'],
      ['f', 'number']
    ]);
    expect(
      outputOf(
        "SELECT now() - created_at AS age, created_at + INTERVAL '1 week' AS later, extract(year FROM created_at) AS y, lower(title) AS t, upper(title) AS u, -cost AS neg, cost * 2 / 3 AS calc, CASE WHEN cost > 0 THEN 'paid' ELSE NULL END AS kind, round(cost) AS r FROM courses"
      )
    ).toEqual([
      ['age', 'interval'],
      ['later', 'timestamp'],
      ['y', 'number'],
      ['t', 'text'],
      ['u', 'text'],
      ['neg', 'number'],
      ['calc', 'number'],
      ['kind', 'text'],
      ['r', 'number']
    ]);
  });

  it('accepts string literals as ids and dates when they are written as ones', () => {
    expect(() =>
      validate(
        "SELECT title FROM courses WHERE course_id IN ('7c1e0a52-9d2b-4c55-8a5e-1f2a3b4c5d6e', '00000000-0000-0000-0000-000000000000') AND created_at BETWEEN '2024-01-01' AND '2024-12-31 23:59:59.999+01:00' AND created_at > '2024-02-29T10:00:00Z'"
      )
    ).not.toThrow();
  });

  it.each(["'Intro%'", "'%sql%'", "'a_b\\%'"])('accepts the LIKE pattern %s', (pattern) => {
    expect(() => validate(`SELECT title FROM courses WHERE lower(title) LIKE ${pattern}`)).not.toThrow();
    expect(() => validate(`SELECT title FROM courses WHERE title NOT ILIKE ${pattern}`)).not.toThrow();
  });

  it('takes the lower of the query and request limits, up to the maximum', () => {
    expect(validate('SELECT title FROM courses LIMIT 50', { requestedLimit: 10 }).limit).toBe(10);
    expect(validate('SELECT title FROM courses LIMIT 5', { requestedLimit: 10 }).limit).toBe(5);
    expect(validate('SELECT title FROM courses', { requestedLimit: 500 }).limit).toBe(500);
    expect(validate('SELECT title FROM courses LIMIT 1000 OFFSET 20')).toMatchObject({ limit: 1000, offset: 20 });
    expect(validate('SELECT title FROM courses LIMIT 50000', { maxRows: 50_000 }).limit).toBe(50_000);
    expect(validate('SELECT title FROM courses', { maxRows: 50_000, defaultRows: 50_000 }).limit).toBe(50_000);
  });

  it('accepts exactly the selected-column limit', () => {
    const columns = Array.from({ length: DATA_QUERY_LIMITS.maxSelectedColumns }, (_, index) => `cost AS c${index}`);
    expect(validate(`SELECT ${columns.join(', ')} FROM courses`).output).toHaveLength(50);
  });
});

describe('CIOQL validator: rejections', () => {
  it.each([
    [
      'SELECT title FROM cours',
      'QUERY_UNKNOWN_DATASET',
      'Line 1, column 19: Unknown dataset cours. Did you mean courses?'
    ],
    ['SELECT title FROM users', 'QUERY_UNKNOWN_DATASET', 'Line 1, column 19: Unknown dataset users.'],
    ['SELECT title FROM profile', 'QUERY_UNKNOWN_DATASET', 'Line 1, column 19: Unknown dataset profile.'],
    [
      'SELECT title FROM organization_api_key',
      'QUERY_UNKNOWN_DATASET',
      'Line 1, column 19: Unknown dataset organization_api_key.'
    ],
    [
      'SELECT titel FROM courses',
      'QUERY_UNKNOWN_COLUMN',
      'Line 1, column 8: Unknown column titel. Did you mean title?'
    ],
    [
      'SELECT c.titl FROM courses c',
      'QUERY_UNKNOWN_COLUMN',
      'Line 1, column 8: courses has no column titl. Did you mean title?'
    ],
    [
      'SELECT organization_id FROM courses',
      'QUERY_UNKNOWN_COLUMN',
      'Line 1, column 8: Unknown column organization_id.'
    ],
    [
      'SELECT x.title FROM courses c',
      'QUERY_UNKNOWN_DATASET',
      'Line 1, column 8: Unknown dataset or alias x. Did you mean c?'
    ],
    [
      'SELECT courses.title FROM courses c',
      'QUERY_UNKNOWN_DATASET',
      'Line 1, column 8: courses has the alias c here: write c.title.'
    ],
    [
      'SELECT person_id FROM submissions s JOIN people p ON p.person_id = s.person_id',
      'QUERY_PARSE_ERROR',
      'Line 1, column 8: person_id is in more than one dataset: write s.person_id or p.person_id.'
    ],
    [
      'SELECT a.title FROM courses a JOIN courses a ON a.course_id = a.course_id',
      'QUERY_PARSE_ERROR',
      'Line 1, column 36: The name a is used for two datasets: give one a different alias.'
    ],
    [
      'SELECT title, slug AS title FROM courses',
      'QUERY_PARSE_ERROR',
      'Line 1, column 15: Two result columns are named title: give one an alias with AS.'
    ],
    [
      'SELECT count(*), count(title) FROM courses',
      'QUERY_PARSE_ERROR',
      'Line 1, column 18: Two result columns are named count: give one an alias with AS.'
    ]
  ])('rejects %j', (text, code, message) => {
    expect(errorOf(text)).toMatchObject({ code, message });
  });

  it.each([
    ['SELECT email FROM people', 'Line 1, column 8: Reading people.email needs the data:read:pii scope.'],
    [
      "SELECT role FROM people WHERE email LIKE '%@x.com'",
      'Line 1, column 31: Reading people.email needs the data:read:pii scope.'
    ],
    ['SELECT role FROM people ORDER BY name', 'Line 1, column 34: Reading people.name needs the data:read:pii scope.'],
    [
      'SELECT count(DISTINCT avatar_url) FROM people',
      'Line 1, column 23: Reading people.avatar_url needs the data:read:pii scope.'
    ],
    ['SELECT role FROM people GROUP BY name', 'Line 1, column 34: Reading people.name needs the data:read:pii scope.'],
    [
      'SELECT s.score FROM submissions s JOIN people p ON p.person_id = s.person_id WHERE p.name IS NULL',
      'Line 1, column 84: Reading people.name needs the data:read:pii scope.'
    ]
  ])('rejects a pii column used anywhere without data:read:pii: %j', (text, message) => {
    expect(errorOf(text, { scopes: READ })).toMatchObject({
      code: 'QUERY_COLUMN_FORBIDDEN',
      message,
      details: { requiredScope: 'data:read:pii' }
    });
  });

  it('rejects every column without data:read', () => {
    expect(errorOf('SELECT title FROM courses', { scopes: [] })).toMatchObject({
      code: 'QUERY_COLUMN_FORBIDDEN',
      details: { requiredScope: 'data:read' }
    });
    expect(errorOf('SELECT * FROM courses', { scopes: [] })).toMatchObject({
      code: 'QUERY_COLUMN_FORBIDDEN',
      message: 'Line 1, column 8: This credential cannot read any column of these datasets.'
    });
  });

  it.each([
    [
      'SELECT title FROM courses c JOIN people p ON p.person_id = c.course_id',
      'Line 1, column 46: people cannot be joined to courses: they share no join key.',
      []
    ],
    [
      'SELECT title FROM courses c JOIN submissions s ON s.status = c.status',
      'Line 1, column 51: s.status = c.status is not a join key of submissions and an earlier dataset. Join submissions with ON and its join keys, for example ON s.course_id = c.course_id.',
      ['s.course_id = c.course_id']
    ],
    [
      'SELECT title FROM courses c JOIN submissions s ON s.course_id = c.course_id AND s.score > 1',
      'Line 1, column 81: ON takes only join keys. Join submissions with ON and its join keys, for example ON s.course_id = c.course_id. Put filters in WHERE.',
      ['s.course_id = c.course_id']
    ],
    [
      'SELECT title FROM courses c JOIN submissions s ON s.course_id = c.course_id OR TRUE',
      'Line 1, column 51: ON takes only join keys. Join submissions with ON and its join keys, for example ON s.course_id = c.course_id. Put filters in WHERE.',
      ['s.course_id = c.course_id']
    ],
    [
      'SELECT title FROM courses c JOIN submissions s ON s.course_id != c.course_id',
      'Line 1, column 51: ON takes only join keys. Join submissions with ON and its join keys, for example ON s.course_id = c.course_id. Put filters in WHERE.',
      ['s.course_id = c.course_id']
    ],
    [
      'SELECT title FROM courses c JOIN submissions s ON s.course_id = s.course_id',
      'Line 1, column 51: s.course_id = s.course_id is not a join key of submissions and an earlier dataset. Join submissions with ON and its join keys, for example ON s.course_id = c.course_id.',
      ['s.course_id = c.course_id']
    ],
    [
      'SELECT s.score FROM submissions s JOIN enrollments e ON e.course_id = s.person_id',
      'Line 1, column 57: e.course_id = s.person_id is not a join key of enrollments and an earlier dataset. Join enrollments with ON and its join keys, for example ON e.course_id = s.course_id.',
      ['e.course_id = s.course_id', 'e.person_id = s.person_id']
    ],
    [
      'SELECT s.score FROM submissions s JOIN enrollments e ON s.submission_id = e.course_id',
      'Line 1, column 57: s.submission_id = e.course_id is not a join key of enrollments and an earlier dataset. Join enrollments with ON and its join keys, for example ON e.course_id = s.course_id.',
      ['e.course_id = s.course_id', 'e.person_id = s.person_id']
    ]
  ])('rejects the join %j', (text, message, allowedKeys) => {
    expect(errorOf(text)).toMatchObject({ code: 'QUERY_INVALID_JOIN', message, details: { allowedKeys } });
  });

  it.each([
    [
      'SELECT title FROM courses WHERE cost',
      'Line 1, column 33: WHERE needs a condition that is true or false, not a number.'
    ],
    [
      'SELECT title FROM courses WHERE NOT cost',
      'Line 1, column 37: NOT needs a condition that is true or false, not a number.'
    ],
    [
      'SELECT title FROM courses WHERE is_private AND title',
      'Line 1, column 48: AND needs a condition that is true or false, not text.'
    ],
    [
      'SELECT title FROM courses GROUP BY title HAVING count(*)',
      'Line 1, column 49: HAVING needs a condition that is true or false, not a number.'
    ],
    ['SELECT title + 1 FROM courses', 'Line 1, column 14: Cannot use + on text and a number.'],
    ["SELECT cost + '1' FROM courses", 'Line 1, column 13: Cannot use + on a number and a string.'],
    ['SELECT created_at * 2 FROM courses', 'Line 1, column 19: Cannot use * on a timestamp and a number.'],
    ['SELECT -title FROM courses', 'Line 1, column 8: Only numbers and intervals can be negated, not text.'],
    [
      "SELECT title FROM courses WHERE cost = 'ten'",
      'Line 1, column 40: Cannot compare a number with a string using =.'
    ],
    [
      "SELECT title FROM courses WHERE is_private = 'yes'",
      'Line 1, column 46: Cannot compare true or false with a string using =.'
    ],
    ['SELECT title FROM courses WHERE title = cost', 'Line 1, column 39: Cannot compare text with a number using =.'],
    [
      "SELECT title FROM courses WHERE course_id = 'abc'",
      "Line 1, column 45: 'abc' is not an id: ids look like 7c1e0a52-…"
    ],
    [
      "SELECT title FROM courses WHERE created_at > '2024-02-30'",
      "Line 1, column 46: '2024-02-30' is not a date: write 'YYYY-MM-DD' or 'YYYY-MM-DD HH:MM:SS', with an optional time zone."
    ],
    [
      "SELECT title FROM courses WHERE created_at > 'yesterday'",
      "Line 1, column 46: 'yesterday' is not a date: write 'YYYY-MM-DD' or 'YYYY-MM-DD HH:MM:SS', with an optional time zone."
    ],
    [
      "SELECT title FROM courses WHERE created_at > '2024-01-01 25:00'",
      "Line 1, column 46: '2024-01-01 25:00' is not a date: write 'YYYY-MM-DD' or 'YYYY-MM-DD HH:MM:SS', with an optional time zone."
    ],
    [
      'SELECT title FROM courses WHERE cost = NULL',
      'Line 1, column 38: Comparing with NULL is never true: use IS NULL or IS NOT NULL.'
    ],
    [
      'SELECT title FROM courses WHERE cost != NULL',
      'Line 1, column 38: Comparing with NULL is never true: use IS NULL or IS NOT NULL.'
    ],
    [
      'SELECT title FROM courses WHERE cost NOT IN (1, NULL)',
      'Line 1, column 49: NULL never matches in IN: use IS NULL or IS NOT NULL.'
    ],
    [
      "SELECT title FROM courses WHERE cost IN (1, 'two')",
      'Line 1, column 45: Cannot compare a number with a string using IN.'
    ],
    [
      'SELECT title FROM courses WHERE created_at BETWEEN 1 AND 2',
      'Line 1, column 52: Cannot compare a timestamp with a number using BETWEEN.'
    ],
    ["SELECT title FROM courses WHERE cost LIKE '1%'", 'Line 1, column 38: LIKE works on text, not a number.'],
    [
      "SELECT title FROM courses WHERE title LIKE '%abc'",
      "Line 1, column 44: LIKE takes a prefix ('abc%') or a contains match ('%abc%'). To match the whole value, use =."
    ],
    [
      "SELECT title FROM courses WHERE title LIKE 'abc'",
      "Line 1, column 44: LIKE takes a prefix ('abc%') or a contains match ('%abc%'). To match the whole value, use =."
    ],
    [
      "SELECT title FROM courses WHERE title ILIKE 'a%b%'",
      "Line 1, column 45: ILIKE takes a prefix ('abc%') or a contains match ('%abc%'). To match the whole value, use =."
    ],
    [
      "SELECT title FROM courses WHERE title LIKE '%'",
      "Line 1, column 44: LIKE takes a prefix ('abc%') or a contains match ('%abc%'). To match the whole value, use =."
    ],
    [
      "SELECT title FROM courses WHERE title LIKE '%%'",
      "Line 1, column 44: LIKE takes a prefix ('abc%') or a contains match ('%abc%'). To match the whole value, use =."
    ],
    ['SELECT sum(title) FROM courses', 'Line 1, column 12: sum takes a number, not text.'],
    ['SELECT avg(created_at) FROM courses', 'Line 1, column 12: avg takes a number, not a timestamp.'],
    [
      'SELECT min(is_private) FROM courses',
      'Line 1, column 12: min takes a number, text or a timestamp, not true or false.'
    ],
    ['SELECT max(course_id) FROM courses', 'Line 1, column 12: max takes a number, text or a timestamp, not an id.'],
    [
      "SELECT date_trunc('fortnight', created_at) FROM courses",
      "Line 1, column 19: date_trunc takes a unit first: 'minute', 'hour', 'day', 'week', 'month', 'quarter', 'year'."
    ],
    [
      'SELECT date_trunc(title, created_at) FROM courses',
      "Line 1, column 19: date_trunc takes a unit first: 'minute', 'hour', 'day', 'week', 'month', 'quarter', 'year'."
    ],
    [
      "SELECT date_trunc('day', title) FROM courses",
      'Line 1, column 26: date_trunc takes a timestamp after the unit, not text.'
    ],
    [
      'SELECT round(cost, 11) FROM courses',
      'Line 1, column 20: round takes the number of decimal places as a whole number from 0 to 10.'
    ],
    [
      'SELECT round(cost, 1.5) FROM courses',
      'Line 1, column 20: round takes the number of decimal places as a whole number from 0 to 10.'
    ],
    [
      'SELECT round(cost, cost) FROM courses',
      'Line 1, column 20: round takes the number of decimal places as a whole number from 0 to 10.'
    ],
    ['SELECT lower(cost) FROM courses', 'Line 1, column 14: lower takes text, not a number.'],
    [
      'SELECT extract(year FROM title) FROM courses',
      'Line 1, column 8: extract works on timestamps and intervals, not text.'
    ],
    [
      "SELECT CASE WHEN is_private THEN 1 ELSE 'x' END FROM courses",
      'Line 1, column 41: Cannot compare a number with a string using CASE.'
    ],
    [
      'SELECT CASE WHEN is_private THEN 1 ELSE created_at END FROM courses',
      'Line 1, column 41: The results of CASE must all have one type: found a number and a timestamp.'
    ],
    [
      'SELECT CASE WHEN cost THEN 1 END FROM courses',
      'Line 1, column 18: WHEN needs a condition that is true or false, not a number.'
    ],
    [
      'SELECT coalesce(cost, title) FROM courses',
      'Line 1, column 23: The arguments of coalesce must all have one type: found a number and text.'
    ],
    [
      "SELECT created_at + INTERVAL '1 fortnight' FROM courses",
      "Line 1, column 21: INTERVAL takes a whole number and one unit, such as '90 days'. Units: second, minute, hour, day, week, month, year."
    ],
    [
      "SELECT created_at + INTERVAL '1 day 2 hours' FROM courses",
      "Line 1, column 21: INTERVAL takes a whole number and one unit, such as '90 days'. Units: second, minute, hour, day, week, month, year."
    ]
  ])('rejects the type error in %j', (text, message) => {
    expect(errorOf(text)).toMatchObject({ code: 'QUERY_PARSE_ERROR', message });
  });

  it.each([
    [
      'SELECT title FROM courses WHERE count(*) > 1',
      'Line 1, column 33: Aggregates such as count are not allowed in WHERE: use HAVING.'
    ],
    ['SELECT max(count(*)) FROM courses', 'Line 1, column 12: Aggregates cannot be nested.'],
    [
      'SELECT title, count(*) FROM courses',
      'Line 1, column 8: title must be in GROUP BY or inside an aggregate such as count or max.'
    ],
    [
      'SELECT status, title FROM courses GROUP BY status',
      'Line 1, column 16: title must be in GROUP BY or inside an aggregate such as count or max.'
    ],
    [
      'SELECT status FROM courses GROUP BY status ORDER BY title',
      'Line 1, column 53: title must be in GROUP BY or inside an aggregate such as count or max.'
    ],
    [
      'SELECT status FROM courses GROUP BY status HAVING cost > 1',
      'Line 1, column 51: cost must be in GROUP BY or inside an aggregate such as count or max.'
    ],
    [
      'SELECT title FROM courses HAVING count(*) > 1',
      'Line 1, column 8: title must be in GROUP BY or inside an aggregate such as count or max.'
    ],
    ['SELECT count(*) AS n FROM courses GROUP BY n', 'Line 1, column 44: n cannot be in GROUP BY: it is an aggregate.'],
    [
      'SELECT * FROM courses GROUP BY title',
      'Line 1, column 8: courses.course_id must be in GROUP BY or inside an aggregate such as count or max.'
    ]
  ])('rejects the grouping error in %j', (text, message) => {
    expect(errorOf(text)).toMatchObject({ code: 'QUERY_PARSE_ERROR', message });
  });

  it('rejects more selected columns than the limit', () => {
    const columns = Array.from({ length: DATA_QUERY_LIMITS.maxSelectedColumns + 1 }, (_, index) => `cost AS c${index}`);

    expect(errorOf(`SELECT ${columns.join(', ')} FROM courses`)).toMatchObject({
      code: 'QUERY_LIMIT_EXCEEDED',
      message: 'A query can return at most 50 columns; this one returns 51.',
      details: { limit: { name: 'selectedColumns', value: 50 } }
    });
  });

  it('rejects a LIMIT or a requested limit over the maximum rows', () => {
    expect(errorOf('SELECT title FROM courses LIMIT 1001')).toMatchObject({
      code: 'QUERY_LIMIT_EXCEEDED',
      message: 'Line 1, column 33: LIMIT can be at most 1000.',
      details: { limit: { name: 'rows', value: 1000 } }
    });
    expect(errorOf('SELECT title FROM courses LIMIT 50001', { maxRows: 50_000 }).details.limit).toEqual({
      name: 'rows',
      value: 50_000
    });
    expect(errorOf('SELECT title FROM courses', { requestedLimit: 1001 })).toMatchObject({
      code: 'QUERY_LIMIT_EXCEEDED',
      message: 'The limit can be at most 1000.'
    });
  });

  it('rejects an OFFSET too large to be exact', () => {
    expect(errorOf('SELECT title FROM courses OFFSET 99999999999999999999').message).toBe(
      'Line 1, column 34: OFFSET is too large.'
    );
  });
});
