# hpserver 部署

部署目錄：`/home/mizu/outwise-ai`。Compose 專案為 `outwise-ai`，與伺服器原有服務及資料庫分開。只有 Gateway 綁定 `127.0.0.1:18198`；Cloudflare 透過 Docker 私有網路轉送。PostgreSQL、Redis、MinIO 與兩個 API 沒有對外發布連接埠。

Writing 與 Speaking 使用不同資料庫、JWT 密鑰、帳號及密碼。資料庫與上傳檔保存在獨立 Docker volumes。初始帳號只存在部署機私有 `bootstrap.json` 與本機 `.secrets/hpserver-deploy.json`，不應提交至 Git 或放進審查包。

首次部署步驟：建立私有 `.env`／`bootstrap.json`，建置映像，建立 Cloudflare 測試隧道，以 `configure-origin.py` 設定實際網址，再執行 `bash deploy/hpserver/initialize.sh`。它會跑正式遷移、在全新 Speaking DB 建立十型示範題、建立三角色與班級、發布示範測驗。不要拿初始化腳本當日常更新指令。口說音訊使用已產生的英文語音素材，`audio-manifest.json` 保存其文字與檔名對照，沒有使用模型替身產生假分數。

日常檢查：

```bash
cd /home/mizu/outwise-ai
docker compose -f deploy/hpserver/compose.yaml ps
docker compose -f deploy/hpserver/compose.yaml logs --tail=100 writing-api speaking-api gateway
cat public-origin.txt
```

一般更新先備份資料庫與媒體，再建置與套用遷移；不要刪除 volumes。不要重新 seed 已有學生資料的正式資料庫。

目前使用 Quick Tunnel，網址會在重建／重新啟動隧道時改變，沒有正式可用性保證。隧道重啟後執行下列命令可更新兩邊 API 的 CORS 與審查總覽連結：

```bash
bash deploy/hpserver/refresh-origin.sh
```

固定網域需要 Cloudflare 帳號／網域授權，改用 named tunnel；本次沒有改動既有 `api.sagp-qp.com`、`app.sagp-qp.com` 或其他服務。參考 [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)。

2026-11-20 已從本機同步 AI 服務設定至 `server/.env` 與 `speaking/.env`，Compose 用 `env_file` 的 raw 模式載入，保留原部署的資料庫、JWT、儲存與 CORS。Writing 與 Speaking 優先使用高科大 `Furen-std`，OpenAI `gpt-6-luna` 作為備援；口說使用高科大 `Asr` 與 OpenAI TTS。已在 hpserver 以固定短提示及內建英文音檔實測，聊天、語音辨識、OpenAI 授權與語音合成皆 HTTP 200。這是基本呼叫驗證，不代表評分品質或實體麥克風驗收。

本機 SMTP 帳密仍為空，因此正式寄信尚未設定。示範登入 Email 不是可收驗證碼的真實信箱。金鑰不得提交 Git；新部署需先放入兩個私有服務 `.env` 才能啟動 Compose。可用本機 `scripts/prepare-hpserver-service-env.cjs` 匯出允許同步的服務欄位，它不複製資料庫、JWT 或本機埠設定。

公網驗證程式：本機設定 `OUTWISE_ORIGIN`，執行 `node scripts/verify-hpserver-deployment.cjs`。它使用私有初始化帳號，驗證六組登入、學生考卷、題庫、secure cookie 續登入、審查圖與公開站台手機排版；不修改帳號密碼、不提交學生答案。
