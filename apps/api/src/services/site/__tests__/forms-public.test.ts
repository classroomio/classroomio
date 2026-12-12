import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireSite: vi.fn(),
  requireSitePage: vi.fn(),
  isSitePaidOrg: vi.fn(),
  assertAssetsBelongToOrg: vi.fn(),
  getSitePageWithOrganization: vi.fn(),
  getOrganizationById: vi.fn(),
  getOrganizationBySiteName: vi.fn(),
  createOrganizationContactIfMissing: vi.fn(),
  insertFormSubmission: vi.fn(),
  getPublishedSiteSnapshotByOrgId: vi.fn(),
  emitWebhookEvent: vi.fn(),
  trackServerEvent: vi.fn()
}));

vi.mock('@cio/core/config/env', () => ({ env: { PRIVATE_SERVER_KEY: 'test-server-key', REDIS_URL: undefined } }));
vi.mock('@cio/core/services/webhook/emit', () => ({ emitWebhookEvent: mocks.emitWebhookEvent }));
vi.mock('@cio/tracking', () => ({
  trackServerEvent: mocks.trackServerEvent,
  SERVER_EVENTS: { FORM_SUBMIT: 'form_submit' }
}));
vi.mock('@cio/db/queries/organization', () => ({
  getOrganizationById: mocks.getOrganizationById,
  getOrganizationBySiteName: mocks.getOrganizationBySiteName
}));
vi.mock('@cio/db/queries/site', () => ({
  getSitePageWithOrganization: mocks.getSitePageWithOrganization,
  createOrganizationContactIfMissing: mocks.createOrganizationContactIfMissing,
  insertFormSubmission: mocks.insertFormSubmission,
  listFormSubmissions: vi.fn(),
  getPublishedSiteSnapshotByOrgId: mocks.getPublishedSiteSnapshotByOrgId,
  listSitePublicCourses: vi.fn().mockResolvedValue([]),
  listSitePickedPublicCourses: vi.fn().mockResolvedValue([]),
  listSitePublicCoursesBySlugs: vi.fn().mockResolvedValue([]),
  listSiteCourseTags: vi.fn().mockResolvedValue([]),
  listSitePublicCourseReviews: vi.fn().mockResolvedValue([]),
  listSitePublicInstructors: vi.fn().mockResolvedValue([]),
  getSiteLiveStatCounts: vi.fn(),
  countSitePublicCourses: vi.fn()
}));
vi.mock('../context', async () => {
  const { AppError, ErrorCodes } = await import('@api/utils/errors');

  return {
    requireSite: mocks.requireSite,
    requireSitePage: mocks.requireSitePage,
    isSitePaidOrg: mocks.isSitePaidOrg,
    assertAssetsBelongToOrg: mocks.assertAssetsBelongToOrg,
    assertSitePaid: (isPaid: boolean, message: string) => {
      if (!isPaid) throw new AppError(message, ErrorCodes.UPGRADE_REQUIRED, 403);
    }
  };
});

import { ErrorCodes } from '@api/utils/errors';
import { parseFormSubmissionFields, submitSiteFormService } from '../forms';
import { createSitePreviewTokenService, signSitePreviewToken, verifySitePreviewToken } from '../preview';
import { getPublishedSitePageService } from '../public';

const PAGE_ID = '33333333-3333-4333-8333-333333333333';
const viewer = { orgRoles: {} };

const formBlock = {
  id: 'form1',
  kind: 'block' as const,
  type: 'form' as const,
  props: {
    title: 'Contact us',
    fields: [
      { id: 'email', type: 'email', label: 'Email', required: true },
      { id: 'name', type: 'text', label: 'Name', required: false }
    ],
    notifyEmails: ['owner@example.com']
  }
};

function documentWith(block: typeof formBlock) {
  return {
    version: 1 as const,
    sections: [
      {
        id: 'sec1',
        kind: 'section' as const,
        style: { background: 'none' as const, paddingY: { desktop: 'md' as const }, width: 'contained' as const },
        columns: [{ id: 'col1', kind: 'column' as const, blocks: [block] }]
      }
    ]
  };
}

describe('public form submission', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isSitePaidOrg.mockResolvedValue(true);
    mocks.getOrganizationById.mockResolvedValue({ id: 'org-1', isRestricted: false });
    mocks.getSitePageWithOrganization.mockResolvedValue({
      id: PAGE_ID,
      siteId: 'site-1',
      kind: 'CUSTOM',
      slug: 'contact',
      access: 'public',
      status: 'PUBLISHED',
      organizationId: 'org-1',
      publishedDocument: documentWith(formBlock)
    });
    mocks.createOrganizationContactIfMissing.mockResolvedValue({ id: 7, created: true });
    mocks.insertFormSubmission.mockResolvedValue({ id: 'sub-1', createdAt: '2026-11-19T00:00:00.000Z' });
  });

  it('stores nothing and reveals nothing when the honeypot is filled', async () => {
    const result = await submitSiteFormService(
      PAGE_ID,
      'form1',
      { fields: { email: 'a@b.co' }, cio_website: 'http://spam' },
      viewer
    );

    expect(result.submissionId).toBeNull();
    expect(mocks.insertFormSubmission).not.toHaveBeenCalled();
    expect(mocks.createOrganizationContactIfMissing).not.toHaveBeenCalled();
    expect(mocks.emitWebhookEvent).not.toHaveBeenCalled();
  });

  it('rejects a field the published block does not define', async () => {
    await expect(
      submitSiteFormService(PAGE_ID, 'form1', { fields: { email: 'a@b.co', role: 'admin' } }, viewer)
    ).rejects.toMatchObject({ code: ErrorCodes.SITE_FORM_INVALID, statusCode: 422, field: 'role' });

    expect(mocks.insertFormSubmission).not.toHaveBeenCalled();
  });

  it('rejects a missing required field and an invalid email', async () => {
    const fields = formBlock.props.fields as never;

    expect(() => parseFormSubmissionFields(fields, {})).toThrowError('This field is required');
    expect(() => parseFormSubmissionFields(fields, { email: 'not-an-email' })).toThrowError('Enter a valid email');
  });

  it('stores a valid submission, creates the contact, emits the webhook and tracks form_submit', async () => {
    const result = await submitSiteFormService(
      PAGE_ID,
      'form1',
      { fields: { email: 'a@b.co', name: ' Ada ' } },
      viewer
    );

    expect(result.submissionId).toBe('sub-1');
    expect(mocks.createOrganizationContactIfMissing).toHaveBeenCalledWith('org-1', {
      email: 'a@b.co',
      name: 'Ada',
      phone: null,
      message: null
    });
    expect(mocks.insertFormSubmission.mock.calls[0][0]).toMatchObject({
      siteId: 'site-1',
      blockId: 'form1',
      contactId: 7,
      fields: { email: 'a@b.co', name: 'Ada' }
    });
    expect(mocks.emitWebhookEvent).toHaveBeenCalledWith(
      'org-1',
      'site.form.submitted',
      expect.objectContaining({ submissionId: 'sub-1', blockId: 'form1', contactId: 7 })
    );
    expect(mocks.trackServerEvent).toHaveBeenCalledWith(expect.objectContaining({ eventType: 'form_submit' }));
  });

  it('answers 404 for an unpublished page, a restricted org and an unpaid plan', async () => {
    mocks.getSitePageWithOrganization.mockResolvedValueOnce({
      id: PAGE_ID,
      status: 'DRAFT',
      publishedDocument: null,
      organizationId: 'org-1'
    });
    await expect(submitSiteFormService(PAGE_ID, 'form1', { fields: {} }, viewer)).rejects.toMatchObject({
      code: ErrorCodes.SITE_FORM_NOT_FOUND
    });

    mocks.getOrganizationById.mockResolvedValueOnce({ id: 'org-1', isRestricted: true });
    await expect(submitSiteFormService(PAGE_ID, 'form1', { fields: {} }, viewer)).rejects.toMatchObject({
      code: ErrorCodes.SITE_FORM_NOT_FOUND
    });

    mocks.isSitePaidOrg.mockResolvedValueOnce(false);
    await expect(submitSiteFormService(PAGE_ID, 'form1', { fields: {} }, viewer)).rejects.toMatchObject({
      code: ErrorCodes.SITE_FORM_NOT_FOUND
    });
  });

  it('keeps a learners-only form away from visitors who are not org members', async () => {
    mocks.getSitePageWithOrganization.mockResolvedValue({
      id: PAGE_ID,
      siteId: 'site-1',
      kind: 'CUSTOM',
      slug: 'contact',
      access: 'learners',
      status: 'PUBLISHED',
      organizationId: 'org-1',
      publishedDocument: documentWith(formBlock)
    });

    await expect(
      submitSiteFormService(PAGE_ID, 'form1', { fields: { email: 'a@b.co' } }, viewer)
    ).rejects.toMatchObject({ code: ErrorCodes.SITE_LEARNERS_ONLY, statusCode: 403 });
  });
});

describe('public site page', () => {
  const snapshotPage = (access: 'public' | 'learners') => ({
    id: PAGE_ID,
    kind: 'CUSTOM' as const,
    slug: 'contact',
    title: 'Contact',
    seo: {},
    showInNav: false,
    access,
    document: documentWith(formBlock)
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getOrganizationBySiteName.mockResolvedValue({ id: 'org-1', isRestricted: false });
  });

  function publishWith(access: 'public' | 'learners') {
    mocks.getPublishedSiteSnapshotByOrgId.mockResolvedValue({
      siteId: 'site-1',
      publishedAt: '2026-11-19T00:00:00.000Z',
      snapshot: {
        version: 1,
        publishedAt: '2026-11-19T00:00:00.000Z',
        theme: { preset: 'quartz', overrides: {} },
        chrome: {},
        pages: [snapshotPage(access)],
        redirects: [{ fromPath: '/old', toPath: '/contact', permanent: true }]
      }
    });
  }

  it('strips notifyEmails from the public document', async () => {
    publishWith('public');

    const payload = await getPublishedSitePageService({ siteName: 'acme', path: 'contact' }, viewer);
    const serialized = JSON.stringify(payload);

    expect(payload.page?.id).toBe(PAGE_ID);
    expect(serialized).not.toContain('notifyEmails');
    expect(serialized).not.toContain('owner@example.com');
  });

  it('returns the redirect target for a redirected path', async () => {
    publishWith('public');

    const payload = await getPublishedSitePageService({ siteName: 'acme', path: 'old' }, viewer);

    expect(payload.redirect).toEqual({ toPath: '/contact', permanent: true });
    expect(payload.page).toBeNull();
  });

  it('throws SITE_NOT_PUBLISHED before the first publish', async () => {
    mocks.getPublishedSiteSnapshotByOrgId.mockResolvedValue(null);

    await expect(getPublishedSitePageService({ siteName: 'acme', path: '' }, viewer)).rejects.toMatchObject({
      code: ErrorCodes.SITE_NOT_PUBLISHED,
      statusCode: 404
    });
  });

  it('serves a learners-only page only to members of the org', async () => {
    publishWith('learners');

    await expect(getPublishedSitePageService({ siteName: 'acme', path: 'contact' }, viewer)).rejects.toMatchObject({
      code: ErrorCodes.SITE_LEARNERS_ONLY,
      statusCode: 403
    });

    const payload = await getPublishedSitePageService(
      { siteName: 'acme', path: 'contact' },
      { orgRoles: { 'org-1': 3 } }
    );

    expect(payload.page?.access).toBe('learners');
  });

  it('hides a restricted organization', async () => {
    mocks.getOrganizationBySiteName.mockResolvedValue({ id: 'org-1', isRestricted: true });

    await expect(getPublishedSitePageService({ siteName: 'acme', path: '' }, viewer)).rejects.toMatchObject({
      code: ErrorCodes.ORGANIZATION_NOT_FOUND
    });
  });
});

describe('preview tokens', () => {
  it('accepts a fresh token for its own page only', () => {
    const now = Date.now();
    const token = signSitePreviewToken({ orgId: 'org-1', pageId: PAGE_ID, expiresAt: now + 1000 });

    expect(verifySitePreviewToken(token, PAGE_ID, now)).toEqual({ orgId: 'org-1' });
    expect(() => verifySitePreviewToken(token, '44444444-4444-4444-8444-444444444444', now)).toThrowError();
  });

  it('rejects an expired token with SITE_PREVIEW_TOKEN_INVALID', () => {
    const now = Date.now();
    const token = signSitePreviewToken({ orgId: 'org-1', pageId: PAGE_ID, expiresAt: now + 1000 });

    expect(() => verifySitePreviewToken(token, PAGE_ID, now + 1001)).toThrowError(
      expect.objectContaining({ code: ErrorCodes.SITE_PREVIEW_TOKEN_INVALID, statusCode: 401 })
    );
  });

  it('rejects a tampered payload and garbage', () => {
    const now = Date.now();
    const token = signSitePreviewToken({ orgId: 'org-1', pageId: PAGE_ID, expiresAt: now + 1000 });
    const [, signature] = token.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({ orgId: 'org-2', pageId: PAGE_ID, expiresAt: now + 1000 })
    ).toString('base64url');

    expect(() => verifySitePreviewToken(`${forgedPayload}.${signature}`, PAGE_ID, now)).toThrowError();
    expect(() => verifySitePreviewToken('garbage', PAGE_ID, now)).toThrowError();
    expect(() => verifySitePreviewToken('a.b.c', PAGE_ID, now)).toThrowError();
  });

  it('issues a token for a page of the caller org and expires it after 24 hours', async () => {
    mocks.requireSite.mockResolvedValue({ id: 'site-1' });
    mocks.requireSitePage.mockResolvedValue({ id: PAGE_ID });

    const { token } = await createSitePreviewTokenService('org-1', PAGE_ID);

    expect(verifySitePreviewToken(token, PAGE_ID)).toEqual({ orgId: 'org-1' });
    expect(() => verifySitePreviewToken(token, PAGE_ID, Date.now() + 25 * 60 * 60 * 1000)).toThrowError();
  });
});
