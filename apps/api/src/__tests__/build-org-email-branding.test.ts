import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ activePlan: vi.fn() }));

vi.mock('@cio/db/drizzle', () => ({ db: {} }));
vi.mock('@cio/db/queries/organization/organization', () => ({ getActiveOrganizationPlan: mocks.activePlan }));

import { buildOrgEmailBranding } from '@cio/db/queries/organization/branding';

const org = { id: 'org-1', name: 'Acme', avatarUrl: null, theme: 'rose' };

describe('buildOrgEmailBranding', () => {
  beforeEach(() => {
    delete process.env.PUBLIC_IS_SELFHOSTED;
    mocks.activePlan.mockReset();
  });

  it('returns undefined without an organization and reads no plan', async () => {
    await expect(buildOrgEmailBranding(undefined)).resolves.toBeUndefined();
    expect(mocks.activePlan).not.toHaveBeenCalled();
  });

  it('keeps the ClassroomIO footer on a plan without remove-branding', async () => {
    mocks.activePlan.mockResolvedValue({ planName: 'BASIC' });

    const branding = await buildOrgEmailBranding(org);

    expect(branding).toMatchObject({ orgName: 'Acme', canRemoveBranding: false });
    expect(mocks.activePlan).toHaveBeenCalledWith('org-1', expect.anything());
  });

  it('lets a plan with remove-branding hide the footer', async () => {
    mocks.activePlan.mockResolvedValue({ planName: 'GROWTH' });

    await expect(buildOrgEmailBranding(org)).resolves.toMatchObject({ canRemoveBranding: true });
  });

  it('keeps the footer and still builds the branding when the plan lookup fails', async () => {
    mocks.activePlan.mockRejectedValue(new Error('db down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(buildOrgEmailBranding(org)).resolves.toMatchObject({ orgName: 'Acme', canRemoveBranding: false });
  });
});
