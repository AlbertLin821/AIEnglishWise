# WriteWise AI

**AI English Writing Learning and Assessment Platform**
**AI 英文寫作自學與評量平台**

WriteWise AI 是由 HALL Lab 開發的 AI 英文寫作自學與評量平台，支援學生寫作練習、評量、AI 回饋，以及教師端的課程與學習成果管理。

## 研究室

- **HALL Lab — Human–AI Language Learning Lab**
- **人機協作語言學習實驗室**

## 網站

- **WriteWise AI**
- **AI English Writing Learning and Assessment Platform**
- **AI 英文寫作自學與評量平台**

## 專案結構

- `client/`：React + Vite 前端
- `server/`：NestJS + Prisma 後端
- `speaking/`：整合自 NKuST-speaking 的口說平台，帳號獨立
- `docs/`：部署與開發文件

## 驗證

本機 Docker 開發：執行 `node scripts/initialize-local-docker.cjs`，開啟 http://127.0.0.1:5196/。詳見 [本機 Docker 說明](deploy/local/README.md)。

首頁提供口說與寫作兩個入口。整合啟動與部署方式見 [口說整合說明](docs/speaking-integration.md)。

全站檢查結果與獨立測試環境的重跑步驟，請見 [全站檢查報告](docs/full-site-audit-2026-11-16.md)。老師需求與修復內容見 [修復紀錄](docs/teacher-fixes-2026-11-16.md)。

環境檔、金鑰、編譯輸出與測試產物不納入版本控制；啟動前請依各端 `.env.example` 建立本地設定。
