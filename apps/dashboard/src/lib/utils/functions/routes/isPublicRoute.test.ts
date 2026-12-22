import { describe, expect, it } from 'vitest';
import { isPublicRoute } from './isPublicRoute';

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
