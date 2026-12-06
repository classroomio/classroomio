import { describe, expect, it } from 'vitest';

import { DATA_QUERY_LIMITS } from '../src/constants/data-query';
import type { Expression, Query } from '../src/query-language/ast';
import { QueryLanguageError } from '../src/query-language/errors';
import { CIOQL_FUNCTIONS } from '../src/query-language/functions';
import { parseQuery } from '../src/query-language/parser';

/** Renders an expression as an S-expression, so precedence is visible at a glance. */
function show(expression: Expression): string {
  switch (expression.kind) {
    case 'column':
      return expression.table ? `${expression.table}.${expression.name}` : expression.name;
    case 'string':
      return `'${expression.value}'`;
    case 'number':
      return expression.value;
    case 'boolean':
      return String(expression.value).toUpperCase();
    case 'null':
      return 'NULL';
    case 'interval':
      return `(INTERVAL '${expression.value}')`;
    case 'negate':
      return `(- ${show(expression.operand)})`;
    case 'not':
      return `(NOT ${show(expression.operand)})`;
    case 'arithmetic':
    case 'comparison':
    case 'logical':
      return `(${expression.operator} ${show(expression.left)} ${show(expression.right)})`;
    case 'in':
      return `(${expression.negated ? 'NOT IN' : 'IN'} ${show(expression.operand)} ${expression.values.map(show).join(' ')})`;
    case 'between':
      return `(${expression.negated ? 'NOT BETWEEN' : 'BETWEEN'} ${show(expression.operand)} ${show(expression.low)} ${show(expression.high)})`;
    case 'isNull':
      return `(${expression.negated ? 'IS NOT NULL' : 'IS NULL'} ${show(expression.operand)})`;
    case 'like':
      return `(${expression.negated ? 'NOT ' : ''}${expression.caseInsensitive ? 'ILIKE' : 'LIKE'} ${show(expression.operand)} ${show(expression.pattern)})`;
    case 'case':
      return `(CASE ${expression.branches.map((branch) => `${show(branch.when)} ${show(branch.then)}`).join(' ')}${expression.otherwise ? ` ELSE ${show(expression.otherwise)}` : ''})`;
    case 'function':
      return `(${expression.name}${expression.distinct ? ' DISTINCT' : ''}${expression.star ? ' *' : ''}${expression.args.map((arg) => ` ${show(arg)}`).join('')})`;
    case 'extract':
      return `(extract ${expression.field} ${show(expression.source)})`;
  }
}

function where(condition: string): string {
  return show(parseQuery(`SELECT title FROM courses WHERE ${condition}`).where!);
}

function selected(expression: string): string {
  const query = parseQuery(`SELECT ${expression} FROM courses`);
  if (query.select.star) throw new Error('Expected a select list');
  return show(query.select.items[0]!.expression);
}

function errorOf(text: string): QueryLanguageError {
  try {
    parseQuery(text);
  } catch (error) {
    if (error instanceof QueryLanguageError) return error;
    throw error;
  }
  throw new Error(`Expected ${JSON.stringify(text)} to be rejected`);
}

function selectItems(query: Query) {
  if (query.select.star) throw new Error('Expected a select list');
  return query.select.items.map((item) => [show(item.expression), item.alias]);
}

describe('CIOQL parser: grammar', () => {
  it('parses the PRD example', () => {
    const query = parseQuery(`
      SELECT c.title, count(*) AS learners, avg(CASE WHEN e.completed_at IS NOT NULL THEN 1 ELSE 0 END) AS completion_rate
      FROM enrollments e
      JOIN courses c ON c.course_id = e.course_id
      WHERE e.role = 'STUDENT' AND e.enrolled_at >= now() - INTERVAL '90 days'
      GROUP BY c.title
      ORDER BY learners DESC
      LIMIT 50
    `);

    expect(selectItems(query)).toEqual([
      ['c.title', undefined],
      ['(count *)', 'learners'],
      ['(avg (CASE (IS NOT NULL e.completed_at) 1 ELSE 0))', 'completion_rate']
    ]);
    expect(query.from).toMatchObject({ name: 'enrollments', alias: 'e' });
    expect(query.joins).toHaveLength(1);
    expect(query.joins[0]).toMatchObject({ type: 'inner', dataset: { name: 'courses', alias: 'c' } });
    expect(show(query.joins[0]!.on)).toBe('(= c.course_id e.course_id)');
    expect(show(query.where!)).toBe("(AND (= e.role 'STUDENT') (>= e.enrolled_at (- (now) (INTERVAL '90 days'))))");
    expect(query.groupBy.map(show)).toEqual(['c.title']);
    expect(query.orderBy.map((item) => [show(item.target), item.direction])).toEqual([['learners', 'desc']]);
    expect(query.limit?.value).toBe('50');
    expect(query.position).toEqual({ offset: 7, line: 2, column: 7 });
  });

  it('parses SELECT * and a select list with and without AS', () => {
    expect(parseQuery('SELECT * FROM courses').select).toEqual({
      star: true,
      position: { offset: 7, line: 1, column: 8 }
    });
    expect(selectItems(parseQuery('SELECT title, cost AS price, slug s, courses.status FROM courses'))).toEqual([
      ['title', undefined],
      ['cost', 'price'],
      ['slug', 's'],
      ['courses.status', undefined]
    ]);
  });

  it('parses a dataset with and without an alias', () => {
    expect(parseQuery('SELECT title FROM courses').from).toMatchObject({ name: 'courses' });
    expect(parseQuery('SELECT title FROM courses AS c').from).toMatchObject({ name: 'courses', alias: 'c' });
    expect(parseQuery('SELECT title FROM courses c').from).toMatchObject({ name: 'courses', alias: 'c' });
  });

  it('parses JOIN, INNER JOIN and LEFT JOIN, up to two', () => {
    const query = parseQuery(
      "SELECT s.score FROM submissions s INNER JOIN courses c ON c.course_id = s.course_id LEFT JOIN people p ON p.person_id = s.person_id AND p.status = 'ACTIVE'"
    );

    expect(query.joins.map((join) => [join.type, join.dataset.name, join.dataset.alias, show(join.on)])).toEqual([
      ['inner', 'courses', 'c', '(= c.course_id s.course_id)'],
      ['left', 'people', 'p', "(AND (= p.person_id s.person_id) (= p.status 'ACTIVE'))"]
    ]);
    expect(parseQuery('SELECT title FROM courses JOIN people ON a = b').joins[0]?.type).toBe('inner');
  });

  it('parses LEFT OUTER JOIN as LEFT JOIN', () => {
    expect(parseQuery('SELECT title FROM courses c LEFT OUTER JOIN people p ON a = b')).toEqual(
      parseQuery('SELECT title FROM courses c LEFT       JOIN people p ON a = b')
    );
  });

  it('parses <> as !=', () => {
    expect(where('cost <> 10')).toBe('(!= cost 10)');
  });

  it('parses a query that ends with one ;', () => {
    expect(parseQuery('SELECT title FROM courses LIMIT 5;')).toEqual(parseQuery('SELECT title FROM courses LIMIT 5'));
  });

  it.each(['=', '!=', '<', '<=', '>', '>='])('parses the comparison %s', (operator) => {
    expect(where(`cost ${operator} 10`)).toBe(`(${operator} cost 10)`);
  });

  it('parses IN and NOT IN with strings, numbers, negative numbers, booleans and NULL', () => {
    expect(where("status IN ('ACTIVE', 'DRAFT')")).toBe("(IN status 'ACTIVE' 'DRAFT')");
    expect(where('cost NOT IN (1, -2.5, TRUE, FALSE, NULL)')).toBe('(NOT IN cost 1 -2.5 TRUE FALSE NULL)');
  });

  it('accepts an IN list of exactly the limit', () => {
    const values = Array.from({ length: DATA_QUERY_LIMITS.maxInListValues }, (_, index) => index).join(', ');
    expect(() => parseQuery(`SELECT title FROM courses WHERE cost IN (${values})`)).not.toThrow();
  });

  it('parses BETWEEN and NOT BETWEEN, whose AND is not a logical AND', () => {
    expect(where('cost BETWEEN 1 AND 10 AND is_published')).toBe('(AND (BETWEEN cost 1 10) is_published)');
    expect(where('cost NOT BETWEEN 1 + 1 AND 10')).toBe('(NOT BETWEEN cost (+ 1 1) 10)');
  });

  it('parses IS NULL and IS NOT NULL', () => {
    expect(where('cost IS NULL')).toBe('(IS NULL cost)');
    expect(where('cost IS NOT NULL')).toBe('(IS NOT NULL cost)');
  });

  it('parses LIKE, ILIKE and their negations', () => {
    expect(where("title LIKE 'Intro%'")).toBe("(LIKE title 'Intro%')");
    expect(where("title ILIKE '%sql%'")).toBe("(ILIKE title '%sql%')");
    expect(where("title NOT LIKE 'a%'")).toBe("(NOT LIKE title 'a%')");
    expect(where("title NOT ILIKE 'a%'")).toBe("(NOT ILIKE title 'a%')");
  });

  it('binds NOT tighter than AND, and AND tighter than OR', () => {
    expect(where('a = 1 OR b = 2 AND NOT c = 3')).toBe('(OR (= a 1) (AND (= b 2) (NOT (= c 3))))');
    expect(where('NOT NOT a')).toBe('(NOT (NOT a))');
    expect(where('(a = 1 OR b = 2) AND c = 3')).toBe('(AND (OR (= a 1) (= b 2)) (= c 3))');
    expect(where('a AND b AND c')).toBe('(AND (AND a b) c)');
  });

  it('binds * and / tighter than + and -, left to right, with unary minus and parentheses', () => {
    expect(selected('a + b * c - d / 2')).toBe('(- (+ a (* b c)) (/ d 2))');
    expect(selected('(a + b) * -c')).toBe('(* (+ a b) (- c))');
    expect(selected('- - a')).toBe('(- (- a))');
    expect(selected('a - b - c')).toBe('(- (- a b) c)');
  });

  it('parses CASE WHEN with several branches, with and without ELSE', () => {
    expect(selected("CASE WHEN cost > 100 THEN 'high' WHEN cost > 10 THEN 'mid' ELSE 'low' END")).toBe(
      "(CASE (> cost 100) 'high' (> cost 10) 'mid' ELSE 'low')"
    );
    expect(selected('CASE WHEN is_private THEN 1 END')).toBe('(CASE is_private 1)');
  });

  it('parses every allowlisted function', () => {
    expect(
      [
        'count(*)',
        'count(title)',
        'count(DISTINCT person_id)',
        'sum(score)',
        'avg(score)',
        'min(created_at)',
        'max(created_at)',
        "date_trunc('month', created_at)",
        'now()',
        'coalesce(score, 0)',
        "coalesce(a, b, c, 'd')",
        'lower(title)',
        'upper(title)',
        'round(score)',
        'round(score, 2)',
        'extract(year FROM created_at)',
        'COUNT(*)'
      ].map(selected)
    ).toEqual([
      '(count *)',
      '(count title)',
      '(count DISTINCT person_id)',
      '(sum score)',
      '(avg score)',
      '(min created_at)',
      '(max created_at)',
      "(date_trunc 'month' created_at)",
      '(now)',
      '(coalesce score 0)',
      "(coalesce a b c 'd')",
      '(lower title)',
      '(upper title)',
      '(round score)',
      '(round score 2)',
      '(extract year created_at)',
      '(count *)'
    ]);
  });

  it('parses every literal', () => {
    expect(["'text'", '42', '2.5', 'TRUE', 'false', 'NULL', "INTERVAL '30 days'"].map(selected)).toEqual([
      "'text'",
      '42',
      '2.5',
      'TRUE',
      'FALSE',
      'NULL',
      "(INTERVAL '30 days')"
    ]);
  });

  it('parses GROUP BY, HAVING, ORDER BY, LIMIT and OFFSET', () => {
    const query = parseQuery(
      'SELECT status, count(*) AS n FROM courses GROUP BY status, courses.currency HAVING count(*) > 1 ORDER BY n DESC, status ASC, currency LIMIT 10 OFFSET 20'
    );

    expect(query.groupBy.map(show)).toEqual(['status', 'courses.currency']);
    expect(show(query.having!)).toBe('(> (count *) 1)');
    expect(query.orderBy.map((item) => [show(item.target), item.direction])).toEqual([
      ['n', 'desc'],
      ['status', 'asc'],
      ['currency', 'asc']
    ]);
    expect([query.limit?.value, query.offset?.value]).toEqual(['10', '20']);
  });

  it('counts the nodes of the query', () => {
    expect(parseQuery('SELECT title FROM courses').nodeCount).toBe(4);
    expect(parseQuery('SELECT title FROM courses WHERE cost > 1 + 2').nodeCount).toBe(9);
  });
});

describe('CIOQL parser: rejections', () => {
  it.each([
    ['', 'Line 1, column 1: The query is empty: write a SELECT.'],
    [' \n\t', 'Line 2, column 2: The query is empty: write a SELECT.'],
    ['FROM courses', 'Line 1, column 1: Unexpected FROM. Expected SELECT.'],
    ['courses', "Line 1, column 1: Unexpected 'courses'. Expected SELECT."],
    ['SELECT DISTINCT title FROM courses', 'Line 1, column 8: SELECT DISTINCT is not supported: use GROUP BY.'],
    [
      'SELECT *, title FROM courses',
      'Line 1, column 9: * cannot be combined with other columns: list the columns instead.'
    ],
    ['SELECT * title FROM courses', "Line 1, column 10: Unexpected 'title'. Expected FROM."],
    ['SELECT c.* FROM courses c', 'Line 1, column 8: c.* is not supported: write * on its own, or list the columns.'],
    ['SELECT title', "Line 1, column 13: Unexpected end of query. Expected ',' or FROM."],
    ['SELECT title, FROM courses', 'Line 1, column 15: Unexpected FROM. Expected a column, value or expression.'],
    ['SELECT FROM courses', 'Line 1, column 8: Unexpected FROM. Expected a column, value or expression.'],
    ['SELECT title FROM', 'Line 1, column 18: Unexpected end of query. Expected a dataset name.'],
    [
      'SELECT title FROM (SELECT 1)',
      'Line 1, column 19: Subqueries are not supported. FROM and JOIN take one dataset name.'
    ],
    [
      'SELECT title FROM query_api.courses',
      'Line 1, column 19: Dataset names are not qualified: write the dataset name on its own.'
    ],
    [
      'SELECT title FROM courses WHERE cost > 1 WHERE cost < 2',
      'Line 1, column 42: Unexpected WHERE. Expected GROUP BY, HAVING, ORDER BY, LIMIT, OFFSET or end of query.'
    ],
    [
      'SELECT title FROM courses GROUP BY title WHERE cost > 1',
      'Line 1, column 42: Unexpected WHERE. Expected HAVING, ORDER BY, LIMIT, OFFSET or end of query.'
    ],
    [
      'SELECT title FROM courses LIMIT 1 ORDER BY title',
      'Line 1, column 35: Unexpected ORDER. Expected OFFSET or end of query.'
    ],
    [
      'SELECT title FROM courses c d',
      "Line 1, column 29: Unexpected 'd'. Expected JOIN, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT, OFFSET or end of query."
    ],
    ['SELECT title FROM courses JOIN people', 'Line 1, column 38: Unexpected end of query. Expected ON.'],
    ['SELECT title FROM courses INNER people', "Line 1, column 33: Unexpected 'people'. Expected JOIN."],
    [
      'SELECT title FROM courses INNER OUTER JOIN people ON a = b',
      'Line 1, column 33: Unexpected OUTER. Expected JOIN.'
    ],
    [
      'SELECT title FROM courses OUTER JOIN people ON a = b',
      'Line 1, column 27: Unexpected OUTER. Expected JOIN, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT, OFFSET or end of query.'
    ],
    [
      'SELECT title FROM courses LEFT OUTER OUTER JOIN people ON a = b',
      'Line 1, column 38: Unexpected OUTER. Expected JOIN.'
    ],
    [
      'SELECT title FROM courses LEFT JOIN OUTER people ON a = b',
      'Line 1, column 37: Unexpected OUTER. Expected a dataset name.'
    ],
    ['SELECT DISTINCT title FROM courses ;', 'Line 1, column 8: SELECT DISTINCT is not supported: use GROUP BY.'],
    [
      'SELECT title FROM courses ORDER BY 1;',
      'Line 1, column 36: ORDER BY takes columns or select aliases. To use an expression, name it with AS in SELECT and use that name.'
    ],
    [';', 'Line 1, column 1: The query is empty: write a SELECT.'],
    ['SELECT title FROM courses GROUP title', "Line 1, column 33: Unexpected 'title'. Expected BY."],
    [
      'SELECT title FROM courses WHERE cost IN (SELECT 1)',
      'Line 1, column 42: Subqueries are not supported. IN takes a list of values.'
    ],
    ['SELECT title FROM courses WHERE cost = (SELECT 1)', 'Line 1, column 41: Subqueries are not supported.'],
    ['SELECT (SELECT 1) FROM courses', 'Line 1, column 9: Subqueries are not supported.'],
    [
      'SELECT title FROM courses WHERE cost > 1 > 0',
      'Line 1, column 42: Comparisons cannot be chained: join them with AND.'
    ],
    [
      'SELECT title FROM courses WHERE cost IS NULL IS NULL',
      'Line 1, column 46: Comparisons cannot be chained: join them with AND.'
    ],
    [
      "SELECT title FROM courses WHERE title LIKE 'a' LIKE 'b'",
      'Line 1, column 48: Comparisons cannot be chained: join them with AND.'
    ],
    ['SELECT title FROM courses WHERE cost IS TRUE', 'Line 1, column 41: Unexpected TRUE. Expected NULL or NOT NULL.'],
    ['SELECT title FROM courses WHERE cost IS NOT 1', 'Line 1, column 45: Unexpected 1. Expected NULL.'],
    [
      'SELECT title FROM courses WHERE title LIKE slug',
      "Line 1, column 44: LIKE takes a string pattern, such as 'abc%'."
    ],
    [
      'SELECT title FROM courses WHERE cost IN ()',
      'Line 1, column 42: IN takes a list of values: strings, numbers, TRUE, FALSE or NULL.'
    ],
    [
      'SELECT title FROM courses WHERE cost IN (cost)',
      'Line 1, column 42: IN takes a list of values: strings, numbers, TRUE, FALSE or NULL.'
    ],
    ['SELECT title FROM courses WHERE cost IN (1 2)', "Line 1, column 44: Unexpected 2. Expected ',' or ')'."],
    ['SELECT title FROM courses WHERE cost BETWEEN 1 10', 'Line 1, column 48: Unexpected 10. Expected AND.'],
    ['SELECT title FROM courses WHERE (cost > 1', "Line 1, column 42: Unexpected end of query. Expected ')'."],
    [
      'SELECT title FROM courses WHERE cost > 1)',
      "Line 1, column 41: Unexpected ')'. Expected GROUP BY, HAVING, ORDER BY, LIMIT, OFFSET or end of query."
    ],
    [
      'SELECT count(DISTINCT *) FROM courses',
      "Line 1, column 23: Unexpected '*'. Expected a column, value or expression."
    ],
    ['SELECT sum(DISTINCT cost) FROM courses', 'Line 1, column 12: DISTINCT is only supported in count(DISTINCT …).'],
    ['SELECT DISTINCT(title) FROM courses', 'Line 1, column 8: SELECT DISTINCT is not supported: use GROUP BY.'],
    ['SELECT count() FROM courses', 'Line 1, column 8: count takes *, one value, or DISTINCT and one value.'],
    ['SELECT count(a, b) FROM courses', 'Line 1, column 8: count takes *, one value, or DISTINCT and one value.'],
    ['SELECT sum(*) FROM courses', "Line 1, column 12: Unexpected '*'. Expected a column, value or expression."],
    ['SELECT now(1) FROM courses', 'Line 1, column 8: now takes no arguments.'],
    ['SELECT coalesce(a) FROM courses', 'Line 1, column 8: coalesce takes at least 2 arguments.'],
    ['SELECT round(a, 1, 2) FROM courses', 'Line 1, column 8: round takes 1 to 2 arguments.'],
    ["SELECT date_trunc('day') FROM courses", 'Line 1, column 8: date_trunc takes 2 arguments.'],
    ['SELECT lower() FROM courses', 'Line 1, column 8: lower takes 1 argument.'],
    ['SELECT lower(a b) FROM courses', "Line 1, column 16: Unexpected 'b'. Expected ',' or ')'."],
    [
      'SELECT extract(century FROM created_at) FROM courses',
      'Line 1, column 16: extract takes a field before FROM, such as extract(year FROM …). Expected year, quarter, month, week, day, dow, isodow, doy, hour, minute, second or epoch.'
    ],
    ['SELECT extract(year, created_at) FROM courses', "Line 1, column 20: Unexpected ','. Expected FROM."],
    [
      'SELECT CASE status WHEN 1 THEN 2 END FROM courses',
      'Line 1, column 13: Write CASE WHEN condition THEN value … END; CASE value WHEN … is not supported.'
    ],
    ['SELECT CASE WHEN a THEN b FROM courses', 'Line 1, column 27: Unexpected FROM. Expected WHEN, ELSE or END.'],
    ['SELECT CASE WHEN a THEN b ELSE c FROM courses', 'Line 1, column 34: Unexpected FROM. Expected END.'],
    ['SELECT CASE WHEN a b END FROM courses', "Line 1, column 20: Unexpected 'b'. Expected THEN."],
    [
      'SELECT CASE END FROM courses',
      'Line 1, column 13: Write CASE WHEN condition THEN value … END; CASE value WHEN … is not supported.'
    ],
    [
      'SELECT title FROM courses GROUP BY lower(title)',
      'Line 1, column 36: GROUP BY takes columns or select aliases. To use an expression, name it with AS in SELECT and use that name.'
    ],
    [
      'SELECT title FROM courses GROUP BY 1',
      'Line 1, column 36: GROUP BY takes columns or select aliases. To use an expression, name it with AS in SELECT and use that name.'
    ],
    [
      'SELECT title FROM courses GROUP BY cost + 1',
      'Line 1, column 36: GROUP BY takes columns or select aliases. To use an expression, name it with AS in SELECT and use that name.'
    ],
    [
      'SELECT title FROM courses ORDER BY 1',
      'Line 1, column 36: ORDER BY takes columns or select aliases. To use an expression, name it with AS in SELECT and use that name.'
    ],
    [
      'SELECT title FROM courses ORDER BY count(*) DESC',
      'Line 1, column 36: ORDER BY takes columns or select aliases. To use an expression, name it with AS in SELECT and use that name.'
    ],
    [
      'SELECT title FROM courses ORDER BY CASE WHEN a THEN 1 END',
      'Line 1, column 36: Unexpected CASE. Expected a column or select alias.'
    ],
    ['SELECT title FROM courses LIMIT 1.5', 'Line 1, column 33: LIMIT takes a whole number, such as 100.'],
    ['SELECT title FROM courses LIMIT -1', 'Line 1, column 33: LIMIT takes a whole number, such as 100.'],
    ["SELECT title FROM courses LIMIT 'all'", 'Line 1, column 33: LIMIT takes a whole number, such as 100.'],
    ['SELECT title FROM courses LIMIT 10 OFFSET x', 'Line 1, column 43: OFFSET takes a whole number, such as 100.'],
    ['SELECT INTERVAL 30 FROM courses', "Line 1, column 17: INTERVAL takes a string, such as INTERVAL '90 days'."],
    [
      'SELECT a.b.c FROM courses',
      'Line 1, column 8: Column names take at most one qualifier: the dataset or its alias.'
    ],
    ['SELECT a. FROM courses', 'Line 1, column 11: Unexpected FROM. Expected a column.'],
    ['SELECT title AS FROM courses', 'Line 1, column 17: Unexpected FROM. Expected an alias.'],
    ['SELECT +1 FROM courses', "Line 1, column 8: Unexpected '+'. Expected a column, value or expression."],
    [
      'SELECT title FROM courses WHERE NOT',
      'Line 1, column 36: Unexpected end of query. Expected a column, value or expression.'
    ],
    [
      'SELECT title FROM courses WHERE cost NOT 1',
      'Line 1, column 38: Unexpected NOT. Expected GROUP BY, HAVING, ORDER BY, LIMIT, OFFSET or end of query.'
    ]
  ])('rejects %j', (text, message) => {
    expect(errorOf(text)).toMatchObject({ code: 'QUERY_PARSE_ERROR', message });
  });

  it.each([
    ['cont(*)', 'count'],
    ['lowr(title)', 'lower'],
    ['avgg(score)', 'avg'],
    ['coalese(a, b)', 'coalesce']
  ])('rejects the unknown function in %s, suggesting %s', (call, suggestion) => {
    const error = errorOf(`SELECT ${call} FROM courses`);
    expect(error.code).toBe('QUERY_PARSE_ERROR');
    expect(error.details.suggestions?.[0]).toBe(suggestion);
    expect(error.message).toContain(`Did you mean ${suggestion}`);
  });

  it.each([
    'pg_sleep(10)',
    'version()',
    "current_setting('cio.org_id')",
    "set_config('cio.org_id', 'x', false)",
    "pg_read_file('/etc/passwd')",
    "lo_import('/etc/passwd')",
    "dblink('x', 'y')",
    'length(title)',
    'concat(title, slug)',
    'random()',
    'generate_series(1, 10)',
    'string_agg(title, x)',
    'json_agg(title)',
    'row_number()',
    'txid_current()',
    'nextval(x)',
    "query_to_xml('select 1', true, true, '')"
  ])('rejects the function %s, which is not on the allowlist', (call) => {
    const error = errorOf(`SELECT ${call} FROM courses`);
    expect(error.code).toBe('QUERY_PARSE_ERROR');
    expect(error.reason).toMatch(/^The function \w+ is not supported\.$/);
  });

  it('lists every function on the allowlist', () => {
    expect(Object.keys(CIOQL_FUNCTIONS).sort()).toEqual(
      [
        'avg',
        'coalesce',
        'count',
        'date_trunc',
        'extract',
        'lower',
        'max',
        'min',
        'now',
        'round',
        'sum',
        'upper'
      ].sort()
    );
  });

  it('rejects a third join with QUERY_LIMIT_EXCEEDED', () => {
    const error = errorOf(
      'SELECT a FROM submissions s JOIN courses c ON a = b JOIN people p ON a = b JOIN enrollments e ON a = b'
    );

    expect(error).toMatchObject({
      code: 'QUERY_LIMIT_EXCEEDED',
      message: 'Line 1, column 76: A query can join at most 2 datasets.',
      details: { limit: { name: 'joins', value: 2 } }
    });
  });

  it('rejects an IN list over the limit with QUERY_LIMIT_EXCEEDED', () => {
    const values = Array.from({ length: DATA_QUERY_LIMITS.maxInListValues + 1 }, (_, index) => index).join(', ');
    const error = errorOf(`SELECT title FROM courses WHERE cost IN (${values})`);

    expect(error).toMatchObject({
      code: 'QUERY_LIMIT_EXCEEDED',
      details: { limit: { name: 'inListValues', value: 100 } }
    });
    expect(error.reason).toBe('IN takes at most 100 values.');
  });

  it('accepts a query of exactly the node limit and rejects one node more', () => {
    // 4 nodes for SELECT, the item, the column and FROM courses; each `+ 1` adds 2 more.
    const sum = (terms: number) => `SELECT 1${' + 1'.repeat(terms)} FROM courses`;

    expect(parseQuery(sum((DATA_QUERY_LIMITS.maxAstNodes - 4) / 2)).nodeCount).toBe(DATA_QUERY_LIMITS.maxAstNodes);
    expect(errorOf(sum((DATA_QUERY_LIMITS.maxAstNodes - 4) / 2 + 1))).toMatchObject({
      code: 'QUERY_LIMIT_EXCEEDED',
      details: { limit: { name: 'astNodes', value: 500 } }
    });
  });

  it.each([
    ['parentheses', `SELECT ${'('.repeat(4_900)}1${')'.repeat(4_900)} FROM courses`],
    ['NOT', `SELECT title FROM courses WHERE ${'NOT '.repeat(2_400)}is_private`],
    ['unary minus', `SELECT ${'-'.repeat(1)}${' -'.repeat(4_900)} 1 FROM courses`],
    ['function calls', `SELECT ${'lower('.repeat(1_000)}title${')'.repeat(1_000)} FROM courses`],
    ['CASE', `SELECT ${'CASE WHEN a THEN '.repeat(300)}1${' END'.repeat(300)} FROM courses`]
  ])('stops deep nesting of %s at the node limit, before the stack runs out', (_, text) => {
    expect(text.length).toBeLessThanOrEqual(DATA_QUERY_LIMITS.maxQueryLength);
    expect(errorOf(text)).toMatchObject({ code: 'QUERY_LIMIT_EXCEEDED', details: { limit: { name: 'astNodes' } } });
  });
});
