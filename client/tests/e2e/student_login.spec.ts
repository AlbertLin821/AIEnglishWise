import { test, expect } from '@playwright/test';
import { studentLogin } from './helpers';

test('學生登入後顯示自己的姓名、學校與學號', async ({ page }) => {
  await studentLogin(page);
  await expect(page.getByRole('heading').filter({ hasText: process.env.E2E_STUDENT_NAME || '王小明' })).toBeVisible();
  await expect(page.getByText(process.env.E2E_SCHOOL || '示範學校', { exact: false }).first()).toBeVisible();
  await expect(page.getByText(/411200001/).first()).toBeVisible();
});
