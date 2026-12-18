import { describe, expect, it } from 'vitest';

import { OAUTH_API_SCOPES } from '@cio/db/auth/oauth/oauth-scopes';
import {
  OFFLINE_ACCESS_SCOPE,
  getReadOnlyOAuthScopes,
  isOAuthDataChangeScope
} from '@cio/utils/constants/oauth-scopes';
import { ZOrganizationApiKeyScope } from '@cio/utils/validation/organization';

import { findStatement, findStatements, readMigrationStatements, textArrayScopesAfter } from './fixtures/migration-sql';

/**
 * OAuth grants copy their scope list when they are approved, so a scope added later reaches no existing
 * connection unless a migration widens it. These checks recompute every scope list in that SQL from the
 * TypeScript sources, and fail when a new OAuth scope ships with neither a widening nor a recorded exemption.
 *
 * `db/learning-path-scope-access.db.test.ts` runs the 0065 SQL against a real database, and
 * `db/data-migration-oauth-clients.db.test.ts` the 0072 client statement.
 */
const OAUTH_LAUNCH_SCOPES = Object.freeze([
  'course_import:draft:create',
  'course_import:draft:read',
  'course_import:draft:update',
  'course_import:draft:publish',
  'course:read',
  'course:write',
  'course:tag:write',
  'course:exercise:read',
  'course:exercise:write',
  'cohort:read',
  'cohort:write',
  'course:member:read',
  'course:member:write',
  'course:certificate:read',
  'course:certificate:write',
  'analytics:read',
  'media:write',
  'course:submission:read',
  'course:submission:write',
  'course:student:write',
  'audience:read',
  'audience:write',
  'team:read',
  'team:write',
  'organization:read',
  'organization:write'
]);

const RETIRED_SCOPES = Object.freeze([
  'course_import:draft:create',
  'course_import:draft:read',
  'course_import:draft:update',
  'course_import:draft:publish'
]);

const EXEMPT: Record<string, string> = {
  'organization:domain:write': 'Shipped before existing OAuth grants were widened; reconnect to grant it.',
  'webhook:subscription:read': 'Shipped before existing OAuth grants were widened; reconnect to grant it.',
  'webhook:subscription:write': 'Shipped before existing OAuth grants were widened; reconnect to grant it.'
};

const LEARNING_PATH_SCOPES = ['learning_path:read', 'learning_path:write'];
const MIGRATION_SCOPES = ['migration:read', 'migration:write'];

const OAUTH_FULL_BASELINE = OAUTH_LAUNCH_SCOPES.filter((scope) => !RETIRED_SCOPES.includes(scope));

/** Every key scope a connection can hold, held-back ones included, as client ceilings list them. */
const KEY_SCOPE_CATALOGUE: string[] = [
  ...ZOrganizationApiKeyScope.options.filter((scope) => scope !== 'public_api:*'),
  OFFLINE_ACCESS_SCOPE
];

// In migration order. A new widening goes at the end. `catalogue` is the client ceiling after it, `fullBaseline`
// what a full-access grant held before it, and `clientRule` which clients it widens.
const OAUTH_SCOPE_WIDENINGS = [
  {
    tag: '0065_learning_path_scope_access',
    added: LEARNING_PATH_SCOPES,
    catalogue: KEY_SCOPE_CATALOGUE.filter((scope) => !MIGRATION_SCOPES.includes(scope)),
    fullBaseline: OAUTH_FULL_BASELINE,
    clientRule: 'raises dynamically registered clients to the full current scope catalogue'
  },
  {
    tag: '0072_data_migration',
    added: MIGRATION_SCOPES,
    catalogue: KEY_SCOPE_CATALOGUE,
    fullBaseline: [...OAUTH_FULL_BASELINE, ...LEARNING_PATH_SCOPES],
    clientRule: 'widens only clients holding exactly the previous catalogue, so an explicit scope list is kept'
  }
];

const dataChangeScopes = (catalogue: string[]) =>
  [...catalogue, ...RETIRED_SCOPES].filter((scope) => scope !== OFFLINE_ACCESS_SCOPE && isOAuthDataChangeScope(scope));

describe.each(OAUTH_SCOPE_WIDENINGS)('$tag', ({ tag, added, catalogue, fullBaseline, clientRule }) => {
  const readBaseline = getReadOnlyOAuthScopes(fullBaseline);
  const dataChange = dataChangeScopes(catalogue);
  const statements = readMigrationStatements(tag);
  const clientStatement = findStatement(statements, 'UPDATE "oauth_client"');
  const [fullConsent, readOnlyConsent] = findStatements(statements, 'UPDATE "oauth_consent"');
  const [fullToken, readOnlyToken] = findStatements(statements, 'UPDATE "oauth_refresh_token"');
  const readOnlyAdded = getReadOnlyOAuthScopes(added);

  it('has one client statement, two consent statements and two refresh token statements', () => {
    expect(findStatements(statements, 'UPDATE "oauth_consent"')).toHaveLength(2);
    expect(findStatements(statements, 'UPDATE "oauth_refresh_token"')).toHaveLength(2);
  });

  it(clientRule, () => {
    if (tag === '0065_learning_path_scope_access') {
      expect(textArrayScopesAfter(clientStatement, 'unnest(')).toEqual(catalogue);
      expect(textArrayScopesAfter(clientStatement, 'WHERE "scopes" @>')).toEqual(OAUTH_FULL_BASELINE);
      expect(textArrayScopesAfter(clientStatement, 'AND NOT "scopes" @>')).toEqual(catalogue);
    } else {
      const previous = catalogue.filter((scope) => !added.includes(scope));

      expect(textArrayScopesAfter(clientStatement, 'SET "scopes" = "scopes" ||')).toEqual(added);
      expect(textArrayScopesAfter(clientStatement, 'WHERE "scopes" @>')).toEqual(previous);
      expect(textArrayScopesAfter(clientStatement, 'AND "scopes" <@')).toEqual([...previous, ...RETIRED_SCOPES]);
    }
  });

  it('gives full-access consents every new scope, only where the client allows them', () => {
    expect(textArrayScopesAfter(fullConsent, 'SET "scopes" =')).toEqual(added);
    expect(textArrayScopesAfter(fullConsent, 'client."scopes" @>')).toEqual(added);
    expect(textArrayScopesAfter(fullConsent, 'AND consent."scopes" @>')).toEqual(fullBaseline);
    expect(textArrayScopesAfter(fullConsent, 'AND NOT consent."scopes" @>')).toEqual(added);
  });

  it('gives read-only consents only the new read scopes, only where the client allows them', () => {
    expect(textArrayScopesAfter(readOnlyConsent, 'SET "scopes" =')).toEqual(readOnlyAdded);
    expect(readOnlyConsent).toContain(`'${readOnlyAdded.join(',')}' = ANY(client."scopes")`);
    expect(textArrayScopesAfter(readOnlyConsent, 'AND consent."scopes" @>')).toEqual(readBaseline);
    expect(textArrayScopesAfter(readOnlyConsent, 'AND NOT consent."scopes" &&')).toEqual(dataChange);
  });

  it('gives live full-access refresh tokens what their consent now holds', () => {
    expect(textArrayScopesAfter(fullToken, 'SET "scopes" =')).toEqual(added);
    expect(textArrayScopesAfter(fullToken, 'AND consent."scopes" @>')).toEqual(added);
    expect(textArrayScopesAfter(fullToken, 'AND token."scopes" @>')).toEqual(fullBaseline);
    expect(fullToken).toContain('token."revoked" IS NULL');
    expect(fullToken).toContain('token."expires_at" > now()');
  });

  it('gives live read-only refresh tokens only the new read scopes', () => {
    expect(textArrayScopesAfter(readOnlyToken, 'SET "scopes" =')).toEqual(readOnlyAdded);
    expect(textArrayScopesAfter(readOnlyToken, 'AND token."scopes" @>')).toEqual(readBaseline);
    expect(textArrayScopesAfter(readOnlyToken, 'AND NOT token."scopes" &&')).toEqual(dataChange);
    expect(readOnlyToken).toContain('token."revoked" IS NULL');
    expect(readOnlyToken).toContain('token."expires_at" > now()');
  });

  it('matches refresh tokens to their consent on user, client and organization', () => {
    for (const token of [fullToken, readOnlyToken]) {
      expect(token).toContain('consent."user_id" = token."user_id"');
      expect(token).toContain('consent."client_id" = token."client_id"');
      expect(token).toContain('consent."reference_id" = token."reference_id"');
    }
  });

  it('widens the client, then consents, then refresh tokens, so a token never outgrows its consent or client', () => {
    const position = (statement: string) => statements.indexOf(statement);

    expect(position(clientStatement)).toBeLessThan(position(fullConsent));
    expect(position(fullConsent)).toBeLessThan(position(readOnlyConsent));
    expect(position(readOnlyConsent)).toBeLessThan(position(fullToken));
    expect(position(fullToken)).toBeLessThan(position(readOnlyToken));
  });

  it('leaves grant timestamps and access tokens alone', () => {
    for (const statement of statements.filter((sql) => sql.includes('"oauth_'))) {
      expect(statement).not.toMatch(/created_at|updated_at/);
      expect(statement).not.toContain('oauth_access_token');
    }
  });
});

describe('0065_learning_path_scope_access', () => {
  it('gives read-only grants learning_path:read and full grants both learning path scopes', () => {
    const [widening] = OAUTH_SCOPE_WIDENINGS;

    expect(widening.added).toEqual(['learning_path:read', 'learning_path:write']);
    expect(getReadOnlyOAuthScopes(widening.added)).toEqual(['learning_path:read']);
  });

  it('skips full-access consents and refresh tokens already holding either learning path scope', () => {
    const statements = readMigrationStatements('0065_learning_path_scope_access');
    const [fullConsent] = findStatements(statements, 'UPDATE "oauth_consent"');
    const [fullToken] = findStatements(statements, 'UPDATE "oauth_refresh_token"');

    expect(textArrayScopesAfter(fullConsent, 'AND NOT consent."scopes" &&')).toEqual([
      'learning_path:read',
      'learning_path:write'
    ]);
    expect(textArrayScopesAfter(fullToken, 'AND NOT token."scopes" &&')).toEqual([
      'learning_path:read',
      'learning_path:write'
    ]);
  });
});

describe('OAuth scope coverage', () => {
  it('reaches existing connections with every OAuth scope, or records why it does not', () => {
    const widened = OAUTH_SCOPE_WIDENINGS.flatMap((widening) => widening.added);
    const uncovered = OAUTH_API_SCOPES.filter(
      (scope) => !OAUTH_LAUNCH_SCOPES.includes(scope) && !widened.includes(scope) && !(scope in EXEMPT)
    );

    expect(uncovered).toEqual([]);
  });

  it('holds the migration scopes back from OAuth until the MCP tools ship', () => {
    for (const scope of MIGRATION_SCOPES) {
      expect(OAUTH_API_SCOPES).not.toContain(scope);
    }
  });

  it('keeps every exemption current', () => {
    for (const scope of Object.keys(EXEMPT)) {
      expect(OAUTH_API_SCOPES).toContain(scope);
    }
  });
});
