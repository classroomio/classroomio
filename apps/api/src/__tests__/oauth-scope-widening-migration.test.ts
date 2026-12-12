import { describe, expect, it } from 'vitest';

import { OAUTH_API_SCOPES, OAUTH_SCOPES } from '@cio/db/auth/oauth/oauth-scopes';
import { getReadOnlyOAuthScopes, isOAuthDataChangeScope } from '@cio/utils/constants/oauth-scopes';

import { findStatement, findStatements, readMigrationStatements, textArrayScopesAfter } from './fixtures/migration-sql';

/**
 * OAuth grants copy their scope list when they are approved, so a scope added later reaches no existing
 * connection unless a migration widens it. These checks recompute every scope list in that SQL from the
 * TypeScript sources, and fail when a new OAuth scope ships with neither a widening nor a recorded exemption.
 *
 * `db/learning-path-scope-access.db.test.ts` and `db/site-scope-access.db.test.ts` run the 0065 and
 * 0067 SQL against a real database.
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

// In migration order. A new widening goes at the end.
const OAUTH_SCOPE_WIDENINGS = [
  {
    tag: '0065_learning_path_scope_access',
    added: ['learning_path:read', 'learning_path:write']
  },
  {
    tag: '0067_site_builder',
    added: ['site:read', 'site:write']
  }
];

const OAUTH_FULL_BASELINE = OAUTH_LAUNCH_SCOPES.filter((scope) => !RETIRED_SCOPES.includes(scope));
const OAUTH_READ_BASELINE = getReadOnlyOAuthScopes(OAUTH_FULL_BASELINE);
const DATA_CHANGE_SCOPES = [...OAUTH_API_SCOPES, ...RETIRED_SCOPES].filter(isOAuthDataChangeScope);

function scopesAddedAfter(index: number): string[] {
  return OAUTH_SCOPE_WIDENINGS.slice(index + 1).flatMap((widening) => widening.added);
}

describe.each(OAUTH_SCOPE_WIDENINGS.map((widening, index) => ({ ...widening, index })))(
  '$tag',
  ({ tag, added, index }) => {
    const addedLater = scopesAddedAfter(index);
    const catalogue = OAUTH_SCOPES.filter((scope) => !addedLater.includes(scope));
    const dataChangeScopes = DATA_CHANGE_SCOPES.filter((scope) => !addedLater.includes(scope));
    const statements = readMigrationStatements(tag);
    const grantStatements = statements.filter((statement) => statement.startsWith('UPDATE "oauth_'));
    const clientStatement = findStatement(statements, 'UPDATE "oauth_client"');
    const [fullConsent, readOnlyConsent] = findStatements(statements, 'UPDATE "oauth_consent"');
    const [fullToken, readOnlyToken] = findStatements(statements, 'UPDATE "oauth_refresh_token"');
    const readOnlyAdded = getReadOnlyOAuthScopes(added);

    it('has one client statement, two consent statements and two refresh token statements', () => {
      expect(findStatements(statements, 'UPDATE "oauth_consent"')).toHaveLength(2);
      expect(findStatements(statements, 'UPDATE "oauth_refresh_token"')).toHaveLength(2);
    });

    it('raises dynamically registered clients to the full current scope catalogue', () => {
      expect(textArrayScopesAfter(clientStatement, 'unnest(')).toEqual(catalogue);
      expect(textArrayScopesAfter(clientStatement, 'WHERE "scopes" @>')).toEqual(OAUTH_FULL_BASELINE);
      expect(textArrayScopesAfter(clientStatement, 'AND NOT "scopes" @>')).toEqual(catalogue);
    });

    it('gives full-access consents every new scope, only where the client allows them', () => {
      expect(textArrayScopesAfter(fullConsent, 'SET "scopes" =')).toEqual(added);
      expect(textArrayScopesAfter(fullConsent, 'client."scopes" @>')).toEqual(added);
      expect(textArrayScopesAfter(fullConsent, 'AND consent."scopes" @>')).toEqual(OAUTH_FULL_BASELINE);
      expect(textArrayScopesAfter(fullConsent, 'AND NOT consent."scopes" @>')).toEqual(added);
    });

    it('gives read-only consents only the new read scopes, only where the client allows them', () => {
      expect(textArrayScopesAfter(readOnlyConsent, 'SET "scopes" =')).toEqual(readOnlyAdded);
      expect(readOnlyConsent).toContain(`'${readOnlyAdded.join(',')}' = ANY(client."scopes")`);
      expect(textArrayScopesAfter(readOnlyConsent, 'AND consent."scopes" @>')).toEqual(OAUTH_READ_BASELINE);
      expect(textArrayScopesAfter(readOnlyConsent, 'AND NOT consent."scopes" &&')).toEqual(dataChangeScopes);
    });

    it('gives live full-access refresh tokens what their consent now holds', () => {
      expect(textArrayScopesAfter(fullToken, 'SET "scopes" =')).toEqual(added);
      expect(textArrayScopesAfter(fullToken, 'AND consent."scopes" @>')).toEqual(added);
      expect(textArrayScopesAfter(fullToken, 'AND token."scopes" @>')).toEqual(OAUTH_FULL_BASELINE);
      expect(fullToken).toContain('token."revoked" IS NULL');
      expect(fullToken).toContain('token."expires_at" > now()');
    });

    it('gives live read-only refresh tokens only the new read scopes', () => {
      expect(textArrayScopesAfter(readOnlyToken, 'SET "scopes" =')).toEqual(readOnlyAdded);
      expect(textArrayScopesAfter(readOnlyToken, 'AND token."scopes" @>')).toEqual(OAUTH_READ_BASELINE);
      expect(textArrayScopesAfter(readOnlyToken, 'AND NOT token."scopes" &&')).toEqual(dataChangeScopes);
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
      for (const statement of grantStatements) {
        expect(statement).not.toMatch(/created_at|updated_at/);
        expect(statement).not.toContain('oauth_access_token');
      }
    });
  }
);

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

describe('0067_site_builder', () => {
  it('gives read-only grants site:read and full grants both site scopes', () => {
    const widening = OAUTH_SCOPE_WIDENINGS.find((entry) => entry.tag === '0067_site_builder');

    expect(widening?.added).toEqual(['site:read', 'site:write']);
    expect(getReadOnlyOAuthScopes(widening?.added ?? [])).toEqual(['site:read']);
  });

  it('skips full-access consents and refresh tokens already holding either site scope', () => {
    const statements = readMigrationStatements('0067_site_builder');
    const [fullConsent] = findStatements(statements, 'UPDATE "oauth_consent"');
    const [fullToken] = findStatements(statements, 'UPDATE "oauth_refresh_token"');

    expect(textArrayScopesAfter(fullConsent, 'AND NOT consent."scopes" &&')).toEqual(['site:read', 'site:write']);
    expect(textArrayScopesAfter(fullToken, 'AND NOT token."scopes" &&')).toEqual(['site:read', 'site:write']);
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

  it('keeps every exemption current', () => {
    for (const scope of Object.keys(EXEMPT)) {
      expect(OAUTH_API_SCOPES).toContain(scope);
    }
  });
});
