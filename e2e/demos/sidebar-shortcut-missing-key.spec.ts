import { test, expect, type Page } from '@playwright/test';

import { loginAsAdmin } from '../helpers/login';

function desktopSidebar(page: Page) {
  return page.locator('[data-slot="sidebar"][data-state]');
}

function mobileSidebar(page: Page) {
  return page.locator('[data-slot="sidebar"][data-mobile="true"]');
}

test('sidebar shortcut ignores key-less keydowns and still toggles on Cmd/Ctrl+B', async ({ page }) => {
  test.setTimeout(180_000);

  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await loginAsAdmin(page);
  await expect(desktopSidebar(page)).toHaveAttribute('data-state', 'expanded');

  await test.step('a keydown without a key, as browser autofill sends, logs no error', async () => {
    await page.getByRole('textbox').first().focus();
    await page.evaluate(() => {
      document.activeElement?.dispatchEvent(new Event('keydown', { bubbles: true }));
      window.dispatchEvent(new Event('keydown'));
    });
    await page.waitForTimeout(1000);

    expect(pageErrors).toEqual([]);
    await expect(desktopSidebar(page)).toHaveAttribute('data-state', 'expanded');
  });

  await test.step('Cmd+B inside a text field leaves the sidebar alone', async () => {
    await page.keyboard.press('ControlOrMeta+b');
    await page.waitForTimeout(1000);

    await expect(desktopSidebar(page)).toHaveAttribute('data-state', 'expanded');
  });

  await test.step('Cmd+B and Ctrl+B toggle the sidebar', async () => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

    await page.keyboard.press('Meta+b');
    await expect(desktopSidebar(page)).toHaveAttribute('data-state', 'collapsed');
    await page.waitForTimeout(1500);

    await page.keyboard.press('Control+b');
    await expect(desktopSidebar(page)).toHaveAttribute('data-state', 'expanded');
    await page.waitForTimeout(1500);
  });

  await test.step('Cmd+B opens the sidebar sheet on a phone-sized screen', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(mobileSidebar(page)).toHaveCount(0);

    await page.keyboard.press('ControlOrMeta+b');
    await expect(mobileSidebar(page)).toBeVisible();
    await page.waitForTimeout(1500);
  });

  expect(pageErrors).toEqual([]);
});
