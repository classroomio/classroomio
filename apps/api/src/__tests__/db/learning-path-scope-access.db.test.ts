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

const LEARNING_PATH_SCOPES = ['learning_path:read', 'learning_path:write'];
const SCOPES_ADDED_LATER = ['site:read', 'site:write'];
const MCP_DEFAULT_AFTER = DEFAULT_SCOPES.mcp.filter((scope: string) => !SCOPES_ADDED_LATER.includes(scope));
const OAUTH_SCOPES_AFTER = OAUTH_SCOPES.filter((scope) => !SCOPES_ADDED_LATER.includes(scope));
const RETIRED_SCOPES = [
  'course_import:draft:create',
  'course_import:draft:read',
  'course_import:draft:update',
  'course_import:draft:publish'
];
const KEY_REQUIRED = MCP_DEFAULT_AFTER.filter((scope: string) => !LEARNING_PATH_SCOPES.includes(scope));
const OAUTH_LAUNCH_API_SCOPES = [
  ...RETIRED_SCOPES,
  ...KEY_REQUIRED.filter((scope: string) => scope !== 'organization:domain:write')
];
const OAUTH_FULL_BASELINE = OAUTH_LAUNCH_API_SCOPES.filter((scope) => !RETIRED_SCOPES.includes(scope));
const OAUTH_READ_BASELINE = getReadOnlyOAuthScopes(OAUTH_FULL_BASELINE);

const FULL_CONSENT_SCOPES = [...OAUTH_LAUNCH_API_SCOPES, OFFLINE_ACCESS_SCOPE];
const READ_ONLY_CONSENT_SCOPES = [...getReadOnlyOAuthScopes(OAUTH_LAUNCH_API_SCOPES), OFFLINE_ACCESS_SCOPE];

async function runMigration(): Promise<number> {
  let changedRows = 0;

  for (const statement of readMigrationStatements('0065_learning_path_scope_access')) {
    const result = await db.execute(sql.raw(statement));
    changedRows += result.count ?? 0;
  }

  return changedRows;
}

describe.skipIf(!shouldRun)('0065 learning path scope access (database)', () => {
  const runId = randomUUID().slice(0, 8);
  const organizationId = randomUUID();
  const userIds: string[] = [];
  const clientIds: string[] = [];
  const keyIds: Record<string, string> = {};
  const consentIds: Record<string, string> = {};
  const tokenIds: Record<string, string> = {};
  const consentCreatedAt = new Map<string, number>();
  let secondRunChangedRows = -1;

  const createUser = async (label: string) => {
    const email = `${label}-${runId}@scope-access.test`;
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

  const tokenRow = async (label: string) => {
    const [row] = await db
      .select()
      .from(schema.oauthRefreshToken)
      .where(eq(schema.oauthRefreshToken.id, tokenIds[label]));

    return row;
  };

  const clients: Record<string, string> = {};

  beforeAll(async () => {
    const keyCreator = await createUser('key-creator');
    await db
      .insert(schema.organization)
      .values({ id: organizationId, name: `Scope access ${runId}`, siteName: `scope-access-${runId}` });

    await createKey('mcpBeforeRetirement', keyCreator, 'mcp', [
      ...RETIRED_SCOPES,
      ...KEY_REQUIRED,
      ...LEARNING_PATH_SCOPES
    ]);
    await createKey('mcpAfterRetirement', keyCreator, 'mcp', KEY_REQUIRED);
    await createKey('mcpLpReadOnly', keyCreator, 'mcp', [...KEY_REQUIRED, 'learning_path:read']);
    await createKey('mcpNarrow', keyCreator, 'mcp', ['course:read']);
    await createKey('publicApi', keyCreator, 'api', ['public_api:*']);

    clients.dynamic = await createClient('dynamic', [...OAUTH_LAUNCH_API_SCOPES, OFFLINE_ACCESS_SCOPE]);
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
    const fullLpReadOnlyUser = await createUser('full-lp-read-only');
    const minuteAgo = new Date(Date.now() - 60_000);

    await createConsent('full', clients.dynamic, fullUser, FULL_CONSENT_SCOPES);
    await createConsent('readOnly', clients.dynamic, readUser, READ_ONLY_CONSENT_SCOPES);
    await createConsent('fullLpReadOnly', clients.dynamic, fullLpReadOnlyUser, [
      ...FULL_CONSENT_SCOPES,
      'learning_path:read'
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
    await createRefreshToken('liveFullLpReadOnly', clients.dynamic, fullUser, [
      ...FULL_CONSENT_SCOPES,
      'learning_path:read'
    ]);
    await createRefreshToken('revoked', clients.dynamic, revokedUser, FULL_CONSENT_SCOPES, {
      revoked: minuteAgo
    });
    await createRefreshToken('expired', clients.dynamic, expiredUser, FULL_CONSENT_SCOPES, {
      expiresAt: minuteAgo
    });
    await createRefreshToken('zapier', clients.zapier, zapierUser, [...ZAPIER_OAUTH_SCOPES]);

    await runMigration();
    secondRunChangedRows = await runMigration();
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
    it('keeps a key 0059 already widened, minus the retired scopes', async () => {
      expect(new Set(await keyScopes('mcpBeforeRetirement'))).toEqual(
        new Set([...KEY_REQUIRED, ...LEARNING_PATH_SCOPES])
      );
    });

    it('gives a key created after the course import scopes were retired the learning path scopes', async () => {
      expect(new Set(await keyScopes('mcpAfterRetirement'))).toEqual(new Set(MCP_DEFAULT_AFTER));
    });

    it('leaves a key with a narrow custom list alone', async () => {
      expect(await keyScopes('mcpNarrow')).toEqual(['course:read']);
    });

    it('leaves a key holding only learning_path:read without adding write access', async () => {
      expect(await keyScopes('mcpLpReadOnly')).toEqual([...KEY_REQUIRED, 'learning_path:read']);
    });

    it('leaves public API keys alone', async () => {
      expect(await keyScopes('publicApi')).toEqual(['public_api:*']);
    });
  });

  describe('OAuth clients', () => {
    it('raises a dynamically registered client to the current catalogue and keeps its retired scopes', async () => {
      const scopes = await clientScopes(clients.dynamic);

      expect(new Set(scopes)).toEqual(new Set([...OAUTH_SCOPES_AFTER, ...RETIRED_SCOPES]));
    });

    it('leaves the Zapier client alone', async () => {
      expect(await clientScopes(clients.zapier)).toEqual([...ZAPIER_OAUTH_SCOPES]);
    });

    it('leaves an unrestricted client unrestricted', async () => {
      expect(await clientScopes(clients.unrestricted)).toBeNull();
    });

    it('leaves a client registered for read scopes only alone', async () => {
      expect(await clientScopes(clients.readOnly)).toEqual([...OAUTH_READ_BASELINE, OFFLINE_ACCESS_SCOPE]);
    });
  });

  describe('OAuth consents', () => {
    it('gives a full-access consent both learning path scopes', async () => {
      const { scopes } = await consentRow('full');

      expect(scopes).toEqual([...FULL_CONSENT_SCOPES, ...LEARNING_PATH_SCOPES]);
    });

    it('gives a full-access consent on an unrestricted client both learning path scopes', async () => {
      const { scopes } = await consentRow('unrestrictedFull');

      expect(scopes).toEqual([...FULL_CONSENT_SCOPES, ...LEARNING_PATH_SCOPES]);
    });

    it('gives a read-only consent learning_path:read only', async () => {
      const { scopes } = await consentRow('readOnly');

      expect(scopes).toEqual([...READ_ONLY_CONSENT_SCOPES, 'learning_path:read']);
    });

    it('leaves a read-only consent alone when its client does not allow learning paths', async () => {
      const { scopes } = await consentRow('readOnlyOnReadOnlyClient');

      expect(scopes).toEqual([...OAUTH_READ_BASELINE, OFFLINE_ACCESS_SCOPE]);
    });

    it('leaves a full-access consent holding only learning_path:read without adding write access', async () => {
      const { scopes } = await consentRow('fullLpReadOnly');

      expect(scopes).toEqual([...FULL_CONSENT_SCOPES, 'learning_path:read']);
    });

    it('leaves a Zapier consent alone', async () => {
      const { scopes } = await consentRow('zapier');

      expect(scopes).toEqual([...ZAPIER_OAUTH_SCOPES]);
    });

    it('keeps every consent creation time, so tokens issued before the migration stay valid', async () => {
      for (const label of Object.keys(consentIds)) {
        const { id, createdAt } = await consentRow(label);

        expect(createdAt.getTime()).toBe(consentCreatedAt.get(id));
      }
    });
  });

  describe('OAuth refresh tokens', () => {
    it('gives a live full-access token both learning path scopes', async () => {
      const { scopes } = await tokenRow('liveFull');

      expect(scopes).toEqual([...FULL_CONSENT_SCOPES, ...LEARNING_PATH_SCOPES]);
    });

    it('gives a live read-only token learning_path:read only', async () => {
      const { scopes } = await tokenRow('liveReadOnly');

      expect(scopes).toEqual([...READ_ONLY_CONSENT_SCOPES, 'learning_path:read']);
    });

    it('leaves a live full-access token holding only learning_path:read without adding write access', async () => {
      expect((await tokenRow('liveFullLpReadOnly')).scopes).toEqual([...FULL_CONSENT_SCOPES, 'learning_path:read']);
    });

    it('leaves revoked, expired, narrowed and Zapier tokens alone', async () => {
      expect((await tokenRow('revoked')).scopes).toEqual(FULL_CONSENT_SCOPES);
      expect((await tokenRow('expired')).scopes).toEqual(FULL_CONSENT_SCOPES);
      expect((await tokenRow('narrowed')).scopes).toEqual(['course:read']);
      expect((await tokenRow('zapier')).scopes).toEqual([...ZAPIER_OAUTH_SCOPES]);
    });

    it('keeps every widened token within its consent and its client', async () => {
      const widened = [
        { token: 'liveFull', consent: 'full' },
        { token: 'liveReadOnly', consent: 'readOnly' }
      ];

      for (const { token, consent } of widened) {
        const tokenScopes = (await tokenRow(token)).scopes;
        const consentScopes = (await consentRow(consent)).scopes;
        const ceiling = (await clientScopes(clients.dynamic)) ?? [];

        expect(consentScopes).toEqual(expect.arrayContaining(tokenScopes));
        expect(ceiling).toEqual(expect.arrayContaining(tokenScopes));
      }
    });
  });
});
