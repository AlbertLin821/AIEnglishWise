import { expect, type Page } from '@playwright/test';

export async function studentLogin(page: Page, studentId = '411200001', password = 'Aa12345!') {
  await page.goto('/student/login');
  await page.locator('#student-id').fill(studentId);
  await page.locator('#student-password').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.getByRole('button', { name: '確認進入考試' }).click();
  await expect(page).toHaveURL(/\/student\/exams/);
}

export async function prepareExam(page: Page, examId = 1) {
  await page.goto(`/student/exam/${examId}/intro`);
  await page.locator('#exam-keyboard-test').fill('Ready');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: /開始作答|繼續作答/ }).click();
  await expect(page.getByTestId('exam-ws-status')).toBeVisible();
}
