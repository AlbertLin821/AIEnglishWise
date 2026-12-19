// Runs Docker Compose for the UI redesign preview: the local stack again, as a separate project
// (aienglishwise-redesign) with its own data volumes, serving this worktree at http://127.0.0.1:5296/.
// Usage: node scripts/redesign-docker.cjs up -d | ps | logs --tail 60 writing-web | stop
// Secrets stay in the main checkout; pass its path as AIENGLISHWISE_MAIN when it is not the default.
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const main = process.env.AIENGLISHWISE_MAIN || path.resolve(root, '..', 'AIEnglishWise');
const result = spawnSync('docker', [
  'compose', '-p', 'aienglishwise-redesign',
  '--env-file', path.join(main, 'deploy/local/.env'),
  '-f', 'deploy/local/compose.yaml', '-f', 'deploy/local/redesign.yaml',
  ...process.argv.slice(2),
], { cwd: root, stdio: 'inherit', windowsHide: true, env: { ...process.env, MAIN_SECRETS: path.join(main, '.secrets').replace(/\\/g, '/') } });
process.exitCode = result.status ?? 1;
