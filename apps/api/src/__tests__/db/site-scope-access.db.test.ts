import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DEFAULT_SCOPES } from '@api/services/organization/automation-key';
import { OAUTH_SCOPES } from '@cio/db/auth/oauth/oauth-scopes';
import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import { getReadOnlyOAuthScopes, OFFLINE_ACCESS_SCOPE } from '@cio/utils/constants/oauth-scopes';
import { ZAPIER_OAUTH_SCOPES } from '@cio/utils/constants/zapier';

import { readMigrationStatements } from '../fixtures/migration-sql';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

const SITE_SCOPES = ['site:read', 'site:write'];
const LEARNING_PATH_SCOPES = ['learning_path:read', 'learning_path:write'];
const RETIRED_SCOPES = [
  'course_import:draft:create',
  'course_import:draft:read',
  'course_import:draft:update',
  'course_import:draft:publish'
];
const KEY_REQUIRED = DEFAULT_SCOPES.mcp.filter((scope: string) => !SITE_SCOPES.includes(scope));
const OAUTH_FULL_BASELINE = KEY_REQUIRED.filter(
  (scope: string) => scope !== 'organization:domain:write' && !LEARNING_PATH_SCOPES.includes(scope)
);
const OAUTH_READ_BASELINE = getReadOnlyOAuthScopes(OAUTH_FULL_BASELINE);
const CLIENT_SCOPES_BEFORE = [...OAUTH_SCOPES.filter((scope) => !SITE_SCOPES.includes(scope)), ...RETIRED_SCOPES];

const FULL_CONSENT_SCOPES = [...OAUTH_FULL_BASELINE, ...LEARNING_PATH_SCOPES, OFFLINE_ACCESS_SCOPE];
const READ_ONLY_CONSENT_SCOPES = [...OAUTH_READ_BASELINE, 'learning_path:read', OFFLINE_ACCESS_SCOPE];

/**
 * Runs the grant updates of 0067. The test database already holds its tables, so the DDL is skipped.
 */
async function runGrantUpdates(): Promise<number> {
  let changedRows = 0;
  const updates = readMigrationStatements('0067_site_builder').filter((statement) => statement.startsWith('UPDATE'));

  for (const statement of updates) {
    const result = await db.execute(sql.raw(statement));
    changedRows += result.count ?? 0;
  }

  return changedRows;
}

describe.skipIf(!shouldRun)('0067 site scope access (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const organizationId = randomUUID();
  const userIds: string[] = [];
  const clientIds: string[] = [];
  const clients: Record<string, string> = {};
  const keyIds: Record<string, string> = {};
  const consentIds: Record<string, string> = {};
  const tokenIds: Record<string, string> = {};
  const consentCreatedAt = new Map<string, number>();
  let secondRunChangedRows = -1;

  const createUser = async (label: string) => {
    const email = `${label}-${runId}@site-scope-access.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db.insert(schema.profile).values({ id: userRow.id, fullname: label, username: `${label}-${runId}`, email });
    userIds.push(userRow.id);

    return userRow.id;
  };

  const createClient = async (label: string, scopes: string[] | null) => {
    const clientId = `${label}-${runId}`;
    await db.insert(schema.oauthClient).values({ clientId, scopes, redirectUris: ['https://client.test/callback'] });
    clientIds.push(clientId);

    return clientId;
  };

  const createKey = async (label: string, creatorId: string, type: 'mcp' | 'api', scopes: string[]) => {
    const [row] = await db
      .insert(schema.organizationApiKey)
      .values({
        organizationId,
        createdByProfileId: creatorId,
        type,
        label,
        secretPrefix: `${label}-${runId}`.slice(0, 32),
        secretHash: randomUUID(),
        scopes
      })
      .returning();
    keyIds[label] = row.id;
  };

  const createConsent = async (label: string, clientId: string, userId: string, scopes: string[]) => {
    const createdAt = new Date(Date.now() - 60_000);
    const [row] = await db
      .insert(schema.oauthConsent)
      .values({ clientId, userId, referenceId: organizationId, scopes, createdAt })
      .returning();
    consentIds[label] = row.id;
    consentCreatedAt.set(row.id, row.createdAt.getTime());
  };

  const createRefreshToken = async (
    label: string,
    clientId: string,
    userId: string,
    scopes: string[],
    options: { expiresAt?: Date; revoked?: Date } = {}
  ) => {
    const expiresAt = options.expiresAt ?? new Date(Date.now() + 24 * 60 * 60 * 1000);
    const [row] = await db
      .insert(schema.oauthRefreshToken)
      .values({
        token: `${label}-${runId}-${randomUUID()}`,
        clientId,
        userId,
        referenceId: organizationId,
        scopes,
        expiresAt,
        revoked: options.revoked
      })
      .returning();
    tokenIds[label] = row.id;
  };

  const keyScopes = async (label: string) => {
    const [row] = await db
      .select({ scopes: schema.organizationApiKey.scopes })
      .from(schema.organizationApiKey)
      .where(eq(schema.organizationApiKey.id, keyIds[label]));

    return row.scopes;
  };

  const clientScopes = async (clientId: string) => {
    const [row] = await db
      .select({ scopes: schema.oauthClient.scopes })
      .from(schema.oauthClient)
      .where(eq(schema.oauthClient.clientId, clientId));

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
    const keyCreator = await createUser('key-creator');
    await db
      .insert(schema.organization)
      .values({ id: organizationId, name: `Site scope access ${runId}`, siteName: `site-scope-access-${runId}` });

    await createKey('mcpDefault', keyCreator, 'mcp', KEY_REQUIRED);
    await createKey('mcpSiteReadOnly', keyCreator, 'mcp', [...KEY_REQUIRED, 'site:read']);
    await createKey('mcpNarrow', keyCreator, 'mcp', ['course:read']);
    await createKey('publicApi', keyCreator, 'api', ['public_api:*']);

    clients.dynamic = await createClient('dynamic', CLIENT_SCOPES_BEFORE);
    clients.zapier = await createClient('zapier', [...ZAPIER_OAUTH_SCOPES]);
    clients.unrestricted = await createClient('unrestricted', null);
    clients.readOnly = await createClient('read-only', [...OAUTH_READ_BASELINE, OFFLINE_ACCESS_SCOPE]);

    const fullUser = await createUser('full');
    const readUser = await createUser('read');
    const readOnlyClientUser = await createUser('read-only-client');
    const zapierUser = await createUser('zapier');
    const unrestrictedUser = await createUser('unrestricted');
    const revokedUser = await createUser('revoked');
    const expiredUser = await createUser('expired');
    const fullSiteReadOnlyUser = await createUser('full-site-read-only');
    const minuteAgo = new Date(Date.now() - 60_000);

    await createConsent('full', clients.dynamic, fullUser, FULL_CONSENT_SCOPES);
    await createConsent('readOnly', clients.dynamic, readUser, READ_ONLY_CONSENT_SCOPES);
    await createConsent('fullSiteReadOnly', clients.dynamic, fullSiteReadOnlyUser, [
      ...FULL_CONSENT_SCOPES,
      'site:read'
    ]);
    await createConsent('readOnlyOnReadOnlyClient', clients.readOnly, readOnlyClientUser, [
      ...OAUTH_READ_BASELINE,
      OFFLINE_ACCESS_SCOPE
    ]);
    await createConsent('zapier', clients.zapier, zapierUser, [...ZAPIER_OAUTH_SCOPES]);
    await createConsent('unrestrictedFull', clients.unrestricted, unrestrictedUser, FULL_CONSENT_SCOPES);
    await createConsent('revoked', clients.dynamic, revokedUser, FULL_CONSENT_SCOPES);
    await createConsent('expired', clients.dynamic, expiredUser, FULL_CONSENT_SCOPES);

    await createRefreshToken('liveFull', clients.dynamic, fullUser, FULL_CONSENT_SCOPES);
    await createRefreshToken('narrowed', clients.dynamic, fullUser, ['course:read']);
    await createRefreshToken('liveReadOnly', clients.dynamic, readUser, READ_ONLY_CONSENT_SCOPES);
    await createRefreshToken('liveFullSiteReadOnly', clients.dynamic, fullSiteReadOnlyUser, [
      ...FULL_CONSENT_SCOPES,
      'site:read'
    ]);
    await createRefreshToken('revoked', clients.dynamic, revokedUser, FULL_CONSENT_SCOPES, { revoked: minuteAgo });
    await createRefreshToken('expired', clients.dynamic, expiredUser, FULL_CONSENT_SCOPES, { expiresAt: minuteAgo });
    await createRefreshToken('zapier', clients.zapier, zapierUser, [...ZAPIER_OAUTH_SCOPES]);

    await runGrantUpdates();
    secondRunChangedRows = await runGrantUpdates();
  });

  afterAll(async () => {
    await db.delete(schema.oauthRefreshToken).where(inArray(schema.oauthRefreshToken.clientId, clientIds));
    await db.delete(schema.oauthConsent).where(inArray(schema.oauthConsent.clientId, clientIds));
    await db.delete(schema.oauthClient).where(inArray(schema.oauthClient.clientId, clientIds));
    await db.delete(schema.organizationApiKey).where(eq(schema.organizationApiKey.organizationId, organizationId));
    await db.delete(schema.organization).where(eq(schema.organization.id, organizationId));
    await db.delete(schema.profile).where(inArray(schema.profile.id, userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, userIds));
  });

  it('changes nothing when it runs a second time', () => {
    expect(secondRunChangedRows).toBe(0);
  });

  describe('MCP and API keys', () => {
    it('gives a key holding the previous default both site scopes', async () => {
      expect(new Set(await keyScopes('mcpDefault'))).toEqual(new Set(DEFAULT_SCOPES.mcp));
    });

    it('leaves a key holding only site:read without adding write access', async () => {
      expect(await keyScopes('mcpSiteReadOnly')).toEqual([...KEY_REQUIRED, 'site:read']);
    });

    it('leaves a narrow key and a public API key alone', async () => {
      expect(await keyScopes('mcpNarrow')).toEqual(['course:read']);
      expect(await keyScopes('publicApi')).toEqual(['public_api:*']);
    });
  });

  describe('OAuth clients', () => {
    it('raises a dynamically registered client to the current catalogue', async () => {
      expect(new Set(await clientScopes(clients.dynamic))).toEqual(new Set([...OAUTH_SCOPES, ...RETIRED_SCOPES]));
    });

    it('leaves the Zapier, unrestricted and read-only clients alone', async () => {
      expect(await clientScopes(clients.zapier)).toEqual([...ZAPIER_OAUTH_SCOPES]);
      expect(await clientScopes(clients.unrestricted)).toBeNull();
      expect(await clientScopes(clients.readOnly)).toEqual([...OAUTH_READ_BASELINE, OFFLINE_ACCESS_SCOPE]);
    });
  });

  describe('OAuth consents', () => {
    it('gives full-access consents both site scopes', async () => {
      expect((await consentRow('full')).scopes).toEqual([...FULL_CONSENT_SCOPES, ...SITE_SCOPES]);
      expect((await consentRow('unrestrictedFull')).scopes).toEqual([...FULL_CONSENT_SCOPES, ...SITE_SCOPES]);
    });

    it('gives a read-only consent site:read only', async () => {
      expect((await consentRow('readOnly')).scopes).toEqual([...READ_ONLY_CONSENT_SCOPES, 'site:read']);
    });

    it('leaves consents the migration must not widen alone', async () => {
      expect((await consentRow('fullSiteReadOnly')).scopes).toEqual([...FULL_CONSENT_SCOPES, 'site:read']);
      expect((await consentRow('readOnlyOnReadOnlyClient')).scopes).toEqual([
        ...OAUTH_READ_BASELINE,
        OFFLINE_ACCESS_SCOPE
      ]);
      expect((await consentRow('zapier')).scopes).toEqual([...ZAPIER_OAUTH_SCOPES]);
    });

    it('keeps every consent creation time, so tokens issued before the migration stay valid', async () => {
      for (const label of Object.keys(consentIds)) {
        const { id, createdAt } = await consentRow(label);

        expect(createdAt.getTime()).toBe(consentCreatedAt.get(id));
      }
    });
  });

  describe('OAuth refresh tokens', () => {
    it('gives live tokens what their consent now holds', async () => {
      expect(await tokenScopes('liveFull')).toEqual([...FULL_CONSENT_SCOPES, ...SITE_SCOPES]);
      expect(await tokenScopes('liveReadOnly')).toEqual([...READ_ONLY_CONSENT_SCOPES, 'site:read']);
    });

    it('leaves revoked, expired, narrowed, site-read-only and Zapier tokens alone', async () => {
      expect(await tokenScopes('revoked')).toEqual(FULL_CONSENT_SCOPES);
      expect(await tokenScopes('expired')).toEqual(FULL_CONSENT_SCOPES);
      expect(await tokenScopes('narrowed')).toEqual(['course:read']);
      expect(await tokenScopes('liveFullSiteReadOnly')).toEqual([...FULL_CONSENT_SCOPES, 'site:read']);
      expect(await tokenScopes('zapier')).toEqual([...ZAPIER_OAUTH_SCOPES]);
    });
  });
});
