import { adminLogin } from './helpers';
import { test, expect } from '@playwright/test';

test('Teacher login and dashboard flow', async ({ page }) => {
  await adminLogin(page);
  await expect(page.getByRole('heading', { name: '系統日誌', exact: true })).toBeVisible();
});
