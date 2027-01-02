import { test, expect, type Page } from '@playwright/test';

import { DEFAULT_ORG_SITE_NAME, loginAsAdmin } from '../helpers/login';

const BODY_TEXT = 'Students love short lessons but feel rushed in project weeks.';
const COMMENT_TEXT = 'Can we add a buffer week after each capstone?';

async function selectBody(page: Page) {
  await page.getByText(BODY_TEXT).click({ clickCount: 3 });
  await expect(page.getByTestId('kb-comment-selection-add')).toBeVisible();
}

test('inline Comment opens the composer every time and posts a thread', async ({ page }) => {
  test.setTimeout(120_000);

  await loginAsAdmin(page);
  await page.goto(`/org/${DEFAULT_ORG_SITE_NAME}/kb`);
  await page.getByTestId('kb-sidebar-new-page').click();
  await page.waitForURL(/\/kb\/[0-9a-f-]{36}/, { timeout: 30_000 });

  const title = page.getByTestId('kb-page-title');
  await title.fill('Inline comment regression');
  await title.press('Enter');
  await expect(page.locator('[contenteditable="true"]:focus')).toBeVisible({ timeout: 15_000 });
  await page.keyboard.type(BODY_TEXT);
  await expect(page.getByText(BODY_TEXT)).toBeVisible();

  const pending = page.getByTestId('kb-comment-pending');
  const closePanel = page.getByTestId('kb-comments-panel-close');

  await page.getByTestId('kb-page-comments-toggle').click();
  await expect(closePanel).toBeVisible();
  await page.getByTestId('kb-comments-tab-resolved').click();

  await selectBody(page);
  await page.getByTestId('kb-comment-selection-add').click();
  await expect(pending).toBeVisible();

  await closePanel.click();
  await expect(pending).toBeHidden();
  await expect(page.locator('[data-kb-page-comment]')).toHaveCount(0);

  await selectBody(page);
  await page.getByTestId('kb-comment-selection-add').click();
  await expect(pending).toBeVisible();

  await pending.getByRole('textbox').fill(COMMENT_TEXT);
  await expect(pending).toBeHidden({ timeout: 15_000 });
  await expect(page.getByText(COMMENT_TEXT)).toBeVisible();
  await expect(page.locator('[data-kb-page-comment]').first()).toBeVisible();
});
