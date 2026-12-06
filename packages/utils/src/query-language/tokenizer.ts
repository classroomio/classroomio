import { DATA_QUERY_LIMITS } from '../constants/data-query';
import { parseError, QueryLanguageError, type SourcePosition } from './errors';

export type TokenKind = 'identifier' | 'keyword' | 'number' | 'string' | 'operator' | 'punctuation' | 'end';

export type Token = {
  kind: TokenKind;
  /** Keywords in upper case, identifiers in lower case, strings unescaped, `<>` as `!=`, everything else as written. */
  value: string;
  position: SourcePosition;
};

/** Reserved words of the v1 grammar. None of them can name a dataset, column or alias. */
export const KEYWORDS = new Set([
  'SELECT',
  'FROM',
  'WHERE',
  'GROUP',
  'BY',
  'HAVING',
  'ORDER',
  'ASC',
  'DESC',
  'LIMIT',
  'OFFSET',
  'JOIN',
  'INNER',
  'LEFT',
  'OUTER',
  'ON',
  'AS',
  'AND',
  'OR',
  'NOT',
  'IN',
  'BETWEEN',
  'IS',
  'NULL',
  'LIKE',
  'ILIKE',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
  'DISTINCT',
  'TRUE',
  'FALSE',
  'INTERVAL'
]);

/** Words that change data or the session. A query containing one, outside a string, is refused wherever it appears. */
export const WRITE_KEYWORDS = new Set([
  'INSERT',
  'UPDATE',
  'DELETE',
  'MERGE',
  'UPSERT',
  'TRUNCATE',
  'DROP',
  'CREATE',
  'ALTER',
  'RENAME',
  'GRANT',
  'REVOKE',
  'COPY',
  'CALL',
  'DO',
  'EXECUTE',
  'EXEC',
  'PREPARE',
  'DEALLOCATE',
  'SET',
  'RESET',
  'LOCK',
  'VACUUM',
  'ANALYZE',
  'REINDEX',
  'CLUSTER',
  'REFRESH',
  'COMMENT',
  'LISTEN',
  'NOTIFY',
  'UNLISTEN',
  'DISCARD',
  'CHECKPOINT',
  'BEGIN',
  'COMMIT',
  'ROLLBACK',
  'ABORT',
  'SAVEPOINT',
  'INTO',
  'RETURNING'
]);

/** SQL the v1 grammar leaves out, with what to say instead of "unexpected word". */
const UNSUPPORTED_KEYWORDS: Record<string, string> = {
  WITH: 'WITH (common table expressions) is not supported.',
  RECURSIVE: 'WITH RECURSIVE is not supported.',
  UNION: 'UNION is not supported: send one SELECT.',
  INTERSECT: 'INTERSECT is not supported: send one SELECT.',
  EXCEPT: 'EXCEPT is not supported: send one SELECT.',
  OVER: 'Window functions (OVER) are not supported.',
  PARTITION: 'Window functions (PARTITION BY) are not supported.',
  WINDOW: 'Window functions (WINDOW) are not supported.',
  FILTER: 'Aggregate FILTER clauses are not supported: use CASE WHEN inside the aggregate.',
  WITHIN: 'Ordered-set aggregates (WITHIN GROUP) are not supported.',
  CAST: 'Casts are not supported.',
  EXISTS: 'Subqueries (EXISTS) are not supported.',
  ANY: 'Subqueries and arrays (ANY) are not supported: use IN (…) with values.',
  SOME: 'Subqueries and arrays (SOME) are not supported: use IN (…) with values.',
  ALL: 'ALL is not supported.',
  ARRAY: 'Arrays are not supported.',
  ROW: 'Row constructors are not supported.',
  VALUES: 'VALUES lists are not supported.',
  TABLE: 'TABLE is not supported: write SELECT … FROM a dataset.',
  ONLY: 'ONLY is not supported.',
  LATERAL: 'LATERAL is not supported.',
  RIGHT: 'Only INNER JOIN and LEFT JOIN are supported.',
  FULL: 'Only INNER JOIN and LEFT JOIN are supported.',
  CROSS: 'Only INNER JOIN and LEFT JOIN are supported.',
  NATURAL: 'Only INNER JOIN and LEFT JOIN are supported, with ON.',
  USING: 'Write the join condition with ON, for example ON a.course_id = b.course_id.',
  FETCH: 'FETCH is not supported: use LIMIT.',
  FOR: 'Locking clauses (FOR …) are not supported.',
  TABLESAMPLE: 'TABLESAMPLE is not supported.',
  NULLS: 'NULLS FIRST and NULLS LAST are not supported.',
  SIMILAR: 'SIMILAR TO is not supported: use LIKE or ILIKE.',
  ESCAPE: 'LIKE … ESCAPE is not supported.',
  COLLATE: 'COLLATE is not supported.',
  OVERLAPS: 'OVERLAPS is not supported.'
};

/** Whether the tokenizer refuses the word as a name: a keyword, a write keyword or an unsupported keyword. */
export function isReservedWord(word: string): boolean {
  const upper = word.toUpperCase();
  return (
    KEYWORDS.has(upper) ||
    WRITE_KEYWORDS.has(upper) ||
    Object.prototype.hasOwnProperty.call(UNSUPPORTED_KEYWORDS, upper)
  );
}

const WHITESPACE = new Set([' ', '\t', '\n', '\r']);

function isIdentifierStart(char: string): boolean {
  return (char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z') || char === '_';
}

function isDigit(char: string): boolean {
  return char >= '0' && char <= '9';
}

function isIdentifierPart(char: string): boolean {
  return isIdentifierStart(char) || isDigit(char);
}

function describeCharacter(text: string, offset: number): string {
  const code = text.codePointAt(offset) ?? 0;
  const name = `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
  if (code < 0x20 || code === 0x7f) return `character ${name}`;
  return code > 0x7e ? `'${String.fromCodePoint(code)}' (${name})` : `'${String.fromCodePoint(code)}'`;
}

/**
 * Splits a CIOQL query into tokens. Fails on anything outside the v1 grammar's alphabet: comments, `;` anywhere but at
 * the very end, quoted identifiers, casts, parameters, string prefixes, and write or unsupported keywords.
 */
export function tokenize(text: string): Token[] {
  if (text.length > DATA_QUERY_LIMITS.maxQueryLength) {
    throw new QueryLanguageError(
      'QUERY_LIMIT_EXCEEDED',
      `The query is ${text.length} characters long; the limit is ${DATA_QUERY_LIMITS.maxQueryLength}.`,
      { limit: { name: 'queryLength', value: DATA_QUERY_LIMITS.maxQueryLength } }
    );
  }

  const tokens: Token[] = [];
  let offset = 0;
  let line = 1;
  let lineStart = 0;

  const positionAt = (at: number): SourcePosition => ({ offset: at, line, column: at - lineStart + 1 });
  let endPosition: SourcePosition | undefined;

  while (offset < text.length) {
    const char = text[offset]!;
    const next = text[offset + 1] ?? '';
    const position = positionAt(offset);

    if (WHITESPACE.has(char)) {
      if (char === '\n') {
        line++;
        lineStart = offset + 1;
      }
      offset++;
      continue;
    }

    if ((char === '-' && next === '-') || (char === '/' && next === '*')) {
      throw parseError('Comments are not allowed.', position);
    }
    if (char === ';') {
      let end = offset + 1;
      while (end < text.length && WHITESPACE.has(text[end]!)) {
        if (text[end] === '\n') {
          line++;
          lineStart = end + 1;
        }
        end++;
      }
      if (end < text.length) throw parseError("Nothing can follow ';': send one query.", positionAt(end));
      endPosition = position;
      break;
    }
    if (char === '"' || char === '`') {
      throw parseError(
        'Quoted identifiers are not supported: write dataset and column names without quotes.',
        position
      );
    }
    if (char === ':' && next === ':') throw parseError("Casts ('::') are not supported.", position);
    if (char === '$' || char === '?')
      throw parseError('Parameters are not supported: write values in the query.', position);

    if (isIdentifierStart(char)) {
      let end = offset + 1;
      while (end < text.length && isIdentifierPart(text[end]!)) end++;
      const word = text.slice(offset, end);
      const upper = word.toUpperCase();

      if (text[end] === "'" || (text[end] === '&' && (text[end + 1] === "'" || text[end + 1] === '"'))) {
        throw parseError(`String prefixes such as ${word}'…' are not supported: write a plain '…' string.`, position);
      }
      if (WRITE_KEYWORDS.has(upper)) {
        throw parseError(`CIOQL is read-only: ${upper} is not allowed.`, position);
      }
      if (upper in UNSUPPORTED_KEYWORDS) throw parseError(UNSUPPORTED_KEYWORDS[upper]!, position);

      tokens.push(
        KEYWORDS.has(upper)
          ? { kind: 'keyword', value: upper, position }
          : { kind: 'identifier', value: word.toLowerCase(), position }
      );
      offset = end;
      continue;
    }

    if (isDigit(char)) {
      let end = offset + 1;
      while (end < text.length && isDigit(text[end]!)) end++;
      if (text[end] === '.' && isDigit(text[end + 1] ?? '')) {
        end += 2;
        while (end < text.length && isDigit(text[end]!)) end++;
      }
      if (end < text.length && (isIdentifierPart(text[end]!) || text[end] === '.')) {
        throw parseError(
          'Invalid number: write digits with an optional decimal part, such as 42 or 2.5.',
          positionAt(offset)
        );
      }

      tokens.push({ kind: 'number', value: text.slice(offset, end), position });
      offset = end;
      continue;
    }

    if (char === "'") {
      let value = '';
      let end = offset + 1;
      let closed = false;

      while (end < text.length) {
        const current = text[end]!;
        if (current === "'") {
          if (text[end + 1] === "'") {
            value += "'";
            end += 2;
            continue;
          }
          closed = true;
          end++;
          break;
        }
        if (current === '\n') {
          line++;
          lineStart = end + 1;
        }
        value += current;
        end++;
      }

      if (!closed) throw parseError('This string is never closed: add the ending quote.', position);

      tokens.push({ kind: 'string', value, position });
      offset = end;
      continue;
    }

    const pair = char + next;
    if (pair === '||') throw parseError("String concatenation ('||') is not supported.", position);
    if (pair === '!=' || pair === '<>' || pair === '<=' || pair === '>=') {
      tokens.push({ kind: 'operator', value: pair === '<>' ? '!=' : pair, position });
      offset += 2;
      continue;
    }
    if (char === '=' || char === '<' || char === '>' || char === '+' || char === '-' || char === '*' || char === '/') {
      tokens.push({ kind: 'operator', value: char, position });
      offset++;
      continue;
    }
    if (char === '(' || char === ')' || char === ',' || char === '.') {
      tokens.push({ kind: 'punctuation', value: char, position });
      offset++;
      continue;
    }

    throw parseError(`Unexpected ${describeCharacter(text, offset)}.`, position);
  }

  tokens.push({ kind: 'end', value: '', position: endPosition ?? positionAt(offset) });
  return tokens;
}
