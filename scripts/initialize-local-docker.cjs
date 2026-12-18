const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const compose = ['compose', '-f', 'deploy/local/compose.yaml'];
function run(args, capture = false) {
  const result = spawnSync('docker', [...compose, ...args], { cwd: root, encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit', windowsHide: true, maxBuffer: 10 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(capture ? (result.stderr || result.stdout).slice(-3000) : `Docker command failed (${result.status})`);
  return (result.stdout || '').trim();
}
async function main() {
  require('./prepare-local-docker.cjs');
  run(['up', '-d', ...(process.argv.includes('--no-build') ? [] : ['--build'])]);
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      const responses = await Promise.all(['/api/announcements/active', '/speaking/api/health'].map(route => fetch('http://127.0.0.1:5196' + route, { signal: AbortSignal.timeout(2000) })));
      ready = responses.every(response => response.ok && response.headers.get('content-type')?.includes('application/json'));
      if (ready) break;
    } catch { /* The API watchers are compiling during startup. */ }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  if (!ready) throw new Error('Local APIs did not become ready. Check docker compose -f deploy/local/compose.yaml logs.');
  const count = run(['exec', '-T', 'postgres', 'psql', '-U', 'outwise', '-d', 'speaking', '-tAc', 'SELECT count(*) FROM users'], true);
  if (count === '0') {
    const log = run(['exec', '-T', '-e', 'SKIP_DEMO_STUDENT=1', 'speaking-api', 'pnpm', 'exec', 'prisma', 'db', 'seed'], true);
    fs.mkdirSync(path.join(root, '_codex_artifacts'), { recursive: true });
    fs.writeFileSync(path.join(root, '_codex_artifacts/local-docker-seed.log'), log);
  }
  for (const platform of ['writing', 'speaking']) {
    const result = spawnSync('docker', [...compose, 'exec', '-T', platform + '-api', 'node', '-', platform], {
      cwd: root, input: fs.readFileSync(path.join(root, 'deploy/local/sync-test-passwords.cjs')), stdio: ['pipe','inherit','inherit'], windowsHide: true,
    });
    if (result.status !== 0) throw new Error(platform + ' test account setup failed');
  }
  run(['exec', '-T', 'writing-api', 'node', '/app/bootstrap.cjs', 'writing']);
  run(['exec', '-T', 'speaking-api', 'node', '/app/bootstrap.cjs', 'speaking']);
  console.log('AIEnglishWise local Docker is ready: http://127.0.0.1:5196/');
  console.log('Normal sign-in is required. Local demo accounts: .secrets/local-docker-accounts.json');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
