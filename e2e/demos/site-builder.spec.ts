import { expect, test, type Page } from '@playwright/test';

import { loginAsAdmin } from '../helpers/login';
import {
  SITES_URL,
  SITE_API_URL,
  SITE_ORG,
  canvasBlockTypes,
  createSiteApi,
  editorInspector,
  editorRail,
  openEditor,
  waitForSaved,
  type SiteApi
} from '../helpers/site-builder';

test.skip(
  !process.env.SITE_E2E_SITES_URL,
  'Site Builder e2e needs the dashboard, API and apps/sites; set SITE_E2E_SITES_URL, SITE_E2E_API_URL and DEMO_BASE_URL.'
);

test.describe.configure({ mode: 'serial' });

const runId = Date.now().toString(36);
const pageSlug = `e2e-${runId}`;
const secondSlug = `e2e-second-${runId}`;
const secondTitle = `E2E second ${runId}`;

let page: Page;
let api: SiteApi;
let pageId = '';
let secondPageId = '';

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });

  page = await context.newPage();
  await loginAsAdmin(page);
  api = await createSiteApi(context.request, process.env.DEMO_BASE_URL ?? 'http://localhost:4173');

  const overview = await api.get('/site');
  const draftChrome = overview.data.site.draftChrome;

  await api.put('/site/chrome', { ...draftChrome, header: { ...draftChrome.header, items: [] } });
  await api.put('/site/theme', { preset: 'quartz', overrides: {} });

  const created = await api.post('/site/pages', { title: 'E2E page', slug: pageSlug, source: { kind: 'blank' } });

  expect(created.status).toBe(201);
  pageId = created.body.data.id;
});

test.afterAll(async () => {
  await api.delete(`/site/pages/${pageId}`);
  if (secondPageId) await api.delete(`/site/pages/${secondPageId}`);
  await page.context().close();
});

test('adds blocks by click and by drag, reorders them and undoes the move', async () => {
  await openEditor(page, pageId);

  await page.getByRole('button', { name: 'Heading', exact: true }).click();
  await page.getByRole('button', { name: 'Hero', exact: true }).click();
  await expect.poll(() => canvasBlockTypes(page)).toEqual(['heading', 'hero']);

  await page
    .getByRole('button', { name: 'Stats', exact: true })
    .dragTo(page.locator('[data-testid=site-canvas-frame] [data-node-type=hero]').first(), {
      targetPosition: { x: 300, y: 10 }
    });
  await expect.poll(() => canvasBlockTypes(page)).toEqual(['heading', 'stats', 'hero']);

  await page.locator('[data-testid=site-canvas-frame] [data-node-type=hero]').first().click();
  await page.getByRole('button', { name: /move up/i }).click();
  await expect.poll(() => canvasBlockTypes(page)).toEqual(['heading', 'hero', 'stats']);

  await page.getByTestId('site-editor-undo').click();
  await expect.poll(() => canvasBlockTypes(page)).toEqual(['heading', 'stats', 'hero']);

  await page.getByTestId('site-editor-redo').click();
  await expect.poll(() => canvasBlockTypes(page)).toEqual(['heading', 'hero', 'stats']);
  await waitForSaved(page);
});

test('reorders blocks by dragging them in the layers panel', async () => {
  await page.getByRole('button', { name: 'Layers', exact: true }).click();

  const rail = editorRail(page);
  const heroHandle = rail.getByRole('button', { name: /drag to move hero/i });
  const headingRow = rail.getByRole('button', { name: 'Heading', exact: true });
  const handleBox = (await heroHandle.boundingBox())!;
  const targetBox = (await headingRow.boundingBox())!;

  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(handleBox.x + 10, handleBox.y - 4, { steps: 4 });
  await page.mouse.move(targetBox.x + 20, targetBox.y + 2, { steps: 12 });
  await page.mouse.up();

  await expect.poll(() => canvasBlockTypes(page)).toEqual(['hero', 'heading', 'stats']);
  await waitForSaved(page);
});

test('edits the heading inline on the canvas', async () => {
  await page.getByRole('button', { name: 'Add', exact: true }).click();

  const heading = page.locator('[data-testid=site-canvas-frame] [data-node-type=heading] :is(h1, h2, h3)').first();

  await heading.dblclick();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('Learn with E2E');
  await page.keyboard.press('Enter');

  await expect(heading).toHaveText('Learn with E2E');
  await waitForSaved(page);

  const saved = await api.get(`/site/pages/${pageId}`);
  const savedHeading = JSON.stringify(saved.data.draftDocument);

  expect(savedHeading).toContain('Learn with E2E');
});

test('creates a second page with its own slug', async () => {
  await page.getByRole('button', { name: 'Pages', exact: true }).click();
  await editorRail(page).getByRole('button', { name: 'Add page' }).click();

  const dialog = page.getByRole('dialog', { name: 'Add page' });

  await dialog.getByLabel('Page title').fill(secondTitle);
  await dialog.getByLabel('URL path').fill(secondSlug);
  await dialog.getByRole('button', { name: 'Create page' }).click();
  await expect(dialog).toBeHidden();

  const overview = await api.get('/site');
  const created = overview.data.pages.find((candidate: { slug: string }) => candidate.slug === secondSlug);

  expect(created).toBeTruthy();
  secondPageId = created.id;
});

test('edits block props in the inspector: text, a repeater, a link picker and a per-breakpoint style', async () => {
  await openEditor(page, pageId);

  const inspector = editorInspector(page);

  await page.locator('[data-testid=site-canvas-frame] [data-node-type=hero]').first().click();
  await expect(inspector.getByRole('heading', { name: 'Hero' })).toBeVisible();
  await inspector.locator('[name$="-title"]').fill('Learn anything');
  await expect(page.getByTestId('site-canvas-frame').getByText('Learn anything')).toBeVisible();

  await inspector.getByRole('button', { name: 'Add button' }).click();
  await inspector.locator('[name^="button-label"]').fill('Visit the second page');
  await inspector.getByLabel('Page', { exact: true }).click();
  await page.getByRole('option', { name: secondTitle }).click();

  await inspector.getByRole('button', { name: 'Add item' }).click();
  await expect(inspector.getByText('1/4')).toBeVisible();
  await inspector.getByRole('button', { name: 'Add item' }).click();
  await expect(inspector.getByText('2/4')).toBeVisible();
  await inspector.getByRole('button', { name: 'Remove' }).last().click();
  await expect(inspector.getByText('1/4')).toBeVisible();

  await page.getByRole('radio', { name: 'Mobile' }).click();
  await inspector.getByRole('tab', { name: 'Style' }).click();
  await expect(inspector.getByText('Mobile', { exact: true })).toBeVisible();
  await inspector.getByLabel('Vertical padding').click();
  await page.getByRole('option', { name: 'Large', exact: true }).click();
  await page.getByRole('radio', { name: 'Desktop' }).click();
  await waitForSaved(page);

  const saved = await api.get(`/site/pages/${pageId}`);
  const hero = JSON.stringify(
    saved.data.draftDocument.sections[0].columns[0].blocks.find((block: { type: string }) => block.type === 'hero')
  );

  expect(hero).toContain('Learn anything');
  expect(hero).toContain('Visit the second page');
  expect(hero).toContain(`"value":"${secondSlug}"`);
  expect(hero).toMatch(/"paddingY":\{[^}]*"mobile":"lg"/);
});

test('switches the theme preset without changing the page content', async () => {
  const before = (await api.get(`/site/pages/${pageId}`)).data.draftDocument;

  await page.getByRole('button', { name: 'Theme', exact: true }).click();
  await editorRail(page).getByRole('button', { name: 'Bold', exact: true }).click();
  await expect(page.getByTestId('site-canvas-frame').locator('[data-site-theme="bold"]')).toBeVisible();
  await expect(editorRail(page).getByText('Saved', { exact: true })).toBeVisible();

  const overview = await api.get('/site');
  const after = (await api.get(`/site/pages/${pageId}`)).data.draftDocument;

  expect(overview.data.site.theme.preset).toBe('bold');
  expect(after).toEqual(before);
});

test('edits the navigation: a dropdown and a mega menu with a column', async () => {
  const rail = editorRail(page);

  await page.getByRole('button', { name: 'Navigation', exact: true }).click();

  await rail.getByRole('button', { name: 'Add menu item' }).click();
  await rail.getByLabel('Label', { exact: true }).first().fill('Learn');
  await rail.getByRole('radio', { name: 'Dropdown' }).first().click();

  await rail.getByRole('button', { name: 'Add menu item' }).click();
  await rail.getByLabel('Label', { exact: true }).last().fill('Programmes');
  await rail.getByRole('radio', { name: 'Mega menu' }).last().click();
  await rail.getByRole('button', { name: 'Add column' }).click();
  await expect(rail.getByText('Saved', { exact: true })).toBeVisible();

  await expect
    .poll(async () => {
      const header = (await api.get('/site')).data.site.draftChrome.header;

      return header.items.map((item: { kind: string }) => item.kind);
    })
    .toEqual(['dropdown', 'mega']);
});

test('hand-picks courses for a course grid and adds a form with a field', async () => {
  await openEditor(page, pageId);

  const inspector = editorInspector(page);

  await page.getByRole('button', { name: 'Course grid', exact: true }).click();
  await inspector.getByLabel('Courses from').click();
  await page.getByRole('option', { name: 'Hand-picked courses' }).click();
  await inspector
    .getByRole('button', { name: /Dummy Course 01/ })
    .first()
    .click();
  await inspector
    .getByRole('button', { name: /Dummy Course 02/ })
    .first()
    .click();
  await expect(inspector.getByRole('button', { name: 'Remove' })).toHaveCount(2);

  await page.getByRole('button', { name: 'Form', exact: true }).click();
  await inspector.getByRole('button', { name: 'Add item' }).click();
  await inspector.locator('[name$="fields.0.label"]').fill('Email');
  await inspector.getByLabel('Type', { exact: true }).click();
  await page.getByRole('option', { name: 'Email', exact: true }).click();
  await waitForSaved(page);

  const saved = await api.get(`/site/pages/${pageId}`);
  const form = JSON.stringify(saved.data.draftDocument);

  expect(form).toContain('"type":"email"');
});

test('reports a conflict when a second session saved the same page first', async ({ browser }) => {
  const otherContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const otherPage = await otherContext.newPage();

  await loginAsAdmin(otherPage);
  await openEditor(otherPage, pageId);
  await otherPage.getByRole('button', { name: 'Eyebrow', exact: true }).click();
  await waitForSaved(otherPage);
  await otherContext.close();

  await page.getByRole('button', { name: 'Rich text', exact: true }).click();
  await expect(page.getByTestId('site-conflict-banner')).toBeVisible({ timeout: 30_000 });

  await page.getByTestId('site-conflict-banner').getByRole('button', { name: 'Reload' }).click();
  await expect(page.getByTestId('site-conflict-banner')).toBeHidden();
  await expect.poll(() => canvasBlockTypes(page)).toContain('eyebrow');
  await expect.poll(() => canvasBlockTypes(page)).not.toContain('rich-text');
});

test('runs the checks, blocks publishing on an error and publishes the site', async () => {
  const inspector = editorInspector(page);

  await page.locator('[data-testid=site-canvas-frame] [data-node-type=form]').first().click();
  await inspector.getByRole('button', { name: 'Remove' }).first().click();
  await waitForSaved(page);

  await page.getByTestId('site-editor-publish').click();

  const dialog = page.getByRole('dialog', { name: 'Publish site' });

  await expect(dialog.getByRole('alert')).toContainText(/error.*before publishing/i);
  await expect(dialog.getByRole('button', { name: 'Publish now' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  await page.locator('[data-testid=site-canvas-frame] [data-node-type=form]').first().click();
  await inspector.getByRole('button', { name: 'Add item' }).click();
  await inspector.locator('[name$="fields.0.label"]').fill('Email');
  await inspector.getByLabel('Type', { exact: true }).click();
  await page.getByRole('option', { name: 'Email', exact: true }).click();
  await waitForSaved(page);

  await page.getByTestId('site-editor-publish').click();
  await expect(dialog.getByRole('button', { name: 'Publish now' })).toBeEnabled({ timeout: 30_000 });
  await dialog.getByRole('button', { name: 'Publish now' }).click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });

  const overview = await api.get('/site');

  expect(overview.data.site.publishedAt).toBeTruthy();
});

test('serves the published page from apps/sites and never shows later draft edits', async ({ request }) => {
  const published = await request.get(`${SITES_URL}/${pageSlug}?org=${SITE_ORG}`);
  const html = await published.text();

  expect(published.status()).toBe(200);
  expect(html).toContain('Learn anything');
  expect(html).toContain('Dummy Course 01');
  expect(html).toContain('Dummy Course 02');
  expect(html).toContain('data-site-theme="bold"');
  expect(html).not.toContain('data-node-id');

  const document = (await api.get(`/site/pages/${pageId}`)).data.draftDocument;
  const draftOnly = JSON.parse(JSON.stringify(document).replace('Learn anything', 'Draft only title'));
  const version = (await api.get(`/site/pages/${pageId}`)).data.draftVersion;
  const saved = await api.put(`/site/pages/${pageId}`, { document: draftOnly, expectedVersion: version });

  expect(saved.status).toBe(200);

  const afterDraft = await (await request.get(`${SITES_URL}/${pageSlug}?org=${SITE_ORG}`)).text();

  expect(afterDraft).toContain('Learn anything');
  expect(afterDraft).not.toContain('Draft only title');

  const missing = await request.get(`${SITES_URL}/e2e-no-such-page-${runId}?org=${SITE_ORG}`);

  expect(missing.status()).toBe(404);
});

test('submits the form on the public page and shows it in the forms inbox', async ({ browser }) => {
  const visitor = await browser.newContext();
  const visitorPage = await visitor.newPage();
  const email = `visitor-${runId}@example.com`;

  await visitorPage.route('**/proxy/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    const response = await route.fetch({ url: `${SITE_API_URL}${pathname.replace(/^\/proxy/, '')}` });

    await route.fulfill({ response });
  });

  await visitorPage.goto(`${SITES_URL}/${pageSlug}?org=${SITE_ORG}`);
  await visitorPage.getByLabel('Email').fill(email);
  await visitorPage.getByRole('button', { name: /submit|send/i }).click();
  await expect(visitorPage.getByRole('status').or(visitorPage.getByText(/thank/i)).first()).toBeVisible({
    timeout: 30_000
  });
  await visitor.close();

  await page.goto(`/org/${SITE_ORG}/site/forms`);
  await expect(page.getByTestId('site-form-submission-row').filter({ hasText: email })).toBeVisible({
    timeout: 30_000
  });
});

test('restores an older revision into the draft without publishing it', async ({ request }) => {
  const document = (await api.get(`/site/pages/${pageId}`)).data.draftDocument;
  const secondVersion = JSON.parse(JSON.stringify(document).replace('Draft only title', 'Second published title'));
  const version = (await api.get(`/site/pages/${pageId}`)).data.draftVersion;

  await api.put(`/site/pages/${pageId}`, { document: secondVersion, expectedVersion: version });
  expect((await api.post('/site/publish', {})).status).toBe(200);

  await page.goto(`/org/${SITE_ORG}/site/history`);
  await expect(page.getByTestId('site-revision-row').first()).toBeVisible({ timeout: 30_000 });
  await page.getByTestId('site-revision-row').nth(1).getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Restore' }).click();

  await expect
    .poll(async () => JSON.stringify((await api.get(`/site/pages/${pageId}`)).data.draftDocument))
    .toContain('Learn anything');

  const live = await (await request.get(`${SITES_URL}/${pageSlug}?org=${SITE_ORG}`)).text();

  expect(live).toContain('Second published title');
});

test('opens a preview of the draft from the editor', async () => {
  await openEditor(page, pageId);

  const popupPromise = page.context().waitForEvent('page');

  await page.getByTestId('site-editor-preview').click();

  const popup = await popupPromise;

  await popup.waitForURL(new RegExp(`/_site-preview/${pageId}`), { timeout: 30_000 });
  await expect(popup.getByText('Learn anything')).toBeVisible({ timeout: 30_000 });
  await popup.close();
});
