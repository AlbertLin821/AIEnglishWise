# Writing 語料庫查詢（簡單版）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 學生在 Writing 練習卷的寫作區可以查單字或片語，看到老師語料裡的例句與前後最常出現的詞；老師在後台貼上或上傳整篇文章建立自己的語料庫。

**Architecture:** 語料存進現有 PostgreSQL 的兩張新表（文件、句子），句子帶一個正規化後的單字陣列並建 GIN 索引。查詢時用陣列條件取候選句，再由純函式確認片語相連、算搭配詞、切出置中例句。切句、分詞、字尾正規化、查詢運算全部是不碰資料庫的純函式，先寫測試。前端一個共用的查詢面板，學生的寫作區與老師的語料庫頁都用它。

**Tech Stack:** NestJS 10、Prisma 7、PostgreSQL、jest（後端，prisma 以物件假造）；React、Vite、vitest（前端，只有 `renderToStaticMarkup` 靜態輸出，沒有互動測試工具）；前端已有 `mammoth`（`.docx` 轉文字）。

**Spec:** `docs/superpowers/specs/2026-12-19-writing-corpus-lookup-design.md`

路徑以專案根目錄為準。後端指令在 `server/` 下執行，前端在 `client/` 下，共用選單在 `speaking/packages/ui/` 下。

## Global Constraints

- 只做 Writing。不改 `speaking/` 底下的東西，唯一例外是共用選單 `speaking/packages/ui/src/staff-navigation.ts` 與它的測試。
- 不新增任何外部服務、環境變數或 npm 套件。字尾正規化寫在專案裡（Task 1 給了完整規則）。
- 查詢不使用 AI，不扣點數，不寫 `AiUsageLog`。第一版不加查詢頻率限制。
- 限制值（寫成一個常數物件，前後端各一份，數字必須相同）：單篇內文 300,000 字元；標題 120 字；分類 40 字；單句 600 字元；查詢 60 字元、1 到 5 個字；候選句 2000；符合處 1000；例句 50；搭配詞前後各 8；例句左右上下文各 60 字元。
- 語料庫只在練習卷（`Exam.kind === 'practice'`）可用；測驗、練習卷的前測活動、`chinese_writing` 題、非 `in_progress` 的作答一律不可用，前端不顯示、後端回 403。
- 學生可查的語料擁有者 = 作答班級的所有老師（`ExamSession.classId` 的 `TeacherClass`）加上練習卷建立者（`Exam.createdBy`）。
- 學生介面文字 `zh-TW` 與 `en` 兩份同步；老師頁面文字 `zh-TW` 與 `en` 兩份同步；共用選單的新項目 `zh-TW`、`en`、`vi` 三份同步。
- 文案不得出現 em dash。顏色、間距、圓角用現有的 CSS 變數與 class，不寫死色碼。
- 每個畫面都有載入中、空資料、錯誤三種狀態。
- 含中文的檔案不可用 PowerShell `Set-Content` 寫入。
- **只在工作樹分支 `worktree-writing-corpus` 上 commit，不 push、不合併。** 這份計畫在獨立工作樹（`.claude/worktrees/writing-corpus`）執行，每個 Task 完成後在這個分支 commit 一次，只 stage 該 Task 動到的檔案（用路徑逐一 `git add`，不用 `git add -A`、`git add .`）。不可以 push，不可以動 `codex/aienglishwise-migration` 或其他分支，不可以到工作樹以外的目錄執行 git。合併回 Albert 的分支要等他說「送出」。commit 訊息用英文、一句話說明這個 Task 做了什麼。

## Review Focus

1. 老師貼上的文章有 Windows 換行（`\r\n`）、Word 的不換行空白（`\u00a0`）、彎引號、結尾沒有句號的行（稱謂、署名）：每行都切成合理的句子，不產生空句，不把 `Ms.` 切斷。（Task 1 `splitSentences` 測試）
2. 學生輸入有大寫、前後或中間多個空白、彎撇號（`don’t`），或是中文、數字、標點：前者正常查詢，後者得到明確的 400 與提示，不是 500。（Task 1 `parseCorpusQuery` 測試、Task 4 測試）
3. 關鍵詞在同一句出現兩次、出現在句首或句尾：每處都計數，搭配詞清單不出現空字串或 `undefined`。（Task 2 測試）
4. 作答的 `classId` 是 `null`（舊資料），或班級沒有任何老師：只查建立者的語料，不出錯。（Task 4 `corpusOwnerIds` 測試）
5. 老師存一篇切不出任何英文句子的內文（全中文、只有空白、只有數字）：拒絕並說明原因，不留下 0 句的語料，編輯時也不會把原本的句子刪光。（Task 3 測試）

## File Structure

| 檔案 | 責任 |
|---|---|
| `server/src/writing/corpus/corpus-text.ts`（新） | 純函式：切句、分詞、字尾正規化、查詢字串解析、限制常數 |
| `server/src/writing/corpus/corpus-search.ts`（新） | 純函式：由候選句算出總數、搭配詞、置中例句 |
| `server/src/writing/corpus/corpus-access.ts`（新） | 誰的語料給誰查、這次作答可不可以用語料庫 |
| `server/src/writing/corpus/corpus.service.ts`（新） | 老師的語料增刪改查、老師試查、學生查詢與紀錄 |
| `server/src/writing/corpus/corpus.controller.ts`（新） | 老師與學生的路由 |
| `server/prisma/schema.prisma`、`server/prisma/migrations/20261219010000_writing_corpus/migration.sql` | 兩張新表 |
| `server/src/writing/writing.module.ts` | 註冊新的 controller 與 service |
| `server/src/writing/ai-settings.ts` | `corpusEnabled` 開關 |
| `server/src/writing/writing-telemetry.events.ts` | 三個新事件名稱 |
| `server/src/exams/exams.service.ts` | 學生開始作答時回傳 `corpusAvailable` |
| `client/src/utils/corpus.ts`（新） | 前端型別、限制常數、查詢字串檢查、點搭配詞的新查詢字串 |
| `client/src/utils/corpusFile.ts`（新） | 把 `.txt`、`.docx` 讀成純文字 |
| `client/src/components/CorpusSearchPanel.tsx`、`.css`（新） | 共用查詢面板（輸入框、搭配詞、例句、各種狀態） |
| `client/src/api.ts` | `corpusApi` |
| `client/src/components/WritingExamWorkspace.tsx` | 「語料庫」按鈕與面板位置 |
| `client/src/pages/student/WritingPracticeRoom.tsx` | 決定這一題給不給語料庫、接上 telemetry |
| `client/src/hooks/useWritingTaskTelemetry.ts`、`client/src/writing/writingTelemetryEvents.ts` | `corpus_open`、`corpus_close` |
| `client/src/i18n/studentMessages.ts` | 學生端文字 |
| `client/src/pages/teacher/CorpusManagement.tsx`（新） | 老師的語料庫頁 |
| `client/src/i18n/teacher/corpus.ts`（新）、`client/src/i18n/teacherMessages.ts` | 老師頁面文字 |
| `client/src/pages/teacher/TeacherDashboard.tsx` | `/teacher/corpus` 路由 |
| `speaking/packages/ui/src/staff-navigation.ts`、`.test.ts` | 選單新增「語料庫」 |
| `client/src/components/WritingAiSettingsFields.tsx`、`client/src/utils/writingAiSettings.ts` | 練習卷設定的語料庫開關 |

---

### Task 1: 切句、分詞、字尾正規化（純函式）

**Files:**
- Create: `server/src/writing/corpus/corpus-text.ts`
- Test: `server/src/writing/corpus/corpus-text.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export const CORPUS_LIMITS = { documentChars: 300_000, titleChars: 120, categoryChars: 40, sentenceChars: 600,
    queryChars: 60, queryWords: 5, candidates: 2000, matches: 1000, lines: 50, collocates: 8, context: 60 } as const;
  export type WordToken = { word: string; start: number; end: number }; // word: 小寫、彎撇號轉直撇號；start/end 是在句子原文裡的位置
  export function splitSentences(text: string): string[];
  export function tokenizeWords(sentence: string): WordToken[];
  export function normalizeWord(word: string): string;
  export function stemsOf(sentence: string): string[]; // tokenizeWords(sentence).map(t => normalizeWord(t.word))
  export type ParsedQuery = { words: string[]; stems: string[] };
  export function parseCorpusQuery(raw: string): ParsedQuery | null; // 不合規則回 null
  ```

- [ ] **Step 1: 寫失敗的測試**

```ts
import { CORPUS_LIMITS, normalizeWord, parseCorpusQuery, splitSentences, stemsOf, tokenizeWords } from './corpus-text';

describe('normalizeWord', () => {
  it.each([
    [['apologize', 'apologized', 'apologizing', 'apologizes']], [['apology', 'apologies']],
    [['use', 'used', 'using', 'uses']], [['hope', 'hoped', 'hoping', 'hopes']], [['hop', 'hopped', 'hopping', 'hops']],
    [['delay', 'delayed', 'delays', 'delaying']], [['reply', 'replied', 'replies', 'replying']],
    [['try', 'tried', 'tries', 'trying']], [['agree', 'agreed', 'agrees', 'agreeing']],
    [['need', 'needs', 'needed', 'needing']], [['increase', 'increased', 'increases', 'increasing']],
    [['provide', 'provided', 'provides', 'providing']], [['write', 'writes', 'writing']],
    [['go', 'goes', 'going']], [['do', 'does', 'doing']], [['be', 'being']], [['add', 'added', 'adding', 'adds']],
    [['stop', 'stopped', 'stopping', 'stops']], [['play', 'played', 'plays', 'playing']], [['tie', 'tied', 'ties']],
    [['business', 'businesses']], [['university', 'universities']], [['generate', 'generated', 'generates', 'generating']],
    [['student', 'students', "student's", 'students’']], [['refer', 'referred', 'referring', 'refers']],
    [['hesitate', 'hesitated', 'hesitates', 'hesitating']], [['focus', 'focuses']], [['evening', 'evenings']],
  ])('treats %j as one word', (group) => {
    expect(new Set(group.map(normalizeWord)).size).toBe(1);
  });

  it.each([
    ['apologize', 'apology'], ['general', 'generate'], ['university', 'universe'], ['use', 'us'], ['one', 'on'],
    ['evening', 'even'], ['news', 'new'], ['his', 'hi'], ['was', 'wa'], ['its', 'it'], ['during', 'dure'],
    ['policy', 'police'], ['hope', 'hop'], ['plane', 'plan'], ['care', 'car'], ['thing', 'thin'], ['need', 'nee'],
  ])('keeps %s and %s apart', (a, b) => {
    expect(normalizeWord(a)).not.toBe(normalizeWord(b));
  });

  it('ignores case and leaves one- and two-letter words alone', () => {
    expect(normalizeWord('Apologized')).toBe(normalizeWord('apologize'));
    expect(['is', 'as', 'us', 'a', 'I'].map(normalizeWord)).toEqual(['is', 'as', 'us', 'a', 'i']);
  });
});

describe('tokenizeWords', () => {
  it('keeps apostrophes and hyphens inside a word and reports positions in the original text', () => {
    const text = 'Don’t hesitate to re-send the students’ files.';
    const tokens = tokenizeWords(text);
    expect(tokens.map((t) => t.word)).toEqual(["don't", 'hesitate', 'to', 're-send', 'the', 'students', 'files']);
    expect(text.slice(tokens[0]!.start, tokens[0]!.end)).toBe('Don’t');
    expect(text.slice(tokens[3]!.start, tokens[3]!.end)).toBe('re-send');
  });
  it('ignores digits, Chinese and punctuation', () => {
    expect(tokenizeWords('2025 年成長 38% (see Fig. 2)').map((t) => t.word)).toEqual(['see', 'fig']);
  });
  it('stemsOf lines up with tokenizeWords', () => {
    expect(stemsOf('I apologized for the delays.')).toEqual(['i', 'apologiz', 'for', 'the', 'delai']);
  });
});

describe('splitSentences', () => {
  it('splits on line breaks and sentence punctuation, keeping lines without a final period', () => {
    expect(splitSentences('Dear Ms. Chen,\r\n\r\nI am sorry for the late reply. Please see the file below!  Is that OK?\nBest regards,'))
      .toEqual(['Dear Ms. Chen,', 'I am sorry for the late reply.', 'Please see the file below!', 'Is that OK?', 'Best regards,']);
  });
  it('does not split after common abbreviations or inside decimals', () => {
    expect(splitSentences('We sell fruit, e.g. apples. Dr. Lin agreed. Sales rose by 3.5 percent. See p. 4 i.e. the last page.'))
      .toEqual(['We sell fruit, e.g. apples.', 'Dr. Lin agreed.', 'Sales rose by 3.5 percent.', 'See p. 4 i.e. the last page.']);
  });
  it('keeps a closing quote with its sentence and turns non-breaking spaces into spaces', () => {
    expect(splitSentences('He said, “Thank you.” Then he\u00a0left.')).toEqual(['He said, “Thank you.”', 'Then he left.']);
  });
  it('drops pieces with no English word', () => {
    expect(splitSentences('   \n這是中文。\n12345\n---\nOK.')).toEqual(['OK.']);
  });
  it('cuts a sentence longer than the limit at a space, losing no word', () => {
    const long = Array.from({ length: 300 }, (_, i) => `word${'x'.repeat(i % 5)}`).join(' ');
    const parts = splitSentences(long);
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => p.length <= CORPUS_LIMITS.sentenceChars)).toBe(true);
    expect(parts.join(' ')).toBe(long);
  });
});

describe('parseCorpusQuery', () => {
  it('trims, lowercases and collapses spaces', () => {
    expect(parseCorpusQuery('  Apologize   FOR ')).toEqual({ words: ['apologize', 'for'], stems: ['apologiz', 'for'] });
    expect(parseCorpusQuery('don’t')?.words).toEqual(["don't"]);
    expect(parseCorpusQuery('follow-up')?.words).toEqual(['follow-up']);
  });
  it.each(['', '   ', '道歉', 'sorry 4 u', 'apologize!', 'a b c d e f', 'x'.repeat(61), "'", '-'])('rejects %j', (raw) => {
    expect(parseCorpusQuery(raw)).toBeNull();
  });
});
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `npx jest src/writing/corpus/corpus-text.spec.ts`
Expected: FAIL，找不到 `./corpus-text`。

- [ ] **Step 3: 實作 `normalizeWord`**

規則不是從簽名與測試可以唯一推出的，照下面寫，不要自行增減規則（要改就先在測試表加例子）：

```ts
const VOWELS = 'aeiou';
/** Words whose ending only looks like an inflection, or whose stripped form would collide with another word. */
const UNCHANGED = new Set(['this', 'thus', 'plus', 'news', 'always', 'perhaps', 'during', 'evening', 'morning',
  'nothing', 'something', 'anything', 'everything', 'series', 'species', 'indeed', 'focus', 'status', 'campus',
  'bonus', 'virus', 'versus', 'analysis', 'basis', 'crisis', 'thesis', 'emphasis']);

function isCons(w: string, i: number): boolean {
  const c = w[i]!;
  if (VOWELS.includes(c)) return false;
  if (c === 'y') return i === 0 || !isCons(w, i - 1);
  return true;
}
function hasVowel(w: string): boolean { for (let i = 0; i < w.length; i++) if (!isCons(w, i)) return true; return false; }
/** Porter's measure: how many vowel-then-consonant runs the word has. */
function measure(w: string): number {
  let m = 0, prevVowel = false;
  for (let i = 0; i < w.length; i++) { const v = !isCons(w, i); if (!v && prevVowel) m++; prevVowel = v; }
  return m;
}
function endsCvc(w: string): boolean {
  const n = w.length;
  return n >= 3 && isCons(w, n - 3) && !isCons(w, n - 2) && isCons(w, n - 1) && !'wxy'.includes(w[n - 1]!);
}
function endsDouble(w: string): boolean { const n = w.length; return n >= 2 && w[n - 1] === w[n - 2] && isCons(w, n - 1); }
const yOrI = (base: string) => base + (hasVowel(base) ? 'i' : 'y');

/** Folds inflections only (plural, -s, -ed, -ing, final y, silent e). Derived words such as apology stay apart. */
export function normalizeWord(input: string): string {
  let w = input.toLowerCase().replace(/’/g, "'").replace(/'s?$/, '');
  if (w.length <= 2 || UNCHANGED.has(w)) return w;
  if (w.length > 3) {
    if (w.endsWith('sses')) w = w.slice(0, -2);
    else if (w.endsWith('ies')) w = w.length <= 4 ? w.slice(0, -1) : yOrI(w.slice(0, -3));
    else if (w.endsWith('oes')) w = w.slice(0, -2);
    else if (w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
    if (UNCHANGED.has(w)) return w;
    if (w.endsWith('ied')) w = w.length <= 4 ? w.slice(0, -1) : yOrI(w.slice(0, -3));
    else if (w.endsWith('eed')) { if (measure(w.slice(0, -3)) > 0) w = w.slice(0, -1); }
    else {
      const stem = w.endsWith('ed') ? w.slice(0, -2) : w.endsWith('ing') ? w.slice(0, -3) : null;
      if (stem !== null && hasVowel(stem)) {
        w = stem;
        if (w.length === 2) { if (isCons(w, 1)) w += 'e'; }
        else if (/(at|bl|iz)$/.test(w)) w += 'e';
        else if (endsDouble(w) && !/[lsz]$/.test(w) && w.length > 3) w = w.slice(0, -1);
        else if (measure(w) === 1 && endsCvc(w)) w += 'e';
      }
    }
  }
  if (w.length > 2 && w.endsWith('y') && hasVowel(w.slice(0, -1))) w = w.slice(0, -1) + 'i';
  if (w.length > 3 && w.endsWith('e')) {
    const stem = w.slice(0, -1);
    const m = measure(stem);
    if (m > 1 || (m === 1 && !endsCvc(stem))) w = stem;
  }
  return w;
}
```

- [ ] **Step 4: 實作其餘函式**

- `tokenizeWords`：用 `/[A-Za-z]+(?:['’-][A-Za-z]+)*/g` 逐一比對；`word` 是比對結果轉小寫、`’` 換成 `'`。
- `splitSentences`：先把 `\r\n` 換成 `\n`、`\u00a0` 換成空白；依 `\n` 切行；每行在「`.`、`!`、`?`（可連續）之後接可有可無的收尾引號或括號（`"`、`”`、`’`、`)`），再接空白，再接大寫字母、數字或開頭引號」的位置切開；句號前的字是縮寫（`mr`、`mrs`、`ms`、`dr`、`prof`、`st`、`no`、`vs`、`etc`、`e.g`、`i.e`、`fig`、`p`、`pp`，不分大小寫）時不切；每段去頭尾空白，沒有英文單字的丟掉；超過 `CORPUS_LIMITS.sentenceChars` 的段落在上限之前最後一個空白處切開，重複到每段都不超過。
- `parseCorpusQuery`：去頭尾空白、連續空白併成一個；長度 0 或超過 `queryChars` 回 `null`；不符合 `/^[A-Za-z'’\- ]+$/` 回 `null`；用 `tokenizeWords` 取字，字數 0 或超過 `queryWords` 回 `null`；回傳 `{ words, stems }`。

- [ ] **Step 5: 跑測試確認通過**

Run: `npx jest src/writing/corpus/corpus-text.spec.ts`
Expected: PASS。

---

### Task 2: 查詢運算（純函式）

**Files:**
- Create: `server/src/writing/corpus/corpus-search.ts`
- Test: `server/src/writing/corpus/corpus-search.spec.ts`

**Interfaces:**
- Consumes: Task 1 的 `tokenizeWords`、`stemsOf`、`parseCorpusQuery`、`ParsedQuery`、`CORPUS_LIMITS`。
- Produces:
  ```ts
  export type SentenceRow = { text: string; stems: string[]; title: string };
  export type Collocate = { word: string; count: number };
  export type CorpusLine = { left: string; match: string; right: string; title: string }; // left、right 已去頭尾空白
  export type CorpusSearchResult = { query: string; total: number; capped: boolean; before: Collocate[]; after: Collocate[]; lines: CorpusLine[] };
  export function searchRows(rows: SentenceRow[], query: ParsedQuery, opts?: { truncated?: boolean }): CorpusSearchResult;
  ```
  `query` 欄位是 `query.words.join(' ')`。`capped` 在符合處超過 `matches` 上限或 `opts.truncated` 為真時為 `true`。

- [ ] **Step 1: 寫失敗的測試**

```ts
import { parseCorpusQuery, stemsOf } from './corpus-text';
import { searchRows, type SentenceRow } from './corpus-search';

const row = (text: string, title = 'Doc'): SentenceRow => ({ text, stems: stemsOf(text), title });
const q = (raw: string) => parseCorpusQuery(raw)!;

describe('searchRows', () => {
  it('finds every word form, counts neighbours and centres the match', () => {
    const result = searchRows([
      row('I sincerely apologize for the delay.', 'Email A'),
      row('We apologized for the late reply.', 'Email B'),
      row('Please accept my apology.'),
    ], q('Apologize'));
    expect(result).toMatchObject({ query: 'apologize', total: 2, capped: false });
    expect(result.before).toEqual([{ word: 'sincerely', count: 1 }, { word: 'we', count: 1 }]);
    expect(result.after).toEqual([{ word: 'for', count: 2 }]);
    expect(result.lines).toEqual([
      { left: 'I sincerely', match: 'apologize', right: 'for the delay.', title: 'Email A' },
      { left: 'We', match: 'apologized', right: 'for the late reply.', title: 'Email B' },
    ]);
  });

  it('matches a phrase only when its words are adjacent and in order', () => {
    const result = searchRows([
      row('I apologized for it.'), row('For once, apologize.'), row('I apologize sincerely for it.'),
    ], q('apologize for'));
    expect(result.total).toBe(1);
    expect(result.lines[0]).toMatchObject({ left: 'I', match: 'apologized for', right: 'it.' });
    expect(result.after).toEqual([{ word: 'it', count: 1 }]);
  });

  it('counts two hits in one sentence and has no neighbour at the sentence edge', () => {
    const result = searchRows([row('Call me, then call her')], q('call'));
    expect(result.total).toBe(2);
    expect(result.before).toEqual([{ word: 'then', count: 1 }]);
    expect(result.after).toEqual([{ word: 'her', count: 1 }, { word: 'me', count: 1 }]);
    expect(result.lines.map((l) => [l.left, l.match, l.right])).toEqual([['', 'Call', 'me, then call her'], ['Call me, then', 'call', 'her']]);
  });

  it('stops at 1000 hits, shows 50 lines and says it was capped', () => {
    const result = searchRows(Array.from({ length: 1200 }, () => row('We agree.')), q('agree'));
    expect(result).toMatchObject({ total: 1000, capped: true });
    expect(result.lines).toHaveLength(50);
    expect(result.before).toEqual([{ word: 'we', count: 1000 }]);
    expect(searchRows([row('We agree.')], q('agree'), { truncated: true }).capped).toBe(true);
  });

  it('keeps the eight most frequent neighbours, ties in alphabetical order', () => {
    const words = ['k', 'j', 'i', 'h', 'g', 'f', 'e', 'd', 'c', 'b'];
    const rows = [...words.map((w) => row(`agree ${w}x`)), row('agree kx')];
    const { after } = searchRows(rows, q('agree'));
    expect(after).toEqual([{ word: 'kx', count: 2 }, ...['bx', 'cx', 'dx', 'ex', 'fx', 'gx', 'hx'].map((word) => ({ word, count: 1 }))]);
  });

  it('shortens long context at a word boundary and marks the cut', () => {
    const filler = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron';
    const [line] = searchRows([row(`${filler} agree ${filler}`)], q('agree')).lines;
    expect(line!.left.startsWith('…')).toBe(true);
    expect(line!.right.endsWith('…')).toBe(true);
    expect(line!.left.length).toBeLessThanOrEqual(61);
    expect(line!.right.length).toBeLessThanOrEqual(61);
    expect(filler.endsWith(line!.left.slice(1))).toBe(true);
    expect(filler.startsWith(line!.right.slice(0, -1))).toBe(true);
    expect(/^…\S/.test(line!.left) && /\S…$/.test(line!.right)).toBe(true);
  });

  it('returns an empty result for no hit and skips a row whose stems do not line up with its text', () => {
    expect(searchRows([row('Nothing here.')], q('agree'))).toEqual({ query: 'agree', total: 0, capped: false, before: [], after: [], lines: [] });
    expect(searchRows([{ text: 'We agree.', stems: ['agre'], title: 'Bad' }], q('agree')).total).toBe(0);
  });
});
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `npx jest src/writing/corpus/corpus-search.spec.ts`
Expected: FAIL，找不到 `./corpus-search`。

- [ ] **Step 3: 實作 `searchRows`**

每一列用 `tokenizeWords(row.text)` 取得位置，長度與 `row.stems` 不同就略過該列。從左到右找 `row.stems` 裡與 `query.stems` 完全相同的連續片段，找到後從片段之後繼續（不重疊）。每個符合處：計數加一；前一個字、後一個字的 `word` 各計一次（不存在就不計）；前 50 個符合處各產生一筆例句，`match` 是原文從第一個字的 `start` 到最後一個字的 `end`，`left`、`right` 是原文其餘部分去頭尾空白，超過 60 字元時在空白處截斷並在截斷那一側加「…」。達到 1000 個符合處就停止並把 `capped` 設為真。搭配詞依次數由大到小、同次數依字母順序，取前 8 個。

- [ ] **Step 4: 跑測試確認通過**

Run: `npx jest src/writing/corpus`
Expected: PASS（Task 1 與 Task 2）。

---

### Task 3: 資料表與老師端語料 API

**Files:**
- Modify: `server/prisma/schema.prisma`
- Create: `server/prisma/migrations/20261219010000_writing_corpus/migration.sql`
- Create: `server/src/writing/corpus/corpus.service.ts`、`server/src/writing/corpus/corpus.controller.ts`
- Modify: `server/src/writing/writing.module.ts`
- Test: `server/src/writing/corpus/corpus.service.spec.ts`

**Interfaces:**
- Consumes: Task 1 的 `splitSentences`、`tokenizeWords`、`stemsOf`、`parseCorpusQuery`、`CORPUS_LIMITS`；Task 2 的 `searchRows`、`CorpusSearchResult`；`TeacherActor`（`server/src/auth/access.ts`，`{ id: number; role: string }`）；`PrismaService`。
- Produces:
  ```ts
  export type CorpusDocumentSummary = { id: number; title: string; category: string; wordCount: number; sentenceCount: number; updatedAt: Date };
  export type CorpusDocumentInput = { title: string; category?: string; content: string };
  @Injectable() export class CorpusService {
    constructor(prisma: PrismaService, activities: PracticeActivitiesService); // activities 在 Task 4 才用到
    list(actor: TeacherActor): Promise<{ documents: CorpusDocumentSummary[]; totals: { documents: number; words: number }; categories: string[] }>;
    get(actor: TeacherActor, id: number): Promise<CorpusDocumentSummary & { content: string }>;
    create(actor: TeacherActor, input: CorpusDocumentInput): Promise<CorpusDocumentSummary>;
    update(actor: TeacherActor, id: number, input: CorpusDocumentInput): Promise<CorpusDocumentSummary>;
    remove(actor: TeacherActor, id: number): Promise<{ ok: true }>;
    teacherSearch(actor: TeacherActor, q: string): Promise<CorpusSearchResult>;
    searchOwners(ownerIds: number[], q: string): Promise<CorpusSearchResult>; // Task 4 的學生查詢也用它
  }
  ```
- 路由（`@Controller('api/writing/corpus')`，`@UseGuards(JwtAuthGuard, RolesGuard)`，`@Roles('admin', 'teacher')`，回應加 `Cache-Control: private, no-store`）：`GET ''` 清單、`GET 'search'`（`?q=`，要宣告在 `:id` 之前）、`GET ':id'`、`POST ''`、`PUT ':id'`、`DELETE ':id'`。

- [ ] **Step 1: 加資料表**

`schema.prisma` 新增兩個 model，並在 `Teacher` 加上 `corpusDocuments CorpusDocument[]`：

```prisma
// ============ 語料庫 ============
model CorpusDocument {
  id            Int      @id @default(autoincrement())
  teacherId     Int      @map("teacher_id")
  title         String
  category      String   @default("")
  content       String   @db.Text
  wordCount     Int      @map("word_count")
  sentenceCount Int      @map("sentence_count")
  createdAt     DateTime @default(now()) @map("created_at")
  updatedAt     DateTime @updatedAt @map("updated_at")

  teacher   Teacher          @relation(fields: [teacherId], references: [id], onDelete: Cascade)
  sentences CorpusSentence[]

  @@index([teacherId])
  @@map("corpus_documents")
}

model CorpusSentence {
  id         Int      @id @default(autoincrement())
  documentId Int      @map("document_id")
  orderNum   Int      @map("order_num")
  text       String   @db.Text
  stems      String[]

  document CorpusDocument @relation(fields: [documentId], references: [id], onDelete: Cascade)

  @@index([documentId])
  @@index([stems], type: Gin)
  @@map("corpus_sentences")
}
```

`migration.sql` 手寫（這個專案的 migration 都是手寫 SQL），第一行用註解說明用途，內容要和上面的 model 完全對應：兩個 `CREATE TABLE`、兩個外鍵（`ON DELETE CASCADE`）、`corpus_documents(teacher_id)` 與 `corpus_sentences(document_id)` 的一般索引、`corpus_sentences` 的 `USING GIN ("stems")` 索引。`stems` 欄位型別是 `TEXT[]`。

Run: `npx prisma validate` 然後 `npx prisma generate`
Expected: 兩個指令都成功，沒有 schema 錯誤。

- [ ] **Step 2: 寫失敗的測試**

```ts
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CorpusService } from './corpus.service';

function setup() {
  const docs: any[] = [];
  const sentences: any[] = [];
  const calls: string[] = [];
  const db: any = {
    corpusDocument: {
      findMany: jest.fn(async ({ where }: any) => docs.filter((d) => d.teacherId === where.teacherId)),
      findFirst: jest.fn(async ({ where }: any) => docs.find((d) => d.id === where.id && d.teacherId === where.teacherId) ?? null),
      create: jest.fn(async ({ data }: any) => { const doc = { id: docs.length + 1, updatedAt: new Date(0), ...data }; docs.push(doc); calls.push('doc.create'); return doc; }),
      update: jest.fn(async ({ where, data }: any) => { const doc = docs.find((d) => d.id === where.id); Object.assign(doc, data); calls.push('doc.update'); return doc; }),
      delete: jest.fn(async ({ where }: any) => { docs.splice(docs.findIndex((d) => d.id === where.id), 1); calls.push('doc.delete'); }),
    },
    corpusSentence: {
      deleteMany: jest.fn(async () => { calls.push('sentence.deleteMany'); }),
      createMany: jest.fn(async ({ data }: any) => { sentences.push(...data); calls.push('sentence.createMany'); }),
      findMany: jest.fn(async () => []),
    },
  };
  db.$transaction = jest.fn(async (run: any) => run(db));
  return { service: new CorpusService(db, {} as any), db, docs, sentences, calls };
}
const teacher = { id: 7, role: 'teacher' };
const other = { id: 8, role: 'teacher' };

describe('CorpusService documents', () => {
  it('splits a pasted text into sentences and stores their stems', async () => {
    const { service, sentences, db } = setup();
    const saved = await service.create(teacher, { title: '  Emails  ', category: ' 商務 Email ', content: 'Thank you for your patience. I apologize for the delay.' });
    expect(saved).toMatchObject({ id: 1, title: 'Emails', category: '商務 Email', wordCount: 10, sentenceCount: 2 });
    expect(sentences[1]).toEqual({ documentId: 1, orderNum: 1, text: 'I apologize for the delay.', stems: ['i', 'apologiz', 'for', 'the', 'delai'] });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a blank title', { title: '   ', content: 'One sentence.' }],
    ['a text with no English sentence', { title: 'T', content: '這是中文。\n12345' }],
    ['a text over the limit', { title: 'T', content: 'a '.repeat(150_001) }],
    ['a title over the limit', { title: 'x'.repeat(121), content: 'One sentence.' }],
  ])('refuses %s and writes nothing', async (_name, input) => {
    const { service, calls } = setup();
    await expect(service.create(teacher, input)).rejects.toBeInstanceOf(BadRequestException);
    expect(calls).toEqual([]);
  });

  it('replaces the sentences on edit, inside one transaction, and keeps them when the new text is empty', async () => {
    const { service, calls, db } = setup();
    await service.create(teacher, { title: 'T', content: 'Old sentence.' });
    calls.length = 0;
    const saved = await service.update(teacher, 1, { title: 'T2', content: 'New one. New two.' });
    expect(saved).toMatchObject({ title: 'T2', sentenceCount: 2 });
    expect(calls).toEqual(['doc.update', 'sentence.deleteMany', 'sentence.createMany']);
    expect(db.corpusSentence.deleteMany).toHaveBeenCalledWith({ where: { documentId: 1 } });
    calls.length = 0;
    await expect(service.update(teacher, 1, { title: 'T2', content: '這是中文。' })).rejects.toBeInstanceOf(BadRequestException);
    expect(calls).toEqual([]);
  });

  it('hides another teacher’s documents', async () => {
    const { service } = setup();
    await service.create(teacher, { title: 'Mine', category: 'B', content: 'One sentence here.' });
    await service.create(teacher, { title: 'Mine 2', category: 'A', content: 'Two words.' });
    await expect(service.get(other, 1)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.update(other, 1, { title: 'x', content: 'Y z.' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove(other, 1)).rejects.toBeInstanceOf(NotFoundException);
    expect((await service.list(other)).documents).toEqual([]);
    const mine = await service.list(teacher);
    expect(mine.totals).toEqual({ documents: 2, words: 5 });
    expect(mine.categories).toEqual(['A', 'B']);
    expect((await service.get(teacher, 1)).content).toBe('One sentence here.');
    expect(await service.remove(teacher, 1)).toEqual({ ok: true });
  });
});

describe('CorpusService teacherSearch', () => {
  it('asks the database for sentences holding every query stem, limited to the teacher', async () => {
    const { service, db } = setup();
    db.corpusSentence.findMany.mockResolvedValue([{ text: 'I apologize for the delay.', stems: ['i', 'apologiz', 'for', 'the', 'delai'], document: { title: 'Emails' } }]);
    const result = await service.teacherSearch(teacher, 'Apologized for');
    expect(db.corpusSentence.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { document: { teacherId: { in: [7] } }, stems: { hasEvery: ['apologiz', 'for'] } },
      take: 2001,
    }));
    expect(result.lines[0]).toEqual({ left: 'I', match: 'apologize for', right: 'the delay.', title: 'Emails' });
  });

  it('marks the result as capped when the database had more candidates than the limit', async () => {
    const { service, db } = setup();
    db.corpusSentence.findMany.mockResolvedValue(Array.from({ length: 2001 }, () => ({ text: 'We agree.', stems: ['we', 'agre'], document: { title: 'D' } })));
    expect((await service.teacherSearch(teacher, 'agree')).capped).toBe(true);
  });

  it('refuses an invalid query without touching the database', async () => {
    const { service, db } = setup();
    await expect(service.teacherSearch(teacher, '道歉')).rejects.toBeInstanceOf(BadRequestException);
    expect(db.corpusSentence.findMany).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: 跑測試確認失敗**

Run: `npx jest src/writing/corpus/corpus.service.spec.ts`
Expected: FAIL，找不到 `./corpus.service`。

- [ ] **Step 4: 實作 `CorpusService` 的文件方法與 `searchOwners`**

- 標題、分類先去頭尾空白再檢查長度；內文檢查 `CORPUS_LIMITS.documentChars`；`splitSentences` 結果為空就丟 `BadRequestException`（訊息用繁中，說明內文裡找不到英文句子）。所有檢查都在寫入之前完成。
- `wordCount` 是所有句子的 `tokenizeWords` 字數總和。
- 新增與編輯都包在 `this.prisma.$transaction(async (tx) => …)`；編輯的順序是更新文件、`deleteMany({ where: { documentId } })`、`createMany`。
- 找不到或不是自己的文件一律 `NotFoundException`（查詢條件用 `{ id, teacherId: actor.id }`）。
- `list` 依 `updatedAt` 由新到舊；`categories` 是非空分類去重複後排序。
- `searchOwners(ownerIds, q)`：`parseCorpusQuery` 回 `null` 就丟 `BadRequestException`；`ownerIds` 為空直接回空結果；否則 `corpusSentence.findMany({ where: { document: { teacherId: { in: ownerIds } }, stems: { hasEvery: query.stems } }, orderBy: [{ documentId: 'desc' }, { orderNum: 'asc' }], take: CORPUS_LIMITS.candidates + 1, select: { text: true, stems: true, document: { select: { title: true } } } })`，取前 `candidates` 列交給 `searchRows`，多出來的那一列代表 `truncated`。
- `teacherSearch(actor, q)` 就是 `searchOwners([actor.id], q)`，不寫任何紀錄。

- [ ] **Step 5: 實作 controller 並註冊**

`CorpusController` 的 body DTO 用 `class-validator`（`@IsString()`、`@MaxLength(...)`、分類 `@IsOptional()`），數字用 `CORPUS_LIMITS`。在 `writing.module.ts` 的 `controllers` 加 `CorpusController`、`providers` 加 `CorpusService`。

- [ ] **Step 6: 跑測試確認通過**

Run: `npx jest src/writing` 然後 `npx tsc --noEmit -p tsconfig.json`
Expected: 全部 PASS，型別檢查沒有錯誤。

---

### Task 4: 學生查詢、存取規則、設定開關

**Files:**
- Create: `server/src/writing/corpus/corpus-access.ts`
- Modify: `server/src/writing/corpus/corpus.service.ts`、`server/src/writing/corpus/corpus.controller.ts`
- Modify: `server/src/writing/ai-settings.ts`、`server/src/writing/writing-telemetry.events.ts`、`server/src/exams/exams.service.ts`
- Test: `server/src/writing/corpus/corpus-access.spec.ts`、`server/src/writing/corpus/corpus.service.spec.ts`（追加）、`server/src/writing/ai-settings.spec.ts`（追加）

**Interfaces:**
- Consumes: Task 3 的 `CorpusService.searchOwners`；`PracticeActivitiesService.isPreTest(sessionId: number, examId: number, questionId: number): Promise<boolean>`；`parseAiSettings`；`SessionClassOpenGuard`（`server/src/identity/class-platform`）。
- Produces:
  ```ts
  // corpus-access.ts
  type CorpusSession = { classId: number | null; aiSettingsSnapshot: unknown; exam: { kind: string; createdBy: number; aiSettings: unknown } };
  export function corpusOwnerIds(prisma: Pick<PrismaService, 'teacherClass'>, session: CorpusSession): Promise<number[]>; // 去重複
  export function corpusAvailable(prisma: Pick<PrismaService, 'teacherClass' | 'corpusDocument'>, session: CorpusSession): Promise<boolean>;
  // corpus.service.ts
  studentSearch(sessionId: number, studentId: number, questionId: number, q: string): Promise<CorpusSearchResult>;
  // ai-settings.ts
  WritingAiSettings.corpusEnabled?: boolean; // parseAiSettings 一律回傳布林值，未設定視為 true
  // writing-telemetry.events.ts
  WRITING_TASK_EVENTS.CORPUS_OPEN = 'corpus_open'; CORPUS_CLOSE = 'corpus_close'; CORPUS_SEARCH = 'corpus_search';
  ```
- 路由：`GET /api/writing/sessions/:sessionId/corpus/search?q=...&questionId=...`，`@UseGuards(JwtAuthGuard, RolesGuard, SessionClassOpenGuard)`、`@Roles('student')`、`Cache-Control: private, no-store`。放在 `CorpusController` 以外的第二個 controller class（同一個檔案，`@Controller('api/writing')`），或直接加在 `CorpusController` 並把它的前綴改成 `api/writing`、老師路由改成 `corpus/...`，二擇一，路徑結果必須和這裡與 Task 3 寫的一樣。
- 學生開始作答的回應：`aiSettingsSnapshot` 多一個布林欄位 `corpusAvailable`。

- [ ] **Step 1: 寫失敗的測試**

`corpus-access.spec.ts`：

```ts
import { corpusAvailable, corpusOwnerIds } from './corpus-access';

const db = (teacherIds: number[], documents: number) => ({
  teacherClass: { findMany: jest.fn(async () => teacherIds.map((teacherId) => ({ teacherId }))) },
  corpusDocument: { count: jest.fn(async () => documents) },
}) as any;
const session = (over: any = {}) => ({ classId: 3, aiSettingsSnapshot: null, exam: { kind: 'practice', createdBy: 1, aiSettings: null }, ...over });

describe('corpusOwnerIds', () => {
  it('joins the class teachers with the set’s creator, without repeats', async () => {
    const store = db([7, 8, 1], 0);
    expect((await corpusOwnerIds(store, session())).sort()).toEqual([1, 7, 8]);
    expect(store.teacherClass.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { classId: 3 } }));
  });
  it('falls back to the creator when the attempt has no class or the class has no teacher', async () => {
    const noClass = db([7], 0);
    expect(await corpusOwnerIds(noClass, session({ classId: null }))).toEqual([1]);
    expect(noClass.teacherClass.findMany).not.toHaveBeenCalled();
    expect(await corpusOwnerIds(db([], 0), session())).toEqual([1]);
  });
});

describe('corpusAvailable', () => {
  it('is true for a practice set whose owners have at least one document', async () => {
    const store = db([7], 2);
    expect(await corpusAvailable(store, session())).toBe(true);
    expect(store.corpusDocument.count).toHaveBeenCalledWith({ where: { teacherId: { in: [7, 1] } } });
  });
  it('is false for an assessment, without asking the database', async () => {
    const store = db([7], 2);
    expect(await corpusAvailable(store, session({ exam: { kind: 'assessment', createdBy: 1, aiSettings: null } }))).toBe(false);
    expect(store.corpusDocument.count).not.toHaveBeenCalled();
  });
  it('is false when no owner has a document', async () => {
    expect(await corpusAvailable(db([7], 0), session())).toBe(false);
  });
  it('follows the switch frozen in the attempt, not the live set', async () => {
    const off = { revisionLimit: 1, scoreLimit: 1, revisionPrompts: [''], scorePrompt: '', feedbackLanguage: 'en-zh', corpusEnabled: false };
    expect(await corpusAvailable(db([7], 2), session({ aiSettingsSnapshot: off }))).toBe(false);
    expect(await corpusAvailable(db([7], 2), session({ aiSettingsSnapshot: null, exam: { kind: 'practice', createdBy: 1, aiSettings: off } }))).toBe(false);
    expect(await corpusAvailable(db([7], 2), session({ aiSettingsSnapshot: { ...off, corpusEnabled: true }, exam: { kind: 'practice', createdBy: 1, aiSettings: off } }))).toBe(true);
  });
});
```

`ai-settings.spec.ts` 追加：

```ts
it('keeps the corpus switch and treats a missing one as on', () => {
  const base = { revisionLimit: 1, scoreLimit: 1, revisionPrompts: [''], scorePrompt: '', feedbackLanguage: 'en-zh' };
  expect(parseAiSettings(base).corpusEnabled).toBe(true);
  expect(parseAiSettings({ ...base, corpusEnabled: false }).corpusEnabled).toBe(false);
  expect(parseAiSettings(null).corpusEnabled).toBe(true);
  expect(() => parseAiSettings({ ...base, corpusEnabled: 'no' })).toThrow();
});
```

`corpus.service.spec.ts` 追加（檔案開頭的 import 補上 `ForbiddenException`；這一組測試用自己的假資料庫，`CorpusService` 第二個參數傳 `{ isPreTest }`）：

```ts
describe('CorpusService studentSearch', () => {
  function student(over: any = {}) {
    const events: any[] = [];
    const session = { id: 9, studentId: 5, examId: 4, classId: 3, status: 'in_progress', aiSettingsSnapshot: null,
      exam: { id: 4, kind: 'practice', createdBy: 1, aiSettings: null }, ...over.session };
    const db: any = {
      examSession: { findUnique: jest.fn(async () => (over.missing ? null : session)) },
      question: { findFirst: jest.fn(async () => (over.question === null ? null : { id: 22, type: 'email_writing', ...over.question })) },
      teacherClass: { findMany: jest.fn(async () => [{ teacherId: 7 }]) },
      corpusDocument: { count: jest.fn(async () => over.documents ?? 1) },
      corpusSentence: { findMany: jest.fn(async () => [{ text: 'We apologize for the delay.', stems: ['we', 'apologiz', 'for', 'the', 'delai'], document: { title: 'Emails' } }]) },
      writingEvent: { create: jest.fn(async ({ data }: any) => { events.push(data); }) },
    };
    const isPreTest = jest.fn(async () => over.preTest ?? false);
    return { service: new CorpusService(db, { isPreTest } as any), db, events, isPreTest };
  }

  it('searches the class teachers’ and the creator’s documents and logs the search', async () => {
    const { service, db, events, isPreTest } = student();
    const result = await service.studentSearch(9, 5, 22, 'apologize');
    expect(result.total).toBe(1);
    expect(db.corpusSentence.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { document: { teacherId: { in: [7, 1] } }, stems: { hasEvery: ['apologiz'] } },
    }));
    expect(isPreTest).toHaveBeenCalledWith(9, 4, 22);
    expect(db.question.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 22, examId: 4 } }));
    expect(events).toEqual([{ sessionId: 9, questionId: 22, eventType: 'corpus_search', payload: { query: 'apologize', matches: 1, capped: false } }]);
  });

  it('answers 404 for an unknown attempt', async () => {
    await expect(student({ missing: true }).service.studentSearch(9, 5, 22, 'apologize')).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each([
    ['another student’s attempt', { session: { studentId: 6 } }],
    ['an assessment', { session: { exam: { id: 4, kind: 'assessment', createdBy: 1, aiSettings: null } } }],
    ['an attempt that is not in progress', { session: { status: 'submitted' } }],
    ['a question from another set', { question: null }],
    ['a Chinese writing question', { question: { type: 'chinese_writing' } }],
    ['the pre-test activity', { preTest: true }],
    ['a set with the corpus switched off', { session: { aiSettingsSnapshot: { revisionLimit: 1, scoreLimit: 1, revisionPrompts: [''], scorePrompt: '', feedbackLanguage: 'en-zh', corpusEnabled: false } } }],
    ['owners with no document', { documents: 0 }],
  ])('refuses %s with 403 and logs nothing', async (_name, over) => {
    const { service, db, events } = student(over);
    await expect(service.studentSearch(9, 5, 22, 'apologize')).rejects.toBeInstanceOf(ForbiddenException);
    expect(db.corpusSentence.findMany).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it('answers 400 for an invalid query and logs nothing', async () => {
    const { service, events } = student();
    await expect(service.studentSearch(9, 5, 22, 'sorry 4 u')).rejects.toBeInstanceOf(BadRequestException);
    expect(events).toEqual([]);
  });

  it('still returns the result when the log cannot be written', async () => {
    const { service, db } = student();
    db.writingEvent.create.mockRejectedValue(new Error('db down'));
    expect((await service.studentSearch(9, 5, 22, 'apologize')).total).toBe(1);
  });
});
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `npx jest src/writing/corpus src/writing/ai-settings.spec.ts`
Expected: FAIL，`./corpus-access` 不存在、`studentSearch` 不存在、`corpusEnabled` 未回傳。

- [ ] **Step 3: 實作**

- `ai-settings.ts`：型別加 `corpusEnabled?: boolean`；有設定但不是布林值時走現有的格式錯誤；回傳物件加 `corpusEnabled: settings.corpusEnabled !== false`（`value == null` 的那個提早回傳也要帶 `true`）。
- `writing-telemetry.events.ts`：加三個常數。
- `corpus-access.ts`：`corpusOwnerIds` 在 `classId` 為 `null` 時不查資料庫，結果是「班級老師在前、建立者在後、去重複」；`corpusAvailable` 依序檢查 `exam.kind === 'practice'`、`parseAiSettings(session.aiSettingsSnapshot ?? session.exam.aiSettings).corpusEnabled`、`corpusDocument.count({ where: { teacherId: { in: owners } } }) > 0`，前兩項不成立就不查資料庫。
- `CorpusService.studentSearch`：`examSession.findUnique({ where: { id }, include: { exam: true } })`；不存在丟 `NotFoundException`；其餘規則依測試表的順序檢查，全部丟 `ForbiddenException`（訊息繁中）；前測用注入的 `PracticeActivitiesService.isPreTest`；通過後 `searchOwners(owners, q)`；紀錄用 `writingEvent.create`，失敗只記 log（`Logger.warn`）不影響回應。
- 學生路由：`questionId` 用 `@Query('questionId', ParseIntPipe)`，`q` 用 `@Query('q')`（缺少時當空字串）。
- `exams.service.ts`：在組出 `studentSession` 的那一行（搜尋 `feedbackLanguage: settings.feedbackLanguage`）把 `corpusAvailable: await corpusAvailable(this.prisma, session)` 加進 `aiSettingsSnapshot`。`server/src/exams/` 底下開始作答的既有測試若用假造的 prisma，補上 `teacherClass.findMany` 與 `corpusDocument.count`。

- [ ] **Step 4: 跑測試確認通過**

Run: `npx jest` 然後 `npx tsc --noEmit -p tsconfig.json`
Expected: 後端全部測試 PASS（包含原有的），型別檢查沒有錯誤。

---

### Task 5: 前端共用查詢面板

**Files:**
- Create: `client/src/utils/corpus.ts`、`client/src/components/CorpusSearchPanel.tsx`、`client/src/components/CorpusSearchPanel.css`
- Modify: `client/src/api.ts`
- Test: `client/src/utils/corpus.test.ts`、`client/src/components/CorpusSearchPanel.test.ts`

**Interfaces:**
- Consumes: Task 3、Task 4 的路由與 `CorpusSearchResult` 的 JSON 形狀。
- Produces:
  ```ts
  // utils/corpus.ts
  export const CORPUS_LIMITS = { documentChars: 300_000, titleChars: 120, categoryChars: 40, queryChars: 60, queryWords: 5 } as const;
  export type Collocate = { word: string; count: number };
  export type CorpusLine = { left: string; match: string; right: string; title: string };
  export type CorpusSearchResult = { query: string; total: number; capped: boolean; before: Collocate[]; after: Collocate[]; lines: CorpusLine[] };
  export type CorpusDocumentSummary = { id: number; title: string; category: string; wordCount: number; sentenceCount: number; updatedAt: string };
  export function cleanCorpusQuery(raw: string): string | null;   // 規則與後端 parseCorpusQuery 相同；回傳整理後的字串或 null
  export function collocateQuery(query: string, word: string, side: 'before' | 'after'): string | null; // 超過 5 個字回 null
  export type CorpusPanelState =
    | { status: 'idle' } | { status: 'loading'; query: string } | { status: 'invalid' }
    | { status: 'error'; query: string } | { status: 'done'; result: CorpusSearchResult };
  export type CorpusLabels = { title: string; placeholder: string; search: string; close: string; before: string; after: string;
    collocates: string; examples: (shown: number, total: number, capped: boolean) => string; empty: string; invalid: string;
    error: string; retry: string; loading: string; idle: string; noNeighbours: string };
  // components/CorpusSearchPanel.tsx
  export function CorpusResultView(props: { state: CorpusPanelState; labels: CorpusLabels; onPick?: (query: string) => void; onRetry?: () => void }): JSX.Element;
  export default function CorpusSearchPanel(props: { search: (query: string) => Promise<CorpusSearchResult>; labels: CorpusLabels;
    onClose?: () => void; initialState?: CorpusPanelState; initialQuery?: string }): JSX.Element;
  // api.ts
  export const corpusApi = {
    search: (sessionId: number, questionId: number, q: string) => api.get(`/writing/sessions/${sessionId}/corpus/search`, { params: { q, questionId } }),
    trial: (q: string) => api.get('/writing/corpus/search', { params: { q } }),
    list: () => api.get('/writing/corpus'),
    get: (id: number) => api.get(`/writing/corpus/${id}`),
    create: (body: { title: string; category?: string; content: string }) => api.post('/writing/corpus', body),
    update: (id: number, body: { title: string; category?: string; content: string }) => api.put(`/writing/corpus/${id}`, body),
    remove: (id: number) => api.delete(`/writing/corpus/${id}`),
  };
  ```

- [ ] **Step 1: 寫失敗的測試**

`corpus.test.ts`：

```ts
import { describe, expect, it } from 'vitest';
import { cleanCorpusQuery, collocateQuery } from './corpus';

describe('cleanCorpusQuery', () => {
  it('tidies a valid query', () => {
    expect(cleanCorpusQuery('  Apologize   FOR ')).toBe('Apologize FOR');
    expect(cleanCorpusQuery('don’t')).toBe('don’t');
  });
  it.each(['', '   ', '道歉', 'sorry 4 u', 'apologize!', 'a b c d e f', 'x'.repeat(61), "'", '-'])('rejects %j', (raw) => {
    expect(cleanCorpusQuery(raw)).toBeNull();
  });
});

describe('collocateQuery', () => {
  it('puts a word that comes before in front, and one that comes after behind', () => {
    expect(collocateQuery('apologize', 'sincerely', 'before')).toBe('sincerely apologize');
    expect(collocateQuery('apologize', 'for', 'after')).toBe('apologize for');
  });
  it('gives up when the phrase would pass five words', () => {
    expect(collocateQuery('a b c d e', 'f', 'after')).toBeNull();
  });
});
```

`CorpusSearchPanel.test.ts`（照 `WritingExamWorkspace.test.ts` 的寫法，用 `React.createElement` 與 `renderToStaticMarkup`）：

```ts
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import CorpusSearchPanel, { CorpusResultView } from './CorpusSearchPanel';
import type { CorpusLabels, CorpusPanelState } from '../utils/corpus';

const labels: CorpusLabels = { title: 'Corpus', placeholder: 'Type a word', search: 'Search', close: 'Close', before: 'Before', after: 'After',
  collocates: 'Common neighbours', examples: (shown, total, capped) => `${shown}/${capped ? '1000+' : total}`, empty: 'EMPTY', invalid: 'INVALID',
  error: 'ERROR', retry: 'Retry', loading: 'LOADING', idle: 'IDLE', noNeighbours: 'NONE' };
const view = (state: CorpusPanelState) => renderToStaticMarkup(React.createElement(CorpusResultView, { state, labels, onPick: () => undefined, onRetry: () => undefined }));
const done = (over = {}): CorpusPanelState => ({ status: 'done', result: { query: 'apologize', total: 2, capped: false,
  before: [{ word: 'sincerely', count: 1 }], after: [{ word: 'for', count: 2 }],
  lines: [{ left: 'I sincerely', match: 'apologize', right: 'for the delay.', title: 'Email <A>' }], ...over } });

describe('CorpusResultView', () => {
  it('shows neighbours as buttons with counts and each example with its source', () => {
    const html = view(done());
    expect(html).toContain('Common neighbours');
    expect(html).toMatch(/<button[^>]*>sincerely<\/button>|<button[^>]*>sincerely\s*<span/);
    expect(html).toContain('for');
    expect(html).toContain('2');
    expect(html).toContain('<mark');
    expect(html).toContain('apologize');
    expect(html).toContain('Email &lt;A&gt;');
    expect(html).toContain('1/2');
  });
  it('says when the count was capped', () => {
    expect(view(done({ total: 1000, capped: true }))).toContain('1/1000+');
  });
  it('shows a placeholder instead of an empty neighbour list', () => {
    expect(view(done({ before: [] }))).toContain('NONE');
  });
  it.each([
    [{ status: 'idle' }, 'IDLE'], [{ status: 'loading', query: 'x' }, 'LOADING'], [{ status: 'invalid' }, 'INVALID'],
    [{ status: 'done', result: { query: 'x', total: 0, capped: false, before: [], after: [], lines: [] } }, 'EMPTY'],
  ] as [CorpusPanelState, string][])('covers the %j state', (state, text) => {
    expect(view(state)).toContain(text);
  });
  it('offers a retry after an error and announces loading politely', () => {
    const error = view({ status: 'error', query: 'x' });
    expect(error).toContain('role="alert"');
    expect(error).toContain('Retry');
    expect(view({ status: 'loading', query: 'x' })).toContain('role="status"');
  });
});

describe('CorpusSearchPanel', () => {
  it('renders a labelled search box, the query limit and a close button', () => {
    const html = renderToStaticMarkup(React.createElement(CorpusSearchPanel, { search: async () => { throw new Error('unused'); }, labels, onClose: () => undefined, initialQuery: 'apologize' }));
    expect(html).toMatch(/maxlength="60"/i);
    expect(html).toContain('value="apologize"');
    expect(html).toContain('aria-label="Close"');
    expect(html).toContain('Search');
    expect(html).toContain('IDLE');
  });
  it('leaves out the close button when there is nothing to close', () => {
    expect(renderToStaticMarkup(React.createElement(CorpusSearchPanel, { search: async () => { throw new Error('unused'); }, labels }))).not.toContain('aria-label="Close"');
  });
});
```

- [ ] **Step 2: 跑測試確認失敗**

Run: `npx vitest run src/utils/corpus.test.ts src/components/CorpusSearchPanel.test.ts`
Expected: FAIL，模組不存在。

- [ ] **Step 3: 實作**

- `cleanCorpusQuery`：去頭尾空白、連續空白併成一個；空字串、超過 60 字元、不符合 `/^[A-Za-z'’\- ]+$/`、用 `/[A-Za-z]+(?:['’-][A-Za-z]+)*/g` 取出的字數為 0 或超過 5，都回 `null`。
- `CorpusResultView`：純呈現。搭配詞每個是 `<button type="button">`，文字是該詞，次數放在旁邊；按下呼叫 `onPick(collocateQuery(...))`，回 `null` 時按鈕停用。例句一筆一列，三欄排版讓關鍵詞對齊中央（左欄靠右、右欄靠左），關鍵詞用 `<mark>`；窄螢幕改成一般換行。出處標題以小字放在例句下方。文字一律以 React 文字節點輸出，不用 `dangerouslySetInnerHTML`。
- `CorpusSearchPanel`：`<form>` 內一個 `<input maxLength={60}>`（`aria-label` 用 `labels.placeholder`）與送出按鈕；送出時先 `cleanCorpusQuery`，`null` 就進 `invalid` 狀態不發請求；請求失敗進 `error`，重試用同一個查詢字串；請求回傳 400 視為 `invalid`。每次送出遞增一個序號，回應回來時序號不是最新的就丟棄，避免較慢的舊回應蓋掉新結果。`onPick` 會把輸入框改成新查詢並立刻送出。`onClose` 有值才顯示關閉鈕（`aria-label={labels.close}`）。
- CSS 用現有變數（參考 `client/src/components/PracticeScaffoldPanel` 與 `exam-assistance-panel` 的樣式），例句區塊限制最大高度並可捲動。

- [ ] **Step 4: 跑測試確認通過**

Run: `npx vitest run src/utils/corpus.test.ts src/components/CorpusSearchPanel.test.ts`
Expected: PASS。

---

### Task 6: 寫作區接上語料庫

**Files:**
- Modify: `client/src/components/WritingExamWorkspace.tsx`、`client/src/pages/student/WritingPracticeRoom.tsx`
- Modify: `client/src/hooks/useWritingTaskTelemetry.ts`、`client/src/writing/writingTelemetryEvents.ts`、`client/src/i18n/studentMessages.ts`
- Test: `client/src/components/WritingExamWorkspace.test.ts`（追加）、`client/src/i18n/studentMessages.test.ts`（追加）

**Interfaces:**
- Consumes: Task 5 的 `CorpusSearchPanel`、`CorpusLabels`、`CorpusSearchResult`、`corpusApi.search`；Task 4 的 `session.aiSettingsSnapshot.corpusAvailable`。
- Produces:
  - `WritingExamWorkspace` 新增 props：`corpusSearch?: (query: string) => Promise<CorpusSearchResult>`、`onCorpusOpen?: () => void`、`onCorpusClose?: () => void`。
  - `useWritingTaskTelemetry` 回傳值新增 `openCorpus(): void`、`closeCorpus(): void`。
  - `WRITING_TASK_EVENTS` 新增 `CORPUS_OPEN: 'corpus_open'`、`CORPUS_CLOSE: 'corpus_close'`、`CORPUS_SEARCH: 'corpus_search'`。
  - `studentMessages` 兩種語言都新增 `corpus` 區塊，key：`button`、`title`、`placeholder`、`search`、`close`、`collocates`、`before`、`after`、`examples`、`examplesCapped`、`empty`、`invalid`、`error`、`retry`、`loading`、`idle`、`noNeighbours`。

- [ ] **Step 1: 寫失敗的測試**

`WritingExamWorkspace.test.ts` 追加。沿用檔案裡的 `renderWorkspace` 寫法，另寫一個可以傳入額外 props 的版本 `renderWith(extra)`（基本 props 與 `renderWorkspace` 相同，`mode` 預設 `'practice'`）：

```ts
const corpusSearch = async () => ({ query: '', total: 0, capped: false, before: [], after: [], lines: [] });

describe('corpus button', () => {
  it('appears in the practice toolbar when the room hands over a search function', () => {
    expect(renderWith({ corpusSearch })).toContain('data-corpus-toggle');
  });
  it.each([
    ['there is no search function', {}],
    ['the workspace is in exam mode', { corpusSearch, mode: 'exam' }],
    ['the answer is read-only', { corpusSearch, readOnly: true }],
    ['the EFL support panel replaces the toolbar', { corpusSearch, practiceSupport: React.createElement('div') }],
  ])('is hidden when %s', (_name, extra) => {
    expect(renderWith(extra)).not.toContain('data-corpus-toggle');
  });
  it('starts closed', () => {
    const html = renderWith({ corpusSearch });
    const button = html.match(/<button[^>]*data-corpus-toggle[^>]*>/)?.[0] ?? '';
    expect(button).toContain('aria-expanded="false"');
    expect(html).not.toContain('corpus-search-panel');
  });
});
```

（`corpus-search-panel` 是 Task 5 面板最外層元素的 class，名稱要一致。）

`studentMessages.test.ts` 追加：

```ts
it('has every corpus string in both languages, without an em dash', () => {
  const keys = ['button', 'title', 'placeholder', 'search', 'close', 'collocates', 'before', 'after', 'examples', 'examplesCapped',
    'empty', 'invalid', 'error', 'retry', 'loading', 'idle', 'noNeighbours'];
  for (const locale of ['zh-TW', 'en'] as const)
    for (const key of keys) {
      const text = getStudentString(locale, `corpus.${key}`, { shown: 50, total: 43 });
      expect(text).not.toBe(`corpus.${key}`);
      expect(text.trim()).not.toBe('');
      expect(text).not.toContain('—');
    }
  expect(getStudentString('zh-TW', 'corpus.button')).toBe('語料庫');
  expect(getStudentString('en', 'corpus.button')).toBe('Corpus');
  expect(getStudentString('zh-TW', 'corpus.empty')).toBe('語料庫裡找不到這個詞，請檢查拼字，或改查較短的片語');
});
```

（先看 `getStudentString` 找不到 key 時回傳什麼，若不是回傳路徑字串，把第一個 `expect` 改成對應的判斷。）

- [ ] **Step 2: 跑測試確認失敗**

Run: `npx vitest run src/components/WritingExamWorkspace.test.ts src/i18n/studentMessages.test.ts`
Expected: FAIL，沒有 `data-corpus-toggle`、沒有 `corpus.*` 文字。

- [ ] **Step 3: 實作文字與事件**

- `studentMessages.ts` 兩種語言加入 `corpus` 區塊。`examples` 用 `{shown}`、`{total}` 變數（繁中「例句（顯示 {shown} 筆，共 {total} 筆）」），`examplesCapped` 是超過上限的版本（繁中「例句（顯示 {shown} 筆，超過 1000 筆）」）。`idle` 說明可以查單字或片語、會一併找出不同詞形。
- `writingTelemetryEvents.ts` 加三個常數，值與後端相同。

- [ ] **Step 4: 實作 telemetry**

`useWritingTaskTelemetry` 新增 `openCorpus`、`closeCorpus`，直接呼叫 `enqueueEvent`，**不可以呼叫 `openZone` 或 `closeActiveZone`**，也不可以動 `activeZoneRef`、`zoneStartedAtRef`。`openCorpus` 記下開啟時間並送出 `{ questionId, eventType: 'corpus_open' }`；`closeCorpus` 送出 `{ questionId, eventType: 'corpus_close', payload: { durationMs } }`，沒有開啟紀錄時不送。切換題目或卸載時若語料庫還開著，補送一次 `corpus_close`。

- [ ] **Step 5: 實作 `WritingExamWorkspace`**

- 新增一個獨立的 `corpusOpen` state。切換它的函式只做三件事：改 `corpusOpen`、呼叫 `onCorpusOpen` 或 `onCorpusClose`。**不可以**動 `openHintLevel`、`aiPanel`，也不可以呼叫 `onHintClose`、`onFeedbackPanelClose`。反過來，`toggleHint`、`prepareAiRequest`、`openFeedbackPanel` 也不可以動 `corpusOpen`。
- 按鈕放在 `exam-ai-actions` 裡、AI 按鈕之後，樣式與 AI 按鈕相同（`btn btn-secondary btn-sm exam-ai-btn exam-ai-btn--outline`），帶 `data-corpus-toggle`、`aria-expanded`、文字 `tr('corpus.button')`。顯示條件：現有工具列的條件（`isPractice && !readOnly && !practiceSupport`）加上 `corpusSearch` 有值。
- 右側 `<aside className="exam-assistance-panel">` 的顯示條件改成 `isPractice && (activeHint || aiPanel || corpusOpen)`；語料庫面板排在提示與 AI 回饋之後，`CorpusSearchPanel` 的 `onClose` 接上面的切換函式，`labels` 由 `tr('corpus.*')` 組成。只有語料庫開著時，`aria-label` 用 `tr('corpus.title')`。

- [ ] **Step 6: 實作 `WritingPracticeRoom`**

傳給 `WritingExamWorkspace`：

```tsx
corpusSearch={session?.aiSettingsSnapshot?.corpusAvailable && !locked && !toolkit && !item?.preTest && q.type !== 'chinese_writing'
  ? (text: string) => corpusApi.search(session.id, q.id, text).then((r) => r.data)
  : undefined}
onCorpusOpen={telemetry.openCorpus}
onCorpusClose={telemetry.closeCorpus}
```

`session` 的型別加上 `aiSettingsSnapshot.corpusAvailable?: boolean`。

- [ ] **Step 7: 跑測試確認通過**

Run: `npx vitest run` 然後 `npx tsc -b`
Expected: 前端全部測試 PASS（包含原有的），型別檢查沒有錯誤。

---

### Task 7: 老師的語料庫頁、選單、練習卷開關

**Files:**
- Create: `client/src/pages/teacher/CorpusManagement.tsx`、`client/src/i18n/teacher/corpus.ts`、`client/src/utils/corpusFile.ts`
- Modify: `client/src/i18n/teacherMessages.ts`、`client/src/pages/teacher/TeacherDashboard.tsx`
- Modify: `speaking/packages/ui/src/staff-navigation.ts`、`speaking/packages/ui/src/staff-navigation.test.ts`
- Modify: `client/src/components/WritingAiSettingsFields.tsx`、`client/src/utils/writingAiSettings.ts`
- Test: `client/src/utils/corpusFile.test.ts`、`client/src/pages/teacher/CorpusManagement.test.ts`、`client/src/components/WritingAiSettingsFields.test.ts`（追加）、`speaking/packages/ui/src/staff-navigation.test.ts`（修改）

**Interfaces:**
- Consumes: Task 5 的 `corpusApi`、`CorpusSearchPanel`、`CorpusLabels`、`CorpusDocumentSummary`、`CORPUS_LIMITS`。
- Produces:
  ```ts
  // utils/corpusFile.ts
  export function corpusFileKind(name: string): 'txt' | 'docx' | null;         // 依副檔名，不分大小寫
  export function readCorpusFile(file: File): Promise<string>;                   // 不支援的副檔名丟 Error('unsupported')
  // pages/teacher/CorpusManagement.tsx
  export type CorpusListState = { status: 'loading' } | { status: 'error' }
    | { status: 'ready'; documents: CorpusDocumentSummary[]; totals: { documents: number; words: number }; categories: string[] };
  export function CorpusList(props: { state: CorpusListState; text: (key: string, vars?: Record<string, string | number>) => string;
    onAdd: () => void; onEdit: (id: number) => void; onDelete: (doc: CorpusDocumentSummary) => void; onRetry: () => void }): JSX.Element;
  export default function CorpusManagement(): JSX.Element;
  // utils/writingAiSettings.ts
  WritingAiSettings.corpusEnabled?: boolean;
  ```

- [ ] **Step 1: 寫失敗的測試**

`speaking/packages/ui/src/staff-navigation.test.ts`：把濾掉的 key 從 `['materials', 'review']` 改成 `['materials', 'review', 'corpus']`，並在同一個測試裡加：

```ts
expect(w[2]?.items.map((i) => i.key)).toEqual(['exams', 'questions', 'publications', 'corpus']);
expect(w[2]?.items[3]?.label).toBe(locale === 'en' ? 'Corpus' : locale === 'vi' ? 'Kho ngữ liệu' : '語料庫');
```

另加一個測試：

```ts
it('keeps the corpus away from viewers and from Speaking', () => {
  expect(staffNavigation('zh-TW', 'viewer', 'writing').flatMap((g) => g.items).some((i) => i.key === 'corpus')).toBe(false);
  expect(staffNavigation('zh-TW', 'ADMIN', 'speaking').flatMap((g) => g.items).some((i) => i.key === 'corpus')).toBe(false);
});
```

`client/src/utils/corpusFile.test.ts`：

```ts
import { describe, expect, it } from 'vitest';
import { corpusFileKind, readCorpusFile } from './corpusFile';

describe('corpus file import', () => {
  it('recognises text and Word files by extension, whatever the case', () => {
    expect(corpusFileKind('essay.txt')).toBe('txt');
    expect(corpusFileKind('Essay.DOCX')).toBe('docx');
    expect(corpusFileKind('essay.doc')).toBeNull();
    expect(corpusFileKind('essay.pdf')).toBeNull();
    expect(corpusFileKind('essay')).toBeNull();
  });
  it('reads a text file as it is', async () => {
    expect(await readCorpusFile(new File(['Dear Ms. Chen,\nThank you.'], 'a.txt'))).toBe('Dear Ms. Chen,\nThank you.');
  });
  it('refuses other files', async () => {
    await expect(readCorpusFile(new File(['x'], 'a.pdf'))).rejects.toThrow('unsupported');
  });
});
```

`client/src/pages/teacher/CorpusManagement.test.ts`：

```ts
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CorpusList, type CorpusListState } from './CorpusManagement';
import { getTeacherString } from '../../i18n/teacherMessages';

const text = (key: string, vars?: Record<string, string | number>) => getTeacherString('zh-TW', `corpus.${key}`, vars);
const view = (state: CorpusListState) => renderToStaticMarkup(React.createElement(CorpusList, { state, text,
  onAdd: () => undefined, onEdit: () => undefined, onDelete: () => undefined, onRetry: () => undefined }));

describe('CorpusList', () => {
  it('lists each document with its numbers and both actions', () => {
    const html = view({ status: 'ready', totals: { documents: 1, words: 1234 }, categories: ['商務 Email'],
      documents: [{ id: 3, title: 'Reply <emails>', category: '商務 Email', wordCount: 1234, sentenceCount: 87, updatedAt: '2026-12-19T03:00:00.000Z' }] });
    expect(html).toContain('Reply &lt;emails&gt;');
    expect(html).toContain('商務 Email');
    expect(html).toContain('1,234');
    expect(html).toContain('87');
    expect(html).toContain(text('edit'));
    expect(html).toContain(text('delete'));
  });
  it('invites the first upload when the corpus is empty', () => {
    const html = view({ status: 'ready', totals: { documents: 0, words: 0 }, categories: [], documents: [] });
    expect(html).toContain(text('emptyTitle'));
    expect(html).toContain(text('add'));
    expect(html).not.toContain('<table');
  });
  it('shows loading and error states', () => {
    expect(view({ status: 'loading' })).toContain('role="status"');
    const error = view({ status: 'error' });
    expect(error).toContain('role="alert"');
    expect(error).toContain(text('retry'));
  });
});

describe('corpus page strings', () => {
  it('exist in both languages without an em dash', () => {
    for (const locale of ['zh-TW', 'en'] as const)
      for (const key of ['title', 'add', 'edit', 'delete', 'retry', 'emptyTitle', 'emptyBody', 'fieldTitle', 'fieldCategory', 'fieldContent',
        'chooseFile', 'fileUnsupported', 'tooLong', 'noSentences', 'saved', 'deleteConfirm', 'trialTitle', 'trialHelp', 'colTitle', 'colCategory',
        'colWords', 'colSentences', 'colUpdated', 'totals', 'loadError', 'saveError']) {
        const value = getTeacherString(locale, `corpus.${key}`, { count: 2, words: 10, sentences: 3, title: 'T', limit: '300,000' });
        expect(value.trim()).not.toBe('');
        expect(value).not.toBe(`corpus.${key}`);
        expect(value).not.toContain('—');
      }
  });
});
```

（同樣先確認 `getTeacherString` 找不到 key 時的回傳值，必要時調整判斷。）

`WritingAiSettingsFields.test.ts` 追加（沿用檔案裡既有的渲染方式，針對練習卷設定區塊）：

```ts
it('offers the corpus switch on practice sets, on by default, with the note on when it takes effect', () => {
  // renderPracticeFields：檔案裡渲染練習卷欄位的既有輔助函式；沒有就照既有測試寫一個，參數是要覆蓋的設定值
  const box = (html: string) => html.match(/<input[^>]*id="ai-corpus-enabled"[^>]*>/)?.[0] ?? '';
  const html = renderPracticeFields({});
  expect(box(html)).toContain('type="checkbox"');
  expect(box(html)).toContain('checked');
  expect(html).toContain('重新發布後才開始的作答');
  expect(box(renderPracticeFields({ corpusEnabled: false }))).toContain('type="checkbox"');
  expect(box(renderPracticeFields({ corpusEnabled: false }))).not.toContain('checked');
});
```

- [ ] **Step 2: 跑測試確認失敗**

Run（`client/`）：`npx vitest run src/utils/corpusFile.test.ts src/pages/teacher/CorpusManagement.test.ts src/components/WritingAiSettingsFields.test.ts`
Run（`speaking/packages/ui/`）：`npx vitest run src/staff-navigation.test.ts`
Expected: 兩邊都 FAIL。

- [ ] **Step 3: 選單與路由**

- `staff-navigation.ts` 的 `exams` 群組，在 `publications` 之後、`materials` 之前加上 `...(!speaking ? [item('corpus', t('語料庫', 'Corpus', 'Kho ngữ liệu'))] : [])`。這個陣列本來就只在 `staff` 為真時才有內容，所以檢視者看不到。
- `TeacherDashboard.tsx`：`const CorpusManagement = React.lazy(() => import('./CorpusManagement'));`，路由 `<Route path="corpus" element={role === 'admin' || role === 'teacher' ? <CorpusManagement /> : <DashboardOverview />} />`。

- [ ] **Step 4: 文字與檔案讀取**

- `client/src/i18n/teacher/corpus.ts` 照 `client/src/i18n/teacher/system.ts` 的格式匯出 `corpusMessages`（`zh-TW` 與 `en`），在 `teacherMessages.ts` 兩種語言各加 `corpus: corpusMessages[...]`。`noSentences` 的繁中是「內文裡找不到英文句子，請確認貼上的是英文文章」；`tooLong` 帶 `{limit}`；`saved` 帶 `{sentences}`（例如「已儲存，共切出 {sentences} 句」）；`deleteConfirm` 帶 `{title}`；`totals` 帶 `{count}` 與 `{words}`；`trialHelp` 說明這裡看到的就是學生會看到的結果，而且試查不會留下紀錄。
- `readCorpusFile`：`txt` 用 `file.text()`；`docx` 用 `await import('mammoth/mammoth.browser')` 的 `extractRawText({ arrayBuffer })`（寫法照 `QuestionManagement.tsx` 的 Word 匯入）。

- [ ] **Step 5: 語料庫頁**

`CorpusManagement.tsx`：

- 進頁面呼叫 `corpusApi.list()`，狀態交給 `CorpusList` 呈現。`CorpusList` 在有資料時用 `<table>`（欄位：標題、分類、字數、句數、更新日期、動作），上方顯示 `totals`，數字用 `toLocaleString('en-US')`，日期用現有後台頁面的日期格式函式。
- 「新增語料」與「編輯」開同一個表單（同頁展開或沿用後台現有的對話框元件，擇一，照 `QuestionManagement.tsx` 的做法）：標題 `maxLength=120`、分類 `maxLength=40` 並用 `<datalist>` 提示 `categories`、內文 `<textarea>`、選擇檔案（`accept=".txt,.docx"`）。選檔後把內容填進文字框，不自動儲存；不支援的檔案顯示 `fileUnsupported`。內文下方顯示目前字元數與上限，超過 `CORPUS_LIMITS.documentChars` 時顯示 `tooLong` 並停用儲存。編輯時先 `corpusApi.get(id)` 取回內文。
- 儲存成功用 `useToast` 顯示 `saved`，重新載入清單。後端回 400 時把後端的訊息顯示在表單裡，其他錯誤顯示 `saveError`，表單內容保留。
- 刪除用 `useConfirm`，文字是 `deleteConfirm`。
- 清單下方是「試查」區塊：`CorpusSearchPanel`，`search` 接 `corpusApi.trial`，不傳 `onClose`；`labels` 由老師端文字組成（`corpus.ts` 要包含面板需要的文字）。沒有任何語料時不顯示試查。
- 樣式沿用後台現有 class（`card`、`form-input`、`form-label`、`btn btn-primary`、`btn btn-secondary`、`alert`、`spinner`）。

- [ ] **Step 6: 練習卷開關**

- `writingAiSettings.ts` 的型別加 `corpusEnabled?: boolean`。
- `WritingAiSettingsFields.tsx` 在練習卷設定區塊（有「輔助及格線」的那一段）加一個核取方塊 `id="ai-corpus-enabled"`，標籤「練習時提供語料庫查詢」，`checked={value.corpusEnabled !== false}`，變更時 `onChange({ ...value, corpusEnabled: event.target.checked })`。說明文字：「學生可以查你和同班老師語料庫裡的例句與搭配詞。前測不提供。關閉後只影響重新發布後才開始的作答。」這個檔案目前的文字是直接寫在元件裡的繁中，照同樣方式寫。

- [ ] **Step 7: 跑測試確認通過**

Run（`client/`）：`npx vitest run` 然後 `npx tsc -b` 然後 `npx eslint src/pages/teacher/CorpusManagement.tsx src/components/CorpusSearchPanel.tsx src/utils/corpus.ts src/utils/corpusFile.ts`
Run（`speaking/packages/ui/`）：`npx vitest run src/staff-navigation.test.ts`
Expected: 全部 PASS，沒有型別或 lint 錯誤。

---

### Task 8: 整體驗證

**Files:** 不新增檔案。

- [ ] **Step 1: 跑所有自動測試**

Run（`server/`）：`npx jest` 與 `npx nest build`
Run（`client/`）：`npx vitest run` 與 `npm run build`
Run（`speaking/packages/ui/`）：`npx vitest run`
Expected: 全部 PASS，兩個 build 成功。

- [ ] **Step 2: 套用資料庫更新並在本機手動驗證**

在本機資料庫套用 migration（`server/` 下 `npx prisma migrate deploy`），啟動前後端（啟動方式見 `docs/frontend-live-preview.md` 與 `server/README.md`），依序確認，每一項記下結果：

1. 老師登入，選單「考卷與題庫」下有「語料庫」；檢視者帳號沒有。
2. 貼上一篇英文文章儲存，清單出現一列，句數與字數合理；上傳一份 `.docx` 也能填進文字框並儲存；上傳 `.pdf` 顯示不支援。
3. 只貼中文儲存，被拒絕並顯示原因。
4. 試查 `apologize`（或文章裡有的字），看到搭配詞與置中的例句；點一個搭配詞會改查兩個字的片語。
5. 編輯那篇語料把某個字全部刪掉，再試查該字，查不到。
6. 用該老師班上的學生開一份練習卷：第 1 題（前測）沒有「語料庫」按鈕；第 2 題有，查詢有結果。
7. 開著 AI 建議時再開語料庫，兩個面板同時存在；關掉語料庫，AI 建議還在。
8. 在資料庫查 `writing_events`：有 `corpus_open`、`corpus_search`（`payload` 有 `query` 與 `matches`）、`corpus_close`；第 7 項的操作沒有多出 `ai_revision_feedback_close`。
9. 用管理員帳號替該班建立一份練習卷（管理員自己沒有語料），學生一樣查得到帶班老師的語料。
10. 開一份測驗（前測或後測卷），沒有「語料庫」按鈕；直接呼叫 `GET /api/writing/sessions/<該測驗的 sessionId>/corpus/search?q=apologize&questionId=<題號>` 得到 403。
11. 在練習卷設定關掉「練習時提供語料庫查詢」並重新發布，新開始的作答沒有按鈕。
12. 手機寬度（375px）下查詢面板可用，例句不會橫向撐破版面。

- [ ] **Step 3: 回報**

列出動到的檔案清單（給 Albert 說「送出」時 stage 用）、自動測試結果、手動驗證每一項的結果，以及任何沒做到或沒驗證到的項目。不 commit。上線時需要的事只有一件：部署時套用 `20261219010000_writing_corpus` 這個 migration（`docs/production-deploy.md` 的流程已包含 `prisma migrate deploy`）。
