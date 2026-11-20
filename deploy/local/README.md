# 本機 Docker 開發

在專案根目錄執行 `node scripts/initialize-local-docker.cjs`，開啟 http://127.0.0.1:5196/。

七個容器包含 Writing／Speaking 的 Vite 前端、兩個 API、PostgreSQL、Redis、MinIO。前端原始碼及共用 UI／語言資源以 bind mount 載入，修改後即時更新；API 以 Nest watch 編譯。Linux 依賴保留在映像中，不共用 Windows node_modules。

採獨立 Compose 專案 `outwise-local` 與資料卷，沒有依賴 hpserver 或 SSH，不啟動 Cloudflare。僅網站埠 5196 綁定本機 127.0.0.1，資料庫、儲存與 API 不對外發布埠。

初始化只在全新的本機資料庫建立示範題庫、三角色、班級與測驗。不複製 hpserver 的學生作答。再次執行保留本機資料，不重設密碼。開發用帳密保存在 `.secrets/local-docker-accounts.json`；基礎服務密鑰保存在 `deploy/local/.env`，兩者均不提交 Git。AI／SMTP 設定沿用本機原有的 `server/.env` 與 `speaking/.env`，容器覆寫為本機資料庫、JWT、儲存及 CORS。

登入使用正常權限驗證，沒有免登入預覽模式。本機操作只寫入本機資料庫；已配置的外部 AI 呼叫仍可能使用服務配額。

```powershell
docker compose -f deploy/local/compose.yaml ps
docker compose -f deploy/local/compose.yaml logs --tail 60 writing-api speaking-api
docker compose -f deploy/local/compose.yaml stop
docker compose -f deploy/local/compose.yaml up -d
```

更新依賴後重新執行初始化指令以重建映像。不要使用 `down -v`，以免刪除本機學習歷程與錄音。
