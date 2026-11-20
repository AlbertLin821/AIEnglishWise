# OutWise AI 品牌與區塊名稱統一

依使用者要求，網站整體維持 OutWise AI；口說／寫作區左上角分別只顯示 Speaking／Writing，不再呈現兩個子品牌。

- 寫作 Header 移除左上圖徽與 OutWise 字樣，改為 Writing。
- 口說共用 Logo 移除 AI 徽章，只顯示 Speaking；共用寫作登入入口則顯示 Writing。
- 登入選項、跨區導覽、繁中／英文／越文的登入及首頁標題，移除 WriteWise／SpeakWise／SpeakingWise。
- 瀏覽器標題使用 OutWise AI | Speaking／Writing；整合首頁保留 OutWise AI。
- 首頁改稱口說區／寫作區，保留兩邊帳號各自登入的說明。兩張產品預覽已從目前網站重新擷取。
- API 根路徑回應改為 OutWise AI API；favicon 輔助文字及班級描述範例移除舊名稱。

僅變更對外名稱；既有路徑、套件名稱、儲存鍵、資料庫及舊版評語 JSON 格式保留相容，不改動使用者自行撰寫的教材或歷史回覆。

## 驗收

- 寫作前後端、口說六套件 build 通過；三語字典 8 項及 API 名稱既有單元測試通過。
- REFRESH_BRAND=1 執行 scripts/verify-learning-materials.cjs，11 組原功能／權限檢查仍通過。
- 每張新截圖擷取前檢查可見文字，不含舊子品牌；公開入口另驗證左上標示與瀏覽器標題，登入文字切換三語檢查。
- 重新擷取 19 個狀態、38 張桌機／手機圖：登入／重設入口、Speaking 三語首頁、145–152 教材畫面及 153 整合首頁。
- 總覽 150 個畫面、298 張圖。其餘舊圖明確標為品牌更新前的歷史截圖，沒有修改舊圖像冒充重新驗收。
- 線上總覽檢查通過；離線檔 298 張圖全部解碼、零網路請求，評語匯出／匯入及回傳 HTML 還原通過。評語下載名稱改為 outwise-ui-review-notes.json。

證據：_codex_artifacts/learning-materials/verification.json 與 01–07、50、80-home-en／vi、145–153 截圖。Antislop 見 [audit-013](../anti-slop/audit-013-brand-2026-11-19.md)。未部署正式環境。
