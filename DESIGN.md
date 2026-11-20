---
name: OutWise AI
description: 雙區學習工具，忠實記錄 Writing 與 Speaking 現有介面及設計差異。
colors:
  writing-primary: "#0077b6"
  writing-primary-hover: "#005f8a"
  writing-text-accent: "#006aa3"
  writing-primary-light: "#e8f4fa"
  writing-canvas: "#f5f7f9"
  writing-ink: "#25323b"
  writing-muted: "#596973"
  writing-line: "#cbd5dc"
  control-line: "#7b8b95"
  writing-success: "#187060"
  writing-danger: "#b9402d"
  speaking-primary: "#087483"
  speaking-primary-hover: "#065f6c"
  speaking-astryx-accent: "#087684"
  speaking-primary-light: "#e3f7f9"
  speaking-primary-lighter: "#f2fbfc"
  speaking-wave: "#0fb5c9"
  speaking-header: "#23272f"
  speaking-ink: "#2d3436"
  speaking-muted: "#636e72"
  speaking-line: "#ced4da"
  speaking-success: "#2a9d8f"
  speaking-record: "#c93a3f"
  warning: "#e9c46a"
  danger-light: "#fdf0ed"
  surface: "#ffffff"
  surface-alt: "#f8f9fa"
  home-ink: "#19333f"
  home-muted: "#526772"
  home-line: "#c6d3d9"
  home-surface: "#fafdfe"
typography:
  writing-body:
    fontFamily: "'Noto Sans TC', 'Microsoft JhengHei', 'Inter', -apple-system, sans-serif"
    fontSize: "1rem"
    lineHeight: 1.6
  speaking-body:
    fontFamily: "'Noto Sans TC', 'Microsoft JhengHei', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
    fontSize: "1rem"
  astryx-body:
    fontFamily: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif"
  speaking-title:
    fontSize: "1.5rem"
    fontWeight: 600
  speaking-question:
    fontSize: "1.25rem"
    lineHeight: 1.625
  label:
    fontSize: "0.875rem"
  caption:
    fontSize: "0.75rem"
rounded:
  sm: "4px"
  writing-element: "6px"
  writing-container: "10px"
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
    rounded: "{rounded.speaking-md}"
  speaking-panel-tab:
    backgroundColor: "{colors.speaking-primary}"
    textColor: "{colors.surface}"
    height: "48px"
    padding: "0px 16px"
---

# OutWise AI 現有介面設計

## Overview

**Creative North Star: "雙區學習工具"**

Writing 與 Speaking 同屬 OutWise AI，維持各自的操作特色。使用者已確認的描述是「清楚、低干擾、重視資料閱讀與操作」：Writing 以文字編輯、題目閱讀、結果表格及版本比較為核心；Speaking 以題目素材、聲音、錄音狀態及時間為核心。共同品牌不代表兩區共用帳號、導覽骨架或全部元件外觀。

本文件記錄 2026-11-21 工作目錄中的實作，包含尚未提交的現有變更；不是新設計提案，也不是所有頁面已通過實機驗收的聲明。介面清單中的「須保留」指現有工作流程的覆蓋範圍，不表示新增功能已獲授權。產品規則以 `PRODUCT.md` 為準，詳細計時與評分規則引用既有規格，不在此另訂。

**Key Characteristics:**

- Writing 學習藍、白頂欄、灰白工作底、文字編輯與管理表格。
- Speaking 口說青綠、深墨色頂欄、白色主體、題型素材與錄音控制。
- 表單和操作為主，靠邊框與底色分組，浮層才加深度；個別實作例外另列。
- 公開首頁有獨立的大字與產品預覽版型，不套用到作答頁。

### 記錄依據與適用範圍

| 範圍 | 現況來源 | 使用方式 |
| --- | --- | --- |
| 公開首頁 | `client/src/main.tsx`、`publicHome.tsx`、`pages/PlatformEntry.tsx`、`styles/outwise-home.css`、`styles/qa-corrections.css` | `/` 走獨立載入入口，不能假定套用 Writing 的完整樣式。 |
| Writing | `client/src/App.tsx`、`index.css`、`styles/astryx.css`、`components/DesignProvider.tsx` 及各頁元件 | 同時保留原 CSS 與 Astryx 包裝；外觀須看具體元件與載入順序。 |
| Speaking | `speaking/apps/web/src/App.tsx`、`styles/index.css`、`speaking/packages/ui/src/styles.css` 及共用元件 | Tailwind 工具類別對應口說語意 token，Astryx 控制項另有 accent。 |
| 歷史視覺佐證 | `_codex_artifacts/ui-review/screens/46-writing-practice-working-desktop.png`、`157-speaking-practice-list-desktop.png`、`211-discussion-live-20261120-mobile.png` | 已閱讀桌機與手機樣本，僅佐證既有結構；與目前程式有差異時，以目前程式為準。 |

本次未啟動需連接既有後端的本機服務，也未登入或新增作答。舊截圖裡的介面預覽工具列、免登入角色切換及舊「考試區」標籤不代表目前入口仍存在。`speaking/DESIGN.md` 保留原檔供歷史參考；其中舊品牌、共用帳號、固定雙欄及主色的敘述，不得凌駕本文件與目前實作。這次不修改該檔。

`.impeccable/design.json` 是本文件的工具附檔，保存斷點、陰影、轉場與十個獨立元件預覽。其八階 OKLCH 調色帶由現有色值衍生，僅供面板預覽，不是程式已使用的新色階；元件片段是靜態外觀展示，不包含登入、錄音或提交行為。文件結構依 [DESIGN.md 格式規格](https://raw.githubusercontent.com/google-labs-code/design.md/main/docs/spec.md)，保留 Impeccable 要求的八個標準章節。

**The 雙區保留 Rule.** 新增或維護介面時先判斷所屬區域，沿用該區實作，不用其中一區的樣式覆蓋另一區。

## Colors

色彩名稱採使用者確認的「Writing 學習藍、Speaking 口說青綠、深墨色頂欄、中性灰白底」。上方 frontmatter 記錄實際值；以下說明用途及來源，並非將所有顏色注入同一個全站主題。

### Primary

| 範圍 | 文件 token | 程式來源與用途 |
| --- | --- | --- |
| Writing 學習藍 | `writing-primary`、`writing-primary-hover`、`writing-primary-light` | `index.css` 的 `--color-primary` 系列；主要按鈕、題目框、選取狀態及回饋區。 |
| Writing 文字強調 | `writing-text-accent` | `astryx.css` 的 `--theme-color-text-accent`，也是該層焦點色；不要誤認為所有藍色文字都使用主按鈕色。 |
| Speaking 口說青綠 | `speaking-primary`、`speaking-primary-hover` | `packages/ui/src/styles.css` 的 `--color-primary` 對應 `--sw-teal-700`，供 `bg-brand`、`text-brand`、題型標籤及自訂錄音控制使用。 |
| Speaking Astryx 青綠 | `speaking-astryx-accent` | `--astryx-color-accent`／`--color-accent`，共用 Button、Field 等 Astryx 包裝使用。與 `bg-brand` 是不同 token，現況不合併。 |

### Secondary

Speaking 的淡青綠面板頭、極淡青綠輔助底與波形亮青綠分別對應 `speaking-primary-light`、`speaking-primary-lighter`、`speaking-wave`。亮青綠仍是素材及波形色，不把舊文件的亮色主色直接當成目前所有按鈕底色。

### Neutral

Writing 的 `writing-canvas`、`writing-ink`、`writing-muted`、`writing-line` 來自 Astryx 覆寫層。Speaking 的 `speaking-header` 為深墨頂欄，`speaking-ink`、`speaking-muted`、`speaking-line` 為原有口說語意層；Astryx 元件的文字及邊框仍可能使用其覆寫值。兩區共用白色表面和淡灰背景，但不得假設所有同名 CSS 變數在兩區解析相同。

公開首頁使用 `home-ink`、`home-muted`、`home-line` 與 `home-surface`，同時以藍和青綠呼應兩區。首頁的 token 以 `--ow-*` 隔離。

### 狀態色

Writing 成功／危險與 Speaking 成功／錄音紅分別保留各自值；警告及淡危險背景使用現有語意色。狀態同時有文字、圖示或標籤，不能把顏色當成唯一訊息。

**The 色彩來源 Rule.** Writing 從 `index.css` 與 `astryx.css` 追查，Speaking 從 `packages/ui/src/styles.css` 追查；不可只靠色票相近就統一變數。

## Typography

兩區主要使用 Noto Sans TC、Microsoft JhengHei 與 Inter 的無襯線堆疊；Astryx 元件另用較短的中文優先堆疊，詳見 frontmatter。Writing 有英文優先的 `--font-family-en`，不表示所有區塊都已套用。檔案宣告字型堆疊不代表裝置一定已下載該字型。

| 層級 | 目前使用方式 |
| --- | --- |
| 公開首頁主標 | `clamp(40px,4.6vw,64px)`，600 字重、1.25 行高；右側英文大字另為 `clamp(40px,5vw,70px)`。限首頁。 |
| 頁面標題 | Speaking 常用 24px、600；Writing 保留頁面本身的標題元素及尺度，不能只因使用 `h3` 就判斷視覺層級。 |
| 題目內容 | Speaking `TaskContent` 多為 20px、寬鬆行高；題卡與動態討論有 600 字重。舊稿所稱一律 28–32px 並非目前實作。 |
| 本文及輸入 | 16px；Writing 本文行高 1.6，AI 長回饋及版本原文另用 1.65／1.7。 |
| 控制標籤及輔助資訊 | 常用 14px；註記、次要時間及小型控制另有 12px。兩區皆有 12／14／16／18／20／24／32px 基礎尺度。 |
| 計時／時間碼 | Speaking 使用 `.tabular` 等寬數字；大型計時器 24px，避免秒數更新造成位移。 |

英文題目、草稿、逐字稿與 AI 評語需能換行；Writing 版本差異用增刪線和文字，不只靠色彩。保留三語文字長度差異，不以截斷取代關鍵作答資訊。Writing 學生工作區目前是繁中／English 切換，首頁及 Speaking 提供三語；不要由產品的三語支援推定每個頁面都有三語切換。

## Layout

### 三套既有骨架

| 項目 | 公開首頁 | Writing | Speaking |
| --- | --- | --- | --- |
| 頂欄 | OutWise AI 字標、語言選單、錨點及登入入口 | 白底、Writing 字標、語言、角色與登出；教職員漢堡按鈕 | 深墨底、Speaking 字標、主導覽、語言與使用者選單 |
| 內容寬度 | 最大 1280px，水平留白 `clamp(24px,5vw,72px)` | 一般容器最大 1440px，水平留白 16–24px；後台 fluid 不設此上限 | 主框最大 1400px，左右 16px、lg 起 24px |
| 主要排列 | 大字雙欄、產品截圖輪播、口說／寫作介紹與登入選擇 | 列表、表格、工作區、結果明細；教職員選單為開關抽屜 | 清單、Panel、練習模式切換、素材與錄音區；教學管理為頁內分區 |
| 響應方式 | 700px 以下主要雙欄改單欄；預覽標題另有 900／600px 規則 | 表格局部水平捲動，表單自動排欄，工具列換行；依元件用 640／700／768／960px 等斷點 | xl（1280px）以下主導覽改漢堡；通用網格與模式元件另用 md／lg |

### Writing 作答與管理

- 題目、素材、寫作區、提示／AI 回饋及底部題目導覽具有明確分區；Email 保留收件人、主旨與正文，不改成一般作文輸入框。
- 有輔助面板的寫作工作台在 960px 起可採 2:1 欄，窄螢幕堆疊。版本比較使用兩欄，在 640px 以下變單欄。
- 教職員選單目前是遮罩加固定抽屜，含 Escape、焦點管理與關閉後還原焦點；不是桌機永久佔位側欄。
- 管理頁保留標題、篩選／搜尋、建立／匯入等動作、表格或列表及結果訊息。多選篩選三欄在 700px 以下單欄。
- Modal 留 16px 外距、最大高度 `calc(100dvh - 32px)` 並允許內捲；不能令長表單超出可視區。

### Speaking 作答與管理

- `ModeSplit` 仍支援 lg（1024px）起雙欄；但目前 `SpeakingPage` 明確傳入 `singlePanel`，桌機與手機均使用「模擬作答／練習」分段切換。錄音、提交或同步時停用切換。
- 正式測驗位於 `/speaking/mock?session=…`，由場次進度控制題目，與自主練習的模式切換分開。不能因共用素材元件就開放測驗重錄、重播或跳題。
- 教學管理為 `/speaking/teaching` 的班級、題庫／任務、學生帳號、管理員角色分區；班級內再分學生、發布及成果，不另造不存在的路由。

### 介面清單與覆蓋範圍

下表以目前路由及實際掛載元件為依據。頁內面板、彈窗、URL 查詢狀態與題型分支皆明列，不能把每個狀態當成獨立網址。新增設計或驗收時須覆蓋對應角色與流程，無權限者不得因有網址就看見資料。

#### 共用入口與 Writing 學生介面

| 介面／入口 | 類型與使用者 | 必須呈現的內容及狀態 | 主要來源 |
| --- | --- | --- | --- |
| `/` 平台首頁 | 公開頁 | OutWise AI、語言、Speaking／Writing 介紹、真實產品預覽、兩區入口、獨立帳號說明 | `PlatformEntry`、`HomeProductPreview` |
| `/writing` | 轉址入口 | 轉到 `/speaking/writing/login`；不是另一個寫作首頁 | `main.tsx` |
| `/speaking/writing/login` | 公開登入選擇頁，Speaking 殼 | Speaking／Writing 切換、學生與老師／管理員兩種 Writing 登入連結；不在此合併帳號 | Speaking `LoginPage writing` |
| `/student/login` | Writing 學生登入 | 身分輸入、密碼、登入中、錯誤及密碼協助 | `StudentLogin` |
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
| `/teacher/login` | 公開登入頁 | 教師／管理員登入及錯誤狀態。 |
| `/teacher/forgot-password`、`/teacher/reset-password` | 公開密碼流程 | 申請、驗證或連結資訊、成功與失敗狀態，依既有表單處理。 |
| `/teacher/`、`/teacher/overview`、`/teacher/dashboard` | 教職員總覽，同一介面 | 作答人數、交卷／待處理資訊、日誌及相關成果入口。 |
| `/teacher/classes`；`/teacher/students` 為同元件入口 | 教師／管理員 | 班級清單、選定班級的學生管理、新增／編輯、匯入預覽及停用確認；教師管理／指派依權限。 |
| `/teacher/security` | 教職員 | 帳號安全與修改密碼。 |
| `/teacher/password-requests` | 教師／管理員 | 學生密碼重設申請與處理狀態。 |
| `/teacher/teachers` | 管理員 | 帳號管理與教師開通；`PlatformTeacherProvisioning` 是頁內流程，不是獨立頁。 |
| `/teacher/exams` | 教師／管理員 | 考卷列表、學校／教師／班級篩選、建立／編輯、發布與封存、複製至指定目標。 |
| `/teacher/questions` | 教師／管理員，考卷內入口 | 選定考卷的題目清單、題目編輯器、匯入、學生預覽、素材與教材。不是主選單另一個獨立題庫。 |
| `/teacher/results` | 教師／管理員 | 學生成績篩選、結果列表及匯出。 |
| `/teacher/result/:studentId` | 授權教職員 | 個別學生作答、歷程、回饋、版本比較及人工覆核。 |
| `/teacher/cheat` | 管理員導覽 | 考場異常事件、狀態及詳情；目前教師走此路由會回總覽。 |
| `/teacher/ai-queue` | 依現有條件顯示 | AI 批改進度與處理狀態；不可推定所有角色都有操作權。 |
| `/teacher/system` | 管理員 | 公告編輯／啟用、公告清單、學生帳號資訊等現有系統管理區。 |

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
| `/speaking/account-security` | 帳號安全 | 修改密碼；教職員另依權限顯示重設申請處理及帳號建立。 |
| `/speaking/teaching` | 教師／管理員 | 班級、任務、學生帳號分區；管理員另有角色分區，使用 `section` 查詢值切換。 |
| 同頁班級詳情 | 教學管理子面板 | 班級學生、考卷發布、成果篩選與作答明細，使用 `classTab` 等查詢狀態。 |
| 同頁任務／題庫編輯 | 教學管理子面板 | 十題型內容、時間、三語提示、素材、教師參考依據、教材、整理／複製流程。 |

#### 題型介面變體

Writing 的六種寫作呈現與選擇題相容分支是本區實作；Speaking 的十題型不是跨區總題型數。

| Writing 代碼 | 介面內容 |
| --- | --- |
| `essay` | 照片句子寫作題，圖片／目標字詞與句子輸入；不要依代碼誤稱英文作文。 |
| `general_paragraph_writing` | 段落寫作，題目與段落輸入。 |
| `essay_writing` | 英文作文，題目與長文編輯。 |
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

設計描述採「表單和操作為主，靠邊框與底色分組，浮層才加深度」。Writing 的 Astryx 覆寫明確移除一般卡片及卡片 hover 陰影。Speaking 的 Panel 以白底、細框與標題帶建立層次；不因歷史稿有浮層陰影，就替所有 Panel 新增陰影。

| 現有陰影 | 宣告值／來源 | 用途或限制 |
| --- | --- | --- |
| 小 | `0 1px 3px rgba(0, 0, 0, 0.06)`，Writing `--shadow-sm` | 仍出現在部分按鈕 hover；屬現況例外，不是卡片規則。 |
| 中 | `0 4px 12px rgba(0, 0, 0, 0.08)`，Writing `--shadow-md` | 保留既有浮層語彙；Speaking 同級 token 使用八位 hex 表示 alpha。 |
| 大 | `0 8px 24px rgba(0, 0, 0, 0.1)`，Writing `--shadow-lg` | 供現有高層浮層；定義存在不等同所有畫面都使用。 |
| 搜尋多選選單 | `0 4px 16px #0002`，Writing `astryx.css` | 選單覆蓋內容時提供層次。 |

Writing 抽屜、Modal 與 Toast 靠遮罩、邊框、z-index 及有限陰影區隔。Speaking 深色頂欄是導覽分區，不是全站深色模式。兩區目前使用 light 主題，不能把深色頂欄擴大解讀成已提供深色主題切換。

## Shapes

Writing 的一般控制項使用 6px 圓角，卡片使用 10px；來源是 `astryx.css` 的 `--radius-element`、`--radius-container`，覆蓋舊 `.btn` 的膠囊與卡片陰影設定。仍保留小圓角、圓形狀態與個別元件的局部值。

Speaking 同時存在舊 4／8／12px token、Tailwind 的 `rounded-md`／`rounded-lg`，及 Astryx 的 6／10px 語意半徑。不要將同名 `rounded-md` 工具類別與 CSS `--radius-md` 當成同一解析結果。Panel 採現有 `rounded-lg`；錄音大按鈕為 64px 正圓，句號選擇與狀態 badge 也可為圓形／膠囊。這些是功能差異，不統一改為單一半徑。

表格、輸入、題目框及面板以細框分隔；輸入框的 control 邊框比一般容器更明確。圖片維持可辨識的比例，缺圖採有說明的待補素材區，不以裝飾插圖代替題目證據。

## Components

### 按鈕與輸入

Writing 保留 CSS 按鈕與 Astryx Action 兩條現有實作。一般主要按鈕學習藍底白字，次要按鈕透明底藍框，危險按鈕用本區危險色；disabled 降低透明度並禁用。一般按鈕最小 40px，手機 44px；sm／xs 有較小尺寸，Astryx Action 最小 44px，不宣稱所有小型控制都已達同一觸控標準。輸入框最小 44px、16px 字，標籤與錯誤文字分開。

Speaking `Button` 包裝 Astryx 的 primary／secondary／ghost／destructive，對外提供 primary／outline／ghost／danger／record；其中 `record` variant 映射 secondary，不等同自訂 `RecordButton`。Field 文字類型包裝 Astryx TextInput，其餘使用原生 input；錯誤以 `aria-invalid`、說明關聯與 alert 呈現。共用控制項保留至少 44px 的覆寫，不能只根據 `sm` 類別推定最終高度。

### 導覽與登入

Writing 教職員以漢堡抽屜導覽；學生使用頂欄、任務入口與題目導覽。Speaking 使用深墨主導覽，active 項目有青綠底線與白字，非 active 項目降低白字透明度，窄螢幕改為展開選單。Writing 教職員語言選單、學生雙語按鈕與 Speaking 語言選單保留各自形式。

跨區登入選擇頁由 Speaking 的 PublicAuthLayout 提供，所以 Writing 選擇入口也會有深頂欄及青綠控制；真正進入 Writing 學生／教職員頁後才使用 Writing 白頂欄與藍色系。這是現況例外，不把它改記為全區已統一。

### 卡片、Panel 與表格

Writing 卡片以白底、邊框、24px 常規內距分組，窄螢幕可減為 16px；表格容器局部捲動，表頭淡灰底、600 字重。結果頁部分巢狀卡片刻意移除框線與底色，避免每層都重複裝框。

Speaking Panel 有 `tab` 與 `band`：前者為反白青綠標籤，後者為淡青綠標題帶；標題列至少 48px，可放 aside，內容常規 20px 內距。保留各自用途，不讓整站所有標題都變成青綠膠囊。

### 計時、音訊、錄音與回饋

- TimerChip 是時鐘、名稱與青綠時間碼，TimerDisplay 為大型等寬時間，`role="timer"` 不逐秒朗讀。
- 音訊控制呈現播放、時間與進度；正式測驗的可重播性依流程限制，不由播放器外觀決定。
- RecordButton 有正圓及長形兩種。長形錄音中轉紅框、紅點與文字；圓形保留青綠底並加紅色 ring，不能誤寫成兩者都變成全紅。
- 波形表達錄音／回放狀態；不能以裝飾波形冒充已取得麥克風資料。
- 提示、AI 建議及 AI 評分有各自解鎖／額度／忙碌狀態；逐字稿和討論紀錄可摺疊，保留原始來源與追加回饋。

### Writing 編輯、結果與版本

題目閱讀區、素材與輸入區保持分離；提示及 AI 面板不覆蓋正在編輯的文字。版本檢視包含版本選擇、並列原文、字詞增刪及段落移動資訊；窄螢幕依序呈現。修改語意分析獨立區塊呈現引句、依據與限制，不把分析結果混成原始分數。

### 焦點、動態與狀態

兩區都有可見焦點框；共用層常為 3px、外距 3px，個別按鈕／輸入及 Tailwind focus 工具另有 2px 覆寫。Speaking 深色頂欄提供反白焦點色。確認對話框與抽屜保留鍵盤關閉及焦點還原。

一般狀態轉場保留快速 150ms／基本 250ms 的既有語彙，首頁預覽輪播另為 640ms。兩區都有 `prefers-reduced-motion` 關閉動畫／轉場的處理；文件只記錄此實作，未重新驗證所有頁面的實際覆蓋。Loading／Empty／Error、Toast、欄位錯誤與停用狀態須隨對應元件一起保留。

## Do's and Don'ts

### Do

- **Do** 先判斷公開首頁、Writing 或 Speaking，再使用該範圍的 token、元件與導覽。
- **Do** 保留 Writing 白頂欄、學習藍與編輯／表格工作區，以及 Speaking 深頂欄、口說青綠與錄音／計時特徵。
- **Do** 以實際掛載點判斷頁面或面板，並覆蓋清單中的角色、題型及重要狀態。
- **Do** 依目前程式處理 CSS 覆寫、Astryx 與原有元件的差異，讓文件可回查來源。
- **Do** 在結果、錄音與版本介面保留來源、狀態、文字說明及鍵盤焦點。

### Don't

- **Don't** 把 Speaking 十題型當作整個平台僅有十種輸入介面，或刪除 `RESPOND_QUESTIONS`。
- **Don't** 將舊稿的亮青綠、固定雙欄、28–32px 題目或舊品牌直接覆蓋目前實作。
- **Don't** 把共用登入選擇入口誤寫為共用帳號，也不要為追求一致而統一兩區外觀。
- **Don't** 將歷史截圖、舊免登入預覽或檔案中未掛載的分支當成目前公開可用介面。
- **Don't** 因文件建立而新增路由、虛構成功狀態、改寫題型規則，或宣稱所有介面均已完成驗收。
