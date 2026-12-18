# 「班級與學生」資料夾檢視 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `/speaking/roster`（班級與學生）從「左樹右詳細」改成三層資料夾：學校 › 班級 › 班級頁。

**Architecture:** 只動前端。資料仍來自 `rosterApi.tree()` 與 `rosterApi.getClass()`。所在層級記在網址查詢參數 `school`、`class`；純函式（合併班級、搜尋、選單、網址解析）放在 `folders.ts` 先寫測試，畫面元件只負責呈現。拖曳搬移改成選單加對話框，沿用現有的搬移 API 與確認文字。

**Tech Stack:** React 19、react-router-dom、@tanstack/react-query、Tailwind v4、`@speakingwise/ui`、`@speakingwise/i18n`、vitest（`renderToStaticMarkup`，沒有互動測試）。

**Spec:** `docs/superpowers/specs/2026-12-18-roster-folder-view-design.md`

所有路徑以 `speaking/` 為根。指令在 `speaking/` 下執行。

## Global Constraints

- 不改後端、不改 `roster-api.ts` 的型別與端點。
- 不改 `StaffTreePage.tsx`、`StaffPanel.tsx`；`TreeBox.tsx` 的樹狀行為不變。
- 不改 `ClassDetailView.tsx` 的內容。
- 顏色、圓角只用 `packages/ui/src/styles.css` 的 token，不寫死色碼。
- 文案不得出現 em dash。新增或修改的 i18n key，`zh-TW`、`en`、`vi` 三份同步。
- 圖示用 SVG 元件，不用表情符號。可點範圍至少 `min-h-11`（44px）。
- 每個畫面都有載入中、空、錯誤三種狀態。
- 含中文的檔案不可用 PowerShell `Set-Content` 寫入。
- 開始做 UI 之前讀 `skills/antislop/SKILL.md` 與 `skills/antislop-ui/SKILL.md`，依其「Two Usage Modes」決定模式並照 `AGENTS.md` 的規定公告一次。
- **不 commit、不 push。** Albert 說「送出」才 commit，而且只 stage 本計畫動到的檔案（同一個工作目錄還有別的 agent 在改）。各 Task 沒有 commit 步驟。

## Review Focus

1. 網址指到已刪除或看不到的學校、班級：退回上一層，不出現空白頁或錯誤。（Task 1 `locate` 測試）
2. 兩位老師合帶的班級、以及同時出現在老師名下的班級：只產生一個資料夾。（Task 1 `classesOf` 測試）
3. 搜尋文字前後有空白、大小寫不同（` ks `）：仍找得到代碼 `KS` 的學校。（Task 1 `searchRoster` 測試）
4. 很長的學校或班級名稱、一個班有五位老師：資料夾不撐破版面，老師只列前兩位加「等 5 位」。（Task 3 測試）
5. 非管理員只有一間學校時直接進第二層，管理員只有一間學校時仍看到第一層。（Task 1 `locate` 測試）

## File Structure

| 檔案 | 責任 |
|---|---|
| `apps/web/src/features/roster/folders.ts`（新） | 純函式與型別：班級合併、搜尋、選單動作表、網址解析、`teacherMatch` |
| `apps/web/src/features/roster/folders.test.ts`（新） | 上述純函式的測試 |
| `apps/web/src/features/roster/FolderCard.tsx`（新） | 一個資料夾卡片：開啟連結、「⋯」按鈕、右鍵選單 |
| `apps/web/src/features/roster/RosterFolders.tsx`（新） | `SchoolGrid`、`ClassGrid`、`TeacherStrip` |
| `apps/web/src/features/roster/RosterFolders.test.tsx`（新） | 三個元件的靜態輸出測試 |
| `apps/web/src/features/roster/RosterPage.tsx`（改寫） | 網址驅動的三層、麵包屑、搜尋、搬移與刪除對話框 |
| `apps/web/src/features/roster/SchoolPanel.tsx`（修改） | 老師清單改成 `TeacherStrip`，下方放 `children`（班級格） |
| `apps/web/src/features/roster/ClassPanel.tsx`（修改） | `request` 多收 `'add-teacher'` |
| `apps/web/src/features/roster/TreeBox.tsx`（修改） | 只多匯出 `TreeMenu` 與 `OpenMenu` |
| `apps/web/src/features/roster/RosterTree.tsx`、`RosterTree.test.tsx`（刪除） | 測試中的 `ClassDetailView` 四則搬到 `ClassDetailView.test.tsx` |
| `packages/ui/src/components/icons.tsx`、`packages/ui/src/index.ts`（修改） | 新增 `FolderIcon`、`MoreIcon` |
| `packages/i18n/src/roster.ts`（修改） | 新 key 與改字 |

---

### Task 1: 純函式 `folders.ts`

**Files:**
- Create: `apps/web/src/features/roster/folders.ts`
- Test: `apps/web/src/features/roster/folders.test.ts`

**Interfaces:**
- Consumes: `TreeSchool`、`TreeTeacher`、`TreeClass`、`Platform`（`./roster-api`）
- Produces:

```ts
export interface FolderClass { id: string; name: string; studentCount: number; platforms: Platform[]; teachers: { id: string; name: string }[] }
/** 依 id 合併；沒有老師的排最前，其餘依第一次出現的順序。 */
export function classesOf(school: TreeSchool): FolderClass[];
/** 同校同名時回傳「姓名（帳號）」，否則只回姓名。 */
export function teacherLabel(school: TreeSchool, teacher: TreeTeacher): string;
/** text 去頭尾空白、不分大小寫。空字串：全部學校、classes 為空。學校比對 name 與 code，班級比對 name。 */
export function searchRoster(schools: TreeSchool[], text: string): { schools: TreeSchool[]; classes: { school: TreeSchool; cls: FolderClass }[] };
/** 班級名稱或任一位老師姓名包含 text。空字串回傳原陣列。 */
export function filterClasses(classes: FolderClass[], text: string): FolderClass[];

export type FolderAction =
  | { kind: 'addClass'; school: TreeSchool; teacher: TreeTeacher | null }
  | { kind: 'addTeacher' | 'deleteSchool'; school: TreeSchool }
  | { kind: 'addStudent' | 'deleteClass' | 'assignTeacher' | 'moveClass'; school: TreeSchool; cls: FolderClass }
  | { kind: 'moveTeacher' | 'removeTeacher'; school: TreeSchool; teacher: TreeTeacher };
export function schoolMenu(school: TreeSchool, canManage: boolean): FolderAction[];
export function classMenu(school: TreeSchool, cls: FolderClass, canManage: boolean): FolderAction[];
export function teacherMenu(school: TreeSchool, teacher: TreeTeacher, canManage: boolean): FolderAction[];

export type RosterMove =
  | { kind: 'class'; cls: FolderClass; from: TreeSchool; to: TreeSchool }
  | { kind: 'teacher'; teacher: TreeTeacher; from: TreeSchool; to: TreeSchool };
/** 原樣從 RosterTree.tsx 搬過來。 */
export function teacherMatch(teacher: TreeTeacher, to: TreeSchool): { same: boolean; namesakes: TreeTeacher[] };

export interface RosterLocation { school: TreeSchool | null; classId: string | null; /** 麵包屑是否顯示第一層「學校」。 */ showRoot: boolean }
export function locate(params: URLSearchParams, schools: TreeSchool[], admin: boolean): RosterLocation;
```

- [ ] **Step 1: 寫失敗的測試** `folders.test.ts`

測試資料：沿用 `RosterTree.test.tsx` 的 `schools`（`s1` 高雄高中 `KS`，老師林帶 `c1` 一年一班、未指派 `c9` 孤兒班；`s2` 台南國中 `TN`，林帶 `c2` 二年三班），另加老師王 `t-wang`，並讓 `c1` 同時出現在林和王名下。

```ts
describe('classesOf', () => {
  it('合帶的班級只有一個，老師合在一起', () => {
    const list = classesOf(coTaught);            // s1：林、王都帶 c1
    expect(list.map((c) => c.id)).toEqual(['c9', 'c1']);   // 未指派排最前
    expect(list[1]!.teachers.map((x) => x.name)).toEqual(['林', '王']);
    expect(list[0]!.teachers).toEqual([]);
  });
});
describe('searchRoster', () => {
  it('空字串回全部學校、不列班級', () => expect(searchRoster(schools, '  ')).toEqual({ schools, classes: [] }));
  it('代碼不分大小寫、忽略空白', () => expect(searchRoster(schools, ' ks ').schools.map((s) => s.id)).toEqual(['s1']));
  it('班級名稱符合時列出班級與所屬學校', () => {
    const hit = searchRoster(schools, '三班');
    expect(hit.schools).toEqual([]);
    expect(hit.classes.map((x) => [x.school.id, x.cls.id])).toEqual([['s2', 'c2']]);
  });
});
describe('filterClasses', () => {
  it('比對班級名稱或老師姓名', () => {
    expect(filterClasses(classesOf(coTaught), '王').map((c) => c.id)).toEqual(['c1']);
    expect(filterClasses(classesOf(coTaught), '孤兒').map((c) => c.id)).toEqual(['c9']);
  });
});
describe('menus', () => {
  const kinds = (list: FolderAction[]) => list.map((a) => a.kind);
  it('學校', () => {
    expect(kinds(schoolMenu(s1, true))).toEqual(['addClass', 'addTeacher', 'deleteSchool']);
    expect(kinds(schoolMenu(s1, false))).toEqual(['addClass']);
  });
  it('班級', () => {
    expect(kinds(classMenu(s1, c1, true))).toEqual(['addStudent', 'assignTeacher', 'moveClass', 'deleteClass']);
    expect(kinds(classMenu(s1, c1, false))).toEqual(['addStudent', 'deleteClass']);
  });
  it('老師', () => {
    expect(kinds(teacherMenu(s1, lin, true))).toEqual(['addClass', 'moveTeacher', 'removeTeacher']);
    expect(kinds(teacherMenu(s1, lin, false))).toEqual([]);
  });
});
describe('locate', () => {
  const at = (q: string, list = schools, admin = true) => locate(new URLSearchParams(q), list, admin);
  it('沒有參數在第一層', () => expect(at('')).toEqual({ school: null, classId: null, showRoot: true }));
  it('school 參數進第二層', () => expect(at('school=s1')).toMatchObject({ school: { id: 's1' }, classId: null }));
  it('class 屬於該校才進第三層', () => {
    expect(at('school=s1&class=c1').classId).toBe('c1');
    expect(at('school=s1&class=c9').classId).toBe('c9');      // 未指派的班
    expect(at('school=s1&class=c2').classId).toBeNull();      // 別校的班
  });
  it('不存在的學校退回第一層', () => expect(at('school=gone&class=c1')).toEqual({ school: null, classId: null, showRoot: true }));
  it('老師只有一間學校：直接進去，不顯示第一層', () => expect(at('', [schools[0]!], false)).toMatchObject({ school: { id: 's1' }, showRoot: false }));
  it('管理員只有一間學校：仍在第一層', () => expect(at('', [schools[0]!], true)).toMatchObject({ school: null, showRoot: true }));
  it('其他參數不影響', () => expect(at('from=writing&school=s2').school?.id).toBe('s2'));
});
```

另把 `RosterTree.test.tsx` 的 `teacherMatch` 前兩則原樣搬進來。

- [ ] **Step 2: 執行確認失敗**

Run: `pnpm --filter @speakingwise/web exec vitest run src/features/roster/folders.test.ts`
Expected: FAIL，找不到 `./folders`

- [ ] **Step 3: 實作 `folders.ts`**，依上方 Interfaces。`classMenu` 在 `canManage` 為 false 時仍回 `deleteClass`（能不能刪由班級頁檢查，與現況相同）。

- [ ] **Step 4: 執行確認通過**

Run: 同 Step 2
Expected: PASS

---

### Task 2: 圖示與文字

**Files:**
- Modify: `packages/ui/src/components/icons.tsx`、`packages/ui/src/index.ts`
- Modify: `packages/i18n/src/roster.ts`

**Interfaces:**
- Produces: `FolderIcon`、`MoreIcon`（與現有圖示同樣的 props 與 `currentColor` 畫法，`MoreIcon` 是橫排三點）；下列 i18n key。

- [ ] **Step 1: 在 `roster.ts` 三種語言加入 key**（zh-TW 文字如下，en、vi 依同樣語氣翻譯）

| key | zh-TW |
|---|---|
| `roster.search` | 搜尋學校或班級 |
| `roster.searchClasses` | 搜尋班級或老師 |
| `roster.searchEmpty` | 找不到符合的學校或班級 |
| `roster.searchClassesEmpty` | 找不到符合的班級 |
| `roster.folder.schools` | 學校 |
| `roster.folder.classes` | 班級 |
| `roster.folder.matchedClasses` | 符合的班級 |
| `roster.folder.more` | 「{name}」的操作 |
| `roster.folder.teachersMore` | {names} 等 {count} 位 |
| `roster.school.noClasses` | 這所學校還沒有班級 |
| `roster.menu.assignTeacher` | 指派老師 |
| `roster.menu.moveToSchool` | 移到其他學校 |
| `roster.move.pickTitle` | 要移到哪一所學校？ |
| `roster.move.pickLabel` | 目的學校 |
| `roster.move.next` | 下一步 |
| `roster.move.noOtherSchool` | 目前沒有其他學校可以移過去。 |

- [ ] **Step 2: 改字與刪 key（三種語言）**
  - `roster.move.teacherSame`、`roster.move.teacherNamesake`：把「你拖曳的」改成「你要搬的」（en、vi 同義改寫，不再提 drag）。
  - 刪除 `roster.selectPrompt`、`roster.treeLabel`、`roster.detail` 之前先 grep：`roster.detail` 與 `roster.staff.treeLabel` 仍被 `StaffTreePage` 使用，只刪確定沒人用的 key。

- [ ] **Step 3: 新增兩個圖示並從 `index.ts` 匯出**

- [ ] **Step 4: 驗證**

Run: `pnpm --filter @speakingwise/i18n test && pnpm --filter @speakingwise/ui typecheck`
Expected: PASS（i18n 的 key 完整性測試通過）

---

### Task 3: 資料夾元件

**Files:**
- Create: `apps/web/src/features/roster/FolderCard.tsx`、`apps/web/src/features/roster/RosterFolders.tsx`
- Modify: `apps/web/src/features/roster/TreeBox.tsx`（`export` `TreeMenu` 與 `OpenMenu`，其餘不動）
- Test: `apps/web/src/features/roster/RosterFolders.test.tsx`

**Interfaces:**
- Consumes: Task 1 的 `FolderClass`、`FolderAction`、`schoolMenu`、`classMenu`、`teacherMenu`、`teacherLabel`；Task 2 的圖示與 key；`TreeMenu`、`TreeMenuItem`。
- Produces:

```tsx
// FolderCard.tsx
interface FolderCardProps {
  /** data-folder 的值，例如 "school:s1"、"class:c1"。 */
  id: string;
  /** 站內連結（react-router Link），所以中鍵、Enter、上一頁都正常。 */
  to: string;
  title: string;
  /** 標題下方第一行，例如學校代碼或老師姓名。 */
  subtitle?: ReactNode;
  /** 第二行，例如「12 班，380 人」。 */
  meta?: string;
  /** 醒目標籤，例如「尚未指派老師」。 */
  badge?: string;
  menu?: TreeMenuItem[];
}
export function FolderCard(props: FolderCardProps): JSX.Element;

// RosterFolders.tsx
export function SchoolGrid(props: { schools: TreeSchool[]; canManage: boolean; hrefFor: (schoolId: string) => string; onAction: (a: FolderAction) => void }): JSX.Element;
export function ClassGrid(props: { school: TreeSchool; classes: FolderClass[]; canManage: boolean; hrefFor: (schoolId: string, classId: string) => string; onAction: (a: FolderAction) => void; /** 搜尋結果用：在卡片上標出學校名稱。 */ showSchool?: boolean }): JSX.Element;
export function TeacherStrip(props: { school: TreeSchool; canManage: boolean; onAction: (a: FolderAction) => void }): JSX.Element;
```

呈現規則：
- 格子：`<ul>` 加 `grid`，`grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr))`，窄於 480px 固定兩欄；`aria-label` 用 `roster.folder.schools` / `roster.folder.classes`。
- 卡片：上緣有資料夾「標籤頁」造型，內含 `FolderIcon`；標題最多兩行後截斷並帶 `title` 屬性；整張卡是一個 `Link`，「⋯」是卡片右上角獨立的 `<button aria-haspopup="menu" aria-label={t('roster.folder.more', { name })}>`，沒有選單項目時不出現。右鍵卡片開同一個選單（`TreeMenu`）。
- 學校卡：subtitle `roster.school.code`，meta `roster.node.school`。
- 班級卡：subtitle 為老師姓名，以 `roster.listJoin` 連接；超過兩位時用 `roster.folder.teachersMore`（前兩位姓名加總人數）；沒有老師時不顯示 subtitle，改以 badge 顯示 `roster.node.unassigned`（warning 色調）。meta `roster.node.class`。
- `TeacherStrip`：沒有老師時顯示 `roster.school.noTeachers`；每位老師一個標籤，文字為 `teacherLabel` 加 `roster.node.teacher`；`canManage` 時標籤帶「⋯」選單。
- 選單文字：`addClass` → `roster.school.addClass`，`addTeacher` → `roster.school.addTeacher`，`deleteSchool` → `roster.menu.deleteSchool`，`addStudent` → `roster.student.add`，`deleteClass` → `roster.class.delete`，`assignTeacher` → `roster.menu.assignTeacher`，`moveClass`、`moveTeacher` → `roster.menu.moveToSchool`，`removeTeacher` → `roster.menu.removeTeacher`。`deleteSchool`、`deleteClass`、`removeTeacher` 標成 danger。

- [ ] **Step 1: 寫失敗的測試** `RosterFolders.test.tsx`（用 `./testkit` 的 `ready`、`render`）

```tsx
it('每間學校一個資料夾，顯示代碼、班級數與人數', () => {
  const html = render(<SchoolGrid schools={schools} canManage hrefFor={(id) => `/roster?school=${id}`} onAction={noop} />);
  expect(html.split('data-folder="school:').length - 1).toBe(2);
  expect(html).toContain('href="/roster?school=s1"');
  expect(html).toContain('學校代碼 KS');
  expect(html).toContain('2 班，2 人');
  expect(html).not.toContain('role="tree"');
});
it('合帶的班級只有一個資料夾，列出兩位老師', () => {
  const html = render(<ClassGrid school={coTaught} classes={classesOf(coTaught)} canManage hrefFor={href} onAction={noop} />);
  expect(html.split('data-folder="class:c1"').length - 1).toBe(1);
  expect(html).toContain('林、王');
});
it('沒有老師的班級標出尚未指派老師', () => {
  const html = render(<ClassGrid school={coTaught} classes={classesOf(coTaught)} canManage hrefFor={href} onAction={noop} />);
  expect(html.split('data-folder="class:c9"')[1]).toContain('尚未指派老師');
});
it('五位老師只列前兩位', () => {
  const html = render(<ClassGrid school={s1} classes={[{ ...c1, teachers: five }]} canManage hrefFor={href} onAction={noop} />);
  expect(html).toContain('甲、乙 等 5 位');
  expect(html).not.toContain('丙');
});
it('長名稱帶 title 屬性', () => {
  const name = '國立高雄科技大學應用英語系一年級甲班暑期密集口說加強班';
  expect(render(<ClassGrid school={s1} classes={[{ ...c1, name }]} canManage hrefFor={href} onAction={noop} />)).toContain(`title="${name}"`);
});
it('每個資料夾都有可用鍵盤操作的選單按鈕', () => {
  const html = render(<SchoolGrid schools={schools} canManage hrefFor={(id) => id} onAction={noop} />);
  expect(html).toContain('aria-haspopup="menu"');
  expect(html).toContain('「高雄高中」的操作');
});
it('老師名單：同名加帳號；非管理員沒有選單按鈕', () => {
  const html = render(<TeacherStrip school={namesakes} canManage={false} onAction={noop} />);
  expect(html).toContain('lin2@example.test');
  expect(html).not.toContain('aria-haspopup="menu"');
});
it('學校沒有老師時說明', () => {
  expect(render(<TeacherStrip school={{ ...s1, teachers: [] }} canManage onAction={noop} />)).toContain('這所學校還沒有老師');
});
```

- [ ] **Step 2: 執行確認失敗**

Run: `pnpm --filter @speakingwise/web exec vitest run src/features/roster/RosterFolders.test.tsx`
Expected: FAIL，找不到 `./RosterFolders`

- [ ] **Step 3: 實作 `FolderCard.tsx`、`RosterFolders.tsx`，並從 `TreeBox.tsx` 匯出 `TreeMenu`、`OpenMenu`**

- [ ] **Step 4: 執行確認通過**

Run: `pnpm --filter @speakingwise/web exec vitest run src/features/roster`
Expected: PASS（含原有的 `StaffTreePage.test.tsx`）

---

### Task 4: 頁面接線

**Files:**
- Modify: `apps/web/src/features/roster/RosterPage.tsx`（改寫）
- Modify: `apps/web/src/features/roster/SchoolPanel.tsx`、`apps/web/src/features/roster/ClassPanel.tsx`
- Modify: `apps/web/src/features/roster/ClassDetailView.test.tsx`（收下搬過來的四則）
- Delete: `apps/web/src/features/roster/RosterTree.tsx`、`apps/web/src/features/roster/RosterTree.test.tsx`

**Interfaces:**
- Consumes: Task 1 全部；Task 3 的 `SchoolGrid`、`ClassGrid`、`TeacherStrip`。
- Produces（對既有元件的改動）:
  - `ClassPanel` 的 `request?: 'add-student' | 'delete' | 'add-teacher' | null`。`'add-teacher'` 開現有的 `{ kind: 'add-teacher' }` 對話框。
  - `SchoolPanel` 新增 props `children?: ReactNode`（放班級格）與 `onAction: (a: FolderAction) => void`（傳給 `TeacherStrip`）；原本的老師 `<ul>`（含行內「移除」按鈕）換成 `<TeacherStrip>`。其餘（新增班級、加入老師對話框、`request` 機制）不變。

頁面行為：
- 層級：`const where = locate(params, schools, admin)`。前往某層一律用 `setParams`（push，不是 replace），並保留其他參數（如 `from`）。`hrefFor` 產生的連結同樣保留其他參數。
- 版面：拿掉兩欄 grid 與兩個 `Panel`。標題列下方是一個 `Panel`（`headerVariant="band"`），其 `title` 是麵包屑，`aside` 是搜尋框與動作按鈕。
- 麵包屑：`<nav aria-label>` 內 `學校 › 校名 › 班名`，最後一段是純文字加 `aria-current="page"`，前面各段是 `Link`。`where.showRoot` 為 false 時不顯示第一段。班名取自 `classesOf(where.school)`。
- 第一層：搜尋框（`type="search"`，label `roster.search`）；`searchRoster` 的結果給 `SchoolGrid`，若有符合的班級，在下方以小標 `roster.folder.matchedClasses` 用 `ClassGrid`（`showSchool`）列出。兩者皆空且有輸入文字時顯示 `roster.searchEmpty`。管理員有「新增學校」按鈕（文字按鈕，不是只有加號）。
- 第二層：`<SchoolPanel>`，其 `children` 是搜尋框（label `roster.searchClasses`）加 `ClassGrid`（`filterClasses`）。學校沒有班級時 `EmptyState`（`roster.school.noClasses`）加「新增班級」按鈕；有班級但搜尋無結果顯示 `roster.searchClassesEmpty`。
- 第三層：`<ClassPanel>` 佔滿寬度；`onDeleted` 回到該校第二層。
- 搜尋文字是本地 state，層級改變時清空。
- 動作處理 `act(action: FolderAction)`：
  - `addClass` / `addTeacher`：前往該校第二層並設定 `request`（與現況相同）。
  - `addStudent` / `deleteClass` / `assignTeacher`：前往該班第三層並設定 `classRequest`（`'add-student'` / `'delete'` / `'add-teacher'`）。
  - `deleteSchool` / `removeTeacher`：現有的確認對話框。刪除學校成功後若正在該校，回第一層。
  - `moveClass` / `moveTeacher`：先開「選學校」對話框（`FormDialog`，title `roster.move.pickTitle`，一個 `select` 欄位 `roster.move.pickLabel`，選項是其他學校，submit `roster.move.next`），選定後組成 `RosterMove` 並開現有的確認對話框（`roster.move.title`，說明文字沿用 `moveText`）。沒有其他學校可選時，對話框照開，說明文字用 `roster.move.noOtherSchool`，送出鈕停用（和「加入老師」對話框沒有人選時的做法一樣）。
- `moveText`：`teacher` 分支不變。`class` 分支只剩搬校：`roster.move.classToSchool`。（指派老師不再經過搬移流程。）
- `runMove`：`teacher` 用 `rosterApi.moveTeacher`；`class` 用 `rosterApi.moveClass`。成功後回到來源學校的第二層。錯誤處理（`ACCOUNT_TAKEN` 列出帳號、失敗後重新載入）不變。
- 載入、錯誤、沒有學校三種狀態沿用現有元件與文字。

- [ ] **Step 1: 把 `RosterTree.test.tsx` 的 `ClassDetailView` 四則搬進 `ClassDetailView.test.tsx`**（連同 `detail` 測試資料），然後刪除 `RosterTree.test.tsx`

- [ ] **Step 2: `ClassPanel` 收 `'add-teacher'`，`SchoolPanel` 換成 `TeacherStrip` 並接 `children`、`onAction`**

- [ ] **Step 3: 依上方「頁面行為」改寫 `RosterPage.tsx`，刪除 `RosterTree.tsx`**

- [ ] **Step 4: 確認沒有殘留引用**

Run: `grep -rn "RosterTree\|resolveMove\|roster.selectPrompt\|roster.treeLabel" apps packages --include=*.ts --include=*.tsx`
Expected: 沒有輸出（`roster.staff.treeLabel` 不含 `roster.treeLabel` 這個字串，不會被比到）

- [ ] **Step 5: 全部測試與型別檢查**

Run: `pnpm --filter @speakingwise/web test && pnpm --filter @speakingwise/web typecheck && pnpm --filter @speakingwise/i18n test && pnpm --filter @speakingwise/ui typecheck`
Expected: 全部 PASS

---

### Task 5: 實機檢查

**Files:**
- Create（暫存，不進版控）: scratchpad 內的 Playwright 腳本

- [ ] **Step 1: 啟動前端** `pnpm --filter @speakingwise/web dev`（5174），用 Playwright `page.route` 攔截 `**/accounts/api/roster/tree`、`**/accounts/api/roster/classes/*`、`**/roster/password-requests`、`**/roster/schools/*/teachers`、`**/staff/tree` 回傳假資料：24 間學校（測「很多學校」）、其中一間 14 個班（含一個合帶班、一個未指派班、一個超長名稱）、一個 40 位學生的班。登入狀態依 `_codex_artifacts/demo-qa/` 既有腳本的做法帶入。本機 Docker（127.0.0.1:5196）有開的話改用真實資料。

- [ ] **Step 2: 截圖** 桌機 1280×800 與手機 375×812，各三層，加上一張選單打開、一張搜尋中。管理員與一般老師（只有一間學校）各一輪。

- [ ] **Step 3: 逐項核對**
  - 上一頁從第三層回第二層、再回第一層；重新整理留在原層。
  - 375px 沒有水平捲軸，資料夾兩欄。
  - 「⋯」可用 Tab 到達、Enter 打開、Esc 關閉並回到按鈕。
  - 移到其他學校：選學校 → 確認說明 → 執行（攔截 `POST .../move` 回 204）。
  - 管理員選單每一項都走得到對應的對話框。
  - 依 `skills/antislop-ui/SKILL.md` 自我檢查一次外觀。

- [ ] **Step 4: 把截圖交給 Albert 看**，有要調整的外觀回到 Task 3。

## Self-Review 結果

- Spec 每一節都有對應 Task：三層畫面（3、4）、單校老師（1、4）、合併規則（1、3）、網址（1、4）、選單兩種開法（3）、搬移改選單（4）、外觀與三狀態（3、4、5）、三語（2）、驗收（5）。
- Review Focus 五項各有測試：1、2、3、5 在 Task 1，4 在 Task 3。
- 型別名稱前後一致：`FolderClass`、`FolderAction`、`RosterMove`、`RosterLocation`、`locate`。
