import { describe, expect, it } from 'vitest';

import {
  buildOAuthAuthorizeUrl,
  getOAuthConsentPageQuery,
  getOAuthQuery,
  getOAuthResource,
  hasOfflineAccess,
  isOAuthAuthorizationQuery,
  parseOAuthScopeParam,
  summarizeOAuthScopes
} from './oauth-scopes';

describe('summarizeOAuthScopes', () => {
  it('collapses scopes of the same area and keeps the highest access', () => {
    const summary = summarizeOAuthScopes(['course:read', 'course:write', 'course:tag:write']);

    expect(summary).toEqual([{ group: 'courses', access: 'write' }]);
  });

  it('reports read-only areas as read', () => {
    expect(summarizeOAuthScopes(['team:read', 'analytics:read', 'webhook:read'])).toEqual([
      { group: 'team', access: 'read' },
      { group: 'analytics', access: 'read' },
      { group: 'webhooks', access: 'read' }
    ]);
  });

  it('keeps nested course areas apart from the course scopes', () => {
    const summary = summarizeOAuthScopes([
      'course:read',
      'course:exercise:write',
      'course:member:read',
      'course:student:write',
      'course:certificate:read',
      'course:submission:read'
    ]);

    expect(summary).toEqual([
      { group: 'courses', access: 'read' },
      { group: 'exercises', access: 'write' },
      { group: 'course_members', access: 'write' },
      { group: 'certificates', access: 'read' },
      { group: 'submissions', access: 'read' }
    ]);
  });

  it('lists the site scopes as their own area with the highest access', () => {
    expect(summarizeOAuthScopes(['site:read'])).toEqual([{ group: 'site', access: 'read' }]);
    expect(summarizeOAuthScopes(['site:read', 'site:write'])).toEqual([{ group: 'site', access: 'write' }]);
  });

  it('reports learning path access as its own area', () => {
    expect(summarizeOAuthScopes(['learning_path:read'])).toEqual([{ group: 'learning_paths', access: 'read' }]);
    expect(summarizeOAuthScopes(['learning_path:read', 'learning_path:write'])).toEqual([
      { group: 'learning_paths', access: 'write' }
    ]);
  });

  it('ignores scopes that are not an area, such as offline_access', () => {
    expect(summarizeOAuthScopes(['offline_access', 'openid'])).toEqual([]);
  });
});

describe('oauth query helpers', () => {
  it('splits the scope parameter on spaces', () => {
    expect(parseOAuthScopeParam('course:read offline_access')).toEqual(['course:read', 'offline_access']);
    expect(parseOAuthScopeParam(null)).toEqual([]);
  });

  it('detects offline access', () => {
    expect(hasOfflineAccess(['offline_access'])).toBe(true);
    expect(hasOfflineAccess(['course:read'])).toBe(false);
  });

  it('only treats signed authorization queries as OAuth requests', () => {
    expect(isOAuthAuthorizationQuery(new URLSearchParams('client_id=abc&sig=xyz'))).toBe(true);
    expect(isOAuthAuthorizationQuery(new URLSearchParams('client_id=abc'))).toBe(false);
    expect(isOAuthAuthorizationQuery(new URLSearchParams('redirect=/courses'))).toBe(false);
  });

  it('rebuilds the authorize URL from the current query', () => {
    expect(getOAuthQuery('?client_id=abc&sig=xyz')).toBe('client_id=abc&sig=xyz');
    expect(buildOAuthAuthorizeUrl('?client_id=abc&sig=xyz')).toBe('/api/auth/oauth2/authorize?client_id=abc&sig=xyz');
  });

  it('extracts the resource parameter from oauth query', () => {
    expect(getOAuthResource(new URLSearchParams('resource=http%3A%2F%2Flocalhost%3A3002%2Fpublic-api%2Fv1'))).toBe(
      'http://localhost:3002/public-api/v1'
    );
    expect(getOAuthResource(new URLSearchParams('client_id=abc'))).toBeUndefined();
  });

  it('reads the signed query from a consent page url', () => {
    const origin = 'https://app.classroomio.com';

    expect(getOAuthConsentPageQuery('/oauth/consent?client_id=abc&sig=xyz', origin)).toBe('client_id=abc&sig=xyz');
    expect(getOAuthConsentPageQuery(`${origin}/oauth/consent?client_id=abc&sig=xyz`, origin)).toBe(
      'client_id=abc&sig=xyz'
    );
  });

  it('treats a callback url as a final redirect, not a consent page', () => {
    const origin = 'https://app.classroomio.com';

    expect(getOAuthConsentPageQuery('https://zapier.com/oauth/return/?code=abc&state=xyz', origin)).toBeNull();
    expect(getOAuthConsentPageQuery('/oauth/consent?error=access_denied', origin)).toBeNull();
  });
});
