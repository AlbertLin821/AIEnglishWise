import { adminLogin } from './helpers';
import { test, expect } from '@playwright/test';

test.describe('防弊監控 WebSocket 狀態', () => {
  test('登入後進入防弊頁顯示連線狀態列', async ({ page }) => {
    await adminLogin(page);

    await page.goto('/teacher/cheat');
    const bar = page.getByTestId('monitor-ws-status');
    await expect(bar).toBeVisible({ timeout: 15_000 });
    await expect(bar).toContainText(/已連線/);
  });
});
