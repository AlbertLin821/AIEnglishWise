import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { config as loadEnv } from 'dotenv';

/**
 * 開發時 .env 放在 repo 根目錄，這個模式必須在 AppModule 之前被載入，
 * 因為 ConfigModule 的 validate 是在模式求值階段就會執行。
 */
const here = dirname(fileURLToPath(import.meta.url));

/** 往上找 pnpm-workspace.yaml 來定位 repo 根目錄，避免路徑層級變動時失效。 */
function findRepoRoot(start: string): string {
  let current = start;

  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(resolve(current, 'pnpm-workspace.yaml'))) {
      return current;
    }
    current = dirname(current);
  }

  return start;
}

const repoRoot = findRepoRoot(here);

loadEnv({ path: resolve(repoRoot, '.env') });
loadEnv({ path: resolve(repoRoot, 'apps/api/.env') });
