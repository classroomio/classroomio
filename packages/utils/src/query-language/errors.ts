import type { DataQueryLanguageLimit, DataQueryScope } from '../constants/data-query';

/** A place in the query text. `line` and `column` count from 1; `offset` counts characters from 0. */
export type SourcePosition = { offset: number; line: number; column: number };

export type QueryLanguageErrorCode =
  | 'QUERY_PARSE_ERROR'
  | 'QUERY_INVALID'
  | 'QUERY_UNKNOWN_DATASET'
  | 'QUERY_UNKNOWN_COLUMN'
  | 'QUERY_INVALID_JOIN'
  | 'QUERY_COLUMN_FORBIDDEN'
  | 'QUERY_LIMIT_EXCEEDED';

export type QueryLanguageErrorDetails = {
  position?: SourcePosition;
  expected?: string[];
  suggestions?: string[];
  limit?: { name: DataQueryLanguageLimit; value: number };
  requiredScope?: DataQueryScope;
  allowedKeys?: string[];
};

/**
 * Every error the parser and validator raise. The message is safe to show: it quotes only the caller's own query and
 * names from the catalog.
 */
export class QueryLanguageError extends Error {
  override readonly name = 'QueryLanguageError';

  constructor(
    readonly code: QueryLanguageErrorCode,
    readonly reason: string,
    readonly details: QueryLanguageErrorDetails = {}
  ) {
    super(formatMessage(reason, details));
  }

  /** The error as the API returns it. */
  toJSON() {
    return {
      success: false as const,
      error: this.message,
      code: this.code,
      line: this.details.position?.line,
      column: this.details.position?.column,
      expected: this.details.expected,
      suggestions: this.details.suggestions,
      limit: this.details.limit,
      requiredScope: this.details.requiredScope,
      allowedKeys: this.details.allowedKeys
    };
  }
}

function formatMessage(reason: string, details: QueryLanguageErrorDetails): string {
  const parts = [
    details.position ? `Line ${details.position.line}, column ${details.position.column}: ${reason}` : reason
  ];

  if (details.expected?.length) parts.push(`Expected ${listWords(details.expected, 'or')}.`);
  if (details.suggestions?.length) parts.push(`Did you mean ${listWords(details.suggestions, 'or')}?`);

  return parts.join(' ');
}

export function listWords(words: readonly string[], conjunction: 'and' | 'or'): string {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} ${conjunction} ${words[words.length - 1]}`;
}

/** The query breaks the grammar. */
export function parseError(reason: string, position: SourcePosition, expected?: string[]): QueryLanguageError {
  return new QueryLanguageError('QUERY_PARSE_ERROR', reason, { position, expected });
}

/** The query parses but does not make sense: a type mismatch, a grouping mistake or a clash of names. */
export function invalidError(reason: string, position: SourcePosition): QueryLanguageError {
  return new QueryLanguageError('QUERY_INVALID', reason, { position });
}
