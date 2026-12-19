import { expect, test, type Page } from '@playwright/test';

const article = {
  id: 71, title: 'Taking public transport to school during the morning rush',
  category: 'English conversation', wordCount: 1234, sentenceCount: 80, updatedAt: '2026-12-19T02:00:00.000Z',
};

async function openLibrary(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('token', 'test-teacher');
    localStorage.setItem('teacher', JSON.stringify({ id: 1, name: 'Teacher', role: 'teacher' }));
  });
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith('/writing/corpus')
      ? { documents: [article], categories: [article.category], totals: { documents: 1, words: 1234 } }
      : path.endsWith('/writing/corpus/71')
        ? { ...article, content: 'We travel by bus.' }
        : {};
    return route.fulfill({ json: data });
  });
  await page.goto('/teacher/corpus');
  await expect(page.getByText(article.title, { exact: true })).toBeVisible();
}

test('手機和桌機都能查看完整的語料標題、更新日期及兩個操作按鈕', async ({ page }) => {
  await openLibrary(page);
  const row = page.locator('tr').filter({ hasText: article.title });
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 840 });
    await expect(row.getByRole('button', { name: '編輯' })).toBeInViewport({ ratio: 1 });
    await expect(row.getByRole('button', { name: '刪除' })).toBeInViewport({ ratio: 1 });
    expect(await row.evaluate(element => {
      const container = element.closest('.table-container')!;
      return container.scrollWidth <= container.clientWidth + 1 &&
        [...element.querySelectorAll('td,button')].every(cell => cell.scrollWidth <= cell.clientWidth + 1);
    })).toBe(true);
  }
});

test('取消讀取後開啟另一篇，舊檔案不會覆寫新草稿', async ({ page }) => {
  await page.addInitScript(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      if (this.name === 'delayed.txt') {
        await new Promise<void>(resolve => window.addEventListener('finish-test-read', () => resolve(), { once: true }));
      }
      return read.call(this);
    };
  });
  await openLibrary(page);
  await page.getByRole('button', { name: '新增語料' }).click();
  await page.locator('#corpus-title').fill('First draft');
  await page.locator('#corpus-content').fill('This draft is being edited.');
  await page.locator('#corpus-file').setInputFiles({
    name: 'delayed.txt', mimeType: 'text/plain', buffer: Buffer.from('This file belongs to the first draft.'),
  });
  await expect(page.getByRole('button', { name: '儲存', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '取消' }).click();
  await page.getByRole('button', { name: '編輯', exact: true }).click();
  const content = page.locator('#corpus-content');
  await expect(content).toHaveValue('We travel by bus.');
  await content.fill('We walk to school.');
  await page.evaluate(() => new Promise<void>(resolve => {
    window.dispatchEvent(new Event('finish-test-read'));
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
  await expect(content).toHaveValue('We walk to school.');
});

test('小老師位於寫作區上方，預選最需要輔助的向度，四分改顯示進階目標', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('studentToken', 'test-student');
    localStorage.setItem('student', JSON.stringify({ id: 21, name: 'Student' }));
  });
  const quote = 'I take the bus. It is slow. It is cheap.';
  const dimensions = [
    'content_task_completion', 'organization_coherence', 'complexity', 'accuracy', 'pragmatic_appropriateness',
  ].map((key, index) => {
    const score = [4, 3, 2, 3, 4][index];
    return {
      key, label: ['Task', 'Organization', 'Complexity', 'Accuracy', 'Pragmatics'][index],
      score, max_score: 4, needs_support: score < 4, quote, diagnosis: '上一題的表現',
      action_hint: score === 4 ? '補上與讀者相關的理由。' : '試著用 Although ___, it is ___. 連接兩個想法。',
      self_check: '有連接兩個想法嗎？',
    };
  });
  const questions = [1, 2].map(id => ({
    id, orderNum: id, type: 'general_paragraph_writing', content: 'Describe your journey to school.', contentJson: {},
  }));
  const session = { id: 99, exam: { title: 'Practice', kind: 'practice' }, answers: [{ questionId: 1, content: quote }] };
  const items = [
    { questionId: 1, grade: { rows: [], level: 'A2' }, preTest: true, scaffolds: [] },
    { questionId: 2, grade: null, preTest: false, scaffolds: [], dimensions },
  ];
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/practice/start')) return route.fulfill({ json: { session, questions } });
    if (path.endsWith('/activities')) return route.fulfill({ json: { items, current: 1, threshold: 4 } });
    return route.fulfill({ json: { used: 0, limit: 1, history: [] } });
  });
  await page.goto('/student/practice/88');
  const tutor = page.getByRole('region', { name: '懂你的 AI 小老師' });
  await expect(tutor.getByRole('button')).toHaveCount(5);
  await expect(tutor.locator('[aria-pressed=true]')).toHaveText(/複雜度.*2\/4/);
  await expect(tutor.locator('.practice-guide:visible')).toContainText('Although ___');
  for (const width of [1366, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const tutorBox = await tutor.boundingBox();
    const editorBox = await page.locator('.exam-writing-workbench').boundingBox();
    expect(tutorBox!.y + tutorBox!.height).toBeLessThanOrEqual(editorBox!.y + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await tutor.getByRole('button').first().click();
  await expect(tutor.locator('.practice-guide:visible')).toContainText('進階目標');
  await tutor.locator('summary').click();
  await expect(tutor.locator('.practice-guide:visible')).toHaveCount(0);
});
