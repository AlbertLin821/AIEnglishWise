# 寫作與口說整合

首頁 `/` 會進入 SpeakWise AI 原本的介面：訪客顯示原版登入頁，已登入者顯示原版首頁。登入頁保留 SpeakWise AI／WriteWise AI 切換入口。寫作身分選擇以原版登入版型呈現於 `/speaking/writing/login`，`/writing` 亦會導向此處；實際寫作學生與老師登入仍使用原有 `/student/*` 與 `/teacher/*` 路由。口說以獨立 SPA 掛在 `/speaking/`。

`speaking/` 是從 `NKuST-speaking` 匯入的原始碼，包含 web、api、共用套件、題庫 migration 與 API 內的評分 worker。兩邊帳號、JWT 與資料庫各自獨立，不會搬移或同步帳號。口說 refresh cookie 僅送往 `/speaking/api/auth`。

## 本機啟動

需要 Node 22.12+、pnpm 10.33.2，以及口說所需 PostgreSQL、Redis、MinIO。寫作前後端依既有方式啟動。

1. 在 `speaking/` 執行 `pnpm install --frozen-lockfile`。
2. 複製 `speaking/.env.example` 為 `speaking/.env`，設定獨立 `JWT_SECRET`、口說資料庫與儲存服務。預設 API 使用 3002，避免占用寫作 API 的 3000。
3. 如尚未啟動基礎服務，執行 `pnpm infra:up`。已有服務時請使用既有服務，不要重建資料卷。
4. 執行 `pnpm db:generate`、`pnpm db:deploy`。僅於新的開發資料庫需要示範題庫時執行 `pnpm db:seed`。
5. 在 `speaking/` 執行 `pnpm dev`，口說前端使用 5174。
6. 在 `client/` 執行 `npm run dev`，從顯示的寫作網站網址開啟首頁。`/speaking/` 會代理到口說前端，口說 API 與 Socket.IO 再代理到 3002。

寫作 API 仍使用 `client/.env` 中的 `VITE_API_URL`。口說使用 `/speaking/api`，不會誤打寫作 API。錄音功能需要 localhost 或 HTTPS。

## 正式部署

1. 建置 `client/` 與 `speaking/`（分別執行 `npm run build`、`pnpm build`）。
2. 將寫作 `client/dist/` 放入原站台根目錄，口說 `speaking/apps/web/dist/` 放入根目錄下的 `speaking/`。
3. 以獨立服務啟動口說 API，`PORT=3002`、`NODE_ENV=production`，使用獨立資料庫和金鑰。保留原寫作 API。
4. 將 `docs/nginx-speaking.conf` 的 location 區塊放進現有 Nginx server，確認 root 與實際部署目錄一致。執行 `nginx -t` 後重新載入。
5. 正式站須使用 HTTPS，因口說登入使用 Secure cookie，且麥克風需要安全來源。

口說 Docker 網站也已支援 `/speaking/`。如以容器 API 的 3001 映射埠部署，請將站台代理的 3002 改為 3001。不要將口說 `/speaking/api` 指向寫作後端。

原 `speaking/README.md` 的帳號共用說明屬匯入前規劃；整合後以本文件及使用者指定的獨立帳號為準。沒有複製原專案的 `.env`、資料庫資料、依賴目錄或 Git 歷史，也沒有執行正式部署。
