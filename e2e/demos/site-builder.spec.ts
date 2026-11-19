import { expect, test, type Page } from '@playwright/test';

import { loginAsAdmin } from '../helpers/login';
import {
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

  await api.get('/site');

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
