# OutWise AI hpserver 部署紀錄

後續設定更新：已從本機同步高科大 AI／OpenAI 設定至兩個 API，`Furen-std`、`Asr`、OpenAI 授權與 TTS 基本呼叫均成功；SMTP 仍因本機未設帳密而未啟用。最新狀態見 outwise-hpserver-ai-env-2026-11-20.md，下方未配置記錄為首次部署時狀態。

日期：2026-11-20（Asia/Taipei）。網站：<https://tape-rod-sas-albert.trycloudflare.com/>，UI 審查總覽：<https://tape-rod-sas-albert.trycloudflare.com/ui-review/>。

SSH 主機別名 `hpserver`，部署位置 `/home/mizu/outwise-ai`，Docker Compose 專案 `outwise-ai`。Writing API、Speaking API、Nginx、PostgreSQL、Redis、MinIO 與 Cloudflare 隧道共七個服務均已運行，設定為除非手動停止否則自動啟動。只發布本機回環的 18198 埠，外部經 Cloudflare HTTPS 存取；未修改其他專案或既有 Cloudflare 網域。

建立全新獨立的 Writing／Speaking 資料庫，正式 migrations 已套用。初始管理員、老師、學生各一組，兩邊帳號與 JWT 密鑰獨立；初始化兩個示範班級、Writing 練習／測驗，以及原十種口說題型與班級測驗。沒有複製本機工作資料庫、學生歷程或本機 `.env`。密碼是本次隨機產生的初始密碼，不使用程式庫已公開的 demo 密碼。

初始帳號與密碼僅放在本機忽略追蹤的 `.secrets/hpserver-deploy.json`、`_codex_artifacts/hpserver-deploy/登入資訊.md`，以及伺服器權限 600 的私有 `bootstrap.json`。本文件不記錄密碼。

公網瀏覽器驗證：

- [x]: 首頁透過公開 HTTPS 正常載入，未略過憑證驗證。
- [x]: Writing 與 Speaking 管理員、老師、學生共六組帳號登入成功，各自角色介面正常。
- [x]: Writing 學生可看到已發布範例考卷；Speaking 學生可看到題庫與班級測驗。
- [x]: Speaking 的 secure refresh cookie 在實際重新整理後保持登入。
- [x]: UI 審查總覽的圖片、11 步口說教師流程與實際網站連結正常，連結指向公網網站而非老師自己的 localhost。
- [x]: 首頁與兩邊學生端在 390px 無整頁水平溢位。
- [x]: 原十種口說題型均存在，26 個內建音檔／圖片網址回傳實際內容。
- [x]: Writing 及 Speaking 的授權 WebSocket 經 Cloudflare 正常連線。
- [x]: 兩平台拒絕使用對方的 JWT 登入私人 API。
- [x]: 公開 HTTPS 首頁允許同源麥克風請求；未冒稱已做實體麥克風驗收。

部署過程發現並修正 Linux 建置的共享套件順序；初始化考卷每題時間改與總時間一致；補上既有預製口說音訊對照，讓跟讀題可發布。Cloudflare 容器使用主機信任憑證庫，未關閉 TLS 驗證。

目前為 Cloudflare Quick Tunnel，沒有固定網址或正式可用性保證，隧道重啟後網址可能改變。可執行 `bash deploy/hpserver/refresh-origin.sh` 更新新網址、CORS 與審查總覽連結。固定網域需另提供 Cloudflare 網域授權，參考 [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)。

正式 AI／STT／TTS 與 SMTP 尚未配置。介面會回報未設定或不可用，不產生假模型分數。初始 Email 為示範帳號，並非可收驗證碼的真實信箱；正式使用前應改用真實帳號與寄信設定。

維護步驟見 `deploy/hpserver/README.md`。證據位於 `_codex_artifacts/hpserver-deploy/verification.json`、`services-verification.json` 與八張公網瀏覽器截圖。
