const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const origin = process.env.OUTWISE_HOME_CHECK_ORIGIN || 'http://127.0.0.1:5196';
const accounts = JSON.parse(fs.readFileSync(path.join(root, '.secrets/local-docker-accounts.json'), 'utf8'));
async function get(url, token) {
  const response = await fetch(origin + url, { headers: token ? { Authorization: `Bearer ${token}` } : undefined });
  assert.equal(response.status, 200, `${url} must remain available`);
  return response;
}
async function main() {
  const home = await (await get('/')).text();
  assert(home.includes('preview-entry-actions'));
  assert(!home.includes('設計測試版'));
  assert(!home.includes('preview-review-footer'));
  assert(!home.includes('subpageBreadcrumbBar'));
  assert(home.includes('href="/speaking/login"'));
  assert(home.includes('href="/speaking/writing/login"'));
  for (const resource of [...home.matchAll(/(?:src|href)="(\/home\/[^"?]+)(?:\?[^" ]+)?"/g)].map(match => match[1])) await get(resource);
  console.log('PASS approved homepage, static assets and platform entry links');
  for (const route of ['/speaking/login', '/speaking/writing/login', '/student/exams', '/teacher/overview', '/student/practice/1', '/student/exam/2', '/speaking/teaching', '/speaking/practice']) await get(route);
  console.log('PASS existing application routes');
  for (const [platform, roles] of Object.entries(accounts)) {
    for (const [role, credentials] of Object.entries(roles)) {
      const endpoint = platform === 'writing' ? '/api/auth/sign-in' : '/speaking/api/auth/login';
      const payload = platform === 'writing' ? { account: credentials.email || credentials.studentId, password: credentials.password } : credentials;
      const response = await fetch(origin + endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      assert(response.ok, `${platform}/${role} login must succeed`);
      const session = await response.json();
      const actualRole = platform === 'writing' ? session.role : session.user.role;
      assert.equal(actualRole.toLowerCase(), role);
      assert(session.accessToken);
      if (platform === 'writing') {
        await get(role === 'student' ? `/api/students/${session.student.id}/exams` : '/api/exams', session.accessToken);
        if (role === 'student') {
          const denied = await fetch(origin + '/api/exams', { headers: { Authorization: `Bearer ${session.accessToken}` } });
          assert.equal(denied.status, 403);
        }
      } else {
        await get('/speaking/api/users/me', session.accessToken);
        await get(role === 'student' ? '/speaking/api/exams' : '/speaking/api/teaching/exams', session.accessToken);
        if (role === 'student') {
          const denied = await fetch(origin + '/speaking/api/teaching/exams', { headers: { Authorization: `Bearer ${session.accessToken}` } });
          assert.equal(denied.status, 403);
        }
      }
      console.log(`PASS ${platform}/${role} login, authorized data and role separation`);
    }
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
