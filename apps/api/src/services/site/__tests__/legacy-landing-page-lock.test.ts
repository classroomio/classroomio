import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isOrganizationSitePublished: vi.fn(),
  setOrganizationSiteBuilderEnabled: vi.fn(),
  getOrganizationById: vi.fn(),
  getOrCreateSite: vi.fn()
}));

vi.mock('@cio/db/queries/site', () => ({
  isOrganizationSitePublished: mocks.isOrganizationSitePublished,
  setOrganizationSiteBuilderEnabled: mocks.setOrganizationSiteBuilderEnabled
}));
vi.mock('@cio/db/queries/organization', () => ({ getOrganizationById: mocks.getOrganizationById }));
vi.mock('../site', () => ({ getOrCreateSite: mocks.getOrCreateSite }));

import { ErrorCodes } from '@api/utils/errors';
import {
  assertLegacyLandingPageUnlocked,
  assertLegacyLandingPageWritable,
  enableSiteBuilderService
} from '../enablement';

const storedLandingPage = { theme: 'minimal', hero: { heading: 'Hello' } };

describe('legacy landing page lock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrganizationById.mockResolvedValue({ id: 'org-1', landingpage: storedLandingPage });
  });

  it('allows any write while the site is unpublished', async () => {
    mocks.isOrganizationSitePublished.mockResolvedValue(false);

    await expect(assertLegacyLandingPageWritable('org-1', { theme: 'bold' })).resolves.toBeUndefined();
  });

  it('answers SITE_LANDING_PAGE_LOCKED (409) for a changed landing page once the site is published', async () => {
    mocks.isOrganizationSitePublished.mockResolvedValue(true);

    await expect(assertLegacyLandingPageWritable('org-1', { theme: 'bold' })).rejects.toMatchObject({
      code: ErrorCodes.SITE_LANDING_PAGE_LOCKED,
      statusCode: 409
    });
  });

  it('allows re-sending the stored landing page after publish', async () => {
    mocks.isOrganizationSitePublished.mockResolvedValue(true);

    await expect(assertLegacyLandingPageWritable('org-1', structuredClone(storedLandingPage))).resolves.toBeUndefined();
  });
});

describe('assertLegacyLandingPageUnlocked', () => {
  it('allows a field write while the site is unpublished', async () => {
    mocks.isOrganizationSitePublished.mockResolvedValue(false);

    await expect(assertLegacyLandingPageUnlocked('org-1')).resolves.toBeUndefined();
  });

  it('answers SITE_LANDING_PAGE_LOCKED (409) once the site is published', async () => {
    mocks.isOrganizationSitePublished.mockResolvedValue(true);

    await expect(assertLegacyLandingPageUnlocked('org-1')).rejects.toMatchObject({
      code: ErrorCodes.SITE_LANDING_PAGE_LOCKED,
      statusCode: 409
    });
  });
});

describe('enableSiteBuilderService', () => {
  it('creates the site and then sets the org flag', async () => {
    mocks.getOrCreateSite.mockResolvedValue({ id: 'site-1' });

    const result = await enableSiteBuilderService('org-1', { copy: { catalogHeading: 'Cours' } });

    expect(mocks.getOrCreateSite).toHaveBeenCalledWith('org-1', { catalogHeading: 'Cours' });
    expect(mocks.setOrganizationSiteBuilderEnabled).toHaveBeenCalledWith('org-1', true);
    expect(result).toEqual({ enabled: true });
  });
});
