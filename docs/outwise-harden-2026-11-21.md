# OutWise AI 介面強化與人工驗收交接

日期：2026-11-21。依 PRODUCT.md、DESIGN.md、既有 33 項 critique，以及使用者提供的《UX-Components-zh-TW.md》，使用 impeccable harden 修正。Writing 保留學習藍、文字編輯與資料表；Speaking 保留深色頂欄、口說青綠、音訊與計時。未變更題型、評分、錄音次數或考試規則。

## 版本保存

修改前版本已提交並推送至 GitHub，且遠端 SHA 比對一致：

- 基準分支：`codex/outwise-pre-harden-20261121`
- 基準 commit：`d37c7c9c1dec00e02fb9a9328e9f43511e4eeaa1`
- 修正分支：`codex/outwise-harden-20261121`
- 基準只涵蓋 Git 管理的網站來源；本機密鑰、資料庫、上傳檔及忽略的測試產物不在 commit 中。

## 33 項處理紀錄

「完成」表示對應的來源缺口已修正。瀏覽器驗收與未操作範圍另列，不能解讀為所有角色、網路錯誤或裝置均通過實測。

| 編號／原優先序 | 問題與完成內容 | 主要來源 |
| --- | --- | --- |
| 01 P1 | 練習區加入同一個 TaskContent，保留題文、圖片、資料表、子題、題卡及筆記；十型桌面與手機逐型實看。 | SpeakingPage |
| 02 P1 | 切題與離開保護；切換題型保留各型草稿，取消確認可繼續編輯。 | TeachingPage |
| 03 P1 | 子題文字以配對更新保留個別時間、素材與參考欄位；新增列才用預設值。 | task-editing、TeachingPage |
| 04 P1 | 題目與考卷讀取有獨立失敗、重試及載入狀態，防止較舊請求覆蓋目前選擇。 | QuestionManagement |
| 05 P1 | 現有管理 Dialog 加入焦點圈限、初始焦點、Escape、關閉後回焦與背景捲動鎖；相容確認窗與選單 portal。 | useModalDialogs、QuestionStudentPreviewModal |
| 06 P2 | 準備時間與不能錄音的原因靠近錄音按鈕。 | SpeakingPage |
| 07 P2 | 練習清單移除重複呈現，區分題目數／題型數，加入搜尋與測驗／題型篩選。 | PracticePage |
| 08 P2 | 長題名可換行，不以截斷隱藏必要辨識資訊。 | PracticePage |
| 09 P2 | 教材搜尋同時索引中、英、越題型名稱。 | MaterialsPage |
| 10 P2 | 區分沒有資料與搜尋零結果，提供清除篩選或前置步驟。 | PracticePage、MaterialsPage、TeachingPage |
| 11 P2 | 唯一合法學校與出題老師自動帶入，保留多選與權限限制。 | ExamManagement |
| 12 P2 | 640px 以下題目表格以同一份 DOM 重排；題文與操作優先，文字完整換行。 | QuestionManagement、astryx.css |
| 13 P2 | 標示建議練習時間，明示無倒數／自動交卷；依既有練習規則撰寫。 | StudentPracticeIntro |
| 14 P2 | 登入及密碼頁不顯示依舊 token 推斷的登入導覽。 | Header |
| 15 P2 | 行動導覽、跳至內容及主導覽標籤支援三種語言。 | AppShell |
| 16 P2 | 設定與帳號安全收進使用者選單，減輕頂欄擁擠。 | AppLayout、UserMenu |
| 17 P2 | 錄音中斷待查移到教學管理的可展開區域。 | TeachingPage、AccountSecurityPage |
| 18 P2 | 首頁改為選擇開始方式；說明逐字稿與回饋取決於有效錄音及任務設定。 | HomePage |
| 19 P2 | 教師結果狀態改為可理解的語言與下一步。 | TeachingPage |
| 20 P2 | 搜尋中的全選只作用於可見結果，保留其他選項狀態。 | SearchMultiSelect |
| 21 P2 | 修正本次盤點的硬編碼操作文字，題型名稱依語言顯示；管理導覽也依語言切換。 | ActionMenu、QuestionManagement、TeacherDashboard |
| 22 P2 | 忘記密碼、重設密碼、系統公告的 label 與欄位明確關聯。 | ForgotPassword、ResetPassword、SystemManagement |
| 23 P2 | 題目、學生考卷／公告等載入與錯誤可被感知，提供重試；密碼表單成功／錯誤有狀態語意。 | QuestionManagement、StudentExams、密碼頁 |
| 24 P2 | 公告預設暫停，可自行播放／暫停；減少動態偏好、焦點及 hover 可停止播放；指示點有 28px 點擊範圍。 | StudentExams、astryx.css |
| 25 P2 | 欄寬控制可用方向鍵調整，Shift 大幅調整，提供目前值與可見焦點。 | ResizableTableContainer |
| 26 P2 | 操作選單具初始焦點、方向鍵、Home／End、Escape 回焦及 Tab 離開；嵌入 Dialog 不誤關閉外層。 | ActionMenu、UserMenu |
| 27 P2 | 偏好載入失敗時不能編輯／儲存預設值，避免覆寫原設定。 | StudentPreferences |
| 28 P2 | 等待原因改用較深的既有 ink-soft 語意色及可讀字級。 | TaskContent |
| 29 P2 | 學生頁籤與學習輔助具 tab／tabpanel 對應及方向鍵、Home／End。 | StudentExams、HintStack |
| 30 P3 | Writing／Speaking 各路由具可區分的頁面標題。 | Layout、AppLayout |
| 31 P3 | 首頁導覽改為單一 styled Link，移除 Link 包 Button。 | HomePage |
| 32 P3 | 匯入進度改以 transform 呈現，移除 width 動畫。 | ClassManagement |
| 33 P3 | Writing 根路由／管理子路由與 Speaking 未知路徑有找不到頁面及返回入口。 | 兩區 App、TeacherDashboard |

## 元件選用

沿用現有實作與樣式，依使用者元件文件選擇以下模式；沒有加入另一套 UI 套件或自創品牌元件。

| 用途 | 文件中的元件模式 | 本次採用 |
| --- | --- | --- |
| 一般編輯與離開確認 | Dialog、Alert Dialog | 既有 modal、ConfirmDialog／ConfirmProvider；補齊互動契約 |
| 目的地與單筆操作 | Link、Navigation Menu、Dropdown Menu | 既有路由、ActionMenu、UserMenu |
| 查找與有限選項 | Search、Select、Checkbox | 原生搜尋與 select、現有 SearchMultiSelect |
| 資料比較及操作 | Table、Data Table | 原題目表格手機重排、既有欄寬控制 |
| 次要內容與平行視圖 | Collapsible、Tabs | 原生 details、既有學習輔助及考卷頁籤 |
| 等待、錯誤、無內容 | Spinner、Progress、Alert、Empty | 既有等待與空狀態，頁內錯誤及重試 |
| 輸入與定位 | Input、Textarea、Label、Landmark Regions | 原表單與主內容地標 |

新增的 hook 與純資料函式用來修補既有元件行為，不是新的介面元件。

## 已執行驗證

- Writing production build 通過；Speaking web production build 通過。Writing 仍有既有大型 chunk 提示，未以提高門檻隱藏。
- Writing 69 個測試、Speaking shared／UI／i18n 21 個、Speaking web 8 個，合計 98 個通過。
- 新增 6 個子題編輯測試，驗證刪除、新增、重新排序、重複文字、空白列與不修改原資料；既有個別時間／參考值不因文字編輯重設。
- 原生 Chrome 實看 Writing 學生／教師／管理員與 Speaking 教師／管理員代表流程。驗證管理 Dialog 焦點圈限／回焦、巢狀選單 Escape、可見結果全選、欄寬方向鍵、學生 Tabs、建議練習時間、草稿取消離開／切題型保留、404 及頁面標題。
- Speaking 十型均以桌面及 390×844 手機視窗檢查：朗讀、圖片描述、回答問題、依資料回答、表達意見、聽後複誦、訪談、IELTS Part 1／2／3。圖片載入與資料表可見；檢查範圍內沒有文件水平溢出。受保護標準句仍不公開。
- Writing 手機題文與操作可見，英文題型顯示 Email Writing；390px 視窗文件 scrollWidth 為 390px。
- 最終瀏覽器 console error 查詢為空。這不取代各服務的端對端測試。
- 經程式審閱、第一輪瀏覽修正，再確認英文題型、手機排版與兩區錯誤頁。自動設計 hook 未回報已掃描檔案的 deterministic issue，未據此宣稱全站無缺陷。

本機證據位於 `_codex_artifacts/harden-20261121/`：桌面／手機截圖、十型檢查 JSON、`browser-final-summary.json`。該目錄依現有規則不提交 Git，不包含於 GitHub 報告附件。

## 人工測試入口與範圍

本機入口：<http://127.0.0.1:5196/>。已保持網站服務運作。請優先測試：

1. 使用實際麥克風完成錄音、重錄、裝置中斷與送出，確認 AI 與學習記錄。
2. 教師新增／編輯各題型後實際儲存，再重新載入，確認時間、素材與參考資料；測試取消離開及捨棄。
3. Writing 真實建立／編輯考卷、學生練習保存、正式交卷與教師追蹤。
4. 實際目標手機、鍵盤與螢幕閱讀器；依部署環境補測 SMTP、網路斷線、權限失效與服務錯誤。

本輪沒有實際錄音、呼叫 AI 評分、改密碼、刪資料、儲存教學草稿或送出正式作答。這些涉及真實裝置、服務及資料的驗收保留給人工測試；不將其列為已完成端對端驗證。
