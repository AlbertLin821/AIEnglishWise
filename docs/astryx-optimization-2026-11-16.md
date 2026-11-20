# Astryx 整合與已知錯誤修正

本次使用 Meta Astryx 0.7.16（npm 發佈版），依官方 README 與元件型別導入。保留 SpeakWise 原版登入及首頁結構、兩平台獨立帳號與既有功能流程。

## 已完成

- 寫作練習首次並行進入改用 PostgreSQL ON CONFLICT 建立共用工作階段，移除會重設交卷狀態的 upsert update。3 輪各 20 個並行請求共 60 次通過，且已交卷練習不能重開。
- 補齊班級、學生、匯入、教師指派與其他缺漏繁中／英文文案；新增掃描教師頁 literal key 的測試，避免再次直接顯示翻譯鍵。
- 修正寫作進度頂欄、AI 操作提示與口說錄音後面板的手機溢位。最新畫面擷取未偵測到整頁水平溢位。
- 兩套前端加入 Astryx Theme 與中文／英文／越文元件語系。口說共用 Button、Field、Panel 實際使用 Astryx Button、TextInput、Card；寫作登入與共用確認使用 Astryx Button，全站既有控制項以共用語意 token 統一尺寸、間距、焦點、圓角及表格樣式。
- 寫作入口先導向口說，不先啟動完整寫作應用；拆分設計系統、編輯器、React 與路由套件。口說頁面改成按路由載入。
- 修正 TipTap StarterKit 與手動 Link／Underline 重複註冊警告。
- 修復本機寫作啟動：建立獨立 `writewise_ui_development` 資料庫、套用 migrations 與示範資料，啟動 3000 API；舊環境檔備份在 `.secrets/server-before-local-development.env`，金鑰不納入版本控制。原始資料庫未刪除。
- 重新擷取全部主頁與主要狀態。UI 總覽增加「比較修正前」，新版備註另存，原備註保留。

## 驗證

- 寫作前端 54 項測試、後端 78 項測試通過；口說 41 項測試通過。
- 寫作 Chrome 端到端 14 項通過，修正後共 192 項既有自動化測試通過；口說額外 8 組 API 檢查通過。
- 寫作真實 PostgreSQL／HTTP／WebSocket 8 組流程通過；首次進入練習 60 次並行回歸通過。
- 寫作前後端與口說 build 通過，口說元件型別檢查通過；前端 lint 通過。
- 整合登入、錄音、草稿還原、上傳、synthetic AI 回饋及回放重新驗證；正式模型與實體麥克風仍未驗收。
- 截圖與原圖比較在 http://127.0.0.1:5198/，實際測試網站 5192，日常本機網站 5196。

## 範圍與限制

本次是錯誤修正與 UI／載入優化，不是宣稱口說所有功能已完成。模擬測驗、完整多子題評分、部分素材及正式部署驗收仍依前次功能盤點列為未完成。Astryx 整合保留部分既有專用元件（考場、錄音、題目編輯器），未將每一個 HTML 控制項逐一替換。

依賴安裝期間 npm audit 回報既有及傳遞依賴弱點；本次沒有自動執行可能造成破壞性升級的 audit fix --force。正式部署前仍須另行進行依賴安全盤點。

官方來源：https://github.com/meta/astryx 、https://github.com/meta/astryx/blob/main/packages/core/README.md 。元件 API 亦以本機 Astryx CLI 查閱並核對安裝版本型別。
