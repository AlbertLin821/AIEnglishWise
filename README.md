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

寫作端對端測試使用獨立的本機 PostgreSQL。將 `E2E_DATABASE_URL` 指向名稱含 `_test`、`test_` 或 `audit` 的測試庫，並先準備示範班級、考卷與成績資料。測試會重設指定作答場次，請勿使用正式資料。執行 `npm --prefix client run test:e2e` 時，Playwright 會啟動寫作前後端與共用登入頁。

以環境變數提供各測試帳號的個別密碼。兩位示範學生依序用 `E2E_STUDENT_PASSWORD`、`E2E_STUDENT_PASSWORD_2`，管理員用 `E2E_ADMIN_EMAIL` 與 `E2E_ADMIN_PASSWORD`，成績測試學生用 `E2E_AUDIT_PASSWORD`。若使用自訂測試資料，可指定 `E2E_FIXTURE_PATH`、`E2E_STUDENT_NAME`、`E2E_SCHOOL`。請參考[學生密碼操作說明](docs/student-passwords.md)。

本機 Docker 開發：執行 `node scripts/initialize-local-docker.cjs`，開啟 http://127.0.0.1:5196/。詳見 [本機 Docker 說明](deploy/local/README.md)。

首頁提供口說與寫作兩個入口。整合啟動與部署方式見 [口說整合說明](docs/speaking-integration.md)。

全站檢查結果與獨立測試環境的重跑步驟，請見 [全站檢查報告](docs/full-site-audit-2026-11-16.md)。老師需求與修復內容見 [修復紀錄](docs/teacher-fixes-2026-11-16.md)。

環境檔、金鑰、編譯輸出與測試產物不納入版本控制；啟動前請依各端 `.env.example` 建立本地設定。
