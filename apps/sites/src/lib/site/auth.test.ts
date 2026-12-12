import { describe, expect, it } from 'vitest';

import { buildAuthPresentation } from './auth';

const session = { user: { id: 'u1', name: 'Ada', email: 'ada@example.com', image: null }, orgRoles: { org1: 3 } };

describe('buildAuthPresentation', () => {
  it('reserves the header space while the session loads', () => {
    const result = buildAuthPresentation({ status: 'loading', session: null, organizationId: 'org1' });

    expect(result.authAction.loading).toBe(true);
    expect(result.learnerAccount).toBeUndefined();
  });

  it('links anonymous visitors to the login page on the same host', () => {
    const result = buildAuthPresentation({ status: 'anonymous', session: null, organizationId: 'org1' });

    expect(result.authAction).toEqual({ label: 'Sign in', href: '/login' });
    expect(result.learnerAccount).toBeUndefined();
  });

  it('sends members to the learner area with course shortcuts', () => {
    const result = buildAuthPresentation({ status: 'signed-in', session, organizationId: 'org1' });

    expect(result.authAction.href).toBe('/student-home');
    expect(result.learnerAccount?.items.map((item) => item.href)).toEqual([
      '/lms',
      '/lms/certificates',
      '/lms/settings'
    ]);
  });

  it('offers non-members the join flow and only account settings', () => {
    const result = buildAuthPresentation({ status: 'signed-in', session, organizationId: 'other-org' });

    expect(result.authAction.href).toBe('/join-academy');
    expect(result.learnerAccount?.items.map((item) => item.href)).toEqual(['/lms/settings']);
    expect(result.learnerAccount?.note).toBeTruthy();
  });
});
