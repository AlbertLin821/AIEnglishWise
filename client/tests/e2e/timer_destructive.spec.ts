import { studentLogin } from './helpers';
import { test, expect } from '@playwright/test';

/**
 * 以 route mock 固定後端 timeRemainingSeconds，驗證重新整理後倒數錨定後端。
 * 其餘破壞情境（重複交卷、逾時作答）以 server Jest（ExamsService）為主。
 */
test.describe('考試倒數與錨定', () => {
  test('重新整理後剩餘時間仍與 mock 的 timeRemainingSeconds 一致', async ({
    page,
  }) => {
    const startedAt = new Date(Date.now() - 9000).toISOString();
    await page.route('**/api/exams/*/start', async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue();
        return;
      }
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          session: {
            id: 888001,
            status: 'in_progress',
            examId: 1,
            startedAt,
            exam: { title: 'Mock Exam' },
          },
          questions: [
            {
              id: 1,
              type: 'multiple_choice',
              content: 'Q?',
              options: ['A', 'B'],
              orderNum: 1,
              timeLimit: 1,
            },
            { id: 2, type: 'multiple_choice', content: 'Q2?', options: ['A', 'B'], orderNum: 2, timeLimit: 1 },
          ],
          timeLimit: 2,
          timeRemainingSeconds: 111,
        }),
      });
    });

    await studentLogin(page);

    await page.evaluate(() => {
      const student = JSON.parse(localStorage.getItem('student') || '{}');
      sessionStorage.setItem(`exam-input-ready:${student.id}:1`, 'true');
    });
    await page.route('**/api/exams/sessions/888001/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    await page.goto('/student/exam/1');
    await expect(page.getByRole('button', { name: '下一題', exact: true })).toBeDisabled();
    await expect(page.getByText(/整卷剩餘.*1:5[01]/)).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: '下一題', exact: true })).toBeDisabled();
    await expect(page.getByText(/整卷剩餘.*1:5[01]/)).toBeVisible();
  });
});
