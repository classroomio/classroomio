import { get } from 'svelte/store';
import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/environment', () => ({ browser: true, dev: false }));
vi.mock('$env/static/public', () => ({ PUBLIC_IS_SELFHOSTED: 'false' }));

import { currentOrg, currentOrgId } from './org';
import { profile, profileId } from './user';

function countNotifications(subscribe: (run: (value: unknown) => void) => () => void) {
  const values: unknown[] = [];
  const unsubscribe = subscribe((value) => values.push(value));

  return {
    values,
    unsubscribe
  };
}

describe('currentOrgId', () => {
  it('does not notify when an account refresh sets the same organization again', () => {
    currentOrg.update((org) => ({ ...org, id: 'org-1', name: 'Academy' }));
    const orgIdListener = countNotifications(currentOrgId.subscribe);

    currentOrg.set({ ...get(currentOrg), name: 'Academy renamed' });
    currentOrg.set({ ...get(currentOrg) });

    expect(orgIdListener.values).toEqual(['org-1']);
    orgIdListener.unsubscribe();
  });

  it('notifies when the organization changes', () => {
    currentOrg.update((org) => ({ ...org, id: 'org-1' }));
    const orgIdListener = countNotifications(currentOrgId.subscribe);

    currentOrg.update((org) => ({ ...org, id: 'org-2' }));

    expect(orgIdListener.values).toEqual(['org-1', 'org-2']);
    orgIdListener.unsubscribe();
  });
});

describe('profileId', () => {
  it('only notifies when the profile id changes', () => {
    profile.update((current) => ({ ...current, id: 'profile-1' }));
    const profileIdListener = countNotifications(profileId.subscribe);

    profile.set({ ...get(profile), fullname: 'Elon Gates' });
    profile.update((current) => ({ ...current, id: 'profile-2' }));

    expect(profileIdListener.values).toEqual(['profile-1', 'profile-2']);
    profileIdListener.unsubscribe();
  });
});
