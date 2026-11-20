# SpeakingWise AI

多語（繁中 / English / Tiếng Việt）英語口說評量與自主練習平台。已整合至 WriteWise AI 的 `/speaking/`，兩邊帳號獨立。開發前端使用 5174、API 使用 3002，避免影響寫作服務。整合設定以 `../docs/speaking-integration.md` 為準。

## Monorepo

pnpm workspaces + Turborepo。

```
apps/web      React 19 + Vite 8 + Tailwind v4 SPA
apps/api      NestJS 12 + Prisma 7 + PostgreSQL 16 + Socket.IO
apps/worker   BullMQ consumer（transcribe / score / tts）
packages/ui       @speakingwise/ui      design tokens + 共用元件
packages/i18n     @speakingwise/i18n    三語字典
packages/shared   @speakingwise/shared  Zod DTO、型別、常數
packages/ai       @speakingwise/ai      provider adapter、prompt registry
packages/config   @speakingwise/config  tsconfig / eslint 共用設定
infra/docker      docker-compose（postgres, redis, minio）
docs/             開發計畫、prisma schema、design tokens
```

## 常用指令

```bash
pnpm install
pnpm dev                    # turbo：所有 app 開發模式
pnpm typecheck
pnpm build

pnpm infra:up               # postgres + redis + minio
pnpm db:generate
pnpm db:migrate
pnpm db:seed
```

## 開發守則

- **UI 一律走 `packages/ui`** 的元件與 token，不要在 app 內散落硬編碼色碼或圓角。
- **顏色只從 `packages/ui/src/styles.css` 取值**。teal 是產品識別色，`#0077b6` 系為 WriteWise 相容色。
- **文案不得出現 em dash（—）**，改用逗號、句號或括號。
- **不要用 PowerShell 的 `Set-Content` 改含中文的檔案**，會把 UTF-8 內容轉壞。用編輯工具改，或用 Node 的 `fs` 以 utf8 讀寫。
- **三語字典要同步**：新增 key 時 `zh-TW` / `en` / `vi` 三份都要補，`packages/i18n` 有 key 完整性測試。
- **英文題目與作答內容維持英文**，不隨 UI 語言改變。翻譯只涵蓋介面、提示與 AI 回饋。
- **AI 產出一律標註 `model` 與 `promptVersion`**，方便成本追蹤與替換模型。
- **導覽列的每個項目都必須有真實路由**，未實作的頁面要明確標示為coming soon，不可放死連結。
- **元件要覆蓋三種狀態**：載入中、空資料、錯誤。

## 口說作答頁

- 版型照 `source/` 的介面稿，每種題型在 `apps/web/src/features/speaking/TaskContent.tsx` 有一個分支。
- 考試區與練習區由 `packages/ui` 的 `ModeSplit` 負責：桌機雙欄，平板與手機用分段控制切換。
- 錄音邏輯放在 `apps/web/src/features/speaking/useRecorder.ts`，草稿存在 IndexedDB。
- 題目文字由 `TaskContent` 統一呈現，`SpeakingPage` 不要另外再輸出一次 `prompt`，否則會重複。
- 時間規格以 `Task.timing` 為準，多題型用 `content.questions[].answerSec`，不要寫死在前端。
- 尚未串接的後端功能（錄音上傳、逐字稿、AI 評分）要以停用狀態呈現，不要假裝可用。

<!-- antislop:start -->

## antislop

For UI, copy, people, mobile layout, or code comments work, read `skills/antislop/SKILL.md` (core) and then the skill for the task:

- UI / visual: `skills/antislop-ui/SKILL.md`
- Copy / text: `skills/antislop-copywriting/SKILL.md`
- People / accessibility: `skills/antislop-human/SKILL.md`
- Mobile / responsive: `skills/antislop-layoutmobile/SKILL.md`
- Code comments: `skills/antislop-code/SKILL.md`
  Before starting, follow the core's "Two Usage Modes" section in strict order: explicit session instruction first, then global preference, then ask. A session instruction always wins. For a resolved mode, say `antislop active: <mode> (session override).` or `antislop active: <mode> (global preference).` once before presenting findings or making edits, using the actual mode and source. Acknowledging the user's request without naming the source does not replace this notice.
  Only an explicit choice of antislop during or after selects a session mode. A request to review, audit, or avoid file edits does not select a mode; read the global preference in that case. Another skill's mode does not select an antislop mode.
  If the mode is unresolved, ask during/after and end the response; wait for the answer before any UI review, planning, or concept. For read-only tasks, put the active-mode notice only at the start of the final answer, never in progress messages. For editing tasks, announce before the first edit and omit it from the final answer.
  To update antislop later: download `antislop.md` again, or run `npx antislop-ai --update` if it was installed as skill folders.

<!-- antislop:end -->
