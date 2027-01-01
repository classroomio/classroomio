import { get } from 'svelte/store';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/environment', () => ({ browser: false, dev: true }));

vi.mock('$env/static/public', () => ({
  PUBLIC_IS_SELFHOSTED: 'false',
  PUBLIC_SERVER_URL: 'http://localhost:3002',
  PUBLIC_APP_DOMAIN: 'app.test',
  PUBLIC_BRAND_NAME: 'ClassroomIO'
}));

import { ROLE } from '@cio/utils/constants';

import { currentOrg } from './org';
import { globalStore, isCourseStaffView } from './app';

function viewerOn(input: { orgSite: boolean; roleId: number }) {
  globalStore.set({ isDark: false, isOrgSite: input.orgSite, orgSiteName: input.orgSite ? 'acme' : '' });
  currentOrg.set({ ...get(currentOrg), roleId: input.roleId });
}

describe('course staff chrome', () => {
  beforeEach(() => {
    viewerOn({ orgSite: false, roleId: ROLE.ADMIN });
  });

  it('is off for a student on the app host, where the page is not an org site', () => {
    viewerOn({ orgSite: false, roleId: ROLE.STUDENT });

    expect(get(isCourseStaffView)).toBe(false);
  });

  it('is on for an admin on the app host', () => {
    viewerOn({ orgSite: false, roleId: ROLE.ADMIN });

    expect(get(isCourseStaffView)).toBe(true);
  });

  it('is off for a teacher reading the course on the org site, which is always the student view', () => {
    viewerOn({ orgSite: true, roleId: ROLE.ADMIN });

    expect(get(isCourseStaffView)).toBe(false);
  });

  it('stays off while the viewer has no role yet, so a student never sees it first', () => {
    viewerOn({ orgSite: false, roleId: 0 });

    expect(get(isCourseStaffView)).toBe(false);
  });
});
