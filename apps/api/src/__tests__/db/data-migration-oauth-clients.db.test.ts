import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { OAUTH_SCOPES } from '@cio/db/auth/oauth/oauth-scopes';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { OFFLINE_ACCESS_SCOPE } from '@cio/utils/constants/oauth-scopes';

import { findStatement, readMigrationStatements } from '../fixtures/migration-sql';

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('TEST_DATABASE_URL is required: these tests guard OAuth scopes and must not skip');
}

const MIGRATION_SCOPES = ['migration:read', 'migration:write'];
const RETIRED_SCOPES = [
  'course_import:draft:create',
  'course_import:draft:read',
  'course_import:draft:update',
  'course_import:draft:publish'
];
const EXPLICIT_FULL_LIST = OAUTH_SCOPES.filter(
  (scope) =>
    !['organization:domain:write', 'learning_path:read', 'learning_path:write'].includes(scope) &&
    !scope.startsWith('webhook:')
);

const clientStatement = findStatement(readMigrationStatements('0072_data_migration'), 'UPDATE "oauth_client"');

describe('0072 OAuth client widening (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const clients = {
    baseline: `baseline-${runId}`,
    baselineWithRetired: `baseline-retired-${runId}`,
    explicitFull: `explicit-full-${runId}`,
    explicitNarrow: `explicit-narrow-${runId}`,
    unrestricted: `unrestricted-${runId}`
  };
  const scopesOf = async (clientId: string) =>
    (await db.select().from(schema.oauthClient).where(eq(schema.oauthClient.clientId, clientId)))[0]!.scopes;

  beforeAll(async () => {
    await db.insert(schema.oauthClient).values(
      (
        [
          [clients.baseline, [...OAUTH_SCOPES]],
          [clients.baselineWithRetired, [...OAUTH_SCOPES, ...RETIRED_SCOPES]],
          [clients.explicitFull, EXPLICIT_FULL_LIST],
          [clients.explicitNarrow, ['course:read', OFFLINE_ACCESS_SCOPE]],
          [clients.unrestricted, null]
        ] as Array<[string, string[] | null]>
      ).map(([clientId, scopes]) => ({ clientId, scopes, redirectUris: ['https://client.test/callback'] }))
    );
    await db.execute(sql.raw(clientStatement));
    await db.execute(sql.raw(clientStatement));
  });

  afterAll(async () => {
    await db.delete(schema.oauthClient).where(inArray(schema.oauthClient.clientId, Object.values(clients)));
  });

  it('gives a client holding exactly the dynamic registration catalogue the migration scopes, once', async () => {
    expect(await scopesOf(clients.baseline)).toEqual([...OAUTH_SCOPES, ...MIGRATION_SCOPES]);
    expect(await scopesOf(clients.baselineWithRetired)).toEqual([
      ...OAUTH_SCOPES,
      ...RETIRED_SCOPES,
      ...MIGRATION_SCOPES
    ]);
  });

  it('leaves a client created with its own scope list alone, even one holding the full launch baseline', async () => {
    expect(await scopesOf(clients.explicitFull)).toEqual(EXPLICIT_FULL_LIST);
    expect(await scopesOf(clients.explicitNarrow)).toEqual(['course:read', OFFLINE_ACCESS_SCOPE]);
  });

  it('leaves an unrestricted client unrestricted', async () => {
    expect(await scopesOf(clients.unrestricted)).toBeNull();
  });
});
