# 本機 Docker 開發

## 整合版預覽

已完成初始化的電腦可用下列命令啟動 [整合站](http://127.0.0.1:5496/)。這組設定沿用本機開發資料卷，維持目前僅使用校方 AI 的設定，與 5296 改版預覽及 5396 語料庫預覽分開。

```powershell
docker compose -f deploy/local/compose.yaml -f deploy/local/nkust-only.yaml -f deploy/local/integrated.yaml up -d
```

若 Windows 無法直連 Docker 已發布的埠，且 5496 尚無其他程式監聽，可在另一個終端執行 `node scripts/redesign-relay.cjs --local`。轉接服務只監聽 127.0.0.1，終端關閉後會停止。

- [寫作試算](http://127.0.0.1:5496/efl-toolkit/index.html)和[口說試算](http://127.0.0.1:5496/speaking/efl-toolkit/index.html)使用範例資料，無須登入。
- 登入後在「班級與學生」查詢老師或管理學生。寫作「考卷與題庫」中有「語料庫」。
- 英文寫作練習從第二題開始依上一題評分提供五向度回饋。既有紀錄沿用原始分數，新舊混合的統計會標示換算方式。

## 預設開發環境

在專案根目錄執行 `node scripts/initialize-local-docker.cjs`，開啟 http://127.0.0.1:5196/。

七個容器包含 Writing／Speaking 的 Vite 前端、兩個 API、PostgreSQL、Redis、MinIO。前端原始碼及共用 UI／語言資源以 bind mount 載入，修改後即時更新；API 以 Nest watch 編譯。Linux 依賴保留在映像中，不共用 Windows node_modules。

採獨立 Compose 專案 `aienglishwise-local` 與資料卷，沒有依賴 hpserver 或 SSH，不啟動 Cloudflare。僅網站埠 5196 綁定本機 127.0.0.1，資料庫、儲存與 API 不對外發布埠。

初始化只在全新的本機資料庫建立示範題庫、三角色、班級與測驗。不複製 hpserver 的學生作答。再次執行保留本機資料，不重設密碼。開發用帳密保存在 `.secrets/local-docker-accounts.json`；基礎服務密鑰保存在 `deploy/local/.env`，兩者均不提交 Git。AI／SMTP 設定沿用本機原有的 `server/.env` 與 `speaking/.env`，容器覆寫為本機資料庫、JWT、儲存及 CORS。

登入使用正常權限驗證，沒有免登入預覽模式。本機操作只寫入本機資料庫；已配置的外部 AI 呼叫仍可能使用服務配額。

```powershell
docker compose -f deploy/local/compose.yaml ps
docker compose -f deploy/local/compose.yaml logs --tail 60 writing-api speaking-api
docker compose -f deploy/local/compose.yaml stop
docker compose -f deploy/local/compose.yaml up -d
```

更新依賴後重新執行初始化指令以重建映像。不要使用 `down -v`，以免刪除本機學習歷程與錄音。

## 固定 Cloudflare 網址

`https://outwiseai.mizul.org` 使用帳戶內的 `ourwiseai` Tunnel，轉送至 `http://writing-web:5196`，來源 Host header 設為 `localhost`。連線憑證保存在未提交的 `.secrets/ourwiseai-tunnel-token`，以唯讀檔案掛載，不寫入 Compose 設定。

```powershell
docker compose -f deploy/local/compose.yaml -f deploy/local/cloudflare.yaml up -d
docker compose -f deploy/local/compose.yaml -f deploy/local/cloudflare.yaml logs --tail 30 cloudflare-fixed
```

電腦及 Docker 必須保持運作。固定網址不隨容器重啟更換；DNS 由 Cloudflare 管理，網域註冊仍在 GoDaddy。

# 中文寫作批改

在 `server/.env` 設定 `CHINESE_AI_API_KEY`、`CHINESE_AI_BASE_URL` 與 `CHINESE_AI_MODEL`。
網址需為 OpenAI 相容 API 的根路徑，例如 `https://api.openai.com/v1`，模型填供應商提供的模型 ID。
中文出題、建議及交卷批改優先使用這組設定。缺少中文金鑰或模型時會提示設定不完整。
若已設定的中文服務連線失敗或回覆無效，系統會使用專案的 `OPENAI_API_KEY` 和 `AI_MODEL` 備援。該次出題素材或作答會送交 OpenAI，沿用中文指令和評分規準。中文與英文作答分批處理。
本機 Docker 的實際環境檔為 `.secrets/local-docker-writing.env`；修改後重新建立 writing-api 容器才會載入新值。
