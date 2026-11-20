import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 交卷後重跑 E2E 前清空李小華的 session，避免「已完成測驗」導致 skip。
 * 設 E2E_SKIP_SESSION_RESET=1 可略過（例如不想動本機 DB）。
 */
export default async function globalSetup() {
  const database = process.env.E2E_DATABASE_URL;
  if (!database) throw new Error('E2E_DATABASE_URL is required');
  if (process.env.E2E_SKIP_SESSION_RESET === '1') {
    console.log('[e2e global-setup] E2E_SKIP_SESSION_RESET=1，略過 session 重置');
    return;
  }
  const serverDir = path.resolve(__dirname, '../../../server');
  execSync('npx ts-node scripts/initialize-student-passwords.ts --apply', {
    cwd: serverDir, stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: database, DIRECT_URL: database, DB_URL: database },
  });
  execSync('npx ts-node scripts/e2e-reset-sessions.ts', {
    cwd: serverDir,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: database, DIRECT_URL: database, DB_URL: database },
  });
  execSync('node scripts/e2e-restore-practice.cjs', {
    cwd: serverDir,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: database, DIRECT_URL: database, DB_URL: database },
  });
}
