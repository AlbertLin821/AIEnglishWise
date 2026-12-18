# 統一登入正式站切換

本次基準為 `0475e4b`。正式資料只能用 `scripts/migrate-unified-accounts.cjs` 搬移。不要執行本機 reset、seed、db push 或重新建立平台資料表。

## 建置與入口

以專案根目錄為建置範圍，使用 `docker build -f deploy/hpserver/Dockerfile --target runtime -t "$IMAGE" .`。同一個映像包含下列程式。獨立執行帳號中心也可選用 `--target accounts`。

| 服務 | 工作目錄 | 啟動方式 |
| --- | --- | --- |
| 寫作 | /app/server | node dist/src/main.js |
| 口說 | /app/speaking/apps/api | node dist/main.js |
| 帳號中心 | /app/speaking/apps/accounts | node dist/main.js |
| 名冊同步 | /app/speaking/apps/accounts | node dist/sync-worker.js |

入口 VM 保留原有寫作、口說的 worker、dashboard API 及上傳掛載，也要更新這四個容器。將 `/app/client/dist/` 和 `/app/speaking/apps/web/dist/` 分別發布至根路徑和 `/speaking/`，排除 source maps。保留舊版雜湊檔案供已開頁面使用。

三個 Cloud Run 服務均設為私有。入口移除用戶端的 `X-Serverless-Authorization`，再以 VM 身分取得各自 audience 的識別憑證。保留瀏覽器的 Authorization、Cookie 和回應中的 Set-Cookie。Caddy 在 SPA fallback 前攔截 `/accounts/api/*`，移除 `/accounts` 後轉送帳號中心。不要改寫 cookie 的 `/accounts/api/auth` 路徑。封鎖外部的兩組 internal API。

## 設定與資料

1. 記錄舊版服務、流量、機密版本與 VM 設定。備份 PostgreSQL 兩庫和角色、寫作 uploads、MinIO 資料、靜態網站、代理及容器設定。核對校驗碼並實際還原至無外網的副本。另做磁碟快照。
2. 新建 accounts 資料庫及專用登入角色。帳號中心在 Secret Manager 使用專用服務帳戶。只提供該服務新產生的 `ACCOUNTS_JWT_PRIVATE_KEY`，三個 API 共用 `ACCOUNTS_JWT_PUBLIC_KEY` 與新的高熵 `ACCOUNTS_INTERNAL_KEY`。RSA PEM 換行在單行環境檔以反斜線加 n 表示。固定機密版本，保留舊版供回復。
3. 帳號中心設 `NODE_ENV=production`、`API_PREFIX=api`、正式 `CORS_ORIGIN`、SMTP、`MAIL_FROM_EMAIL`、`DATABASE_URL` 與 `SYNC_LOOP_ENABLED=false`。VM 只跑一份名冊同步程序，使用 accounts 資料庫、內部金鑰與兩個容器內網的 `SPEAKING_INTERNAL_URL`、`WRITING_INTERNAL_URL`，網址均以 `/api` 結尾。同步程序不需簽章私鑰。
4. 口說 Cloud Run 與 VM 端皆需 `FISH_AUDIO_API_KEY`、`FISH_AUDIO_MODEL` 和 `FISH_AUDIO_VOICE_ID`。額外聲音對照可設 `FISH_AUDIO_VOICES`。保留原有 JWT_SECRET、音檔儲存、Redis 和 AI 服務設定。
5. 在副本上依序於三個 API 工作目錄執行 `./node_modules/.bin/prisma migrate deploy`，各自只提供該庫連線，注意寫作的 DIRECT_URL 優先權。核對帳號中心 3、寫作 3、口說 1 項新遷移。確認正式環境已有可復原備份後，才可重做相同步驟。

## 搬移與驗收

供應 `WRITING_DATABASE_URL`、`SPEAKING_DATABASE_URL` 和 `ACCOUNTS_DATABASE_URL`。工具使用 server 安裝的 pg，若從映像執行可設 `NODE_PATH=/app/server/node_modules`。僅檢查來源時不需要帳號中心。

```sh
node scripts/migrate-unified-accounts.cjs --inspect
node scripts/migrate-unified-accounts.cjs --staff-password=writing --mixed-schools=unclassified
node scripts/migrate-unified-accounts.cjs --staff-password=writing --mixed-schools=unclassified --apply --expect="$REVIEWED_FINGERPRINT"
node scripts/migrate-unified-accounts.cjs --staff-password=writing --mixed-schools=unclassified
```

本次同 email 同角色的教職帳號沿用寫作密碼。學生各自沿用原平台帳號，不按姓名合併。跨校班級暫歸未分類學校，學生原校保留。學校預設不開通平台，舊班級逐班沿用原有平台。無現役班級的學生保有原平台唯讀歷史。工具拒絕角色或帳號衝突，已刪除資料不重新啟用。

在正式切換前確認無進行中的作答或錄音，阻止舊版寫入，再次備份，核對試算指紋及人數。三個資料庫各自交易，依寫作、口說、帳號中心順序提交。若中斷，保持新入口關閉，重新試算，確認原指紋相符後再補齊。重跑應顯示 `accountCenter=verified`，所有 pending 為 0。正式開放後不可拿初始名冊覆蓋後續異動。

以無流量修訂版和本機入口先檢查三個 API、管理員、教師、學生、唯讀身分、兩份成果報告、Fish 設定、refresh 輪換及同步佇列。切換代理和靜態檔案後重測公開入口。舊版登入憑證失效，使用者需重新登入。

## 回復

若公開前驗證失敗，保持入口關閉，將兩個平台流量切回記錄的舊修訂版，停止新同步程序，復原 VM 的 compose、環境檔、靜態目錄、身分代理與 Caddy 設定，驗證舊登入再開放。新增資料表與可空欄位可留在原處。若已經有新帳號、密碼、作答或音檔異動，先保存並對帳，避免還原舊資料時遺失新紀錄。
