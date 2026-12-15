import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { studentLogin } from './helpers';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const fixture = JSON.parse(fs.readFileSync(path.join(root, '_codex_artifacts/full-site-audit/fixture.json'), 'utf8'));

async function adminLogin(page: import('@playwright/test').Page) {
  await page.goto('/teacher/login');
  await page.locator('input[type=email]').fill('system@writewise.example');
  await page.locator('input[type=password]').fill('SystemDemo123!');
  await page.locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/teacher\/overview$/);
}

test('全站：管理端各頁面與手機版無執行錯誤', async ({ page }) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.status() >= 500) errors.push(`${response.status()} ${response.url()}`); });
  await adminLogin(page);
  for (const route of ['overview', 'classes', 'exams', 'questions', `results?classId=${fixture.classId}`, 'teachers', 'system', 'cheat', `result/${fixture.studentId}?examId=${fixture.examId}&sessionId=${fixture.sessionId}`]) {
    await page.goto(`/teacher/${route}`);
    await page.waitForLoadState('networkidle');
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('main')).toBeVisible();
    expect(errors, route).toEqual([]);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ['exams', 'questions', `results?classId=${fixture.classId}`]) {
    await page.goto(`/teacher/${route}`);
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route).toBeTruthy();
  }
  await page.screenshot({ path: path.join(root, '_codex_artifacts/full-site-audit/results-mobile.png'), fullPage: true });
});

test('全站：成績日期、單筆詳情與真實 CSV 下載', async ({ page }) => {
  await adminLogin(page);
  await page.goto(`/teacher/results?classId=${fixture.classId}&examId=${fixture.examId}`);
  await expect(page.getByRole('cell', { name: 'Audit timed exam', exact: true }).first()).toBeVisible();
  await page.locator('#results-date').fill('2000-01-01');
  await expect(page.getByText('目前條件下沒有成績紀錄。')).toBeVisible();
  await page.locator('#results-date').fill(fixture.date);
  await expect(page.getByRole('cell', { name: 'Q2: B2' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '匯出完整 Log CSV', exact: true }).click();
  const file = await download;
  const csv = fs.readFileSync((await file.path())!, 'utf8');
  expect(csv).toContain('"answer"');
  expect(csv).toContain('""cefrLevel"":""B2""');
  await page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'Q2: B2', exact: true }) }).locator('.action-menu__trigger').click();
  await page.getByRole('button', { name: '查看細節', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`sessionId=${fixture.sessionId}`));
  await expect(page.getByText('Task Completion (TC)', { exact: true })).toBeVisible();
  await expect(page.getByText('Audit writing practice', { exact: true })).toHaveCount(0);
});

test('全站：練習恢復、既有 AI 建議、完成練習與 CEFR 成績', async ({ page }) => {
  await studentLogin(page, fixture.studentNumber);
  await page.goto(`/student/practice/${fixture.practiceId}`);
  await expect(page.locator('textarea').first()).toHaveValue(/Dear teacher/);
  await expect(page.getByText('練習模式', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: '完成練習', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '確認送出', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/student/result/${fixture.practiceId}`));
  await expect(page.getByText(/B2/).first()).toBeVisible({ timeout: 15000 });
});

test('全站：AIEnglishWise 介紹首頁可前往獨立 Writing 入口', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'AIEnglishWise 首頁', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /讓英文/ })).toBeVisible();
  await page.getByRole('link', { name: '進入寫作區', exact: true }).click();
  await expect(page).toHaveURL(/\/speaking\/writing\/login$/);
  await expect(page.locator('a[href="/student/login"]')).toBeVisible();
  await expect(page.locator('a[href="/teacher/login"]')).toBeVisible();
});

test('學生結果頁不因讀取登入資料而持續重抓結果', async ({ page }) => {
  let requests = 0;
  page.on('request', request => { if (request.url().includes(`/students/${fixture.studentId}/exams/${fixture.examId}/result`)) requests++; });
  await studentLogin(page, fixture.studentNumber);
  await page.goto(`/student/result/${fixture.examId}`);
  await expect(page.getByText(/B2/).first()).toBeVisible();
  await page.waitForTimeout(1200);
  expect(requests).toBeGreaterThan(0);
  expect(requests).toBeLessThanOrEqual(3);
});
