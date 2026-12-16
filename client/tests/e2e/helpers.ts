import { expect, type Page } from '@playwright/test';

function fixturePassword(name: string) {
  const value = process.env[name];
  if (!value) throw new Error('Provide ' + name + ' for the isolated test accounts');
  return value;
}

export async function openWritingLogin(page: Page, entry: 'student' | 'teacher') {
  await page.goto('/' + entry + '/login');
  await expect(page).toHaveURL(/\/speaking\/writing\/login$/);
  await expect(page.getByRole('heading', { name: '登入 Writing' })).toBeVisible();
}

export async function submitLogin(page: Page, account: string, password: string) {
  await page.locator('#speaking-email').fill(account);
  await page.locator('#speaking-password').fill(password);
  await page.locator('form button[type=submit]').click();
}

export async function studentLogin(page: Page, studentId = '411200001', password?: string) {
  const key = studentId === '411200001' ? 'E2E_STUDENT_PASSWORD'
    : studentId === '411200002' ? 'E2E_STUDENT_PASSWORD_2' : 'E2E_AUDIT_PASSWORD';
  await openWritingLogin(page, 'student');
  await submitLogin(page, studentId, password ?? fixturePassword(key));
  await expect(page).toHaveURL(/\/student\/exams$/);
}

export async function adminLogin(page: Page) {
  await openWritingLogin(page, 'teacher');
  await submitLogin(page, process.env.E2E_ADMIN_EMAIL || 'system@writewise.example', fixturePassword('E2E_ADMIN_PASSWORD'));
  await expect(page).toHaveURL(/\/teacher\/overview$/);
}

export async function prepareExam(page: Page, examId = 1) {
  await page.goto(`/student/exam/${examId}/intro`);
  const start = page.getByRole('button', { name: /開始作答|繼續作答/ });
  await expect(start).toBeDisabled();
  await page.locator('#exam-keyboard-test').pressSequentially('Ready');
  await start.click();
  await expect(page.getByTestId('exam-ws-status')).toBeVisible();
}
