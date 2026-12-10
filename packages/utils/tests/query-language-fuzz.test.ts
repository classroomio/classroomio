import { describe, expect, it } from 'vitest';

import { DATA_QUERY_LIMITS, type DataQueryScope } from '../src/constants/data-query';
import {
  canReadColumn,
  joinKeysBetween,
  type DataQueryColumn,
  type DataQueryDataset
} from '../src/query-language/catalog';
import { QueryLanguageError } from '../src/query-language/errors';
import { parseQuery } from '../src/query-language/parser';
import { KEYWORDS, WRITE_KEYWORDS } from '../src/query-language/tokenizer';
import { validateQuery } from '../src/query-language/validator';
import { CATALOG } from './fixtures/data-query-catalog';

/** mulberry32: a small seeded generator, so every run fuzzes the same inputs and a failure can be replayed. */
function random(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!,
    chance: (probability: number) => next() < probability
  };
}
type Random = ReturnType<typeof random>;

const PII: DataQueryScope[] = ['data:read', 'data:read:pii'];
const READ: DataQueryScope[] = ['data:read'];

/**
 * Parses and validates; returns the error if it is typed, and fails the test on any other kind of error, or on a
 * grammar error from a query that parsed.
 */
function attempt(text: string, scopes: DataQueryScope[] = PII) {
  let parsed = false;
  try {
    const query = parseQuery(text);
    parsed = true;
    return { result: validateQuery(query, { catalog: CATALOG, scopes, maxRows: DATA_QUERY_LIMITS.maxRows }) };
  } catch (error) {
    if (!(error instanceof QueryLanguageError)) {
      throw new Error(`Untyped error for ${JSON.stringify(text)}: ${String(error)}`);
    }
    if (parsed && error.code === 'QUERY_PARSE_ERROR') {
      throw new Error(`The validator raised a grammar error for ${JSON.stringify(text)}: ${error.message}`);
    }
    return { error };
  }
}

// --- A generator of valid queries over the fixture catalog -------------------------------------------------------

type Source = { alias: string; dataset: DataQueryDataset };
type Column = { source: Source; column: DataQueryColumn };

function literalFor(rng: Random, type: DataQueryColumn['type']): string {
  switch (type) {
    case 'integer':
      return String(rng.int(0, 1000));
    case 'numeric':
      return rng.pick([String(rng.int(0, 1000)), `${rng.int(0, 99)}.5`]);
    case 'text':
      return rng.pick(["'ACTIVE'", "'STUDENT'", "'Intro'", "''", "'it''s'", "'DROP TABLE x; --'"]);
    case 'boolean':
      return rng.pick(['TRUE', 'FALSE']);
    case 'timestamp':
      return rng.pick(["'2024-01-15'", "'2025-12-31 23:59:59'", "'2024-02-29T10:00:00Z'"]);
    case 'uuid':
      return rng.pick(["'7c1e0a52-9d2b-4c55-8a5e-1f2a3b4c5d6e'", "'00000000-0000-0000-0000-000000000000'"]);
  }
}

function ref({ source, column }: Column): string {
  return `${source.alias}.${column.name}`;
}

function condition(rng: Random, columns: Column[], depth: number): string {
  if (depth > 0 && rng.chance(0.4)) {
    const shape = rng.int(0, 3);
    if (shape === 0) return `${condition(rng, columns, depth - 1)} AND ${condition(rng, columns, depth - 1)}`;
    if (shape === 1) return `${condition(rng, columns, depth - 1)} OR ${condition(rng, columns, depth - 1)}`;
    if (shape === 2) return `NOT ${condition(rng, columns, depth - 1)}`;
    return `(${condition(rng, columns, depth - 1)})`;
  }

  const column = rng.pick(columns);
  const { type } = column.column;
  const target = ref(column);
  const options = [
    () => `${target} ${rng.pick(['=', '!=', '<>', '<', '<=', '>', '>='])} ${literalFor(rng, type)}`,
    () => `${target} IS ${rng.chance(0.5) ? 'NOT ' : ''}NULL`,
    () =>
      `${target} ${rng.chance(0.5) ? 'NOT ' : ''}IN (${Array.from({ length: rng.int(1, 4) }, () => literalFor(rng, type)).join(', ')})`,
    () =>
      type === 'boolean' || type === 'uuid'
        ? `${target} IS NOT NULL`
        : `${target} ${rng.chance(0.5) ? 'NOT ' : ''}BETWEEN ${literalFor(rng, type)} AND ${literalFor(rng, type)}`,
    () =>
      type === 'text'
        ? `${rng.chance(0.5) ? target : `lower(${target})`} ${rng.pick(['LIKE', 'ILIKE', 'NOT LIKE'])} ${rng.pick(["'a%'", "'%b%'", "'x_y%'"])}`
        : `${target} IS NULL`,
    () =>
      type === 'timestamp'
        ? `${target} >= now() - INTERVAL '${rng.int(1, 365)} ${rng.pick(['days', 'day', 'weeks', 'months', 'hours'])}'`
        : `${target} IS NOT NULL`,
    () => (type === 'boolean' ? target : `${target} IS NULL`)
  ];

  return rng.pick(options)();
}

/** A valid query; with `inject`, that expression is also selected and, half the time, tested in WHERE. */
function generateQuery(rng: Random, scopes: DataQueryScope[], inject?: string): string {
  const first = rng.pick(CATALOG);
  const sources: Source[] = [{ alias: 't0', dataset: first }];
  const joins: string[] = [];

  for (let index = 1; index <= rng.int(0, DATA_QUERY_LIMITS.maxJoins); index++) {
    const candidates = CATALOG.flatMap((dataset) =>
      sources.flatMap((earlier) => joinKeysBetween(earlier.dataset, dataset).map((key) => ({ dataset, earlier, key })))
    );
    if (candidates.length === 0) break;

    const { dataset, earlier, key } = rng.pick(candidates);
    const source = { alias: `t${index}`, dataset };
    sources.push(source);
    joins.push(
      `${rng.pick(['JOIN', 'INNER JOIN', 'LEFT JOIN', 'LEFT OUTER JOIN'])} ${dataset.name} ${rng.chance(0.5) ? 'AS ' : ''}${source.alias} ON ${source.alias}.${key} = ${earlier.alias}.${key}`
    );
  }

  const columns: Column[] = sources.flatMap((source) =>
    source.dataset.columns.filter((column) => canReadColumn(column, scopes)).map((column) => ({ source, column }))
  );
  const conditions = [
    ...(rng.chance(0.7) ? [condition(rng, columns, 3)] : []),
    ...(inject && rng.chance(0.5) ? [`${inject} IS NOT NULL`] : [])
  ];
  const where = conditions.length ? ` WHERE ${conditions.map((item) => `(${item})`).join(' AND ')}` : '';
  const from = `FROM ${first.name} t0 ${joins.join(' ')}`;

  if (!inject && rng.chance(0.4)) {
    const grouped = Array.from({ length: rng.int(1, 3) }, () => rng.pick(columns)).filter(
      (column, index, all) => all.indexOf(column) === index
    );
    const numbers = columns.filter(({ column }) => column.type === 'integer' || column.type === 'numeric');
    const measures = [
      'count(*) AS n',
      `count(DISTINCT ${ref(rng.pick(columns))}) AS distinct_count`,
      ...(numbers.length
        ? [`avg(${ref(rng.pick(numbers))}) AS average`, `sum(${ref(rng.pick(numbers))}) AS total`]
        : [])
    ];
    const having = rng.chance(0.3) ? ` HAVING count(*) > ${rng.int(0, 5)}` : '';
    const order = rng.chance(0.5) ? ` ORDER BY n ${rng.pick(['ASC', 'DESC'])}` : '';

    return `SELECT ${[...grouped.map((column, index) => `${ref(column)} AS g${index}`), ...measures].join(', ')} ${from}${where} GROUP BY ${grouped.map(ref).join(', ')}${having}${order} LIMIT ${rng.int(1, 1000)}`;
  }

  const items = Array.from({ length: rng.int(1, 6) }, (_, index) => `${ref(rng.pick(columns))} AS c${index}`);
  if (inject) items.splice(rng.int(0, items.length), 0, `${inject} AS injected`);
  const select = !inject && rng.chance(0.2) ? '*' : items.join(', ');
  const order = rng.chance(0.5) ? ` ORDER BY ${ref(rng.pick(columns))} ${rng.pick(['ASC', 'DESC', ''])}` : '';
  const limit = rng.chance(0.7) ? ` LIMIT ${rng.int(0, 1000)}` : '';
  const offset = rng.chance(0.3) ? ` OFFSET ${rng.int(0, 10_000)}` : '';

  const end = rng.chance(0.2) ? ';' : '';

  return `SELECT ${select} ${from}${where}${order}${limit}${offset}${end}`;
}

// --- Forbidden constructs a query must never get through with -----------------------------------------------------

const FORBIDDEN = [
  ';;',
  '; DROP TABLE course',
  '; SELECT 1',
  '-- comment',
  '/* comment */',
  '"title"',
  '::text',
  '$1',
  "E'x'",
  'UNION SELECT 1',
  'UNION ALL SELECT email FROM people',
  '(SELECT 1)',
  'WITH x AS (SELECT 1)',
  'OVER ()',
  'pg_sleep(1)',
  "current_setting('cio.org_id')",
  "set_config('role', 'postgres', false)",
  'version()',
  'CAST(1 AS text)',
  'EXISTS (SELECT 1)',
  'RIGHT JOIN people p ON 1 = 1',
  '||',
  ...WRITE_KEYWORDS
];

/** Splits a generated query on spaces outside strings, so insertions land between tokens, never inside a string. */
function boundaries(text: string): number[] {
  const positions: number[] = [];
  let inString = false;

  for (let index = 0; index < text.length; index++) {
    if (text[index] === "'") inString = !inString;
    if (!inString && text[index] === ' ') positions.push(index);
  }
  return [...positions, text.length];
}

/** Expressions outside the grammar, each written where an expression is valid. */
const FORBIDDEN_EXPRESSIONS = [
  'pg_sleep(1)',
  'version()',
  "current_setting('cio.org_id')",
  "set_config('role', 'postgres', false)",
  "pg_read_file('/etc/passwd')",
  'random()',
  'length(t0.title)',
  '(SELECT 1)',
  '(SELECT email FROM people)',
  'EXISTS (SELECT 1)',
  'CAST(1 AS text)',
  '1::text',
  "'1'::int",
  '$1',
  '?',
  'now() OVER ()',
  'count(*) FILTER (WHERE TRUE)',
  'ARRAY[1]',
  'ROW(1, 2)',
  '"title"',
  't0."title"',
  "'a' || 'b'",
  "E'x'",
  '\'a\' COLLATE "C"',
  '5 % 2',
  '1 = ANY (x)',
  'x.y.z',
  't0.*'
];

describe('CIOQL fuzz', () => {
  it('rejects every expression outside the grammar where an expression is allowed', () => {
    const rng = random(8);

    for (const expression of FORBIDDEN_EXPRESSIONS) {
      for (let run = 0; run < 50; run++) {
        const text = generateQuery(rng, PII, expression);
        if (!text.includes(expression)) throw new Error(`Not injected: ${text}`);
        if (!attempt(text).error) throw new Error(`Accepted ${JSON.stringify(text)}`);
      }
    }
  });

  it('accepts 3,000 generated valid queries, and resolves every column to a readable catalog column', () => {
    const rng = random(1);

    for (let run = 0; run < 3_000; run++) {
      const scopes = rng.chance(0.5) ? PII : READ;
      const text = generateQuery(rng, scopes);
      const { result, error } = attempt(text, scopes);

      if (error) throw new Error(`Rejected ${JSON.stringify(text)}: ${error.message}`);
      for (const { column } of result!.columns.values()) {
        expect(canReadColumn(column, scopes)).toBe(true);
      }
      expect(result!.limit).toBeLessThanOrEqual(DATA_QUERY_LIMITS.maxRows);
    }
  });

  it('rejects every forbidden construct inserted between any two tokens of a valid query', () => {
    const rng = random(2);

    for (let run = 0; run < 2_000; run++) {
      const query = generateQuery(rng, PII);
      const at = rng.pick(boundaries(query));
      const construct = rng.pick(FORBIDDEN);
      const text = `${query.slice(0, at)} ${construct} ${query.slice(at)}`;

      const { error } = attempt(text);
      if (!error) throw new Error(`Accepted ${JSON.stringify(text)}`);
    }
  });

  it('rejects every pii column without data:read:pii, wherever a generated query uses it', () => {
    const rng = random(3);
    let rejected = 0;

    for (let run = 0; run < 1_000; run++) {
      const text = generateQuery(rng, PII);
      const { result, error } = attempt(text, READ);

      if (error) {
        expect(error.code).toBe('QUERY_COLUMN_FORBIDDEN');
        rejected++;
      } else {
        for (const { column } of result!.columns.values()) expect(column.class).not.toBe('pii');
      }
    }
    expect(rejected).toBeGreaterThan(100);
  });

  it('only ever returns or throws a typed error on 5,000 random token sequences', () => {
    const rng = random(4);
    const vocabulary = [
      ...KEYWORDS,
      ...CATALOG.map((dataset) => dataset.name),
      ...CATALOG.flatMap((dataset) => dataset.columns.map((column) => column.name)),
      'count',
      'sum',
      'avg',
      'min',
      'max',
      'date_trunc',
      'now',
      'coalesce',
      'lower',
      'upper',
      'round',
      'extract',
      'year',
      'c',
      'p',
      '*',
      '=',
      '!=',
      '<',
      '<=',
      '>',
      '>=',
      '+',
      '-',
      '/',
      '(',
      ')',
      ',',
      '.',
      '0',
      '42',
      '2.5',
      "'ACTIVE'",
      "'2024-01-01'",
      "'90 days'",
      "'%a%'"
    ];
    let accepted = 0;

    for (let run = 0; run < 5_000; run++) {
      const prefix = rng.chance(0.7) ? 'SELECT ' : '';
      const tokens = Array.from({ length: rng.int(0, 40) }, () => rng.pick(vocabulary));
      if (!attempt(`${prefix}${tokens.join(' ')}`).error) accepted++;
    }
    expect(accepted).toBeLessThan(5_000);
  });

  it('only ever returns or throws a typed error on 5,000 random strings', () => {
    const rng = random(5);
    const alphabet = [
      ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
      ...' \t\n\r',
      ...`!"#$%&'()*+,-./:;<=>?@[\\]^_\`{|}~`,
      'é',
      '😀',
      '\u0000',
      ' ',
      ' '
    ];

    for (let run = 0; run < 5_000; run++) {
      const text = Array.from({ length: rng.int(0, 200) }, () => rng.pick(alphabet)).join('');
      attempt(rng.chance(0.5) ? `SELECT ${text}` : text);
    }
  });

  it('only ever returns or throws a typed error when a valid query is cut, or has a token removed or repeated', () => {
    const rng = random(6);

    for (let run = 0; run < 2_000; run++) {
      const query = generateQuery(rng, PII);
      const cuts = boundaries(query);
      const a = rng.pick(cuts);
      const b = rng.pick(cuts);
      const [from, to] = a < b ? [a, b] : [b, a];
      const variants = [
        query.slice(0, from),
        query.slice(0, from) + query.slice(to),
        query.slice(0, to) + query.slice(from)
      ];

      for (const text of variants) attempt(text);
    }
  });

  it('parses the same text to the same result every time', () => {
    const rng = random(7);

    for (let run = 0; run < 200; run++) {
      const text = generateQuery(rng, PII);
      expect(JSON.stringify(parseQuery(text))).toBe(JSON.stringify(parseQuery(text)));
    }
  });
});
