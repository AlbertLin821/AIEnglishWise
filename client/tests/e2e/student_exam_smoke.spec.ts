import { test, expect } from '@playwright/test';
import { studentLogin, prepareExam } from './helpers';

test('學生：考前確認、計時、草稿還原、作答、交卷與成績', async ({ page }) => {
  test.setTimeout(90000);
  await studentLogin(page, '411200002');
  await prepareExam(page);
  const answer = page.locator('textarea').first();
  await answer.fill('The red apple tastes sweet.');
  await page.reload();
  await expect(page.locator('textarea').first()).toHaveValue('The red apple tastes sweet.');
  await expect(page.getByText(/整卷剩餘/)).toBeVisible();
  await page.getByRole('button', { name: '下一題', exact: true }).click();
  await expect(page.getByText('第 2 題', { exact: true })).toBeVisible();
  await page.locator('textarea').first().fill('I read a book every evening.');
  await page.getByRole('button', { name: '下一題', exact: true }).click();
  await expect(page.getByText('第 3 題', { exact: true })).toBeVisible();
  await page.locator('textarea').first().fill('I feel happy when I go to school.');
  await page.getByRole('button', { name: '確認交卷', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '送出前請確認全部答案' })).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('The red apple tastes sweet.');
  await expect(page.getByRole('dialog')).toContainText('I read a book every evening.');
  await expect(page.getByRole('dialog')).toContainText('I feel happy when I go to school.');
  await page.getByRole('dialog').getByRole('button', { name: '確認交卷', exact: true }).click();
  await expect(page).toHaveURL(/\/student\/result\/1/, { timeout: 30000 });
  await expect(page.getByText('英文能力鑑定 - 造句測驗 (初級)', { exact: false })).toBeVisible();
});
