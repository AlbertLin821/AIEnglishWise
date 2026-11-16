import { test, expect } from '@playwright/test';

test('Teacher login and dashboard flow', async ({ page }) => {
  await page.goto('/teacher/login');
  
  // Fill in teacher login details from seed data
  await page.fill('input[type="email"]', 'system@writewise.example');
  await page.fill('input[type="password"]', 'SystemDemo123!');
  await page.click('button[type="submit"]');

  // Verify successful login and redirect to dashboard
  await expect(page).toHaveURL(/\/teacher\/overview$/);
  await expect(page.getByRole('heading', { name: '系統日誌', exact: true })).toBeVisible();
});
