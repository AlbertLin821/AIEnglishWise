# 本機示範班級（模擬學生）

## 重設統一帳號與示範名單（先做這一步）

人員、學校與班級現在只由帳號中心（accounts-api）管理，口說與寫作的資料由帳號中心同步過去。`reset-unified-accounts.cjs` 會：

1. 清空帳號中心，以及口說、寫作兩邊的作答、成績、錄音、班級、成員與所有使用者。
2. 保留正式題庫與考卷（口說 classId 為空的考卷、寫作全部考卷），建立者改成新的示範老師；口說的班級專屬題庫會刪除。
3. 直接在帳號中心資料庫建立第一位管理員，其餘全部透過帳號中心 API 建立，再等同步完成（`/sync/status` 為 pending 0、failing 0）。

建立的名單（密碼都是 `.secrets/local-docker-accounts.json` 的 `accounts.*`，不提交 Git）：

| 類型 | 內容 |
| --- | --- |
| 管理員 | `admin@aienglishwise.local`（口說、寫作） |
| 老師 | `teacher@aienglishwise.local`（口說、寫作），帶「模擬一班」與「口說體驗班」 |
| 老師 | `lin@aienglishwise.local`（林老師），同屬兩所學校，帶「英語會話班」與「示範二班」 |
| 示範高中（模擬資料），代碼 `DEMO` | 模擬一班：`DEMO-01` 到 `DEMO-50`；口說體驗班（只開口說）：`DEMO-51` 到 `DEMO-55`；英語會話班：`DEMO-46` 到 `DEMO-50` |
| 第二示範學校，代碼 `DEMO2` | 示範二班：`DEMO2-01` 到 `DEMO2-05` |

共 63 個帳號（3 位教職員、60 位學生）、2 所學校、4 個班級。可以重跑，每次結果相同。

一律用包裝腳本執行，不要直接跑 `.cjs`。包裝腳本會：

1. 確認 accounts-api 與 postgres 容器屬於 compose 專案 `aienglishwise-local`，否則停止。
2. 把 speaking、writing、accounts 三個資料庫 `pg_dump` 到 `.secrets/backups/<日期>-pre-reseed/`（可用 `AIEW_BACKUP_DIR` 改位置，不提交 Git），任何一份失敗或是空檔就停止，不會刪資料。
3. 備份成功後才帶 `AIEW_LOCAL_RESET=1` 與 `AIEW_COMPOSE_PROJECT=aienglishwise-local` 執行重設。`.cjs` 沒有這兩個值、`NODE_ENV` 不是 development，或 `CORS_ORIGIN` 不是 `http://127.0.0.1:5196` 時會拒絕執行，所以在 HP 伺服器上不會動作。

```bash
bash scripts/demo/reset-unified-accounts.sh

# 口說模擬卷（多益、新托福、雅思）重新建立在新的模擬一班
MSYS_NO_PATHCONV=1 docker cp scripts/demo/seed-speaking-mock-exams.cjs aienglishwise-local-speaking-api-1:/tmp/
MSYS_NO_PATHCONV=1 docker exec aienglishwise-local-speaking-api-1 node /tmp/seed-speaking-mock-exams.cjs

# 檢查寫作模擬一班（只檢查，不寫入）
MSYS_NO_PATHCONV=1 docker cp scripts/demo/seed-writing-mock-class.cjs aienglishwise-local-writing-api-1:/tmp/
MSYS_NO_PATHCONV=1 docker exec aienglishwise-local-writing-api-1 node /tmp/seed-writing-mock-class.cjs
```

全新的空白環境只要第一位管理員時，可以改用 `deploy/hpserver/bootstrap.cjs accounts`（在 accounts-api 容器內執行，憑證檔放在 `/run/outwise-bootstrap.json`）。憑證檔有 `accounts` 區塊時，`bootstrap.cjs writing` 與 `bootstrap.cjs speaking` 不會再在各平台建立帳號。

## 模擬作答（AI 扮演學生）

下面兩支腳本使用帳號中心同步過來的模擬一班與學生（`DEMO-01` 到 `DEMO-32`），全部透過帳號中心登入，不會在平台上建立使用者或班級。

- **學生作答：** 由高科大 AI（`Furen-std`）扮演不同程度的學生寫出。
- **口說錄音：** 用高科大語音合成（`Speaker`）產生。
- **分數、評語與錯誤：** 全部走系統原本的批改流程產生，沒有手動填寫。

這些都**不是真實學生資料**，對外展示時請說明這一點。

## 先決條件

1. 本機 Docker 已啟動（見 `deploy/local/README.md`）。
2. 讓兩個 API 只用高科大 AI，不備援到 OpenAI：

   ```powershell
   docker compose -f deploy/local/compose.yaml -f deploy/local/nkust-only.yaml up -d writing-api speaking-api
   ```

   做完示範資料後，用一般指令恢復：

   ```powershell
   docker compose -f deploy/local/compose.yaml up -d writing-api speaking-api
   ```

3. `.secrets/demo-students.json` 存放模擬學生的密碼，欄位為 `writing.password` 和 `speaking.password`，不提交 Git。

## 執行（Git Bash）

```bash
# 寫作：32 位學生 × 5 個活動
MSYS_NO_PATHCONV=1 docker cp .secrets/demo-students.json aienglishwise-local-writing-api-1:/run/demo-students.json
MSYS_NO_PATHCONV=1 docker cp scripts/demo/seed-writing-demo.cjs aienglishwise-local-writing-api-1:/tmp/
MSYS_NO_PATHCONV=1 docker exec aienglishwise-local-writing-api-1 node /tmp/seed-writing-demo.cjs

# 口說：32 位學生 × 5 題（每題都會實際上傳錄音、轉逐字稿、評分，約 1–2 小時）
MSYS_NO_PATHCONV=1 docker cp .secrets/demo-students.json aienglishwise-local-speaking-api-1:/run/demo-students.json
MSYS_NO_PATHCONV=1 docker cp scripts/demo/seed-speaking-demo.cjs aienglishwise-local-speaking-api-1:/tmp/
MSYS_NO_PATHCONV=1 docker exec -e DEMO_POOL=6 aienglishwise-local-speaking-api-1 node /tmp/seed-speaking-demo.cjs
```

- **環境變數：** `DEMO_LIMIT=1` 只跑第一位學生，適合先試；`DEMO_POOL` 是同時處理的學生數。
- **中斷後重跑：** 兩支腳本都會跳過已完成的學生和活動。
- **刻意設定的情況：** 第 30 位學生不開始作答，第 31、32 位只做 3 個活動，用來呈現「完成率」。

## 注意

- **開發容器會當掉：** 腳本執行期間不要修改 `server/src` 或 `speaking/apps/api/src`。開發容器在程式變更、自動重啟時，可能因為缺少 `ps` 而當掉或占住連接埠，腳本會跟著中斷。
- **寫作的人工複核：** 高科大 AI 偶爾連續幾次評分失敗（系統回傳 503），重跑一次即可補齊。
- **口說的人工複核：** 有些口說作答會被 SpeakWise 標為「請老師複核」，原因是 AI 寫的提示對不上原文。這種作答只要有四項分數，就會計入成果；沒有分數的不計入。

## 展示用學校（直接寫入模擬分數，不呼叫 AI）

給對外展示用的大班級，例如正式站的 Demo School／Demo Class（`DEMO-001` 到 `DEMO-500`）。分數是模擬的，作答文字與評語取自 `data/demo-pool.json`（本機由 AI 扮演學生、走真實批改產生的樣本），口說沒有錄音檔。**不是真實學生資料**，展示時請說明。

1. **名單：** `setup-demo-school.mjs` 在有帳號中心程式的容器內執行（`plan`、`purge`、`create`），透過帳號中心的名冊邏輯建立學校、班級與學生，再由名冊同步送到兩個平台。班級需要一位兩個平台都開通的老師（`DEMO_TEACHER`）。新學生一律是系統預設密碼 `Aa123!`，第一次登入時要換成自己的密碼。
2. **成績：** `node scripts/demo/build-demo-scores.cjs <輸出資料夾>` 產生 `demo-writing.sql` 與 `demo-speaking.sql`，各自是一個交易，分別用 psql 在 writing、speaking 資料庫執行。班級或學生不齊、或練習卷已存在時會停止，不寫入任何資料。

每位學生的結果由帳號決定，重跑會得到相同的分數。約 84% 完成 5 個活動，其餘為進行中或未開始，用來呈現完成率。
