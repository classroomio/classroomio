import { describe, expect, it } from 'vitest';

import { DATA_QUERY_LIMITS } from '../src/constants/data-query';
import { QueryLanguageError } from '../src/query-language/errors';
import { tokenize, WRITE_KEYWORDS } from '../src/query-language/tokenizer';

function errorOf(text: string): QueryLanguageError {
  try {
    tokenize(text);
  } catch (error) {
    if (error instanceof QueryLanguageError) return error;
    throw error;
  }
  throw new Error(`Expected ${JSON.stringify(text)} to be rejected`);
}

const kinds = (text: string) => tokenize(text).map((token) => [token.kind, token.value]);

describe('CIOQL tokenizer', () => {
  it('reads <> as !=', () => {
    expect(kinds('a <> b')).toEqual([
      ['identifier', 'a'],
      ['operator', '!='],
      ['identifier', 'b'],
      ['end', '']
    ]);
    expect(tokenize('a <> b')[1]!.position).toEqual({ offset: 2, line: 1, column: 3 });
  });

  it.each(['SELECT title FROM courses;', 'SELECT title FROM courses ;', 'SELECT title FROM courses;  \n\t '])(
    'accepts one ; at the very end of %j',
    (text) => {
      expect(kinds(text)).toEqual(kinds('SELECT title FROM courses'));
    }
  );

  it('splits a query into keywords, identifiers, operators, punctuation, numbers and strings', () => {
    expect(kinds("SELECT c.title, count(*) FROM courses c WHERE c.cost >= 2.5 AND c.status != 'ACTIVE'")).toEqual([
      ['keyword', 'SELECT'],
      ['identifier', 'c'],
      ['punctuation', '.'],
      ['identifier', 'title'],
      ['punctuation', ','],
      ['identifier', 'count'],
      ['punctuation', '('],
      ['operator', '*'],
      ['punctuation', ')'],
      ['keyword', 'FROM'],
      ['identifier', 'courses'],
      ['identifier', 'c'],
      ['keyword', 'WHERE'],
      ['identifier', 'c'],
      ['punctuation', '.'],
      ['identifier', 'cost'],
      ['operator', '>='],
      ['number', '2.5'],
      ['keyword', 'AND'],
      ['identifier', 'c'],
      ['punctuation', '.'],
      ['identifier', 'status'],
      ['operator', '!='],
      ['string', 'ACTIVE'],
      ['end', '']
    ]);
  });

  it('reads keywords in any case, and identifiers in lower case', () => {
    expect(kinds('select Title fRoM Courses')).toEqual([
      ['keyword', 'SELECT'],
      ['identifier', 'title'],
      ['keyword', 'FROM'],
      ['identifier', 'courses'],
      ['end', '']
    ]);
  });

  it('reads every operator of the grammar', () => {
    expect(kinds('= != < <= > >= + - * /').map(([, value]) => value)).toEqual([
      '=',
      '!=',
      '<',
      '<=',
      '>',
      '>=',
      '+',
      '-',
      '*',
      '/',
      ''
    ]);
  });

  it('unescapes doubled quotes, and keeps write words inside strings as data', () => {
    expect(kinds("'it''s' 'DROP TABLE x; -- /*' ''")).toEqual([
      ['string', "it's"],
      ['string', 'DROP TABLE x; -- /*'],
      ['string', ''],
      ['end', '']
    ]);
  });

  it('gives each token its line and column, counting lines inside strings', () => {
    const tokens = tokenize("SELECT\n  title,\n  'two\nlines' x\nFROM courses");

    expect(tokens.map((token) => [token.value, token.position.line, token.position.column])).toEqual([
      ['SELECT', 1, 1],
      ['title', 2, 3],
      [',', 2, 8],
      ['two\nlines', 3, 3],
      ['x', 4, 8],
      ['FROM', 5, 1],
      ['courses', 5, 6],
      ['', 5, 13]
    ]);
  });

  it('reads integers and decimals', () => {
    expect(kinds('0 42 2.5 100.00')).toEqual([
      ['number', '0'],
      ['number', '42'],
      ['number', '2.5'],
      ['number', '100.00'],
      ['end', '']
    ]);
  });

  it.each(['1e5', '12abc', '1.2.3', '0x1F', '3.'])('rejects the number %s', (text) => {
    expect(errorOf(text)).toMatchObject({
      code: 'QUERY_PARSE_ERROR',
      message: 'Line 1, column 1: Invalid number: write digits with an optional decimal part, such as 42 or 2.5.'
    });
  });

  it.each([
    ['SELECT title -- all', 'Line 1, column 14: Comments are not allowed.'],
    ['SELECT /* x */ title', 'Line 1, column 8: Comments are not allowed.'],
    [
      'SELECT title FROM courses; SELECT title FROM courses',
      "Line 1, column 28: Nothing can follow ';': send one query."
    ],
    ['SELECT title FROM courses;;', "Line 1, column 27: Nothing can follow ';': send one query."],
    ['SELECT title FROM courses; ;', "Line 1, column 28: Nothing can follow ';': send one query."],
    ['SELECT title FROM courses;\nDROP TABLE course', "Line 2, column 1: Nothing can follow ';': send one query."],
    ['SELECT title FROM courses; -- done', "Line 1, column 28: Nothing can follow ';': send one query."],
    ['SELECT title; FROM courses', "Line 1, column 15: Nothing can follow ';': send one query."],
    [
      'SELECT "title" FROM courses',
      'Line 1, column 8: Quoted identifiers are not supported: write dataset and column names without quotes.'
    ],
    [
      'SELECT `title` FROM courses',
      'Line 1, column 8: Quoted identifiers are not supported: write dataset and column names without quotes.'
    ],
    ['SELECT cost::text FROM courses', "Line 1, column 12: Casts ('::') are not supported."],
    ['SELECT $1', 'Line 1, column 8: Parameters are not supported: write values in the query.'],
    ['SELECT $$x$$', 'Line 1, column 8: Parameters are not supported: write values in the query.'],
    ['SELECT ?', 'Line 1, column 8: Parameters are not supported: write values in the query.'],
    ["SELECT E'\\x41'", "Line 1, column 8: String prefixes such as E'…' are not supported: write a plain '…' string."],
    ["SELECT U&'x'", "Line 1, column 8: String prefixes such as U'…' are not supported: write a plain '…' string."],
    ["SELECT x'1F'", "Line 1, column 8: String prefixes such as x'…' are not supported: write a plain '…' string."],
    ["SELECT a || 'b'", "Line 1, column 10: String concatenation ('||') is not supported."],
    ['SELECT 5 % 2', "Line 1, column 10: Unexpected '%'."],
    ['SELECT a # b', "Line 1, column 10: Unexpected '#'."],
    ['SELECT a[1]', "Line 1, column 9: Unexpected '['."],
    ['SELECT a ~ b', "Line 1, column 10: Unexpected '~'."],
    ['SELECT !a', "Line 1, column 8: Unexpected '!'."],
    ['SELECT titlé', "Line 1, column 12: Unexpected 'é' (U+00E9)."],
    ['SELECT 😀', "Line 1, column 8: Unexpected '😀' (U+1F600)."],
    ['SELECT title', "Line 1, column 7: Unexpected ' ' (U+00A0)."],
    ['SELECT \u0000', 'Line 1, column 8: Unexpected character U+0000.'],
    ["SELECT 'open", 'Line 1, column 8: This string is never closed: add the ending quote.']
  ])('rejects %j', (text, message) => {
    expect(errorOf(text)).toMatchObject({ code: 'QUERY_PARSE_ERROR', message });
  });

  it.each([...WRITE_KEYWORDS])('rejects the write keyword %s anywhere outside a string', (word) => {
    for (const text of [`${word} courses`, `SELECT title FROM courses WHERE ${word.toLowerCase()} = 1`]) {
      expect(errorOf(text).message).toMatch(new RegExp(`: CIOQL is read-only: ${word} is not allowed\\.$`));
    }
  });

  it.each([
    ['WITH x AS (SELECT 1) SELECT * FROM x', 'WITH (common table expressions) is not supported.'],
    ['SELECT a FROM b UNION SELECT a FROM c', 'UNION is not supported: send one SELECT.'],
    ['SELECT a FROM b INTERSECT SELECT a FROM c', 'INTERSECT is not supported: send one SELECT.'],
    ['SELECT a FROM b EXCEPT SELECT a FROM c', 'EXCEPT is not supported: send one SELECT.'],
    ['SELECT rank() OVER (ORDER BY a) FROM b', 'Window functions (OVER) are not supported.'],
    [
      'SELECT count(*) FILTER (WHERE a) FROM b',
      'Aggregate FILTER clauses are not supported: use CASE WHEN inside the aggregate.'
    ],
    ['SELECT CAST(a AS text) FROM b', 'Casts are not supported.'],
    ['SELECT a FROM b WHERE EXISTS (SELECT 1)', 'Subqueries (EXISTS) are not supported.'],
    ['SELECT a FROM b WHERE a = ANY (x)', 'Subqueries and arrays (ANY) are not supported: use IN (…) with values.'],
    ['SELECT a FROM b RIGHT JOIN c ON a = a', 'Only INNER JOIN and LEFT JOIN are supported.'],
    ['SELECT a FROM b FULL JOIN c ON a = a', 'Only INNER JOIN and LEFT JOIN are supported.'],
    ['SELECT a FROM b CROSS JOIN c', 'Only INNER JOIN and LEFT JOIN are supported.'],
    ['SELECT a FROM b RIGHT OUTER JOIN c ON a = a', 'Only INNER JOIN and LEFT JOIN are supported.'],
    ['SELECT a FROM b FULL OUTER JOIN c ON a = a', 'Only INNER JOIN and LEFT JOIN are supported.'],
    ['SELECT a FROM b JOIN c USING (a)', 'Write the join condition with ON, for example ON a.course_id = b.course_id.'],
    ['SELECT a FROM b ORDER BY a NULLS LAST', 'NULLS FIRST and NULLS LAST are not supported.'],
    ['SELECT a FROM b FOR UPDATE', 'Locking clauses (FOR …) are not supported.'],
    ['SELECT a FROM b FETCH FIRST 1 ROWS ONLY', 'FETCH is not supported: use LIMIT.'],
    ['SELECT a FROM LATERAL b', 'LATERAL is not supported.'],
    ['VALUES (1)', 'VALUES lists are not supported.'],
    ['TABLE courses', 'TABLE is not supported: write SELECT … FROM a dataset.']
  ])('rejects %j with a reason', (text, reason) => {
    expect(errorOf(text).reason).toBe(reason);
  });

  it('accepts a query of exactly the length limit and rejects one character more', () => {
    const select = 'SELECT title FROM courses WHERE title = ';
    const fill = (length: number) => `${select}'${'x'.repeat(length - select.length - 2)}'`;

    expect(() => tokenize(fill(DATA_QUERY_LIMITS.maxQueryLength))).not.toThrow();
    expect(errorOf(fill(DATA_QUERY_LIMITS.maxQueryLength + 1))).toMatchObject({
      code: 'QUERY_LIMIT_EXCEEDED',
      message: 'The query is 10001 characters long; the limit is 10000.',
      details: { limit: { name: 'queryLength', value: 10_000 } }
    });
  });
});
