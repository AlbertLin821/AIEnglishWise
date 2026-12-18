# AIEnglishWise 學習成果儀表板 — 原型共同規格

## 背景
AIEnglishWise 是給台灣高中用的 AI 英文寫作／口說練習平台。學校與採購廠商已經覺得系統好玩，
但他們最在意的是：**能不能看見「成果」**。這個儀表板就是要讓校長、主任、老師、廠商一打開就覺得
「哇，這個成效好清楚、好專業，我們要導入」。目標是一個讓人眼睛一亮、令人驚豔的畫面，但數字必須正確、可信。

## 階層（一定要能逐層下鑽並用麵包屑返回）
全部學校（平台總覽） → 學校 → 老師 → 班級 → 練習（一份練習卷）
每一層都要顯示同一組成果指標（數值依該層範圍計算），並列出下一層的項目可點進去比較。
班級與練習層要能看到學生名單（各生前測 → 後測、進步、CEFR 變化、完成狀態）。

## 必備指標（每一層都要有）
1. **前測 → 後測平均分**（0–5 分，四項平均），例如「2.2 → 2.9」，大字呈現。
2. **進步幅度**：後測平均 − 前測平均（分），以及百分比 (post−pre)/pre。
3. **完成情況**：完成人數／參與人數、完成率；未開始、進行中人數。
4. **CEFR 分布**：前測 vs 後測在 A1 A2 B1 B2 C1 C2 各有幾人（並排長條、堆疊或流向圖），以及「CEFR 至少升一級」的人數與比例。
5. **四項向度**：內容發展、語言複雜度、語言準確度、語用適切性 —— 各向度前測平均、後測平均、變化（雷達圖或分組長條）。指出進步最多和最需加強的向度。
6. **鷹架（AI 提示）使用量下降**：每個練習活動平均需要幾個鷹架（0–4），隨活動往後應下降 → 代表學生越來越不需要提示，這是產品賣點。
7. **AI 洞察**：用一段自然語言總結這一層的成果（例如「本校 788 位學生中 87% 完成練習，平均從 2.2 提升到 2.9，語言複雜度進步最多……建議加強語言準確度」）。可以用規則模板依計算結果產生文字，標示為「AI 洞察」。

可加分的額外指標（自行選擇）：進步最多的班級／學生排行、各老師／班級比較、時間趨勢（依 preDate/postDate 按週）、投入時間（minutesSpent）、寫作 vs 口說比較、分數分布直方圖、前後測散點（對角線以上＝進步）。

## 計算規則（請遵守，數字才可信）
- 「前後測比較」只用 **status === 'completed'**（有 pre 和 post）的紀錄，畫面上註明樣本數 n。
- 一筆紀錄的分數 = 四項向度的平均；層級平均 = 該層所有符合紀錄的平均。
- 參與人數 = 該範圍內的紀錄數（一位學生在多份練習中各算一筆）；也可額外顯示「不重複學生數」。
- CEFR 用紀錄內的 `pre.cefr` / `post.cefr`，不要自己從分數換算。
- 分數顯示到小數點一位，百分比取整數。

## 資料
- 透過 `<script src="../shared/data.js"></script>` 載入，會得到全域變數 `window.AEW_DATA`（約 900KB）。
  不要複製或修改這個檔案。產生器在 `../shared/generate-data.mjs`，可讀它了解結構。
- 結構：
```
AEW_DATA = {
  meta: { product, term: '115 學年度第一學期', note: '示範用模擬資料…', scoreScale:{min:0,max:5},
          criteria: [{key:'task',zh:'內容發展',en},{key:'complexity',zh:'語言複雜度'},{key:'accuracy',zh:'語言準確度'},{key:'pragmatics',zh:'語用適切性'}],
          cefrBands: ['A1','A2','B1','B2','C1','C2'] },
  schools: [{ id, name, city, type,
    teachers: [{ id, name,
      classes: [{ id, name:'高二 105 班', grade, students:[{id,name}],
        practices: [{ id, title, skill:'writing'|'speaking', genre, startDate, endDate, activityCount,
          results: [{ studentId, status:'completed'|'in_progress'|'not_started',
                      activitiesDone, activityCount,
                      pre:  { task, complexity, accuracy, pragmatics, cefr } | undefined,   // not_started 沒有
                      post: { task, complexity, accuracy, pragmatics, cefr } | null,        // 只有 completed 有
                      scaffoldsPerActivity: [n0, n1, ...],  // 前測之後第 1、2… 個練習活動中顯示的鷹架數 0–4
                      aiAdviceUsed, minutesSpent, preDate:'YYYY-MM-DD', postDate|null }] }] }] }] }]
}
```
- 3 所學校、10 位老師、26 個班、788 位學生、約 2,600 筆練習紀錄。

## 技術限制
- 只能寫入你自己的資料夾（例如 `v03/`），入口是 `index.html`；可以拆成多個 css/js 檔放在同一資料夾。
- 純 HTML/CSS/JavaScript，不需要建置步驟（no npm build）。會由 nginx 以靜態檔案提供於 `http://localhost:8090/vNN/`。
- 圖表函式庫：可用本地的 `../shared/chart.umd.min.js`（Chart.js 4），或從 CDN 載入
  （例如 `https://cdn.jsdelivr.net/npm/echarts@5/dist/echarts.min.js`、`https://cdn.jsdelivr.net/npm/d3@7`）。字型可用 Google Fonts。
- 介面文字一律**繁體中文（台灣用語）**，品牌名 AIEnglishWise。
- 頁尾或角落標註「示範資料，非真實學生成績」。
- 桌機 1440×900 為主要畫面，也要在 1280 寬度下不破版。
- 不要有 console error；下鑽、返回、切換都要能真的運作。
- 品牌主色可參考深藍 #1E3A8A，但你的設計方向優先（見你的 BRIEF）。

## 驗收
打開後 3 秒內讓人覺得「這很專業、成效很明顯」；任意點一間學校 → 老師 → 班級 → 練習，每層數字都會變且合理；
AI 洞察文字會跟著該層數字變化。
