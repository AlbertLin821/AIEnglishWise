# OutWise AI 程式完成與集中驗收紀錄

日期：2026-11-20。這份紀錄區分程式完成、本機驗證與外部驗收；不以畫面截圖、合約替身或舊批測試冒充正式服務已通過。

## 本輪完成

- [x]: Writing 學生回饋語言偏好；教師指定優先，發布／開始場次保存語言快照，介面切換不改題目。
- [x]: Writing 教師所屬班級考卷與題目管理入口、學校／資料夾分類、管理員指定目標複製及來源保存。共享考卷須管理全部適用班級才可修改。
- [x]: Writing 發布版本在交易中保存題目、時間、設定及教材；開始作答採用發布快照。
- [x]: Speaking 班級私有題庫、分類、封存、管理員目標複製；素材與教材音檔獨立複製，保留失敗／程序中斷恢復資訊。
- [x]: 動態討論的開場、學生音訊片段、STT、模型追問、TTS、失敗重試與備用題；依實際學生回答與教師策略建立模型輸入，保存角色與來源。教師上傳的開場音檔優先播放。
- [x]: 學生回合每輪最多 60 秒，合計 180 秒；考官、等待、STT／生成等待不計入。練習可重播、測驗限制重播。
- [x]: 活動錄音離開頁面保存與暫停；回來接續原 run、時間及已扣次數，多段音訊合併。每約三秒保存，異常關頁可能遺失最後約三秒，畫面有說明。
- [x]: 建議與評分獨立額度、教師補充 Prompt／每次建議重點、請求冪等、失敗退額及原分數保留。
- [x]: 十型各自 CAFP 策略與版本、半分級距、可定位原句、有效時間戳參考、追加教師覆核。沒有聲學證據的發音／重音／語調不假稱已量測。
- [x]: Writing 獨立修改分析：保存兩稿、Embedding 對齊、LLM 分類、引句依據、模型與 Prompt 版本；不把相似度門檻當研究標準，信心明示未校準。重試保留原分析語言。
- [x]: 兩平台目前／歷史場次、Writing 作答次序、相同條件匯出與詳情返回篩選。
- [x]: 刪班停止該班未完測驗，保留帳號、其他班級與歷程；刪學生撤銷登入，歷史資料與原授權查詢保留。關鍵歷程外鍵改為 RESTRICT。
- [x]: Writing 圖片改私人授權下載、移除靜態公開入口；實際解碼／時長驗證上傳素材，教材與音檔按發布／作答快照讀取。
- [x]: 修正教師儀表板跨班統計範圍、空日誌假顯示正常、AI 佇列錯誤假顯示零筆；管理員權限依角色判定。
- [x]: 修正口說結果筆數插值、舊分數維度名稱及即時 AI 失敗仍顯示處理中的狀態。

## 本輪驗證證據

| 檢查 | 結果與界線 |
| --- | --- |
| Writing 後端單元 | 25 suites／106 tests 通過 |
| Writing 前端單元 | 19 files／60 tests 通過 |
| Speaking 工作區 | 99 tests 通過：shared 11、UI 2、i18n 8、AI 40、web 8、API 30 |
| Writing 隔離 E2E | 32 tests／5 suites 通過；真實本機 PostgreSQL，測試專用資料 |
| Chrome 網站回歸 | 15 tests 通過，包含教師頁、學生登入、作答／草稿／交卷、錯誤、日期／CSV與手機版 |
| 新增功能整合 | `scripts/verify-outwise-remaining.cjs` 16 組通過；HTTP／PostgreSQL／MinIO 實際執行，AI／STT／TTS 使用明示合約替身 |
| 全站 API audit | 8 組通過；SMTP 攔截與模型替身不是正式服務驗收 |
| 動態討論 Chrome | 等待零學生秒；開場音檔；跨頁接續、真正重新整理後恢復、斷網停止／上線補傳，原 run 約 11.46 秒同次數收件。當次已用 2／3，接續未另扣。Chrome 合成麥克風，不是實體裝置 |
| 完整 180 秒 Chrome | 三輪實時錄音，前兩輪各 60 秒自動暫停並使用明示教師備用追問；最後自動停止並收件。studentMs=180000、examinerMs=1621、waitingMs=2022，同一 run、同一已扣次數。沒有設定 STT，不把備用追問當正式 AI 生成 |
| 建置 | Writing server／client、Speaking 所有 workspace 建置通過；Writing 仍有既有 vendor chunk 大小提示，未當作建置失敗 |
| 端點 | 179 個入口盤點（Writing 99、Speaking 80）；盤點不是 179 個端點均已窮舉測試 |
| 備份／還原 | 兩組協調備份逐檔 SHA256 通過，只還原至新隔離庫。包含寫作 audit 的 17 場次、27 答案、44 快照、8 建議紀錄；口說 21 作答／21 錄音／20 分數均與來源筆數相同。沒有覆寫正式庫或正式媒體儲存 |
| UI 擷取 | 251 狀態／497 圖；53 個狀態本輪重新擷取，其餘逐頁標記前批畫面。覆蓋兩平台三角色與十種口說題型，無 pageerror |
| 離線審查 | 單一 HTML 約 67 MB，497 圖全部解碼；零 HTTP 請求。桌機／手機評語分開、JSON 匯出／匯入、含評語 HTML 在全新環境還原、惡意字串僅作文字、錯誤匯入保留原評語皆通過 |

原始證據：`_codex_artifacts/remaining-20261120/backend.json`、`browser-capture.json`、`discussion-browser.json`、`discussion-full-budget.json`、`hallmark-writing.json`、`hallmark-speaking.json`；全站證據 `_codex_artifacts/full-site-audit/api-report.json`；離線證據 `_codex_artifacts/teacher-review/verification.json`。

備份含私人資料，保存在 `.secrets/backups/`，不放進老師離線包。主備份 `outwise-20261120-021337-17a147`；含非空寫作歷程的 audit 演練 `outwise-20261120-021406-5c0c76`，各有 `restore-verification.json`。媒體逐檔校驗，未在另一套 MinIO 做完整啟動還原，不能宣稱已做儲存服務災難復原演練。

## Antislop、Hallmark 與設計提示複查

保留既有 Astryx、OutWise 首頁及 Speaking 教學介面，採 polish。首頁 ENERGY 2／RHYTHM 2／MOTION 1；教學工作畫面 ENERGY 1／RHYTHM 1／MOTION 1，以題目、錄音與成績為焦點，不加入虛構數字、推薦語或裝飾性動畫。

- 已修正：教師儀表板深底標題對比、首頁語言選單邊界對比、深色口說頂欄選單焦點對比、狀態標籤、提示、危險按鈕文字對比、未使用 token 的邊框／陰影、教材樣式檢查標記、選擇題多餘卡片框、版本比對以中點串接的資訊。
- 原六處 side-tab：本輪複查 `client/src/index.css` 僅剩表格結構的 1px 邊線；先前粗側線已移除，沒有新增 ignore。來源未知者不標為本輪退化。
- Hallmark `--render` 已實跑兩個入口，各有 1280／1440／1920 fold 與桌機／375 全頁。實際對比問題修正後重跑。
- 保留且逐項判讀的機械誤報：兩個 `/` 為題號／公告頁碼；sticky 表頭在自身捲動容器；font-family 計數器把 font-size 的 rem 值算成字型；設定標題的 span 為段落編號；`1–5` 與秒數區間是數值範圍；`:active` 存在於獨立 UI 套件；Astryx input 的 20px 是包在 lg 控制框中的內部文字輸入區。未改掉必要計數、數值範圍或破壞原生表單結構以消除誤報。
- 原始 linter 仍回報 Writing 3 FAIL／2 REFLEX、Speaking 2 FAIL／3 REFLEX，以上皆已對照來源與實際畫面判讀；不是「linter 零發現」。7 項 Writing WARN 與間距 NOTE 保留於原始報告，不冒稱完整 WCAG 認證。本紀錄保存逐項誤報理由，不對整檔／整條規則加入忽略。
  - 7 項 WARN 的保留理由：既有中性灰 token 屬已採用的配色；題目內教師內容標題不強制改排版；主操作／刪除／選中態使用不同語意色；同一工作介面的表單、分頁與標記沿用元件規格，不為消除偵測而更換全部容器。公告、選單、側欄與通知的多餘大陰影已移除。
- 新增 Antislop／Impeccable 忽略：0。沒有使用 ignore-file、ignore-rule 或 ignore-value。
- 畫面完成檢視在本對話內進行：首頁以口說／寫作入口與實際產品畫面為焦點；教師畫面以篩選、表格與明確分數區為主；手機採單欄與表格容器捲動。未發現需要更換整套視覺系統的問題。實體觸控、全站讀屏與每種瀏覽器組合未驗證。

## 仍須外部設定或教師驗收（不是待補程式）

- []: 配置正式 AI／STT／TTS 金鑰與模型，依十型使用真實學生錄音驗收追問、逐字稿、語音品質、CAFP與回饋語言。現況 unavailable／失敗退額及重試程式已完成。
- []: 配置 SMTP，驗證實際 Gmail 收碼、退信、限速與寄件設定；現況只驗證攔截寄信及失敗處理。
- []: 實體麥克風拔除、撤權、裝置切換與實際瀏覽器／OS 組合驗收。合成 track-ended 不冒充實體拔除。
- []: 教師以人工標註樣本校準修改分類、分數與語言品質；沒有證據前不宣稱研究效度、聲學量測或官方 CEFR 換算。
- []: 若要正式部署，另配置正式網域、HTTPS、服務管理、監控與異機媒體災難復原。本次提供本機可檢查版本。

## 檢查入口

- 網站：`http://127.0.0.1:5196/`
- UI 總覽：`http://127.0.0.1:5198/`
- 離線 HTML：`_codex_artifacts/teacher-review/OutWise-AI-UI-離線審查.html`
- 傳送 ZIP：`_codex_artifacts/teacher-review/OutWise-AI-UI-離線審查.zip`
- 重開本機服務：`powershell -ExecutionPolicy Bypass -File scripts/start-outwise-review.ps1`

老師可在離線 HTML 逐頁填評語，下載「含評語 HTML」或 JSON 傳回。離線檔是介面審查，不能登入操作或替代系統功能驗收。
