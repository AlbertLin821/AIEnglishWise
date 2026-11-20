---
target: OutWise AI 全平台 Writing 與 Speaking，主路由錨點 client/src/App.tsx，次路由 speaking/apps/web/src/App.tsx
total_score: 20
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 5
target_identity: "file:C:\\Users\\Administrator\\Desktop\\WriteWise AI\\client\\src\\App.tsx"
target_fingerprint: "sha256:d03af3be767cb6d5f5cb7dccd91b69bae48adbe671bf82d9c0abf8eaaf78d07b"
target_path: "C:\\Users\\Administrator\\Desktop\\WriteWise AI\\client\\src\\App.tsx"
timestamp: 2026-11-20T18-42-19Z
slug: client-src-app-tsx
---
Method: dual-agent (A: /root/design_assessment · B: /root/detector_assessment)

# OutWise AI 既有介面檢視，2026-11-21

本次使用 impeccable critique、antislop AFTER，依 PRODUCT.md 與 DESIGN.md 檢查公開入口、Writing 與 Speaking。保留 Writing 白頂欄／學習藍與文字編輯工作區，以及 Speaking 深頂欄／口說青綠與音訊計時特徵。未修改程式、產品規則或設計文件。

結論：彙整 **33 項問題與風險，P1 五項、P2 二十四項、P3 四項；未確認 P0**。先處理題目可見性、教師編輯安全、讀取失敗與鍵盤操作，再改善檢索、手機管理、語言與說明。這是來源全面盤點與代表頁面實看，不是每個角色、題型、狀態都完成操作驗收，也不能宣稱已找出所有缺陷。

## 方法與證據

- Assessment A 先做獨立設計檢視，不讀 detector。Assessment B 獨立執行掃描與公開入口瀏覽；只回報報告位置。A 完成後主評估才讀取 B 結果。主評估另補查表單、設定、鍵盤、狀態與字色來源。
- 實看：本機 http://127.0.0.1:5196/，桌機約 1390px 寬與 390×844 窄螢幕。正常登入 Writing 學生／教師、Speaking 學生／教師。公開入口由兩個獨立 Chrome tab 檢查。
- 操作限登入、導覽、篩選、頁面及模式切換。未開始正式場次、錄音、交卷、AI、建立／編輯資料、發布或更改設定。
- V＝本次瀏覽觀察；S＝目前來源可確認的結構或行為。S 項的資料遺失後果／特定錯誤情境，未以實際修改或故障注入重現。
- source route inventory 包含 42 個明示 Route 項，另含 Speaking index、/writing 轉址與查詢狀態。盤點不等於 42 頁都已實看。
- 詳細 A 與 B 紀錄位於同目錄 assessment-a.md、assessment-b.md；路由索引為 route-inventory.json。

## 設計特定性與優點

兩區的視覺差異有任務根據，不是應消除的不一致。Writing 的題目／編輯／版本結構，以及 Speaking 的素材／音訊／計時語彙，都與教學任務相關。真正的不一致是同一道題切模式後必要素材消失、讀取失敗像無資料、編輯文字順便改時間。

1. Writing 登入後再確認學生身分，支援返回修改，有助於多人課堂避免認錯帳號。
2. 色彩、白底、邊框與有限深度符合低干擾工具定位，不需要靠重設品牌解決問題。
3. 現有版本保存、原 AI 結果、覆核及錄音規則具有可追溯的產品基礎。應先提高完整性與可發現性，保留既有資料與版本語意。

## P1：先處理的五項

### 01 Speaking 練習面板缺必要題目素材（V＋S）

本次桌機與手機朗讀練習沒有朗讀原文，切「模擬作答」才看見。`speaking/apps/web/src/features/speaking/SpeakingPage.tsx:401` 的 TaskContent 只掛在 examSide；`:461` 起 practiceSide 沒有掛載；ModeSplit 使用 singlePanel。

影響：學生在預設練習面板不能按原文朗讀。來源顯示圖片、資料表、題卡、子題及筆記也依賴 TaskContent；這些題型的影響需要逐型補驗，不把來源外推當成已逐型實測。DynamicDiscussion 另掛在 beforePanel，不宣稱動態討論完全沒有內容。

改善：練習面板也保留該題型必要素材與互動，將錄音、提示及 AI 作為輔助。維持標準句、教師參考與答案保護。建議 impeccable harden，再 adapt 驗證十型。

### 02 Speaking 教師切題或切題型，沒有未儲存保護（S）

`speaking/apps/web/src/features/settings/TeachingPage.tsx:154` 選題直接 setTask；`:156` 切題型直接設 content={} 並重置 timing。未看到 dirty-state／離開保護。

影響：教師誤切可能丟失尚未保存的輸入；切回原題型無法復原。不宣稱已保存題庫或歷史作答已被刪除。

改善：保留編輯暫存；切題型前列出受影響內容，提供保留、捨棄或取消。依既有權限與版本規則保存。建議 impeccable harden。

### 03 Speaking 編輯子題文字會重建個別設定（S）

`speaking/apps/web/src/features/settings/TeachingPage.tsx:168`、`:169` 每次 textarea change 都 map 成新物件，answerSec 取共用時間，不保留原子題其他欄位；`:135`、`:136` 儲存亦有固定時間覆寫邏輯。

影響：只修文字也可能改變原子題時間，與「子題自身設定優先／不回寫舊題預設」原則有衝突風險。未實際修改題庫。

改善：以穩定識別更新文字，保留原欄位及個別時間，顯示保存前差異。新題預設與舊題編輯分開。建議 impeccable harden。

### 04 Writing 題庫讀取失敗可能永遠載入，或顯示成無題目（S）

`client/src/pages/teacher/QuestionManagement.tsx:350` 的 getAll().then 沒有失敗處理／finally；`:364` 的 fetchQuestions 失敗只 console.error，沒有 error state，之後結束載入。

影響：教師無法分辨未建立題目與服務失敗；重試入口缺失，容易誤以為題庫遺失或尚未匯入。

改善：每個讀取區分 loading／empty／error，保留目前選定考卷並提供重新載入，不把失敗清單當成空資料。建議 impeccable harden。

### 05 Writing 多個管理彈窗只有 dialog 標記，鍵盤行為未完成（S）

`client/src/pages/teacher/ExamManagement.tsx:333`、`QuestionManagement.tsx:1276`、`ClassManagement.tsx:1042`、`TeacherAccounts.tsx:523` 等自訂 overlay，未見對應開啟焦點、焦點限制、Escape 關閉與焦點還原。`components/QuestionStudentPreviewModal.tsx:53` 亦沒有鍵盤處理。這些沒有使用已具焦點處理的 ConfirmProvider，不能將 ConfirmProvider 的能力推定到所有彈窗。

影響：鍵盤及輔助技術使用者可能留在遮罩後方、離開對話框或無法按 Escape 返回。此為來源缺口，未完成讀屏與逐一 Tab 重現。

改善：讓新增、編輯、匯入、學生預覽沿用完整 modal 行為，保留各表單內容及兩區外觀。建議 impeccable audit，然後 harden。參考 [WAI modal pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)。

## P2：效率、辨識與狀態問題

| ID | 範圍／證據 | 問題、影響與改善 | 來源 |
| --- | --- | --- | --- |
| 06 | Speaking 練習，V＋S | 進頁立即準備倒數，錄音停用原因在操作下方，手機首屏不易看見。把倒數與原因放錄音旁；先露出素材。是否改成由學生開始準備，須另確認練習規則，不直接改正式計時。 | `speaking/apps/web/src/features/speaking/SpeakingPage.tsx:125`、`:515`、`:549` |
| 07 | Speaking 練習清單，V＋S | 題型摘要與可點題型再列一次，taskCount 被說成「幾種題型」；全卷平鋪、缺任務搜尋。區分題數／題型，合併摘要與入口，加入適當分組／篩選。 | `speaking/apps/web/src/features/practice/PracticePage.tsx:66`、`:81`；`speaking/packages/i18n/src/dictionaries/zh-TW.ts:60` |
| 08 | Speaking 練習清單，S | 長任務名稱 truncate，未提供完整可見名稱；手機相同前綴難選。容許多行，保留關鍵辨識文字。未以長真實題名重現。 | `speaking/apps/web/src/features/practice/PracticePage.tsx:93` |
| 09 | Speaking 教材，S | 搜尋只索引英文題型名稱，中文／越文題型搜尋可能零結果。加入本地化題型索引與顯示名，保留英文作輔助。 | `speaking/apps/web/src/features/materials/MaterialsPage.tsx:28`、`:62` |
| 10 | Speaking 教師空題庫、學生空清單，V＋S | 空 select、停用新增及通用「無資料」未說明前置條件；搜尋無結果和根本無資料也混用。說清先建考卷／授權班級，搜尋零結果提供清除搜尋。 | `speaking/apps/web/src/features/settings/TeachingPage.tsx:154`；`features/materials/MaterialsPage.tsx:54` |
| 11 | Writing 教師考卷管理，V＋S | 唯一學校、唯一作者也要先選兩次，名稱搜尋才可用。單一合法選項預選，或記住上次範圍，保留多選項與權限規則。 | `client/src/pages/teacher/ExamManagement.tsx:198`、`:208`、`:214` |
| 12 | Writing 題目管理手機，V | 390px 首屏主要顯示序號、型別、配分，題目與操作在橫捲外。保留桌機表格；手機提供摘要列／固定關鍵欄與操作，明示可橫捲。 | `client/src/pages/teacher/QuestionManagement.tsx:851` |
| 13 | Writing 練習說明，V＋S | 清單只標練習，intro 出現「作答時間30分鐘」卻沒說是建議還是強制。依實際規則說清時間、逾時及保存結果；不憑文字推定目前會自動交卷。 | `client/src/pages/student/StudentPracticeIntro.tsx:132` |
| 14 | Writing 登入及過期狀態，V＋S | 過期 token 仍讓登入頁顯示修改密碼／回饋語言／登出，進任務頁後才恢復。以驗證後狀態顯示帳戶導覽，過期提示與清理一致。不是認證繞過的證據。 | `client/src/components/Header.tsx:74`、`:75` |
| 15 | Speaking 手機導覽，V＋S | 中文介面的可存取名稱仍是 Open menu／Close menu，Main 也固定英文。納入既有三語翻譯。 | `speaking/packages/ui/src/components/AppShell.tsx:73`、`:50` |
| 16 | Speaking 導覽，V＋S | 學生8、教師9個同層連結，學習、管理及個人設定混排，手機選單偏長。按用途分組，讓練習與歷程容易找；保留深色頂欄。選項多本身不是違規，問題是缺層級。 | `speaking/apps/web/src/app/AppLayout.tsx:12`、`:28` |
| 17 | Speaking 教師資訊架構，S | 錄音額度覆核藏在「帳號安全」，與教師追蹤學習／錄音工作的位置不符。由班級／作答詳情提供入口或明確導引，帳號安全保留密碼及身分管理。 | `speaking/apps/web/src/features/settings/AccountSecurityPage.tsx:20` |
| 18 | Speaking 首頁文案，V＋S | 「選擇考試」實際只有兩個開始方式；完成後留下評分／逐字稿的無條件說法未涵蓋無效錄音或服務失敗。改為開始方式，依有效錄音及任務設定說明回饋條件。 | `speaking/apps/web/src/features/home/HomePage.tsx:25`；`speaking/packages/i18n/src/dictionaries/zh-TW.ts:48`、`:53` |
| 19 | Speaking 班級成果，S | 未評分列直接輸出 row.status；教師需猜技術狀態及下一步。翻譯為「處理中／失敗／待評」並提供適當說明。未實看有資料成果列。 | `speaking/apps/web/src/features/settings/TeachingPage.tsx:110` |
| 20 | Writing 搜尋多選，S | 搜尋後「全選」仍選全部 options，包含不可見項目。容易誤擴大考卷／班級範圍。分清「全選搜尋結果」與「全選全部」，顯示選取數量及影響。 | `client/src/components/SearchMultiSelect.tsx:22` |
| 21 | Writing 英文模式，S | 共用多選的請選擇、搜尋、全選、無結果及學生預覽標題仍硬編碼中文。將工作流程文案接入所屬 locale，不要求把 Writing 學生雙語擴成新語言功能。 | `client/src/components/SearchMultiSelect.tsx:18`；`components/QuestionStudentPreviewModal.tsx:58` |
| 22 | Writing 密碼／系統表單，S | 部分 label 未與 input 關聯，例如密碼重設、忘記密碼與公告編輯。placeholder 不能取代可存取標籤。補 id／htmlFor 或正確包裹與說明關聯。 | `client/src/pages/teacher/ForgotPassword.tsx:42`；`ResetPassword.tsx:56`、`:68`、`:83`；`SystemManagement.tsx:133` |
| 23 | Writing 載入與錯誤回饋，S | StudentExams 讀取失敗只有錯誤文字、無重新載入；部分 spinner／密碼結果缺 status／alert。提供原地重試及可感知回饋，保持表單輸入。不要把此說成全站都沒有錯誤狀態。 | `client/src/pages/student/StudentExams.tsx:196`、`:277`；`pages/teacher/ForgotPassword.tsx:53`、`:65` |
| 24 | Writing 多公告，S | 每5秒切換、沒有暫停／停止；圓點點擊面積僅8×8px、間隔小。提供可暫停控制與足夠點擊範圍，避免學生讀到一半被換掉。此限多公告情境，公開首頁輪播已有暫停。 | `client/src/pages/student/StudentExams.tsx:83`；`client/src/index.css:2927` |
| 25 | Writing 管理表格，S | 欄寬拖曳 separator 只有 pointerdown，沒有鍵盤焦點或調整方式。提供鍵盤調整或等效欄寬控制，不取消桌機拖曳。 | `client/src/components/ResizableTableContainer.tsx:83`、`:140` |
| 26 | Writing 列操作選單，S | portal role=menu 開啟後未移焦至選項，缺 menu 鍵盤模型；Escape 只關閉，未還原焦點。用完整 menu／popover 行為，保留既有位置防溢出。 | `client/src/components/ActionMenu.tsx:56`、`:91` |
| 27 | Writing 回饋偏好，S | 載入失敗後仍顯示預設值與可按儲存，可能把未知現值當既有偏好覆蓋。載入失敗時保留錯誤與重試，取得現值或明確選擇後才儲存。 | `client/src/pages/student/StudentPreferences.tsx:9`、`:17`、`:33` |
| 28 | Speaking 缺素材說明，S＋計算 | 非停用的 pendingReason 使用淺灰小字；#b2bec3 對白底計算為1.90:1，低於一般文字4.5:1。改用可讀的輔助文字色。未將停用按鈕或純裝飾當成同一違規。 | `speaking/apps/web/src/features/speaking/TaskContent.tsx:109`；`speaking/packages/ui/src/styles.css` |
| 29 | 雙區分頁語意，S | Writing 考卷 tablist、Speaking SupportPanel 有 role=tab，但缺對應 tabpanel 關聯／方向鍵與 roving tabindex 行為。補完整分頁模型，或改用符合實際互動的分段按鈕語意。不是聲稱所有 Tab 都無法操作。 | `client/src/pages/student/StudentExams.tsx:283`；`speaking/packages/ui/src/components/HintStack.tsx:124` |

P2 建議依序使用 impeccable clarify（名稱／狀態）、distill（清單／導覽）、adapt（手機）、audit／harden（可及性、表單及失敗流程）；不執行任何修改。

## P3：較小的維護與辨識問題

| ID | 範圍／證據 | 問題與改善 | 來源 |
| --- | --- | --- | --- |
| 30 | 雙區頁面標題，S | Writing 多頁只顯示 OutWise AI／Writing；Speaking 登入後無每路由標題更新。多開考卷／學習紀錄時難分辨。以目前頁名＋區域＋平台構成標題。 | `client/src/components/Header.tsx:23`；`speaking/apps/web/src/features/auth/PublicAuthLayout.tsx:11`；`App.tsx` |
| 31 | Speaking 首頁，V＋S | Link 包 Button，形成巢狀互動語意。改為單一可聚焦連結外觀；未做完整讀屏／鍵盤重現，不將可能的雙焦點當已實證。 | `speaking/apps/web/src/features/home/HomePage.tsx:28`、`:31` |
| 32 | Writing 匯入進度，detector＋S | width 180ms transition 會觸發布局；用途是進度回饋、已有 reduced-motion。未量測卡頓，不是主要UX問題；需要時改 transform 並保留文字數量。 | `client/src/pages/teacher/ClassManagement.tsx:1108` |
| 33 | 雙區錯誤網址，S | 未匹配路由直接導首頁，缺「網址不存在」與回到原工作區提示。可區分404與未登入，避免把錯連結當正常回首頁。 | `client/src/App.tsx:92`；`speaking/apps/web/src/App.tsx:58` |

## Nielsen 設計健康初評

分數0–4，越高越好；全部十項適用。此為代表介面與來源的專家判斷，不是實驗、準確率或全站通過率。A 原始評分 Writing27、Speaking20；主評估補查04、05、20–29後，Writing調整為23。整體20/40取每項較低者，避免另一區較好掩蓋跨區使用時的弱點。

| 準則 | Writing | Speaking | 主要扣分依據 |
| --- | ---: | ---: | --- |
| 系統狀態可見 | 2 | 2 | 04、06、14、23 |
| 符合真實語言 | 3 | 2 | 07、13、18、19 |
| 控制與自由 | 2 | 2 | 02、05、24、26 |
| 一致與慣例 | 3 | 2 | 01、15、21、29；不扣合理品牌差異 |
| 預防錯誤 | 2 | 2 | 02、03、20、27 |
| 辨識優於記憶 | 2 | 2 | 01、11、12、17 |
| 彈性與效率 | 2 | 2 | 07–12、25 |
| 美感與簡約 | 3 | 2 | 07、12、16 |
| 錯誤診斷與復原 | 2 | 2 | 04、10、23、27 |
| 說明與協助 | 2 | 2 | 06、10、13、18 |
| **合計** | **23/40** | **20/40** | **整體20/40：有基礎，但需明顯改善** |

## 認知負荷與情緒旅程

以八項檢核作設計判斷，非受試者量測。Writing 教師的分組與大致層級可辨識，但單次決策、跨頁記憶及手機工作記憶負荷有問題（11、12、20）。Speaking 的單一焦點、分塊、層級、單次決策、選項分組、素材記憶與漸進揭露皆有待改善（01、06、07、16）；不能只因導覽超過四項就斷言失敗。

- 新手學生：期待開始練習 → 找不到原文 → 錄音停用卻不清楚原因 → 以為服務或自己操作錯誤 → 切模式才恢復。最高優先是移除這段障礙，不是增加裝飾。
- 高頻教師：明確找到考卷入口 → 兩個唯一範圍仍需選擇 → 手機橫捲找題 → 編輯切換有丟失風險。先保護輸入，再縮短找題路徑。
- 輔助技術使用者：可見焦點及部分完整確認框是優點，但未完成的管理彈窗、menu、分頁、拖曳與欄位標籤會中斷工作。未測讀屏，不聲稱所有輔助科技都失效。

## 介面覆蓋與未驗證項

| 介面組 | 本次實看 | 來源盤點與尚待驗證 |
| --- | --- | --- |
| 公開首頁、兩區登入選擇 | 桌機首頁、Writing選擇頁、Speaking登入入口 | 首頁手機、三語全頁及慢網路未完整測。 |
| Writing學生登入／身分確認 | 已登入及確認，另觀察過期session | 忘記／修改密碼、偏好來源已查；不提交變更。 |
| Writing任務／intro | 正式與練習tab、練習intro | 正式intro、實際作答及時間截止未操作。 |
| Writing六寫作型／單複選 | 未開始場次 | 路由、題型與元件來源盤點；八種輸入分支未逐一實測。 |
| Writing結果／版本／修改分析 | 未有資料詳情實看 | 相關來源、顯示結構已查；歷史資料、覆核、版本比對及AI失敗待驗。 |
| Writing教師 | 總覽、抽屜、考卷篩選／列表、題目列表及手機表格 | 班級、匯入、各編輯彈窗、學生詳情來源已查；不寫資料。 |
| Writing管理員 | 未登入管理員 | 帳號、系統、監考、AIqueue路由與代表元件來源盤點，實機待驗。 |
| Speaking首頁／練習 | 已登入、十型入口、朗讀兩模式，手機朗讀 | 其餘九型未逐一開啟；01的跨型影響為來源推論。 |
| Speaking正式測驗／動態討論 | 未開場次 | Mock、TaskContent、DynamicDiscussion來源已查；180秒、重播與答案保護待實驗。 |
| Speaking歷程／回饋／教材 | 學生無歷程、教師班級無資料狀態 | 搜尋、歷史、評分、覆核及教材來源已查；有資料、服務失敗待驗。 |
| Speaking教師／管理員 | 教師班級、空題庫、班級學生及成果分區 | 題目編輯、發布、素材、帳號安全來源已查；管理員角色調整未操作。 |
| 共用狀態及可及性 | 初始載入、登入中、空資料、準備倒數、停用、過期session | NVDA／VoiceOver、200%縮放、全鍵盤、麥克風拒絕、斷線、同步重試、AI額度、正式交卷均未驗證。 |

## 自動掃描、假陽性與可及性依據

三個來源樹各掃一次：client/src 1項、speaking/apps/web/src 0項、speaking/packages/ui/src 0項。唯一為 layout-transition，對應32；實際 JSON 有finding而exit code仍0，以JSON為準。它有進度回饋用途且reduced-motion覆寫存在，屬低優先訊號；未量測效能，不能推論全站卡頓。掃描沒有找出01–05，不代表流程通過。

Chrome 原生 evaluate 僅允許讀取，沒有可變注入能力；因此沒有 detector overlay，也沒啟動 live-server。公開頁實際DOM與截圖、CLI JSON及來源補查是替代證據。

- [WCAG文字對比](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)：一般文字4.5:1；停用及純裝飾有例外，不把它們當28的證據。
- [WAI Modal模式](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)：焦點進入、限制、Escape與還原，支持05。
- [自動更新暫停機制](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html)：支持24的多公告閱讀控制問題。

## 建議處理順序

1. 01–05：先補題目、保護教師輸入／原時間、完成讀取失敗與管理彈窗鍵盤行為。
2. 06、10–14、20、23、27：解除進入練習、找卷、設定保存與失敗復原的障礙。
3. 07–09、15–19、21–22、24–29：分區處理檢索、手機、語言與可及性；最後才處理30–33。
4. 改動前另行確認範圍，完成後用 impeccable polish；本次不執行修復。
