const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = 'http://127.0.0.1:3107/api';
const fixture = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../_codex_artifacts/full-site-audit/fixture.json')));
async function post(route, token, body) {
  const response = await fetch(base + route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
}
async function main() {
  const admin = await post('/auth/login', null, { email: 'system@writewise.example', password: 'SystemDemo123!' });
  assert.equal(admin.status, 201);
  const rounds = [];
  for (let round = 0; round < 3; round++) {
    const initialPassword = require('node:crypto').randomBytes(18).toString('base64url');
    const student = await post('/students', admin.body.accessToken, { initialPassword, studentId: `RACEFIX${Date.now()}${round}`, name: 'Parallel start regression', schoolName: 'Isolated audit', classId: fixture.classId });
    assert.equal(student.status, 201);
    const login = await post('/auth/student/verify', null, { studentId: student.body.studentId, password: initialPassword });
    const responses = await Promise.all(Array.from({ length: 20 }, () => post(`/exams/${fixture.practiceId}/practice/start`, login.body.accessToken, {})));
    assert(responses.every((response) => response.status === 201), JSON.stringify(responses.map((response) => response.status)));
    assert.equal(new Set(responses.map((response) => response.body.session.id)).size, 1);
    const id = responses[0].body.session.id;
    const questionId = responses[0].body.questions[0].id;
    assert.equal((await post(`/exams/sessions/${id}/answer`, login.body.accessToken, { questionId, content: 'Dear teacher, I will practise English every day. Thank you.', wordCount: 11 })).status, 201);
    assert.equal((await post(`/exams/sessions/${id}/submit`, login.body.accessToken, {})).status, 201);
    assert.equal((await post(`/exams/${fixture.practiceId}/practice/start`, login.body.accessToken, {})).status, 400);
    rounds.push({ concurrentRequests: 20, sharedSession: true, reopenSubmittedRejected: true });
  }
  const report = { passed: true, rounds, totalConcurrentStarts: 60, productionWrites: false };
  fs.writeFileSync(path.resolve(__dirname, '../_codex_artifacts/ui-review/practice-start-fixed.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
