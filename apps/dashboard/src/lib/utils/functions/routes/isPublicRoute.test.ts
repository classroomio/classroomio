import { describe, expect, it } from 'vitest';
import { isPublicRoute, isPublicRouteId } from './isPublicRoute';

describe('isPublicRoute', () => {
  it('allows public kb pages on the org site', () => {
    expect(isPublicRoute('/kb')).toBe(true);
    expect(isPublicRoute('/kb/instructor-playbook')).toBe(true);
  });

  it('keeps the kb workspace behind sign in', () => {
    expect(isPublicRoute('/org/acme/kb')).toBe(false);
    expect(isPublicRoute('/org/acme/kb/8f000000-2000-4000-8000-000000000001')).toBe(false);
  });
});

describe('isPublicRouteId', () => {
  it('allows the help site at its chosen address', () => {
    expect(isPublicRouteId('/(org-site)/[kbSitePath=kbSitePath]')).toBe(true);
    expect(isPublicRouteId('/(org-site)/[kbSitePath=kbSitePath]/[slug]')).toBe(true);
  });

  it('keeps other routes to their path rules', () => {
    expect(isPublicRouteId('/(app)/org/[slug]/kb')).toBe(false);
    expect(isPublicRouteId(null)).toBe(false);
  });
});
