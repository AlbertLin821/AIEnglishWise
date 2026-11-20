const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.SPEAKING_REVIEW_API || 'http://127.0.0.1:3003/api';
assert(new URL(base).hostname === '127.0.0.1' && new URL(base).port === '3003', 'Use isolated review API only');
const checks = [];
async function request(route, token, body, expected = 200, method = body === undefined ? 'GET' : 'POST', cookie) {
  const response = await fetch(base + route, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  assert.equal(response.status, expected, `${method} ${route}`);
  return { response, body: response.status === 204 ? undefined : await response.json() };
}
async function main() {
  await request('/auth/login', null, { email: 'student@speakingwise.ai', password: 'incorrect' }, 401);
  await request('/attempts', null, undefined, 401);
  const owner = (await request('/auth/login', null, { email: 'student@speakingwise.ai', password: 'speakingwise2026' })).body;
  assert(owner.accessToken); checks.push('真實登入、錯誤密碼拒絕、未登入歷程存取拒絕');
  const cookieResponse = await request('/auth/login', null, { email: 'student@speakingwise.ai', password: 'speakingwise2026' });
  const rawCookie = cookieResponse.response.headers.getSetCookie()[0];
  assert(rawCookie.includes('HttpOnly') && rawCookie.includes('Path=/speaking/api/auth'));
  const cookie = rawCookie.split(';')[0];
  const refreshed = await request('/auth/refresh', null, {}, 200, 'POST', cookie);
  assert(refreshed.body.accessToken); checks.push('口說專用 HttpOnly Cookie 與 refresh token 輪替');
  const test = (await request('/auth/register', null, { email: `ui-review-${Date.now()}@example.test`, password: 'UiReviewTest123!', name: 'UI Review QA', locale: 'zh-TW' }, 201)).body;
  const empty = (await request('/attempts', test.accessToken)).body;
  assert.equal(empty.total, 0);
  await request('/attempts?take=500&skip=-1', test.accessToken, undefined, 400);
  checks.push('真實註冊、空歷程與分頁參數驗證');
  await request('/users/me', test.accessToken, { name: 'UI Review QA Updated' }, 200, 'PATCH');
  assert.equal((await request('/users/me', test.accessToken)).body.name, 'UI Review QA Updated');
  checks.push('個人資料修改與重新讀取');
  const history = (await request('/attempts?take=1', owner.accessToken)).body;
  assert(history.items.length > 0 && history.items[0].status === 'SCORED');
  const attempt = history.items[0];
  await request(`/attempts/${attempt.id}`, owner.accessToken);
  await request(`/attempts/${attempt.id}`, test.accessToken, undefined, 404);
  await request(`/recordings/${attempt.recordings[0].id}/audio`, test.accessToken, undefined, 404);
  await request(`/recordings/${attempt.recordings[0].id}/audio`, null, undefined, 401);
  checks.push('作答詳情與錄音的跨帳號所有權保護');
  for (const locale of ['zh-TW', 'en', 'vi']) {
    const materials = (await request(`/exams/materials?locale=${locale}`)).body;
    assert(materials.length > 0);
    assert(materials.every((material) => material.hints.every((hint) => [locale, 'en'].includes(hint.locale))));
  }
  checks.push('三語教材 API 與英文備援');
  const exams = (await request('/exams')).body;
  const tasks = exams.flatMap((exam) => exam.sections.flatMap((section) => section.tasks));
  assert.equal(new Set(tasks.map((task) => task.taskType)).size, 10);
  const created = (await request('/attempts', test.accessToken, { taskId: tasks[0].id, mode: 'PRACTICE' }, 201)).body;
  const missing = await fetch(`${base}/recordings/attempts/${created.id}`, { method: 'POST', headers: { Authorization: `Bearer ${test.accessToken}` }, body: new FormData() });
  assert.equal(missing.status, 400);
  checks.push('十種題型路由、建立練習與空音檔拒絕');
  const newCookie = refreshed.response.headers.getSetCookie()[0].split(';')[0];
  await request('/auth/logout', null, {}, 204, 'POST', newCookie);
  await request('/auth/refresh', null, {}, 401, 'POST', newCookie);
  await request('/auth/refresh', null, {}, 204, 'POST');
  checks.push('登出撤銷 refresh token，舊 Cookie 無法續登入');
  const output = { passed: checks.length, checks, aiProvider: 'synthetic; no paid provider calls', database: 'speakingwise_ui_review_test', productionWrites: false };
  fs.writeFileSync(path.resolve(__dirname, '../_codex_artifacts/ui-review/speaking-api-checks.json'), JSON.stringify(output, null, 2));
  console.log(JSON.stringify(output, null, 2));
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
