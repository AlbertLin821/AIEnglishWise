# 本機前端開發

目前使用本機 Docker 開發，hpserver 上的 OutWise 與 Cloudflare 隧道已停止，遠端資料卷保留。

在專案根目錄執行：

```powershell
node scripts/start-frontend.cjs
```

開啟 http://127.0.0.1:5196/。此指令建立／啟動獨立的 outwise-local 容器與本機資料卷，初始化必要示範帳號；首次建置需要下載依賴。

首頁、Writing 與 Speaking 修改 CSS／React 後由 Vite 即時更新，兩區均須正常登入，沒有免登入預覽或角色切換。登入後資料操作會寫入本機資料庫。已配置的 AI 服務仍為外部呼叫。

停止：`docker compose -f deploy/local/compose.yaml stop`。詳細設定、容器與資料保留方式見 [本機 Docker 說明](../deploy/local/README.md)。此流程不使用 SSH 或 hpserver。
