import { expect, test } from '@playwright/test';

const ROUTES = ['/', '/stats', '/vocabulary'];

test.describe('Index smoke checks', () => {
  for (const route of ROUTES) {
    test(`renders ${route} cleanly without horizontal overflow or console errors`, async ({
      page,
    }) => {
      const consoleErrors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          consoleErrors.push(msg.text());
        }
      });

      const response = await page.goto(route, { waitUntil: 'networkidle' });
      expect(response?.status()).toBe(200);

      // Login gate renders cleanly when unauthenticated
      await expect(page.getByText('Index').first()).toBeVisible();
      await expect(page.getByRole('button', { name: /sign in/i }).first()).toBeVisible();

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
      expect(consoleErrors).toEqual([]);
    });
  }

  test('auth tabs toggle cleanly between Sign in and Create account', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByLabel(/invite|master/i)).toBeVisible();
  });
});
