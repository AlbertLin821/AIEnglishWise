# 活動 AI 建議與回饋設定

管理員在「考卷管理 → 新增／編輯」的「AI 回饋設定」中設定：

- 自主練習每位學生、每次練習、每題 1 或 2 次 AI 建議。
- 每一輪獨立的建議 prompt；留空使用原本的題型預設。自訂內容會取代該輪的教學指令，系統仍強制保留語言及 JSON 輸出規則。
- 獨立的評分補充 prompt；它補充原本的評分規準，不修改數值尺度或必要欄位。
- 英文＋繁體中文或英文＋越南語。評分採完整英文、完整越南語兩個區塊；總評分別儲存。

一般教師與學生不能修改活動設定。修改不會套用到已開始的練習；練習開始時會固定設定快照。第二輪會帶入第一次文章與回饋，但不要求學生一定修改文字後才能按第二次。AI 評分不計入建議次數。

學生畫面顯示已用／上限，並提供各輪歷史回饋。刷新及切換題目會從伺服器恢復。後端以獨立執行紀錄計次，不使用前端可上傳的 telemetry 計次。

## 重送與失敗

每次請求帶 UUID。相同 ID 與相同文章重送會回傳原結果；不同內容不可重用 ID。同一題進行中的請求會阻擋新的請求。資料庫列鎖和部分唯一索引防止並行占用同一輪。

失敗不扣次。逾時的 pending 紀錄在 10 分鐘後可由新請求回收，過期工作完成時也無法寫入成功結果。這避免服務重啟造成永久卡住，但不承諾供應商端只計費一次。

舊活動沒有設定時預設 1 次、英文＋繁體中文。舊 telemetry 不回填成可信執行紀錄，因此升級後各題從新額度開始計算。舊練習第一次恢復時固定當下活動設定。

## 部署

先備份資料庫並在預備環境驗證，之後依序部署：

1. 在 `server` 執行 `npx prisma migrate deploy`，套用 `20261022090000_writing_ai_settings`。
2. 執行 `npx prisma generate` 及 `npm run build`，重新啟動後端。
3. 在 `client` 執行 `npm run build`，部署前端。前後端需同步更新，舊版前端不會提供必要的 requestId。
4. 用管理員建立測試練習，設定兩輪不同指令；用測試學生完成兩輪，刷新、多分頁重送及確認第三輪被阻擋。

部署紀錄請見下方驗證與上線紀錄。此更新不回填正式學生資料。

## 驗證

- 後端：`npm test -- --runInBand writing/ai-settings.spec.ts writing/writing-practice.service.spec.ts scoring/writing-prompts.spec.ts scoring/scoring.service.spec.ts`
- 前端：`npm test -- --run src/components/WritingAiSettingsFields.test.ts src/components/WritingExamWorkspace.test.ts src/utils/aiFeedbackLocale.test.ts src/utils/parseStructuredWritingFeedback.test.ts`
- 型別：後端 `npx tsc -p tsconfig.build.json --noEmit --incremental false`；前端 `npm run build`。
- 真實 AI：在 `server` 執行 `npx ts-node --files scripts/verify-activity-ai.ts`。每次使用合成文章呼叫 AI 三次，驗證兩輪差異、英文／越南語回覆及評分解析，不連線資料庫。報告為 `server/activity-ai-verification.json`。

自動驗證可攔截缺少語言區塊、明顯過短的翻譯及錯誤格式；無法取代越南語教師對翻譯正確性與教學品質的審閱。

## 2026-10-22 PostgreSQL 驗證

- 後端 60 項、前端 45 項測試通過，前後端正式建置成功。
- 隔離的 PostgreSQL 17 成功套用全部 21 個 migrations。
- `scripts/verify-postgres-concurrency.cjs` 呼叫實際 WritingPracticeService，使用真實資料庫交易與列鎖，僅替換外部 AI 回覆為可控制的合成回覆。
- 驗證 20 個不同請求同時競爭時回傳 409、10 個相同請求重送回傳 pending，且僅啟動一次 AI 呼叫；成功快取、不同內容重送拒絕、失敗不扣額度、第二輪成功、第三輪拒絕及僅兩筆 usage logs 均通過。
- 腳本僅接受 localhost 資料庫，會清理自己建立的測試資料。執行前須先建置後端並將 DATABASE_URL、DB_URL 指向獨立測試庫。
- 新表啟用 RLS，並撤銷 anon、authenticated 的直接存取權限。

## 2026-10-22 正式上線

- 目標：Google Cloud `hall-lab-writewise-ai` / `writewise-ai-web`，正式網址 `https://writewiseai.tw`。
- 正式 Supabase 已套用 `20261022090000_writing_ai_settings`，Prisma 確認 21 個 migrations 均已更新。
- 正式庫已驗證三個新欄位、新表 RLS、四個索引，以及 anon/authenticated 無直接權限。
- 前後端已更新，正式首頁與資料庫驅動的 `/api/announcements/active` 均回傳 HTTP 200，首頁引用本次建置檔案。writewise-ai、nginx、redis-server 均 active。
- 備份位於主機 `/opt/writewise-backups/20261022-activity-ai/`：完整後端目錄封存、前端封存，以及 repeatable-read 交易匯出的 public schema 16 張資料表與序列 JSON 快照。JSON 是資料備份，並非完整 PostgreSQL cluster dump。
- 真實 AI 合成文章報告沿用同日 `activity-ai-verification.json`；本次並行驗證使用真實 PostgreSQL 與受控 AI 回覆，未對正式學生執行 AI 測試。
