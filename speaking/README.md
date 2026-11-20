# SpeakingWise AI

多語（繁體中文 / English / Tiếng Việt）英語口說評量與自主練習平台。
已整合至 WriteWise AI 專案的 `/speaking/` 路徑，兩邊帳號獨立。整合後的啟動與部署以 [整合說明](../docs/speaking-integration.md) 為準。以下其餘內容保留原專案開發背景。

設計來源為 `source/` 內的 12 張介面稿與題型說明文件，介面分「考試區 / 練習區」雙欄對照。
完整設計方向見 [DESIGN.md](DESIGN.md)，開發計畫見 [docs/development-plan.md](docs/development-plan.md)。

---

## 快速開始

```bash
# 1. 安裝依賴
pnpm install

# 2. 準備環境變數
cp .env.example .env
# 把 JWT_SECRET 換成自己的長隨機字串

# 3. 啟動基礎服務（postgres / redis / minio）
pnpm infra:up

# 4. 建立資料表並塞入示範題目
pnpm db:generate
pnpm db:migrate
pnpm db:seed

# 5. 啟動前後端
pnpm dev
```

- 前端：http://localhost:5173
- API：http://localhost:3000/api
- Socket.IO：ws://localhost:3000/ws

示範帳號：`student@speakingwise.ai` / `speakingwise2026`

---

## 專案結構

```
apps/
  web/          React 19 + Vite 8 + Tailwind v4 SPA
  api/          NestJS 12 + Prisma 6 + PostgreSQL 16 + Socket.IO
packages/
  ui/           @speakingwise/ui       design tokens 與共用元件
  i18n/         @speakingwise/i18n     三語字典（繁中 / EN / VI）
  shared/       @speakingwise/shared   Zod schema、型別、題型常數
infra/
  docker/       docker-compose（postgres, redis, minio, api, web）
  nginx/        前端反向代理設定
docs/           開發計畫、Prisma schema、design tokens
source/         原始介面稿與題型說明
```

## 技術選型

| 層          | 選擇                                              | 說明                                            |
| ----------- | ------------------------------------------------- | ----------------------------------------------- |
| 前端        | React 19 · Vite 8 · TypeScript 5.9                | Tailwind CSS v4 以 CSS-first 設定               |
| 前端狀態    | TanStack Query（伺服器狀態）· Zustand（工作階段） |                                                 |
| 後端        | NestJS 12                                         | ESM、Zod 驗證管線                               |
| ORM         | Prisma 6                                          | PostgreSQL 16，`prisma.config.ts` 管理 CLI 設定 |
| 佇列 / 快取 | Redis 7                                           | BullMQ（M2）· Socket.IO redis adapter           |
| 即時        | Socket.IO 4                                       | namespace `/ws`，JWT 握手驗證                   |
| 部署        | Docker Compose + Nginx                            |                                                 |

### 為什麼是 Prisma 6 而不是 7

Prisma 7 只出 ESM、強制 driver adapter，且官方支援的 TypeScript 上限是 5.9。
配合 NestJS 的 decorator 與 DI，Prisma 6 需要的改動更少、風險更低。
若之後要升 7，主要變更在 `prisma.config.ts`、`generator client` 輸出路徑與 `@prisma/adapter-pg`。

### 為什麼是 TypeScript 5.9

Prisma 7 的文件標示 TypeScript 支援範圍為 5.4 至 5.9，TS 7 尚未列入。
先停在 5.9 可以在升級 Prisma 時少一層變數。

---

## 三語策略

- 介面與輔助語言（按鈕、說明、提示、AI 回饋）可切換繁中 / English / Tiếng Việt
- **英文題目與作答內容維持英文**，不隨 UI 語言改變
- AI 產生的內容依當前 UI 語言產生
- `packages/i18n` 以 TypeScript 型別鎖定三份字典的 key 一致性，並有單元測試檢查插值變數

## 常用指令

```bash
pnpm dev          # turbo 啟動所有 app
pnpm build        # 建置所有 package
pnpm typecheck
pnpm test         # vitest
pnpm format

pnpm db:migrate   # 建立/套用 migration
pnpm db:seed      # 塞入示範題目
pnpm db:studio

pnpm infra:up            # postgres + redis + minio
pnpm infra:up:deploy     # 再加上 api + web 容器
pnpm infra:down

pnpm check:ai             # 驗證 AI 供應者真的能用（需先設定金鑰）
```

## 連接埠

| 模式                           | 網站                  | API                       |
| ------------------------------ | --------------------- | ------------------------- |
| 開發（`pnpm dev`）             | http://localhost:5173 | http://localhost:3000/api |
| 容器（`pnpm infra:up:deploy`） | http://localhost:8080 | http://localhost:3001/api |

容器模式的 API 映射到 3001，開發模式用 3000，兩種模式可以同時運作。

## 目前的進度

**M0（骨架）已完成**：monorepo、design tokens、三語框架、真實登入、Prisma schema 與 seed、
題目瀏覽、手機版導覽、Docker 部署。

**M1（口說作答）已完成**：

- 10 種題型都照 `source/` 的版型渲染（朗讀意群、照片、Q5-Q7、資料表、意見題、七句複誦、訪談、IELTS P1/P2/P3）
- 準備倒數 → 作答倒數 → 到時自動停止錄音；可切題，切題會重設錄音
- MediaRecorder 錄音、AnalyserNode 即時波形、錄完畫靜態波形、IndexedDB 草稿可還原
- 題目音訊：瀏覽器語音合成朗讀英文題目，保留播放次數與播放中狀態
- 三層提示由資料庫供應，錄音完成後 AI 建議與 AI 評分解鎖；逐字稿面板可摺疊

**M2（AI 管線）已完成**：

- 錄音上傳到 MinIO，評分工作走 BullMQ 佇列，結果以 Socket.IO 推送
- `packages/ai` 統一 `transcribe` 與 `score`，**Gemini 與 OpenAI 兩把金鑰都能用**：
  - `AI_PROVIDER=auto`（預設）：哪一把金鑰存在就用哪一個，兩把都有時優先 Gemini
  - `AI_PROVIDER=gemini` / `openai`：指定只走該供應者
  - 兩把都沒有：退回合成供應器，介面會標示「示範結果」，不會冒充真的 AI 評分
- 已用真實 OpenAI 驗收：`whisper-1` 逐字稿約 1.4 秒、`gpt-6-luna` 結構化評分約 6 秒，
  回饋會依使用者語言（繁中／English／Tiếng Việt）輸出
- 作答頁可送出，送出後顯示評分狀態、AI 評分面板與逐字稿

**尚未完成**：

- **Gemini 供應者尚未用真實金鑰驗收**（目前只有 OpenAI 有可用的金鑰）
- 題目音訊仍用瀏覽器語音合成，正式版要改接預生成音檔
- 錄音完整歷史、分段重聽、學習歷程、模擬測驗、教材資源、教師端

示範題目取自 `source/` 介面稿中的英文原文；介面稿沒有呈現的段落（例如聽後複誦的第 2 到 7 句）
在資料庫中標記為 `pending`，等 M3 題庫製作時補齊。

## 與 WriteWise AI 的關係

SpeakingWise AI 最終會併入 [WriteWise AI](https://writewiseai.tw/) 成為同一個站台，
主頁有兩個入口（寫作／口說），管理者帳號共用，老師與學生帳號各自獨立，全站支援繁中、
English、Tiếng Việt 三語。合併前的口說練習會先在這個 repo 完成並驗證。

詳細的合併決策與待處理差異見 [docs/development-plan.md](docs/development-plan.md) §2.6。

## 開發守則

見 [AGENTS.md](AGENTS.md)。
