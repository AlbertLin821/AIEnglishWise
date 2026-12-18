import { adminLogin } from './helpers';
import { test, expect } from '@playwright/test';

test('後台：登入後可開啟考卷管理頁', async ({ page }) => {
  await adminLogin(page);

  await page.goto('/teacher/exams');
  await expect(page).toHaveURL(/\/teacher\/exams/);
  await expect(page.getByRole('heading', { name: /考卷管理/ }).first()).toBeVisible();
});
