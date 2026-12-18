import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { getReadOnlyOAuthScopes } from '@cio/utils/constants/oauth-scopes';
import { ZAPIER_OAUTH_SCOPES } from '@cio/utils/constants/zapier';

import { readMigrationStatements } from '../fixtures/migration-sql';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const ZAPIER_1_0_SCOPES = [
  'offline_access',
  'audience:read',
  'audience:write',
  'course:read',
  'course:member:read',
  'course:member:write',
  'course:student:write',
  'course:certificate:read',
  'cohort:read',
  'cohort:write',
  'webhook:subscription:read',
  'webhook:subscription:write'
];
const ZAPIER_1_0_READ_ONLY = getReadOnlyOAuthScopes(ZAPIER_1_0_SCOPES);
const LESSON_SCOPES = ['course:write', 'media:write'];

async function runMigration(clientId: string): Promise<number> {
  let changedRows = 0;

  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.zapier_oauth_client_id', ${clientId}, true)`);

    for (const statement of readMigrationStatements('0072_zapier_lesson_scopes')) {
      const result = await tx.execute(sql.raw(statement));
      changedRows += result.count ?? 0;
    }
  });

  return changedRows;
}

describe.skipIf(!shouldRun)('0071 Zapier lesson scopes (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const organizationId = randomUUID();
  const userIds: string[] = [];
  const clientIds: string[] = [];
  const consentIds: Record<string, string> = {};
  const consentCreatedAt: Record<string, number> = {};
  const tokenIds: Record<string, string> = {};
  const clients: Record<string, string> = {};
  let secondRunChangedRows = -1;

  const createUser = async (label: string) => {
    const [row] = await db
      .insert(schema.user)
      .values({ name: label, email: `${label}-${runId}@zapier-scopes.test`, emailVerified: true })
      .returning();
    userIds.push(row.id);

    return row.id;
  };

  const createClient = async (label: string, name: string, scopes: string[]) => {
    const clientId = `${label}-${runId}`;
    await db.insert(schema.oauthClient).values({ clientId, name, scopes, redirectUris: ['https://client.test/cb'] });
    clientIds.push(clientId);
    clients[label] = clientId;
  };

  const createConsent = async (label: string, clientId: string, userId: string, scopes: string[]) => {
    const [row] = await db
      .insert(schema.oauthConsent)
      .values({ clientId, userId, referenceId: organizationId, scopes, createdAt: new Date(Date.now() - 60_000) })
      .returning();
    consentIds[label] = row.id;
    consentCreatedAt[label] = row.createdAt.getTime();
  };

  const createRefreshToken = async (
    label: string,
    clientId: string,
    userId: string,
    scopes: string[],
    options: { expiresAt?: Date; revoked?: Date } = {}
  ) => {
    const [row] = await db
      .insert(schema.oauthRefreshToken)
      .values({
        token: `${label}-${runId}-${randomUUID()}`,
        clientId,
        userId,
        referenceId: organizationId,
        scopes,
        expiresAt: options.expiresAt ?? new Date(Date.now() + 24 * 60 * 60 * 1000),
        revoked: options.revoked
      })
      .returning();
    tokenIds[label] = row.id;
  };

  const clientScopes = async (label: string) => {
    const [row] = await db
      .select({ scopes: schema.oauthClient.scopes })
      .from(schema.oauthClient)
      .where(eq(schema.oauthClient.clientId, clients[label]));

    return row.scopes;
  };

  const consentRow = async (label: string) => {
    const [row] = await db.select().from(schema.oauthConsent).where(eq(schema.oauthConsent.id, consentIds[label]));

    return row;
  };

  const tokenScopes = async (label: string) => {
    const [row] = await db
      .select({ scopes: schema.oauthRefreshToken.scopes })
      .from(schema.oauthRefreshToken)
      .where(eq(schema.oauthRefreshToken.id, tokenIds[label]));

    return row.scopes;
  };

  beforeAll(async () => {
    await createClient('zapier', 'Zapier', ZAPIER_1_0_SCOPES);
    await createClient('other', 'Zapier', ZAPIER_1_0_SCOPES);

    const fullUser = await createUser('full');
    const readOnlyUser = await createUser('read-only');
    const expiredUser = await createUser('expired');
    const otherUser = await createUser('other');

    await createConsent('full', clients.zapier, fullUser, ZAPIER_1_0_SCOPES);
    await createConsent('readOnly', clients.zapier, readOnlyUser, ZAPIER_1_0_READ_ONLY);
    await createConsent('expired', clients.zapier, expiredUser, ZAPIER_1_0_SCOPES);
    await createConsent('other', clients.other, otherUser, ZAPIER_1_0_SCOPES);

    await createRefreshToken('full', clients.zapier, fullUser, ZAPIER_1_0_SCOPES);
    await createRefreshToken('revoked', clients.zapier, fullUser, ZAPIER_1_0_SCOPES, { revoked: new Date() });
    await createRefreshToken('readOnly', clients.zapier, readOnlyUser, ZAPIER_1_0_READ_ONLY);
    await createRefreshToken('expired', clients.zapier, expiredUser, ZAPIER_1_0_SCOPES, {
      expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000)
    });
    await createRefreshToken('other', clients.other, otherUser, ZAPIER_1_0_SCOPES);

    await runMigration(clients.zapier);
    secondRunChangedRows = await runMigration(clients.zapier);
  });

  afterAll(async () => {
    await db.delete(schema.oauthRefreshToken).where(inArray(schema.oauthRefreshToken.clientId, clientIds));
    await db.delete(schema.oauthConsent).where(inArray(schema.oauthConsent.clientId, clientIds));
    await db.delete(schema.oauthClient).where(inArray(schema.oauthClient.clientId, clientIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  it('raises the Zapier client to the 1.1.0 scope list', async () => {
    expect(new Set(await clientScopes('zapier'))).toEqual(new Set(ZAPIER_OAUTH_SCOPES));
  });

  it('gives a full-access connection the lesson scopes on its consent and live refresh token', async () => {
    const consent = await consentRow('full');

    expect(new Set(consent.scopes)).toEqual(new Set(ZAPIER_OAUTH_SCOPES));
    expect(consent.createdAt.getTime()).toBe(consentCreatedAt.full);
    expect(new Set(await tokenScopes('full'))).toEqual(new Set(ZAPIER_OAUTH_SCOPES));
  });

  it('leaves a read-only connection read-only', async () => {
    expect((await consentRow('readOnly')).scopes).toEqual(ZAPIER_1_0_READ_ONLY);
    expect(await tokenScopes('readOnly')).toEqual(ZAPIER_1_0_READ_ONLY);
  });

  it('skips revoked and expired refresh tokens', async () => {
    expect(await tokenScopes('revoked')).toEqual(ZAPIER_1_0_SCOPES);
    expect(await tokenScopes('expired')).toEqual(ZAPIER_1_0_SCOPES);
    expect((await consentRow('expired')).scopes).toEqual(expect.arrayContaining(LESSON_SCOPES));
  });

  it('leaves another OAuth client named Zapier and its connections alone', async () => {
    expect(await clientScopes('other')).toEqual(ZAPIER_1_0_SCOPES);
    expect((await consentRow('other')).scopes).toEqual(ZAPIER_1_0_SCOPES);
    expect(await tokenScopes('other')).toEqual(ZAPIER_1_0_SCOPES);
  });

  it('changes nothing when it runs a second time', () => {
    expect(secondRunChangedRows).toBe(0);
  });
});
