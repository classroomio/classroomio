import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATIONS_DIR = join(__dirname, '../../../../../packages/db/src/migrations');

const STATEMENT_BREAKPOINT = '--> statement-breakpoint';

/**
 * The statements of migration `tag`, split on drizzle breakpoints, with `-->` comment lines dropped.
 */
export function readMigrationStatements(tag: string): string[] {
  const sql = readFileSync(join(MIGRATIONS_DIR, `${tag}.sql`), 'utf8');

  return sql
    .split(STATEMENT_BREAKPOINT)
    .map((statement) =>
      statement
        .split('\n')
        .filter((line) => !line.trimStart().startsWith('-->'))
        .join('\n')
        .trim()
    )
    .filter(Boolean);
}

/**
 * The statements that start with `prefix` and contain every one of `fragments`, in file order.
 */
export function findStatements(statements: string[], prefix: string, ...fragments: string[]): string[] {
  return statements.filter(
    (statement) => statement.startsWith(prefix) && fragments.every((fragment) => statement.includes(fragment))
  );
}

/**
 * The only statement that starts with `prefix` and contains every one of `fragments`. Throws unless exactly one does.
 */
export function findStatement(statements: string[], prefix: string, ...fragments: string[]): string {
  const matches = findStatements(statements, prefix, ...fragments);

  if (matches.length !== 1) {
    throw new Error(`expected one statement starting with ${prefix}, found ${matches.length}`);
  }

  return matches[0];
}

function indexAfter(statement: string, marker: string, from = 0): number {
  const markerIndex = statement.indexOf(marker, from);

  if (markerIndex === -1) {
    throw new Error(`expected to find ${marker} in the statement`);
  }

  return markerIndex + marker.length;
}

/**
 * The scopes in the first `'[...]'::jsonb` literal after `marker`.
 */
export function jsonbScopesAfter(statement: string, marker: string): string[] {
  const open = indexAfter(statement, '[', indexAfter(statement, marker)) - 1;
  const close = statement.indexOf(']', open);

  return JSON.parse(statement.slice(open, close + 1)) as string[];
}

/**
 * The scopes in the first `ARRAY['...']` literal after `marker`.
 */
export function textArrayScopesAfter(statement: string, marker: string): string[] {
  const open = indexAfter(statement, 'ARRAY[', indexAfter(statement, marker));
  const close = statement.indexOf(']', open);

  return statement
    .slice(open, close)
    .split(',')
    .map((item) => item.trim().replace(/^'|'$/g, ''));
}
