# WriteWise 全站檢查報告

日期：2026-11-16（Asia/Taipei）。驗證對象為目前 WriteWise 本地程式碼；SpeakWise 保持獨立，未重新整合。

## 最終結果

| 檢查 | 結果 |
| --- | --- |
| 前端 TypeScript 與正式建置 | 通過 |
| 後端 TypeScript 與正式建置 | 通過 |
| 前端 ESLint 錯誤檢查 | 通過，0 個錯誤 |
| 前端單元測試 | 52 項通過 |
| 後端單元測試 | 78 項通過 |
| 後端 HTTP／JWT 整合測試 | 5 項通過 |
| Chrome 端到端測試 | 14 項通過，無略過 |
| 真實 PostgreSQL／HTTP／WebSocket 完整流程 | 8 組通過 |
| PostgreSQL 並行 AI 配額 | 20 個競爭請求、10 個相同重試、重放、失敗回復及額度限制通過 |
| 正式站唯讀健康檢查 | 首頁及 6 個靜態資源 200、公開公告 API 200、受保護 API 未登入 401 |
| 提交內容機密檢查 | 不包含 .env、私鑰或供應商金鑰；不提交建置產物、測試錄影與研究素材 |

單元與端到端測試合計 149 項；另有完整 API 流程、並行驗證及正式站唯讀檢查。

## 涵蓋流程

- 首頁、繁中／英文切換、師生登入入口及未登入導向。
- 管理員、教師、檢視者、學生的 JWT 與角色權限；跨班級與跨學生存取拒絕。
- 班級建立、教師分配、學生建立／驗證、必要欄位檢查。
- 教師帳號建立／刪除、密碼重設驗證碼的錯誤、成功、重用拒絕；寄信函式由測試攔截，未寄出電子郵件。
- 公告建立、更新、顯示／停用及刪除。
- 考試／練習建立、題目建立與更新、發佈、複製、班級分類。
- 考前英文輸入法確認、考場重新進入、題目時間限制、草稿重新整理後還原、換題、確認交卷及成績。
- 真實 WebSocket 連線；輸入法事件不鎖定，明確違規仍可鎖定，老師可解鎖。
- 練習恢復、AI 建議與評分額度、重試及並行保護、完成練習。
- 評分佇列、回覆解析、原始分數、四向度與 CEFR 的資料庫儲存。
- 成績日期篩選、單筆詳情、考試與練習的研究指標／完整 Log CSV；Excel 欄位另於老師需求修復驗證確認。
- 管理端儀表板、班級、考卷、題目、成績、教師帳號、系統管理、防弊、學生詳情頁；390px 手機版無整頁橫向溢出。

## 本次全面檢查額外修復

1. 教師帳號頁的資料列參數 `t` 蓋掉翻譯函式，導致白畫面。改用獨立的資料列名稱，並由實際頁面回歸測試驗證。
2. 換題儲存期間缺少操作保護。增加換題中狀態，暫停編輯與重複換題，避免內容錯位；測試確認三題答案在交卷預覽中各自正確。
3. 評分服務在背景復原佇列尚未完成時就被關閉，可能先結束資料庫連線。初始化改為等待復原完成，關閉時取消排程，新增兩項生命週期測試。
4. AI 設定常數與元件混用觸發 Fast Refresh lint 錯誤，另有不合法空白字元。常數移至獨立模組並修正空白。
5. 練習說明頁因每次解析學生資料產生新物件，可能重複請求；改以學生 ID 作為載入依據。
6. 更新過時的 E2E 欄位、等待條件與考前／交卷步驟，移除核心流程的條件式略過；重設測試資料前強制檢查獨立本機測試資料庫。
7. 抽出共用後端應用程式設定，讓完整流程測試使用正式環境同一套驗證、CORS 與標頭設定；seed 完成後關閉連線池。
8. 補齊 Git 忽略規則與換行規則，停止追蹤環境檔、編譯輸出及測試產物。既有本地程式碼與老師需求修復一起同步至 GitHub。

## 驗證環境與限制

- 使用獨立容器 `writewise-audit-20261116`，資料庫 `writewise_audit_test`，僅監聽本機 55437，全部 22 個 migrations 成功套用。
- 真實後端測試埠 3107、前端測試埠 5192；未使用其他專案已佔用的 3000／5173。
- AI 僅替換供應商回覆邊界，仍執行真正的評分佇列、解析、儲存與額度流程；未驗收真實模型輸出品質或付費額度。
- 電子郵件傳送由測試攔截；未驗收正式 SMTP 寄送。
- 正式站檢查僅唯讀，未部署新程式、重設學生資料、重評或修改正式資料庫。
- 前端保留既有大型 bundle 的建置提示。後端故障重試測試仍會輸出預期警告與短暫非同步 handle 提示；全部測試正常退出且成功。
- 手機驗證為 Chrome 的視窗尺寸模擬，未宣稱完成 iOS Safari、Android 實機或 400 人負載測試。

## 重跑方式（PowerShell）

在專案根目錄安裝兩端依賴後：

```powershell
docker run --name writewise-audit-20261116 -p 127.0.0.1:55437:5432 -e POSTGRES_PASSWORD=local_audit_only -e POSTGRES_DB=writewise_audit_test -d postgres:17-alpine
$env:DATABASE_URL='postgresql://postgres:local_audit_only@127.0.0.1:55437/writewise_audit_test'
$env:DIRECT_URL=$env:DATABASE_URL
$env:DB_URL=$env:DATABASE_URL
Push-Location server
npx prisma migrate deploy
npx prisma generate
npx ts-node prisma/seed.ts
Pop-Location
npm run build --prefix server
node server/scripts/full-site-audit.cjs --serve
```

等待 `AUDIT_SERVER_READY` 後，在另一個終端執行：

```powershell
$env:E2E_DATABASE_URL='postgresql://postgres:local_audit_only@127.0.0.1:55437/writewise_audit_test'
$env:E2E_API_URL='http://127.0.0.1:3107'
$env:E2E_BASE_URL='http://127.0.0.1:5192'
npm run test:e2e --prefix client
```

完整流程測試會建立合成資料及 `_codex_artifacts/full-site-audit/fixture.json`，供瀏覽器測試使用。若要重跑會完成練習的測試，先重新執行完整流程腳本產生新的合成活動。容器已存在時使用 `docker start writewise-audit-20261116`，不要重建同名容器。
