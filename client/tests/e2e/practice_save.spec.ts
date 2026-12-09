import { expect, test, type Page, type Route } from '@playwright/test';

const practiceId = 700;
const sessionId = 720;
const questionId = 701;
const practicePath = `/student/practice/${practiceId}`;
const exitButton = (page: Page) => page.getByRole('button', { name: '儲存並離開', exact: true });

async function openPractice(
  page: Page,
  onAnswer: (route: Route) => Promise<void>,
  saved: () => string,
  firstQuestion = { type: 'multiple_choice', content: 'First question', options: ['First option', 'Second option'] },
) {
  const context = page.context();
  await context.addInitScript(() => {
    localStorage.setItem('student', JSON.stringify({ id: 721, name: '示範學生' }));
    localStorage.setItem('studentToken', 'practice-test');
  });
  await context.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith(`/exams/${practiceId}/practice/start`)) {
      await route.fulfill({ json: {
        session: { id: sessionId, exam: { kind: 'practice', title: '英文寫作練習' }, answers: saved() ? [{ questionId, content: saved() }] : [] },
        questions: [
          { id: questionId, ...firstQuestion, orderNum: 1 },
          { id: 702, type: 'multiple_choice', content: 'Next question', options: ['Yes', 'No'], orderNum: 2 },
        ],
      } });
    } else if (url.pathname.endsWith(`/exams/sessions/${sessionId}/answer`)) {
      await onAnswer(route);
    } else {
      await route.fulfill({ json: [] });
    }
  });
  await page.goto(practicePath);
}

test('儲存失敗後關閉分頁，在新分頁恢復同場文字草稿，重試成功才清除', async ({ context, page }, testInfo) => {
  const draft = 'I used to write my first draft in one sitting. Now I take a short break before I revise it. When I come back, I can see which examples actually support my main idea.';
  let available = false;
  let failures = 0;
  let saved = '';
  await openPractice(page, async route => {
    if (available) saved = route.request().postDataJSON().content;
    else failures++;
    await route.fulfill({ status: available ? 200 : 503, json: {} });
  }, () => saved, {
    type: 'general_paragraph_writing',
    content: 'Describe a writing habit you changed and explain how it improved your work.',
    options: [],
  });

  await page.locator('textarea').fill(draft);
  await exitButton(page).click();
  await expect(page.getByRole('alert')).toContainText('尚未同步');
  await expect(page).toHaveURL(new RegExp(`${practicePath}$`));
  expect(failures).toBeGreaterThan(0);
  expect(saved).toBe('');
  await page.close();
  expect(context.pages()).toHaveLength(0);

  const reopened = await context.newPage();
  await reopened.setViewportSize({ width: 1440, height: 1000 });
  await reopened.goto(practicePath);
  await expect(reopened.locator('textarea')).toHaveValue(draft);
  await expect(reopened.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  const retry = reopened.getByRole('button', { name: '重新儲存' });
  await expect(retry).toBeVisible();
  expect(saved).toBe('');
  await reopened.screenshot({ path: testInfo.outputPath('reopened.png'), fullPage: true });

  available = true;
  await retry.click();
  await expect(reopened.getByRole('status').filter({ hasText: '已儲存' })).toBeVisible();
  await expect(retry).toHaveCount(0);
  expect(saved).toBe(draft);
  expect(await reopened.evaluate(text => Object.values(localStorage).some(value => value.includes(text)), draft)).toBe(false);
  await reopened.screenshot({ path: testInfo.outputPath('synced.png'), fullPage: true });
  await reopened.close();

  const fromServer = await context.newPage();
  await fromServer.goto(practicePath);
  await expect(fromServer.locator('textarea')).toHaveValue(draft);
  await expect(fromServer.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  await expect(fromServer.getByRole('button', { name: '重新儲存' })).toHaveCount(0);
});

test('自動儲存延遲期間再次編輯與連按離開，依序保存最新答案', async ({ page }) => {
  const writes: string[] = [];
  let release = () => {};
  const delayed = new Promise<void>(resolve => { release = resolve; });
  await openPractice(page, async route => {
    const content = route.request().postDataJSON().content;
    if (content === 'A') await delayed;
    writes.push(content);
    await route.fulfill({ json: {} });
  }, () => writes.at(-1) ?? '');

  const autoSave = page.waitForRequest(request => request.url().endsWith('/answer'));
  await page.getByText('First option', { exact: true }).click();
  await autoSave;
  await page.getByText('Second option', { exact: true }).click();
  try {
    await exitButton(page).click();
    await expect(exitButton(page)).toBeDisabled();
    const target = await exitButton(page).boundingBox();
    if (!target) throw new Error('Save and exit is missing');
    await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
    await expect(page).toHaveURL(new RegExp(`${practicePath}$`));
  } finally {
    release();
  }
  await expect(page).toHaveURL(/\/student\/exams$/);
  expect(writes).toEqual(['A', 'B']);
});
