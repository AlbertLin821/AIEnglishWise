---
name: AIEnglishWise
description: 首頁白底、深藍操作與灰藍細框，適用於寫作和口說工作區。
colors:
  writing-primary: "#1e3a8a"
  writing-primary-hover: "#172e69"
  writing-text-accent: "#1e3a8a"
  writing-primary-light: "#eef4fb"
  writing-canvas: "#f8fafc"
  writing-ink: "#0f172a"
  writing-muted: "#475569"
  writing-line: "#cbd5e1"
  control-line: "#64748b"
  writing-success: "#187060"
  writing-danger: "#b9402d"
  speaking-primary: "#1e3a8a"
  speaking-primary-hover: "#172e69"
  speaking-astryx-accent: "#1e3a8a"
  speaking-primary-light: "#dbeafe"
  speaking-primary-lighter: "#eef4fb"
  speaking-wave: "#5279ac"
  speaking-header: "#ffffff"
  speaking-ink: "#0f172a"
  speaking-muted: "#475569"
  speaking-line: "#cbd5e1"
  speaking-success: "#2a9d8f"
  speaking-record: "#c93a3f"
  warning: "#e9c46a"
  danger-light: "#fdf0ed"
  surface: "#ffffff"
  surface-alt: "#f8fafc"
  home-ink: "#0f172a"
  home-muted: "#475569"
  home-line: "#cbd5e1"
  home-surface: "#ffffff"
typography:
  writing-body:
    fontFamily: "'Inter', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
  speaking-body:
    fontFamily: "'Inter', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
    fontSize: "1rem"
    fontWeight: 400
  astryx-body:
    fontFamily: "'Inter', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
  speaking-title:
    fontSize: "1.5rem"
    fontWeight: 600
  speaking-question:
    fontSize: "1.25rem"
    lineHeight: 1.625
  page-title:
    fontSize: "1.5rem"
    fontWeight: 600
  secondary:
    fontSize: "0.875rem"
    fontWeight: 400
  label:
    fontSize: "0.875rem"
    fontWeight: 600
  caption:
    fontSize: "0.75rem"
rounded:
  sm: "4px"
  writing-element: "8px"
  writing-container: "12px"
  speaking-md: "8px"
  legacy-lg: "12px"
  home: "8px"
  full: "9999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "1rem"
  lg: "1.5rem"
  xl: "2rem"
  2xl: "3rem"
  3xl: "4rem"
  speaking-panel: "20px"
components:
  writing-button-primary:
    backgroundColor: "{colors.writing-primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.writing-element}"
    padding: "8px 24px"
  writing-button-primary-hover:
    backgroundColor: "{colors.writing-primary-hover}"
  writing-button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.writing-primary-hover}"
    rounded: "{rounded.writing-element}"
    padding: "8px 24px"
  writing-card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.writing-container}"
    padding: "24px"
  speaking-record-button:
    backgroundColor: "{colors.speaking-primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.full}"
    height: "64px"
    width: "64px"
  speaking-panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.writing-container}"
  speaking-panel-tab:
    backgroundColor: "{colors.speaking-primary}"
    textColor: "{colors.surface}"
    height: "48px"
    padding: "0px 16px"
---

# AIEnglishWise 現有介面設計

## Overview

首頁、登入與兩個工作區共用白色導覽、灰白工作底、深藍操作及灰藍分隔線。寫作優先呈現題目、草稿與修改紀錄；口說優先呈現素材、錄音控制和時間。帳號、權限、計時與評分規則依各平台現有流程。

2026-12-15。首頁從 `preview/home/` 經 `scripts/publish-approved-home.cjs` 產生到 `client/public/home/`，入口樣式維護在 `preview.css`。寫作基礎樣式在 `client/src/index.css` 與 `styles/astryx.css`，作答頁的局部規則在 `pages/student/WritingRoom.css`。口說和共用登入讀取 `speaking/packages/ui/src/styles.css`、`apps/web/src/styles/index.css`。

### 操作層級與元件選擇

本次調整登入、作答和交卷檢查。公開首頁保留原版。色彩、字體與元件沿用上方設定，避免更動全站預設值影響教學管理。風格設定為 ENERGY 1 / RHYTHM 2 / MOTION 1。用深藍突出當下可執行的操作，留白分開不同任務，錄音和計時只呈現真實進度。

| 情境 | 元件與排列 | 驗收重點 |
| --- | --- | --- |
| 首頁選區 | 沿用原版並排文字入口與箭頭 | 繁中畫面與原版對照，另記錄 320px 英文及越南文入口文字相碰的既有問題 |
| 登入 | 用連結切換平台，以底線、淺藍底及 `aria-current` 標示所在區。帳號格式提示放在 Field，驗證失敗時由錯誤取代 | 角色由伺服器辨識。忘記密碼區仍能分別前往學生及教職員協助頁 |
| 寫作 | 題目與編輯器各有標題，以間距和分隔線整理子區。68rem 起，無圖片、表格或輔助面板的英文作文、段落與 Email 可採 2:3 欄 | 專注時收起題目，切換題號後顯示新題目。開啟提示或 AI 建議時顯示面板起點，換題列隨頁面捲動，排在作答區、字數及面板之後 |
| 儲存與交卷 | 就地顯示同步狀態，交卷對話框先顯示已答數、剩餘時間及未答題號，再顯示可捲動的答案 | 焦點先到取消，Tab 留在對話框內。已答只代表有內容，並不判定內容是否有效或可得分 |
| 錄音與交卷 | 按錄音階段強調錄音、送出或下一步。略過與一般操作分組，錄完未送出時顯示後果 | 窄螢幕的寬表格可在表格內橫捲，錄音及提示按鈕留在畫面寬度內。區分本機錄音、伺服器收件、整卷交卷及索取 AI 評分。上傳失敗可找到補傳入口，倒數不逐秒報讀 |

## Colors

| 用途 | 顏色及用法 |
| --- | --- |
| 頂欄、表單、工作卡 | 白 `#FFFFFF`；工作底 `#F8FAFC` |
| 主要操作、連結、鍵盤焦點 | 深藍 `#1E3A8A`；滑入 `#172E69`；選中分區可用 `#EEF4FB` 配深藍文字 |
| 主標與內文、次要說明 | 墨色 `#0F172A`、灰藍 `#475569` |
| 分隔與欄位 | 一般框線 `#CBD5E1`，輸入框 `#64748B` |
| 任務狀態 | Writing 成功綠 `#187060`、危險紅 `#B9402D`；Speaking 成功綠 `#2A9D8F`、錄音紅 `#C93A3F`。用文字或圖示同時說明狀態。 |

## Typography

採用 Inter、Noto Sans TC、Microsoft JhengHei 與系統無襯線後備字型。工作區維持下列層級。

| 層級 | 字級 | 字重 | 使用方式 |
| --- | --- | --- | --- |
| 工作區頁標 | 24–32px | 600–700 | 小螢幕使用較小尺度，長標題換行 |
| 區塊、題目 | 18–20px | 600 | 素材、編輯區或評分區的標題 |
| 本文、輸入 | 16px | 400 | 正文行高約 1.6，長回饋可達 1.7 |
| 次要文字 | 14px | 400 | 說明、時間與表格輔助資訊 |
| 欄位標籤、主要操作 | 14px | 600 | 控制項保留足夠內距與可見焦點 |
| 精簡註記 | 12px | 400 | 可從本文辨識的補充資料 |

首頁保留既有展示字級。計時器使用等寬數字。題目、逐字稿、AI 評語和三語選項支援換行。版本差異保留增刪線。

## Layout

白色頂欄下依序排列頁標、主要任務與細節。工作區水平內距 16–24px，卡片內距通常 16–24px。工具列可換行，資料表允許局部橫捲。寫作教職員保留抽屜，口說窄版使用可收合導覽。首頁八個頁籤維持既有排列與內容。

### Writing 作答與管理

- 題目、素材、寫作區、提示／AI 回饋及底部題目導覽具有明確分區；Email 保留收件人、主旨與正文，不改成一般作文輸入框。
- 有輔助面板的寫作工作台在 960px 起可採 2:1 欄，窄螢幕堆疊。版本比較使用兩欄，在 640px 以下變單欄。
- 管理端共用 `speaking/packages/ui/src/staff-navigation.ts`。桌面保留側欄，窄螢幕使用可按 Escape 關閉的抽屜。右上角帳戶選單管理介面語言、個人密碼、登出與各平台支援的偏好。
- 老師有工作台、班級與學生、考卷與題庫、成績與覆核四個入口。管理員另有平台管理、監控與處理。口說的教材資源在題庫旁，錄音審查在學生成績旁。
- 名單支援授權範圍內跨班搜尋與依班級管理。學生列直接顯示重設密碼，批次操作只在有勾選時顯示，改搜尋會清除勾選。密碼重設申請可套用預設值或帶入該學生指定新密碼。
- 考卷與題庫並列。編題顯示目標卷，返回時保留篩選和原列。發布紀錄與適性練習各自獨立。兩平台的帳號、額度和發布規則各自管理。
- 管理頁保留標題、篩選／搜尋、建立／匯入等動作、表格或列表及結果訊息。多選篩選三欄在 700px 以下單欄。
- Modal 留 16px 外距、最大高度 `calc(100dvh - 32px)` 並允許內捲；不能令長表單超出可視區。

### Speaking 作答與管理

- `ModeSplit` 仍支援 lg（1024px）起雙欄；但目前 `SpeakingPage` 明確傳入 `singlePanel`，桌機與手機均使用「模擬作答／練習」分段切換。錄音、提交或同步時停用切換。
- 正式測驗位於 `/speaking/mock?session=…`，由場次進度控制題目，與自主練習的模式切換分開。不能因共用素材元件就開放測驗重錄、重播或跳題。
- 口說管理頁使用 `/speaking/teaching?section=…`，同一任務在兩端採用相同名稱。選取班級直接開啟學生名單，另可前往該班發布紀錄或成績。

### 介面清單與覆蓋範圍

下表以目前路由及實際掛載元件為依據。頁內面板、彈窗、URL 查詢狀態與題型分支皆明列，不能把每個狀態當成獨立網址。新增設計或驗收時須覆蓋對應角色與流程，無權限者不得因有網址就看見資料。

#### 共用入口與 Writing 學生介面

| 介面／入口 | 類型與使用者 | 必須呈現的內容及狀態 | 主要來源 |
| --- | --- | --- | --- |
| `/` 平台首頁 | 公開頁 | AIEnglishWise、語言、題型示範、報告範例、兩區入口 | `client/public/home/index.html` |
| `/writing` | 轉址入口 | 轉到 `/speaking/writing/login`；不是另一個寫作首頁 | `main.tsx` |
| `/speaking/writing/login` | 公開登入頁，Speaking 殼 | Speaking／Writing 切換，Writing 學生用學號，老師與管理員用電子郵件 | Speaking `LoginPage writing` |
| `/student/login`、`/writing/login`、`/login` | Writing 舊入口 | 導向共用的 Writing 登入頁 | `WritingLoginRedirect` |
| `/student/forgot-password` | 學生密碼協助 | 依現有表單提交申請、結果與失敗訊息 | `StudentPassword` |
| `/student/change-password` | 登入學生 | 修改密碼與成功／錯誤狀態 | `StudentPassword change` |
| `/student/preferences` | 學生偏好 | 回饋語言、儲存狀態；與介面語言分開 | `StudentPreferences` |
| `/student/exams` | 學生任務入口 | 授權班級的練習／考卷、狀態與結果入口 | `StudentExams` |
| `/student/exam/:examId/intro` | 正式測驗前 | 身分與考卷確認、規則、開始條件及失敗狀態 | `StudentExamIntro` |
| `/student/exam/:examId` | 正式作答 | 題目素材、題型輸入、時間、進度、交卷、全螢幕／異常提示 | `ExamRoom` |
| `/student/practice/:examId/intro` | 練習前 | 任務說明、練習規則及開始入口 | `StudentPracticeIntro` |
| `/student/practice/:examId` | 練習工作區 | 題目、草稿、提示、AI 建議／評分與額度、儲存離開、完成練習 | `WritingPracticeRoom` |
| `/student/result/:examId` | 學生結果 | 原答案、評分與回饋、版本、修改差異、教材與可用的覆核回報 | `ExamResult` |

#### Writing 教師與管理員介面

以下路由由 `TeacherDashboard` 內部掛載；導覽項目按角色顯示。表中「教師」均限授權資料。

| 介面／入口 | 使用者與層級 | 必須保留的操作或資訊 |
| --- | --- | --- |
| `/teacher/login` | Writing 舊入口 | 導向共用的 Writing 登入頁。 |
| `/teacher/forgot-password`、`/teacher/reset-password` | 公開密碼流程 | 申請、驗證或連結資訊、成功與失敗狀態，依既有表單處理。 |
| `/teacher/`、`/teacher/overview`、`/teacher/dashboard` | 教職員總覽，同一介面 | 作答人數、交卷／待處理資訊、日誌及相關成果入口。 |
| `/teacher/classes`；`/teacher/students` 為同元件入口 | 教師／管理員 | 班級清單、選定班級的學生管理、新增／編輯、匯入預覽及停用確認；教師管理／指派依權限。 |
| `/teacher/security` | 教職員 | 帳號安全與修改密碼。 |
| `/teacher/password-requests` | 教師／管理員 | 學生密碼重設申請與處理狀態。 |
| `/teacher/teachers` | 管理員 | 帳號管理與教師開通；`PlatformTeacherProvisioning` 是頁內流程，不是獨立頁。 |
| `/teacher/exams` | 教師／管理員 | 考卷列表、學校／教師／班級篩選、建立／編輯、發布與封存、複製至指定目標。 |
| `/teacher/questions` | 教師／管理員 | 題庫分頁可直接選卷，也可從考卷列帶入指定卷，提供編題、匯入、預覽、素材與教材。 |
| `/teacher/publications`、`/teacher/adaptive` | 教師／管理員 | 分別檢視發布紀錄、管理適性練習與歷程。 |
| `/teacher/credits` | 管理員 | 班級與教職員的寫作額度分頁，加值前核對對象及餘額。 |
| `/teacher/results` | 教師／管理員 | 學生成績篩選、結果列表及匯出。 |
| `/teacher/result/:studentId` | 授權教職員 | 個別學生作答、歷程、回饋、版本比較及人工覆核。 |
| `/teacher/cheat` | 管理員導覽 | 考場異常事件、狀態及詳情；目前教師走此路由會回總覽。 |
| `/teacher/ai-queue` | 依現有條件顯示 | AI 批改進度與處理狀態；不可推定所有角色都有操作權。 |
| `/teacher/system` | 管理員 | 公告清單與新增、編輯、刪除。學生名錄集中在學生名單。 |

#### Speaking 介面

下列網址均含部署前綴 `/speaking`。除登入及密碼協助外，由 `AuthRoute` 與 `AppLayout` 包住；教學功能另外檢查教師／管理員角色。

| 介面／入口 | 類型與使用者 | 必須呈現的內容及狀態 |
| --- | --- | --- |
| `/speaking/login` | 公開登入頁 | Speaking／Writing 分區切換、email、密碼、登入中及失敗。 |
| `/speaking/forgot-password` | 公開密碼協助 | 現有驗證／申請表單、提交與處理訊息。 |
| `/speaking/` | 登入首頁 | 練習與學習資訊、相應功能入口；教職員登入後預設可前往教學管理。 |
| `/speaking/practice` | 練習清單 | 考試類別、十種題型、可用任務及無資料／失敗狀態。 |
| `/speaking/practice/:taskId` | 作答工作區 | 題型素材、模擬作答／練習切換、準備及作答時間、錄音、回放、同步、提示、AI、逐字稿及交卷後教材。 |
| 同頁動態討論面板 | `IELTS_PART_3` 分支 | 教師開場、考官播放、學生回合、STT／追問等待、回合紀錄與 180 秒學生預算；非新增路由。 |
| `/speaking/mock` | 測驗清單與歷史 | 可開始考卷、班級、次數及進入／續答／結果。 |
| `/speaking/mock?session=…` | 同頁場次狀態 | 整卷進度、目前階段／題目、錄音提交、續答、整卷交卷與結果列表。 |
| `/speaking/progress` | 學習紀錄 | 學習摘要、歷史列表、分頁、歷程匯出；無紀錄時提供練習入口。 |
| `/speaking/progress/:attemptId` | 作答明細 | 錄音、逐字稿、原評分與 AI 來源、額外回饋、教師覆核及討論紀錄（視題型）。 |
| `/speaking/materials` | 教材資源 | 搜尋、題型與考試類別、分級提示摺疊及任務入口。 |
| `/speaking/settings` | 個人設定 | 姓名、回饋語言與儲存結果。 |
| `/speaking/account-security` | 個人帳號 | 修改自己的密碼。學生密碼重設與申請由「班級與學生」處理。 |
| `/speaking/teaching` | 教師／管理員 | 用 `section` 切換工作台、班級與學生、考卷與題庫、成績與覆核，管理員另有平台管理、監控與處理。 |
| 同頁班級詳情 | 教學管理子面板 | 班級學生、考卷發布、成果篩選與作答明細，使用 `classTab` 等查詢狀態。 |
| 同頁任務／題庫編輯 | 教學管理子面板 | 十題型內容、時間、三語提示、素材、教師參考依據、教材、整理／複製流程。 |

#### 題型介面變體

Writing 有七種寫作呈現及選擇題相容分支。Speaking 另有十種題型。

| Writing 代碼 | 介面內容 |
| --- | --- |
| `essay` | 照片句子寫作題，圖片／目標字詞與句子輸入；不要依代碼誤稱英文作文。 |
| `general_paragraph_writing` | 段落寫作，題目與段落輸入。 |
| `essay_writing` | 英文作文，題目與長文編輯。 |
| `chinese_writing` | 中文寫作，保留中文輸入與題目素材。 |
| `paragraph_writing` | 圖表描述題，圖表素材與描述輸入。 |
| `email_writing` | Email 撰寫，收件人、主旨、正文。 |
| `academic_discussion` | 學術討論，題目／討論素材與回應區。 |
| `multiple_choice`／`multiple_selection` | 現有單選／複選相容分支；不納入口說十題型。 |

| Speaking 代碼 | 必須區分的素材與互動 |
| --- | --- |
| `READ_ALOUD` | 原文、分段斜線、題目音訊（若有）、準備及朗讀錄音。 |
| `DESCRIBE_PICTURE` | 真實圖片、替代文字、題目、缺素材提示；教師事實依據與學生視圖分開。 |
| `RESPOND_QUESTIONS` | 可變子題、目前題號、當題問題與錄音，不刪除此型。 |
| `RESPOND_USING_INFORMATION` | 圖表／資料表、讀資料與緩衝階段、子題；不得省略依據素材。 |
| `EXPRESS_OPINION` | 意見題目、準備、作答與回饋。 |
| `LISTEN_AND_REPEAT` | 每句真實音檔、句號選擇及可用／待補狀態，正式測驗依序鎖定；不顯示受保護標準句。 |
| `TAKE_INTERVIEW` | 情境與可變子題／音訊，不固定為四題。 |
| `IELTS_PART_1` | 熟悉主題的簡短回答子題。 |
| `IELTS_PART_2` | 題卡標題、檢核點、準備與可編輯筆記。 |
| `IELTS_PART_3` | 主題、動態討論、追問、學生回合及回合紀錄；教師策略不預先公開。 |

#### 彈窗、面板與共同狀態

- Writing：班級／學生建立與編輯、教師指派、Excel／文字匯入及預覽、考卷建立／編輯／複製、題目文字／Excel／Word 匯入、學生題目預覽、教材編輯、交卷／離開確認、覆核與聯絡教師確認、版本比較及修改分析。
- Speaking：確認對話框、語言／使用者選單、手機主選單、提示與 AI 分頁、逐字稿摺疊、教材、班級發布、錄音覆核及額外 AI／人工覆核面板。清單中的面板依元件實際掛載，不推定都使用 modal。
- 每個資料介面覆蓋載入中、無資料、讀取失敗及重試；表單另有驗證、提交中、成功與失敗；敏感操作保留確認步驟及忙碌停用。
- 作答頁另外區分準備、錄音中、已錄音、上傳／同步、AI 等待／失敗、額度用盡、已交卷、逾時及無效答案。麥克風拒絕、網路中斷、草稿恢復、全螢幕拒絕只出現在適用流程，不製造共同成功畫面。
- 未登入／無權限、場次過期、已停用資料與受保護答案不可用空白卡片假裝正常；依現有導向或錯誤元件呈現。

## Elevation & Depth

工作卡、表格與面板使用 1px 完整細框。可在白色表面下使用淡陰影；選單、對話框和抽屜用較深陰影或遮罩分隔。選中頁籤可使用 2–3px 底線，也可使用深藍文字搭配淡藍底色。

## Shapes

常規按鈕與輸入框圓角 8px，工作卡與 Panel 圓角 12px。錄音鈕沿用 64px 圓形，頭像及狀態標記可使用圓形或膠囊外形。圖片保留原比例。

## Components

### 按鈕與輸入

主要操作至少 44px 高；深藍底、白字。一般輸入框採 16px 文字、1px 控制框與可見焦點。沿用 Astryx Button、Field、Card 與既有 Lucide 圖示，僅圖示控制要有可讀名稱；錯誤與欄位透過說明 ID 關聯。

### 導覽與登入

白色頂欄搭配墨色或深藍文字。口說選中導覽以淺藍底和深藍字呈現；登入頁則在目前平台下方顯示深藍底線。兩個平台保留各自帳號和密碼救援入口。

### 卡片、Panel 與表格

白底細框容納試卷名稱、狀態、說明與主要按鈕。保留角色專屬的任務和空狀態。Speaking Panel 的 tab 以深藍標示分區，band 用白底與 1px 分隔；標題、側邊操作在窄螢幕可分行。表頭可採淡灰底與 600 字重。

### 計時、音訊、錄音與回饋

- TimerChip 是時鐘、名稱與品牌色時間碼，TimerDisplay 為大型等寬時間，`role="timer"` 不逐秒朗讀。
- 音訊控制呈現播放、時間與進度；正式測驗的可重播性依流程限制，不由播放器外觀決定。
- RecordButton 有正圓及長形兩種。長形錄音中轉紅框、紅點與文字；圓形保留深藍底並加紅色 ring，不能誤寫成兩者都變成全紅。
- 波形表達錄音／回放狀態；不能以裝飾波形冒充已取得麥克風資料。
- 提示、AI 建議及 AI 評分有各自解鎖／額度／忙碌狀態；逐字稿和討論紀錄可摺疊，保留原始來源與追加回饋。

### Writing 編輯、結果與版本

題目閱讀區、素材與輸入區保持分離；提示及 AI 面板不覆蓋正在編輯的文字。版本檢視包含版本選擇、並列原文、字詞增刪及段落移動資訊；窄螢幕依序呈現。修改語意分析獨立區塊呈現引句、依據與限制，不把分析結果混成原始分數。

### 焦點、動態與狀態

兩區都有可見焦點框；共用層常為 3px、外距 3px，個別按鈕／輸入及 Tailwind focus 工具另有 2px 覆寫。白色頂欄提供深藍焦點色。確認對話框與抽屜保留鍵盤關閉及焦點還原。

一般狀態轉場保留快速 150ms／基本 250ms 的既有語彙，首頁預覽輪播另為 640ms。兩區都有 `prefers-reduced-motion` 關閉動畫／轉場的處理；文件只記錄此實作，未重新驗證所有頁面的實際覆蓋。Loading／Empty／Error、Toast、欄位錯誤與停用狀態須隨對應元件一起保留。

## Do's and Don'ts

### Do

- **Do** 先判斷公開首頁、Writing 或 Speaking，再使用該範圍的 token、元件與導覽。
- **Do** 在白底、深藍與細框下保留寫作編輯／表格，以及口說錄音／計時的操作特徵。
- **Do** 以實際掛載點判斷頁面或面板，並覆蓋清單中的角色、題型及重要狀態。
- **Do** 依目前程式處理 CSS 覆寫、Astryx 與原有元件的差異，讓文件可回查來源。
- **Do** 在結果、錄音與版本介面保留來源、狀態、文字說明及鍵盤焦點。

### Don't

- **Don't** 把 Speaking 十題型當作整個平台僅有十種輸入介面，或刪除 `RESPOND_QUESTIONS`。
- **Don't** 將舊稿的亮青綠、固定雙欄、28–32px 題目或舊品牌直接覆蓋目前實作。
- **Don't** 把共用登入選擇入口誤寫為共用帳號。
- **Don't** 將歷史截圖、舊免登入預覽或檔案中未掛載的分支當成目前公開可用介面。
- **Don't** 因文件建立而新增路由、虛構成功狀態、改寫題型規則，或宣稱所有介面均已完成驗收。
