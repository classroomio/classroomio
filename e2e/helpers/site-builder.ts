import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

export const SITE_API_URL = process.env.SITE_E2E_API_URL ?? 'http://localhost:3002';
export const SITES_URL = process.env.SITE_E2E_SITES_URL ?? 'http://localhost:5183';
export const SITE_ORG = process.env.SITE_E2E_ORG ?? 'coursera-test';

export type SiteApi = {
  get: (path: string) => Promise<any>;
  post: (path: string, data?: unknown) => Promise<{ status: number; body: any }>;
  put: (path: string, data?: unknown) => Promise<{ status: number; body: any }>;
  delete: (path: string) => Promise<{ status: number; body: any }>;
};

/**
 * Admin API client for the signed-in browser context. Resolves the org id from `/account` so requests carry the same
 * `cio-org-id` header the dashboard sends.
 */
export async function createSiteApi(request: APIRequestContext, dashboardUrl: string): Promise<SiteApi> {
  const account = await (await request.get(`${SITE_API_URL}/account`, { headers: { Origin: dashboardUrl } })).json();
  const org = account.organizations?.find((candidate: { siteName: string }) => candidate.siteName === SITE_ORG);

  expect(org, `account has an organization with siteName ${SITE_ORG}`).toBeTruthy();

  const headers = { 'cio-org-id': org.id, Origin: dashboardUrl };
  const send = async (method: 'post' | 'put' | 'delete', path: string, data?: unknown) => {
    const response = await request[method](`${SITE_API_URL}${path}`, { headers, data });

    return { status: response.status(), body: await response.json().catch(() => ({})) };
  };

  return {
    get: async (path) => (await request.get(`${SITE_API_URL}${path}`, { headers })).json(),
    post: (path, data) => send('post', path, data),
    put: (path, data) => send('put', path, data),
    delete: (path) => send('delete', path)
  };
}

export function editorRail(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Editor tools' }).locator('xpath=following-sibling::*[1]');
}

export function editorInspector(page: Page): Locator {
  return page.locator('div.w-80.shrink-0').last();
}

export function canvasBlockTypes(page: Page): Promise<string[]> {
  return page
    .locator('[data-testid=site-canvas-frame] [data-node-kind=block]')
    .evaluateAll((elements) => elements.map((element) => element.getAttribute('data-node-type') ?? ''));
}

export async function openEditor(page: Page, pageId?: string) {
  await page.goto(`/org/${SITE_ORG}/site/edit?site-builder=1${pageId ? `&page=${pageId}` : ''}`, {
    waitUntil: 'domcontentloaded'
  });
  await expect(page.getByTestId('site-canvas-frame')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByTestId('site-autosave-status')).toContainText(/saved/i, { timeout: 30_000 });
}

export async function waitForSaved(page: Page) {
  await expect(page.getByTestId('site-autosave-status')).toContainText(/all changes saved/i, { timeout: 30_000 });
}
