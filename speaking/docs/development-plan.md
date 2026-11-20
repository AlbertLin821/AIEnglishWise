# SpeakingWise AI：開發計畫

> 多語（繁中 / English / Tiếng Việt）英語口說評量與自主練習平台
> 參考設計：[writewiseai.tw](https://writewiseai.tw/)（HALL Lab）
> 來源素材：`source/`（12 張介面稿 + 題型操作說明 docx）

---

## 0. 摘要

SpeakingWise AI 是 writewiseai.tw（WriteWise AI，寫作考試平台）的姊妹產品，共享同一套帳號、視覺語言與 AI 基礎設施，專注在**英語口說**領域。

核心差異化：

|          | WriteWise AI             | SpeakingWise AI                              |
| -------- | ------------------------ | -------------------------------------------- |
| 測驗型態 | 寫作（作文題、圖表描述） | 口說（朗讀、照片描述、問答、意見表達、訪談） |
| 作答媒介 | 文字輸入 + 筆劃手寫      | 麥克風錄音 + 波形 + 逐字稿                   |
| AI 角色  | 批改、評分與回饋         | 轉寫、發音/內容評分、提示建議                |
| 語言     | 繁中介面                 | 繁中 / EN / VI 三語介面與輔助                |

---

## 1. 設計來源分析

### 1.1 設計語言（沿用 WriteWise AI tokens）

從 `writewiseai.tw/assets/index-*.css` 擷取的既有 design token，SpeakingWise 直接沿用以確保兩站視覺一致：

```
--color-primary: #0077b6      --font-family: "Noto Sans TC","Microsoft JhengHei","Inter"
--color-secondary: #48cae4    --font-size-xs .. 3xl
--color-success: #2a9d8f      --space-xs .. 3xl
--color-warning: #e9c46a      --radius-sm/md/lg/full: 4/8/12/9999px
--color-danger: #e76f51       --shadow-sm/md/lg
--color-text: #2d3436         --transition-fast/base: .15s/.25s ease
```

Speakingwise 介面稿另引入 **teal 主色**（`#0FB5C9` 系）與深色導覽列（`#23272F`），作為口說產品的識別色；此組擴充 token 定義於 `packages/ui/tokens.css`，同時產出 `writewiseai` 相容的 `theme.css`（共用 token 檔案，後續兩案合併為 design system package）。

### 1.2 介面稿盤點（12 張）

| #   | 檔案主題                 | 區塊            | 重點                                           |
| --- | ------------------------ | --------------- | ---------------------------------------------- |
| 1   | 產品總覽概念圖           | 考試區 / 練習區 | 雙欄對照、三語介面字典、語言切換器             |
| 2   | TOEIC 回答問題 Q5–7      | 雙欄            | 主題 + 三題 chips、題目音訊、15s 計時          |
| 3   | TOEIC 朗讀 Q1–2          | 雙欄            | 短文、三行意群切分（`/`）、準備中狀態          |
| 4   | TOEIC 依據資料回答 Q8–10 | 雙欄            | 固定資料表、題目播放次數標示                   |
| 5   | TOEIC 表達意見 Q11       | 雙欄            | 準備 45s / 作答 60s、波形、立場→原因→例子→結論 |
| 6   | TOEIC 照片描述 Q3–4      | 雙欄            | 大圖固定、倒數 + 錄音控制                      |
| 7   | TOEFL 聽後複誦           | 雙欄            | 校園地圖、七句進度圓點、首次作答後解鎖原句對照 |
| 8   | TOEFL 訪談回答           | 雙欄            | 四題進度、問題音訊 + 45s                       |
| 9   | IELTS Part 2 長篇口說    | 雙欄            | 題卡、準備筆記、1min 準備 / 2min 口說          |
| 10  | IELTS Part 3 深入討論    | 雙欄            | 考官對話稿、追問、Part 3 剩餘時間              |
| 11  | IELTS Part 1 日常訪談    | 雙欄            | 主題 / 輪次、Transcript 面板                   |
| 12  | TOEIC 第 8 題播放修正版  | 雙欄            | 「第 8 題 / 題目播放一次」                     |

### 1.3 題型規格（來自 docx，10 種題型）

**TOEIC Speaking（5 種）**

| 題型                                   | 流程                                                          | 時間                  | 輔助重點                           |
| -------------------------------------- | ------------------------------------------------------------- | --------------------- | ---------------------------------- |
| 朗讀 Read a Text Aloud                 | 準備 → 朗讀錄音 → 提交                                        | 準備 45s / 作答 45s   | 意群、停頓、重音                   |
| 照片描述 Describe a Picture            | 大圖固定 → 倒數 → 錄音                                        | 準備 45s / 作答 30s   | 場景 → 人物動作 → 位置細節         |
| 回答問題 Respond to Questions          | 主題 + 三題 chips → 逐題播放 → 切換回答時間                   | Q5–6 各 15s / Q7 30s  | 回答方向、句型；檢查切題性與完整度 |
| 依據資料回答 Respond Using Information | 資料表固定可見（資料閱讀 45s + 題後緩衝 3s）→ 播放問題 → 錄音 | Q8–9 各 15s / Q10 30s | 定位、核對、整合；題目播放次數     |
| 表達意見 Express an Opinion            | 題目 → 準備倒數 → 錄音                                        | 準備 45s / 作答 60s   | 立場 → 原因 → 例子 → 結論          |

**TOEFL iBT 2026（2 種）**

| 題型                       | 流程                                                                       | 輔助重點                                                                                   |
| -------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 聽後複誦 Listen and Repeat | 情境圖 + 七句進度 → 逐句播放（每句僅一次，鈴聲提示後才開始複誦）→ 逐句錄音 | 回答時間 8–12 秒（依題目設定）；首次作答後開放原句對照、分段重聽與重錄；檢查漏詞與可理解度 |
| 訪談回答 Take an Interview | 訪談主題 + 四題進度 → 播放問題 → 回答（無額外準備）                        | 構思與組織提示；單題練習立即回饋                                                           |

**IELTS Speaking（3 種）**

| 題型            | 流程                                    | 輔助重點                                    |
| --------------- | --------------------------------------- | ------------------------------------------- |
| Part 1 日常訪談 | 主題 + 當前輪次 → 問題音訊 → 回答       | 直接回答 + 補充細節；完成後查看錄音與逐字稿 |
| Part 2 長篇口說 | 題卡 + 準備筆記 → 準備 1min → 口說 2min | 依題卡安排敘述順序                          |
| Part 3 深入討論 | 延伸主題 + 當前問題 + 追問              | 解釋、比較、推論、舉例                      |

### 1.4 共通 UI 元件（10 種）

1. **AppShell**：深色頂欄 + logo `speakingwise AI` + 導覽 + 語言切換器（繁中 / EN / VI）
2. **ModeSplit**：考試區 / 練習區 雙欄對照（練習區多出提示與 AI 面板）
3. **ExamTimer / PracticeTimer**：準備倒數、作答倒數、剩餘時間
4. **QuestionChips**：Q1–Q3、1–7 圓點進度（含作答狀態）
5. **AudioPlayer**：播放/暫停、進度條、0:00 / 0:05、倍速 1.0x、音量、播放次數標示
6. **Recorder**：錄音鈕（紅點）、波形（waveform）、回放、重新錄音、麥克風連線狀態、自動儲存
7. **HintStack**：提示 1 / 2 / 3 分層展開（bulb / list 圖示）
8. **AIActionBar**：AI 建議 / AI 評分（完成錄音後解鎖）
9. **SupportPanel**：Tabs = 提示內容 / AI 建議 / AI 評分
10. **TranscriptPanel**：逐字稿摺疊面板

### 1.5 三語策略

- **介面與輔助語言**（按鈕、說明、提示、AI 回饋）可切換繁中 / English / Tiếng Việt
- **英文題目與作答內容維持英文**（不隨 UI 語言改變）
- i18n key 命名空間：`nav.*`、`exam.*`、`practice.*`、`hint.*`、`ai.*`、`score.*`、`toeic.*` / `toefl.*` / `ielts.*`
- AI 生成內容（提示、建議、回饋、逐字稿翻譯）依當前 UI 語言產生

---

## 2. 技術架構

### 2.1 技術棧

> 實際採用版本於 2026-11-14 M0 實作時確認，與初稿的差異見 §2.5。

| 層        | 選擇                                                          | 版本                           |
| --------- | ------------------------------------------------------------- | ------------------------------ |
| 前端      | React + Vite + TypeScript                                     | React 19.3 / Vite 8.3 / TS 5.9 |
| 前端 UI   | Tailwind CSS v4（CSS-first）+ Radix UI + react-i18next        |                                |
| 前端狀態  | TanStack Query (server state) + Zustand (session/timer state) |                                |
| 即時      | Socket.IO v4                                                  |                                |
| 後端      | NestJS + TypeScript（ESM）                                    | NestJS 12                      |
| ORM       | Prisma                                                        | 6.19                           |
| DB        | PostgreSQL                                                    | 16                             |
| 佇列/快取 | Redis + BullMQ                                                | Redis 7                        |
| AI        | Gemini（主）＋ OpenAI（備援/輔助）統一 gateway                | Gemini 2.5 / GPT-5             |
| STT       | Gemini audio input 或 Whisper API（抽象為 `SttProvider`）     |                                |
| TTS       | Gemini TTS / OpenAI TTS（題目音訊預生成）                     |                                |
| 物件儲存  | S3 相容（本地 MinIO，部署可切 AWS S3 / Cloudflare R2）        |                                |
| 部署      | Docker Compose + Nginx                                        |                                |
| Monorepo  | pnpm workspaces + Turborepo                                   |                                |

### 2.2 系統拓撲

```
                        ┌──────────────────────────┐
  Browser ──── HTTPS ──▶│  Nginx (web)             │
   React 19 SPA          │  /        → web (static)│
        │                │  /api     → api :3000   │
        │  WSS /ws       │  /ws      → api :3000   │
        └────────────────▶└───────────┬─────────────┘
                                     │
                        ┌────────────▼──────────────┐
                        │ NestJS API                 │
                        │  Auth · Exam · Recording   │
                        │  Hint · Score · Progress   │
                        │  Socket.IO gateway         │
                        └──┬──────────┬──────────┬───┘
                           │          │          │
              ┌────────────▼──┐  ┌────▼─────┐  ┌─▼──────────┐
              │ PostgreSQL 16 │  │ Redis 7  │  │ AI Gateway │
              │  + Prisma    │  │ BullMQ   │  │ Gemini/OpenAI│
              └──────────────┘  │ pub/sub  │  └────────────┘
                                └────┬─────┘
                                     │ queue
                              ┌──────▼───────┐
                              │ worker (Nest)│
                              │ transcribe   │
                              │ score        │
                              │ tts          │
                              └──────┬───────┘
                                     │
                              ┌──────▼───────┐
                              │ MinIO / S3   │
                              │ audio assets │
                              └──────────────┘
```

### 2.3 Monorepo 結構

```
nkust-speaking/
├─ apps/
│  ├─ web/                    # React 19 + Vite SPA
│  │  ├─ src/
│  │  │  ├─ app/              # router, providers, layout
│  │  │  ├─ features/
│  │  │  │  ├─ auth/          # login, register, language pref
│  │  │  │  ├─ home/          # 首頁 / 題型入口
│  │  │  │  ├─ exam/          # 考試區（限時）
│  │  │  │  ├─ practice/      # 練習區（分層 + AI）
│  │  │  │  ├─ recorder/      # 錄音 / 波形 / 播放器 hooks
│  │  │  │  ├─ progress/      # 學習記錄 / 學習歷程
│  │  │  │  ├─ materials/     # 教材資源
│  │  │  │  └─ settings/
│  │  │  ├─ components/       # 設計系統元件（ui package re-export + app-specific）
│  │  │  ├─ lib/              # api client, socket client, s3 uploader, i18n
│  │  │  └─ styles/
│  │  └─ vite.config.ts
│  ├─ api/                    # NestJS
│  │  ├─ src/modules/
│  │  │  ├─ auth/  users/  exams/  tasks/  attempts/
│  │  │  ├─ recordings/  transcripts/  hints/  scoring/
│  │  │  ├─ ai/  queue/  realtime/  progress/  materials/
│  │  └─ prisma/
│  └─ worker/                 # BullMQ consumer（可與 api 共用 workspace 程式碼）
├─ packages/
│  ├─ ui/                     # @speakingwise/ui：design tokens + 共用元件
│  ├─ i18n/                   # @speakingwise/i18n：三語字典
│  ├─ shared/                 # @speakingwise/shared：Zod DTO、型別、常數
│  ├─ ai/                     # @speakingwise/ai：provider adapter、prompt registry
│  └─ config/                 # eslint / tsconfig / prettier 統一設定
├─ infra/
│  ├─ docker/  nginx/  minio/
│  └─ docker-compose.yml
├─ docs/
└─ package.json  pnpm-workspace.yaml  turbo.json
```

### 2.4 與 WriteWise AI 的整合策略

| 面向              | 做法                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Design tokens** | 抽成 `packages/ui/tokens.css`；WriteWise 改為引用同一檔案，SpeakingWise 加 teal 延伸層                                                      |
| **帳號 / 身份**   | 共用 Identity：JWT access + refresh（HttpOnly cookie）、同一 `users` 資料表來源。SpeakingWise 額外欄位 `preferred_locale`、`speaking_level` |
| **角色**          | WriteWise 的 學生 / 老師 / 管理端 沿用；SpeakingWise 增加 `examiner`（可用 AI 代替）                                                        |
| **AI Gateway**    | 抽 `packages/ai`：統一 provider 選擇、重試、token 計費、`usage` 記錄、prompt 版本控管                                                       |
| **學習歷程總覽**  | WriteWise 首頁新增 SpeakingWise 卡片（口說分數、連續練習天數），反向亦然                                                                    |
| **互跳入口**      | 兩站登入後互相導覽，共享 credits / 方案                                                                                                     |
| **部署**          | 初期獨立 Compose（不同子網域），中期合併同一 `docker-compose` profile（`writewise` / `speakingwise`）                                       |

### 2.5 實作時的技術決策（M0）

初稿的版本號在實作時已過時，以下是實際選擇與理由：

| 項目       | 初稿            | 實際                       | 理由                                                                                                                              |
| ---------- | --------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript | 5.x（未指定）   | 5.9.3                      | Prisma 7 的官方支援範圍是 5.4 到 5.9，TS 7 尚未列入                                                                               |
| Prisma     | 6.x             | 6.19.3                     | Prisma 7 只出 ESM、強制 driver adapter、`generator client` 必須指定輸出路徑。配合 NestJS 的 decorator 與 DI，改動成本與風險都較高 |
| NestJS     | 11              | 12                         | 現行穩定版                                                                                                                        |
| Vite       | 7               | 8.3                        | 現行穩定版，Tailwind v4.3 已支援                                                                                                  |
| 模組格式   | 預設 CJS        | 全面 ESM                   | NestJS 12 與 Prisma 6 都可用 ESM；packages 統一 `type: module`，相對 import 一律帶 `.js`                                          |
| 驗證       | class-validator | Zod（`ZodValidationPipe`） | 與 `packages/shared` 共用同一份 schema，前後端規則不會分歧                                                                        |

升級 Prisma 7 的前置工作已盤點：改 `prisma.config.ts`、改 `generator client` 輸出路徑、
引入 `@prisma/adapter-pg`，以及 `useDefineForClassFields: false` 的 decorator 相容性設定。

### 2.6 與 WriteWise AI 合併的架構決定（2026-11-16 確認）

`WriteWise AI` 專案裡已有一份口說整合（`SpeakingWorkspace.tsx`、23 個 migration、
錄音與 Gemini 評分），但口說是以「考卷中的一種題型」存在，且只有統一口說工作區，
沒有 `source/` 的 10 種雙面板版型。已確認的決定：

| 項目     | 決定                                                                  |
| -------- | --------------------------------------------------------------------- |
| 執行順序 | 先在 `NKuST-speaking` 把口說練習做完（照 `source/` 版型），再一次合併 |
| 站台形態 | 單一站台，主頁兩個入口：WriteWise AI（寫作）／SpeakWise AI（口說）    |
| 帳號     | **管理者帳號共用**；老師帳號與學生帳號各自獨立                        |
| 語言     | **全站三語**（繁中 / English / Tiếng Việt），含 WriteWise 的寫作文案  |
| 口說版型 | 以 `source/` 為準；WriteWise 現有的 `SpeakingWorkspace` 之後整段替換  |

合併後的目標路由：

```
WriteWise AI（單一站台）
├── /                     主頁：WriteWise AI（寫作）｜SpeakWise AI（口說）兩個入口
├── /student/...          寫作考試流程（既有，不動）
├── /speak/...            口說入口：題庫瀏覽 → source/ 版型作答 → AI 回饋
└── /teacher/...          教師端（既有 + 可出題）
```

合併時要處理的差異：

1. **樣式系統**：WriteWise 的 client 沒有用 Tailwind，是 680 條手寫 utility class
   （`client/src/index.css`）加 `@astryxdesign/core` 與 StyleX。
   `packages/ui` 是 Tailwind v4，搬過去有兩條路：把 Tailwind v4 加進 WriteWise 的 client，
   或用 WriteWise 的語彙重寫口說版型。這個取捨要在合併前定案。
2. **樣式依賴**：WriteWise 的 client 用 npm，SpeakWise 用 pnpm workspaces，
   合併時要把 `packages/ui`、`packages/i18n`、`packages/shared` 的產出搬過去。
3. **資料庫**：WriteWise 已有 students / classes / exams / Answer / SpeakingRecording，
   合併時 SpeakWise 這邊的使用者、考卷、登入模組要捨棄，只保留題型與作答歷程。
4. **登入**：SpeakWise 目前是 email + 密碼，WriteWise 學生端是學號 + 姓名。
   合併後學生端改用 WriteWise 的登入流程，口說入口共用同一組學生session。
5. **三語**：WriteWise 的 `studentMessages.ts`（32KB）與 `teacherMessages.ts`（10KB）
   只有繁中與英文，要補越南文。`packages/i18n` 的型別鎖定做法可以沿用。
6. **教師端口說題**：WriteWise 已有把口說題放進考卷的能力，
   但沒有獨立的「口說題庫管理」；是否要補由教師端範圍決定。

---

## 3. 資料模型（Prisma 摘要）

完整 schema 見 `docs/prisma-schema.prisma`。

```
User ──┬── UserLocale / settings
       ├── Attempt (1:N) ──┬── Recording (1:N) ─── Transcript
       │                    └── Score (0..1) ───── Feedback
       ├── ExamSession (1:N) ── ExamSessionItem ── Task
       └── ProgressSnapshot / DailyActivity
Exam ─── Exam (TOEIC / TOEFL / IELTS) ── Section ── Task
Task ─── Task (題型 + 題目內容 + 素材 + 時間設定 + hints 1/2/3)
Recording ── 音檔（object key、duration、size）、逐字稿、時序
Score ── 各維度分數（fluency/pronunciation/grammar/vocab/taskResponse）
Feedback ── AI 建議與修正建議（結構化 JSON + 逐段標註）
```

關鍵設計：

- `Task.content` 以 JSONB 存放題型特有資料（短文、圖片 URL、資料表、題卡 bullet、對話稿、句子陣列），用 `discriminator`（`taskType`）區分
- `Task.hints` 存 `HintLevel[3]`，每層含 `text`（三語）或由 AI 即時生成
- `Recording.transcript` 與 `Score` 分離，允許「先存錄音後評分」的重試
- 所有 AI 產出帶 `model`、`promptVersion`、`usage`，便於成本追蹤與後續替換模型

---

## 4. API 設計（REST + Socket.IO）

### 4.1 REST

```
POST   /api/auth/login | /register | /refresh | /logout
GET    /api/users/me                    # 含 preferredLocale
PATCH  /api/users/me                    # 語言、程度、偏好

GET    /api/exams                       # 考試類型清單
GET    /api/exams/:examId/tasks         # 題型 + 題目（分頁）
POST   /api/exam-sessions               # 建立模考（回傳 sessionId + 題目快照）
POST   /api/exam-sessions/:id/start
GET    /api/exam-sessions/:id/state
POST   /api/exam-sessions/:id/submit

POST   /api/attempts                    # 單題練習開始
POST   /api/attempts/:id/recordings     # 上傳錄音（multipart/直傳 presigned）
POST   /api/recordings/:id/complete     # 送測，觸發 STT→評分佇列
GET    /api/recordings/:id              # 狀態 + transcript + score
POST   /api/recordings/:id/rerecord
GET    /api/recordings/:id/stream-url   # 播放簽名 URL

GET    /api/tasks/:id/hints?level=1..3  # 階層提示
POST   /api/tasks/:id/ai-advice         # AI 建議（非評分，較快回應）

GET    /api/progress/summary
GET    /api/progress/timeline
GET    /api/progress/attempts
```

### 4.2 Socket.IO（namespace `/ws`，以 `attemptId` / `sessionId` 為 room）

| 事件                 | 方向 | 說明                             |
| -------------------- | ---- | -------------------------------- |
| `attempt:join`       | C→S  | 加入房間，取得目前狀態快照       |
| `attempt:state`      | S→C  | 狀態同步（計時、題序、作答鎖定） |
| `recording:uploaded` | S→C  | 音檔上傳完成，開始轉寫           |
| `transcript:ready`   | S→C  | 逐字稿結果（含逐段時間戳）       |
| `score:progress`     | S→C  | 評分進度（維度逐一回填）         |
| `score:ready`        | S→C  | 完整評分 + AI 建議               |
| `hint:ready`         | S→C  | AI 生成提示                      |
| `session:tick`       | S→C  | 模擬考倒數同步（多裝置一致）     |
| `session:submitted`  | S→C  | 交卷                             |

Socket.IO 搭配 `@socket.io/redis-adapter` 做水平擴充；BullMQ worker 完成後 publish 至 Redis，API 端再廣播給房間。

---

## 5. AI 能力設計

### 5.1 管線

```
音檔 (webm/m4a)
   │ ① 直傳 S3/MinIO
   ▼
STT  (Gemini audio in / Whisper)  ──► transcript + timestamps + word confidences
   │
   ▼
評分 (Gemini 2.5 Flash structured output)  ──► JSON
   { pronunciation, fluency, grammar, vocabulary, taskResponse,
     overall, strengths[], improvements[], sample_answer, annotated_spans[] }
   │
   ▼
在地化 (若 UI 語言 ≠ English → 翻譯建議與回饋；英文內容保留)
```

### 5.2 各題型評分重點

| 題型         | 評分維度偏重             | 特殊判定                                   |
| ------------ | ------------------------ | ------------------------------------------ |
| 朗讀         | pronunciation, fluency   | 意群/停頓位置、漏字、mispronunciation 標註 |
| 照片描述     | taskResponse, vocabulary | 場景→人物→細節覆蓋率、事實錯誤             |
| 回答問題     | taskResponse, fluency    | 切題性、句型複雜度、回答完整性             |
| 依據資料回答 | taskResponse             | 資料數值正確性（關鍵數字比對）             |
| 表達意見     | taskResponse, grammar    | 立場明確度、論點結構、例子具體度           |
| 聽後複誦     | pronunciation            | 逐句漏詞率、原句比對 diff                  |
| 訪談回答     | fluency, taskResponse    | 回答時間是否用滿、論點組織                 |
| IELTS P1     | fluency                  | 直接回答 + 細節補充                        |
| IELTS P2     | taskResponse, fluency    | 覆蓋題卡所有 bullet、時長                  |
| IELTS P3     | taskResponse, grammar    | 深度、比較/推論/舉例、追問回應             |

### 5.3 Prompt 管理

- `packages/ai` 內建 `promptRegistry`，每個 prompt 有 `id`、版本、`{zh,en,vi}` 三語 system prompt、`inputSchema`（Zod）、`outputSchema`（Zod）
- 使用 Gemini structured output（JSON schema）確保回傳可解析；失敗時降級為 JSON repair retry
- Provider 抽象：`AiGateway.evaluate(task, audioMeta, locale)` 內部做主備切換（Gemini 失敗 → OpenAI）
- 成本控制：小模型（Flash）做 STT 與初評，必要時才升級 Pro 做深度評分

---

## 6. 前端實作重點

### 6.1 設計系統

- `packages/ui` 提供：`Button`（primary / outline / danger / ghost）、`Card`、`PanelHeader`（teal 底 `考試區` / `練習區` 標籤）、`Chip`、`ProgressDots`、`Timer`、`AudioPlayer`、`Recorder`、`Waveform`、`HintStack`、`TabBar`、`TranscriptPanel`、`LanguageSwitcher`
- 主題：CSS Variables + Tailwind v4 `@theme`；深色頂欄 `--sw-ink: #23272F`、teal 主色 `--sw-primary: #0FB5C9`
- 響應式：桌機雙欄（考試區｜練習區），平板/手機改為 Tab 切換（segmented control）

### 6.2 錄音模組

- `MediaRecorder`（`audio/webm;codecs=opus`），Safari fallback `audio/mp4`
- 即時波形：`AnalyserNode` → RMS → canvas 繪製；停止後以解碼音訊重繪完整波形（介面稿中的青色波形）
- 自動存檔：錄音中每 5s 切片暫存 IndexedDB，意外關閉可還原
- 麥克風權限與連線狀態即時顯示（介面稿「麥克風已連線」）

### 6.3 計時器

- 以 server 為準（`session:tick`），前端本地插值，避免多裝置 drift
- 倒數結束自動停止錄音並鎖定該題（考試區）；練習區可續答

### 6.4 i18n

- `packages/i18n` 提供 `zh-TW` / `en` / `vi` 三套字典與 `useI18n()`；缺漏以 `en` 為 fallback，CI 檢查 key 完整性
- 語言切換即時生效（zustand persist），後端 AI 生成語言同步帶 `locale` 參數

---

## 7. Docker Compose 部署

服務：

| Service    | Image              | Port      | 說明                                    |
| ---------- | ------------------ | --------- | --------------------------------------- |
| `postgres` | postgres:16-alpine | 5432      | 主資料庫                                |
| `redis`    | redis:7-alpine     | 6379      | BullMQ + Socket.IO adapter + 快取       |
| `minio`    | minio/minio        | 9000/9001 | 音檔（dev）                             |
| `api`      | 自建 nest build    | 3000      | NestJS（含 Socket.IO gateway）          |
| `worker`   | 同 api image       | 無        | BullMQ consumer（`WORKER_ROLE=worker`） |
| `web`      | nginx:alpine       | 80        | 靜態 SPA + 反向代理 /api /ws            |

環境變數：`DATABASE_URL`、`REDIS_URL`、`JWT_SECRET`、`GEMINI_API_KEY`、`OPENAI_API_KEY`、`S3_*`、`AI_PROVIDER=gemini`、`DEFAULT_LOCALE=zh-TW`。

部署流程：`pnpm build` → `docker compose build` → `docker compose up -d` → `prisma migrate deploy` → seed 題庫。

---

## 8. 開發里程碑

| 階段                  | 內容                                                                                                                                                          | 估計          | 產出               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------ |
| **M0 骨架**           | Monorepo、Turbo、design tokens（沿用 WriteWise CSS）、i18n 框架、Compose（pg/redis/minio）、NestJS health + Prisma migration、React shell + 導覽列 + 語言切換 | 8 人日        | 可執行登入/殼層    |
| **M1 題型引擎**       | Task 型別框架（10 種 discriminator）、考試區/練習區雙欄、`ExamTimer`、`QuestionChips`、`AudioPlayer`、`Recorder`+波形、`HintStack` 1/2/3、transcript 面板     | 14 人日       | 全題型可錄音可提交 |
| **M2 AI 管線**        | S3 直傳、STT provider、Gemini/OpenAI gateway、評分 schema、Redis/BullMQ 佇列、Socket.IO 推送 `transcript:ready` / `score:ready`、AI 建議與評分面板            | 14 人日       | 完整 AI 回饋       |
| **M3 題型內容**       | TOEIC 5 題型、TOEFL 2 題型、IELTS 3 題型的完整 UI 與規格實作（含題卡/資料表/校園地圖/照片/對話稿）、題庫 seed 與後台                                          | 16 人日       | 10 題型可用        |
| **M4 學習歷程**       | 首頁儀表板、學習記錄/歷程頁、連續天數、分數趨勢圖、重做與錯題、教材資源頁                                                                                     | 10 人日       | 完整學習閉環       |
| **M5 WriteWise 整合** | 共用 design tokens、共用身份驗證、AI gateway 抽共用、跨站互跳、雙站首頁卡片                                                                                   | 8 人日        | 兩站可互通         |
| **M6 上線打磨**       | i18n 三語 QA、WCAG 2.2 AA、效能（首屏 < 2s）、Docker 部署與備份、監控（結構化 log + Sentry）、測試（Vitest / Supertest / Playwright）                         | 10 人日       | 正式上線           |
|                       | **合計**                                                                                                                                                      | **≈ 80 人日** |                    |

### M0 完成狀況（2026-11-14）

已完成：

- **Monorepo**：pnpm workspaces + Turborepo，`apps/web`、`apps/api`、`packages/{ui,i18n,shared}`，5 個 package 全部建置通過
- **Design tokens**：`packages/ui/src/styles.css` 三層 token（primitive → semantic → component），沿用 WriteWise AI 既有色票並加 teal 延伸層
- **三語框架**：`packages/i18n` 三份字典以型別鎖定 key 一致性，附單元測試檢查 key 集合、空白字串與插值變數一致性
- **基礎服務**：Docker Compose 啟動 postgres 16 / redis 7 / minio，health check 通過
- **資料庫**：Prisma schema（12 model、8 enum）、migration、seed，示範題目取自介面稿英文原文
- **真實登入**：JWT access token（Bearer）+ refresh token（HttpOnly cookie）、refresh token 輪替與作廢、bcrypt 密碼雜湊
- **介面**：AppShell 深色頂欄 + teal 識別色、六個導覽項目全部有真實路由、登入/註冊、題目瀏覽、題目詳細頁（雙欄考試區/練習區）、語言切換即時生效、資料表素材、手機版導覽
- **即時**：Socket.IO namespace `/ws`，JWT 握手驗證，Redis adapter 已接上
- **部署**：`apps/api/Dockerfile`、`apps/web/Dockerfile`、nginx 設定，Compose `deploy` profile 一鍵啟動

驗證：34 項瀏覽器點擊測試全數通過（Playwright + Edge），console 無錯誤；API 端點與錯誤碼逐項驗證；24 個單元測試通過。

尚未完成（屬於 M1 之後）：錄音與波形、計時作答、AI 評分與建議、學習歷程、模擬測驗、教材資源、教師端。

### M1 進度（2026-11-16）

口說作答頁已可運作，10 種題型都照 `source/` 的版型渲染：

- **共用元件**（`packages/ui`）：`Waveform`（canvas 即時與靜態波形）、`RecordButton`、
  `TimerChip` / `TimerDisplay`、`AudioPlayer`、`QuestionChips`、`HintStack`、
  `SupportPanel`、`TranscriptPanel`、`ModeSplit`（桌機雙欄、平板手機分段控制）
- **作答流程**：準備倒數 → 作答倒數 → 到時自動停止錄音；多題型可切題，切題會重設錄音
- **錄音**：MediaRecorder（webm/opus，Safari 退回 mp4）、AnalyserNode 即時波形、
  錄完解碼成 AudioBuffer 畫靜態波形、錄音中每 5 秒寫入 IndexedDB 草稿，重新整理可還原
- **題目音訊**：目前用瀏覽器語音合成（Web Speech API）朗讀英文題目，
  保留播放次數與播放中狀態，正式版改接預生成音檔
- **題型版面**：朗讀意群切分、照片描述、回答問題（Q5/Q6/Q7）、依據資料回答（固定表格）、
  表達意見、聽後複誦（地圖與七句）、訪談回答（1 到 4 題）、IELTS Part 1 / 2（題卡與筆記）/ 3（追問）
- **提示**：三層提示由資料庫供應，錄音完成後 AI 建議與 AI 評分解鎖
- **逐字稿面板**：面板與摺疊行為完成，內容待 M2 的轉寫流程

驗證：20 項口說作答瀏覽器測試與 20 項題型渲染測試全數通過（Playwright + Edge，
含假麥克風實際錄音），console 無錯誤；24 個單元測試通過。

M1 尚未完成：錄音上傳到後端、逐字稿與 AI 評分、`AudioPlayer` 改接真實音檔、
錄音完整歷史與分段重聽。

### M2 完成狀況（2026-11-16）

錄音上傳到後端、逐字稿與 AI 評分的流程已接通：

- **後端**：`POST /api/attempts` 建立作答、`POST /api/recordings/attempts/:id` 以 multipart 上傳音檔、
  `GET /api/recordings/:id` 查詢狀態。音檔存到 MinIO（AWS SDK，路徑式 bucket），
  評分工作丟 BullMQ 佇列，由 `ScoringProcessor` 處理。
- **AI gateway**（`packages/ai`）：`AiGateway` 介面統一 `transcribe` 與 `score`。
  有 `GEMINI_API_KEY` 時走 Gemini（含結構化輸出 schema），
  沒有金鑰時退回合成供應者，產出一律標示 `provider: 'synthetic'`，
  前端據此顯示「示範結果」，不會冒充真的 AI 評分。
- **即時**：評分完成後以 Socket.IO 推 `transcript:ready`、`score:ready`、`score:failed`，
  頁面同時保留輪詢作為後備。
- **前端**：作答頁加上送出按鈕（錄音完成後可送）、送出狀態、AI 評分面板與逐字稿面板。

驗證：API 管線 8 項測試通過（登入 → 建立作答 → 上傳 → 評分 → 查詢），
口說作答瀏覽器測試 24 項通過（包含實際錄音、送出、評分回到畫面）。

尚未完成：`GEMINI_API_KEY` 未設定，**真實的語音辨識與評分品質尚未驗收**；
`AudioPlayer` 仍接瀏覽器語音合成而非預生成音檔；錄音完整歷史與分段重聽未做。

### AI 供應者（2026-11-16 補充）

`packages/ai` 的 `AiGateway` 介面同時支援 Gemini 與 OpenAI，兩把金鑰都能用：

| 設定                       | 行為                                                       |
| -------------------------- | ---------------------------------------------------------- |
| `AI_PROVIDER=auto`（預設） | 有 Gemini 金鑰就用 Gemini，其次 OpenAI，都沒有就合成供應器 |
| `AI_PROVIDER=gemini`       | 只走 Gemini，沒有金鑰就合成供應器                          |
| `AI_PROVIDER=openai`       | 只走 OpenAI，沒有金鑰就合成供應器                          |

- **Gemini**：`generateContent` 帶 inline_data 音訊，`responseSchema` 指定結構化輸出
- **OpenAI**：`/audio/transcriptions` 逐字稿（`whisper-1` 支援 `verbose_json` 取得 segments，
  新模型不支援時自動退回 `json`）、`/chat/completions` 以 `json_schema` 做結構化評分
- **合成供應器**：沒有金鑰時使用，產出一律標 `provider: 'synthetic'`，
  前端顯示「示範結果」，不會冒充真的 AI 評分

已用真實 OpenAI 金鑰驗收：`whisper-1` 逐字稿約 1.4 秒、`gpt-6-luna` 評分約 6 秒，
回饋標題與內文會依使用者語言（繁中／English／Tiếng Việt）輸出。
Gemini 仍待有金鑰後驗收。

（不含題庫內容製作與文案翻譯；若委外翻譯另計 3–4 人日）

### 里程碑檢查點

- M1 末：10 種題型的「殼」可走完流程（錄音 → 提交 → 顯示 waveform 與 transcript），AI 先用假資料
- M2 末：任一題型可用真實音檔跑出評分與建議
- M3 末：所有題型規格與 docx 一致（含 Q8 題目播放次數規則）
- M5 末：WriteWise 登入後可進 Speakingwise 且題庫共用基礎設施

---

## 9. 測試策略

| 層級 | 工具             | 覆蓋重點                                                 |
| ---- | ---------------- | -------------------------------------------------------- |
| 單元 | Vitest           | 計時器、評分 schema 驗證、hint 層級展開、i18n key 完整性 |
| API  | Jest + Supertest | NestJS 各模組、權限、佇列觸發                            |
| E2E  | Playwright       | 錄音 → 提交 → AI 回饋完整流程（mock AI）、多語切換       |
| 效能 | k6 / autocannon  | Socket.IO 併發、API p95                                  |

---

## 10. 風險與緩解

| 風險                             | 影響       | 緩解                                                                   |
| -------------------------------- | ---------- | ---------------------------------------------------------------------- |
| STT/評分 API 成本高              | 營運成本   | Flash 優先、token 上限、快取相同題目、免費額度                         |
| 錄音相容性（ Safari / 行動裝置） | 流程中斷   | mp4 fallback、裝置偵測提示、權限預檢頁                                 |
| 題目播放次數規則前後不一致       | 使用者困惑 | 播放次數存在 `Task.timing.questionPlayCount`，由後台設定，不寫死於前端 |
| 評分不穩定（LLM 幻覺）           | 信任度     | 評分 schema 強制結構化、人工抽樣校準、顯示「AI 建議」而非權威分數      |
| WriteWise 合併衝突               | 交付延誤   | 先抽 tokens 與 AI gateway，兩週一次同步窗口                            |

---

## 11. 待確認事項

M0 已解決：

- **導覽結構**：採合併版「首頁 / 口說練習 / 模擬測驗 / 學習記錄 / 教材資源 / 設定」，六個項目在 M0 都有真實路由。

仍待確認：

1. **TOEIC 依據資料回答的題目播放次數**：稿 #12 將第 8 題改為「播放一次」，但頁尾仍寫「Q8-9 各 15 秒｜Q10 30 秒，題目播放兩次」。需確認 Q9 / Q10 是否播放兩次。M0 的 seed 暫以 `questionPlayCount: 1` 記錄在題目層，後台設定好介面後即可調整，不需要改前端。
2. **是否需要教師端**：WriteWise 有老師/管理端與班級、考卷、批改流程；SpeakingWise 是否需老師布置題組與查看學生口說紀錄。
3. **題庫來源**：題目、圖片、校園地圖、照片描述圖片的著作權與製作方式（自製 / 授權 / 官方題庫）。M0 的 seed 只放了介面稿上出現的英文原文，其餘段落標記為 `pending`。
4. **計費與 credits**：是否沿用 WriteWise 的方案/點數機制，AI 評分按次計費。
5. **越南文介面**：越南文文案由誰翻譯與審校（需母語審校，非機器翻譯直接上線）。M0 的介面文案已完成初譯，題目層的 `Hint` 尚未提供越南文版本。

---

## 附錄 A：素材對照

- 介面稿：`source/*.png`（12 張，檔名為 Big5 編碼，需以 CP950 轉碼處理）
- 題型說明：`source/多益口說題型與介面說明.docx`
  - 表格內容已解析，見 §1.3

## 附錄 B：參考資源

- WriteWise AI 生產站台：https://writewiseai.tw/
- 其 design token 來源：`https://writewiseai.tw/assets/index-CtqmQc4U.css`
