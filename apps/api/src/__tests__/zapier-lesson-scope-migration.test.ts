import { describe, expect, it } from 'vitest';

import { getReadOnlyOAuthScopes, isOAuthDataChangeScope } from '@cio/utils/constants/oauth-scopes';
import { ZAPIER_OAUTH_SCOPES } from '@cio/utils/constants/zapier';

import { findStatement, readMigrationStatements, textArrayScopesAfter } from './fixtures/migration-sql';

/**
 * The scopes the ClassroomIO Zapier app 1.0.0 requested. Every Zapier connection approved before 1.1.0 holds this
 * list, or its read-only subset.
 */
const ZAPIER_1_0_SCOPES = Object.freeze([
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
]);

const ADDED_IN_1_1 = ZAPIER_OAUTH_SCOPES.filter((scope) => !ZAPIER_1_0_SCOPES.includes(scope));

describe('0072_zapier_lesson_scopes', () => {
  const statements = readMigrationStatements('0072_zapier_lesson_scopes');
  const clientStatement = findStatement(statements, 'UPDATE "oauth_client"');
  const consentStatement = findStatement(statements, 'UPDATE "oauth_consent"');
  const tokenStatement = findStatement(statements, 'UPDATE "oauth_refresh_token"');

  it('adds the scopes the 1.1.0 lesson actions need, which only change data', () => {
    expect(ADDED_IN_1_1).toEqual(['course:write', 'media:write']);
    expect(ADDED_IN_1_1.every(isOAuthDataChangeScope)).toBe(true);
    expect(getReadOnlyOAuthScopes(ADDED_IN_1_1)).toEqual([]);
  });

  it('raises only the configured Zapier client that still holds the 1.0.0 list', () => {
    expect(clientStatement).toContain(`"client_id" = current_setting('app.zapier_oauth_client_id', true)`);
    expect(clientStatement).not.toContain(`"name" = 'Zapier'`);
    expect(textArrayScopesAfter(clientStatement, 'SET "scopes" =')).toEqual(ADDED_IN_1_1);
    expect(textArrayScopesAfter(clientStatement, 'AND "scopes" @>')).toEqual(ZAPIER_1_0_SCOPES);
    expect(textArrayScopesAfter(clientStatement, 'AND NOT "scopes" &&')).toEqual(ADDED_IN_1_1);
  });

  it('gives full-access Zapier consents the new scopes once the client allows them', () => {
    expect(consentStatement).toContain(`client."client_id" = current_setting('app.zapier_oauth_client_id', true)`);
    expect(consentStatement).not.toContain(`"name" = 'Zapier'`);
    expect(textArrayScopesAfter(consentStatement, 'SET "scopes" =')).toEqual(ADDED_IN_1_1);
    expect(textArrayScopesAfter(consentStatement, 'client."scopes" @>')).toEqual(ADDED_IN_1_1);
    expect(textArrayScopesAfter(consentStatement, 'AND consent."scopes" @>')).toEqual(ZAPIER_1_0_SCOPES);
    expect(textArrayScopesAfter(consentStatement, 'AND NOT consent."scopes" &&')).toEqual(ADDED_IN_1_1);
  });

  it('gives live full-access refresh tokens what their consent now holds', () => {
    expect(tokenStatement).toContain(`client."client_id" = current_setting('app.zapier_oauth_client_id', true)`);
    expect(tokenStatement).not.toContain(`"name" = 'Zapier'`);
    expect(textArrayScopesAfter(tokenStatement, 'SET "scopes" =')).toEqual(ADDED_IN_1_1);
    expect(textArrayScopesAfter(tokenStatement, 'AND consent."scopes" @>')).toEqual(ADDED_IN_1_1);
    expect(textArrayScopesAfter(tokenStatement, 'AND token."scopes" @>')).toEqual(ZAPIER_1_0_SCOPES);
    expect(tokenStatement).toContain('consent."user_id" = token."user_id"');
    expect(tokenStatement).toContain('consent."client_id" = token."client_id"');
    expect(tokenStatement).toContain('consent."reference_id" = token."reference_id"');
    expect(tokenStatement).toContain('token."revoked" IS NULL');
    expect(tokenStatement).toContain('token."expires_at" > now()');
  });

  it('widens the client, then consents, then refresh tokens, and leaves timestamps and access tokens alone', () => {
    expect(statements).toEqual([clientStatement, consentStatement, tokenStatement]);

    for (const statement of statements) {
      expect(statement).not.toMatch(/created_at|updated_at/);
      expect(statement).not.toContain('oauth_access_token');
    }
  });
});
