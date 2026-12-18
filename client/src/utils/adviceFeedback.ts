// Turns AI revision advice into sections, language pairs, language-issue items and checklist items.
// The model often returns everything on one line, so headings and markers are found by pattern,
// not by line breaks.

export type AdviceLang = 'EN' | 'ZH' | 'VI' | null;

export type AdviceIssue = {
  original?: string;
  think?: string;
  revision?: string;
  explanation?: string;
};

export type AdviceBlock = {
  lang: AdviceLang;
  /** Text before any numbered issue or checklist item. */
  lead: string;
  issues: AdviceIssue[];
  checks: string[];
  /** Text after the last checklist item (for example the closing reminder). */
  tail: string;
};

/** A primary block with its translation (ZH or VI) underneath. */
export type AdvicePair = { primary: AdviceBlock; translation?: AdviceBlock };

export type AdviceSection = { title: string | null; pairs: AdvicePair[] };

const HEADINGS = [
  'What You Did Well',
  'Priority\\s*\\d+\\s*:[^:\\n]{0,60}?',
  'Introduction',
  'Body Paragraphs?',
  'Conclusion',
  'Organization and Cohesion',
  'Important Language Improvements',
  'Revision Priorities',
  'Revision Checklist',
];
// A heading starts the text, a line, or follows a sentence end, and is followed by a language
// label, a list marker, or a line break.
const HEADING = new RegExp(
  `(?:^|\\n|(?<=[.。!?！？」”"）)]\\s{0,3}))\\s*(${HEADINGS.join('|')})\\s*(?=\\n|(?:EN|ZH|VI)\\s*[:：]|□|☐|Original\\s*:|\\d+\\.\\s)`,
  'g',
);
const TITLE = /^\s*AI (?:Essay )?Revision Suggestions\s*/i;
const LANG = /(?:^|\s|(?<=[。.!?！？]))(EN|ZH|VI)\s*[:：]\s*/g;
const CHECK = /[□☐]\s*/;
const ISSUE_FIELDS: [keyof AdviceIssue, RegExp][] = [
  ['original', /(?:Original|原文|Câu gốc|Bản gốc)\s*[:：]\s*/i],
  ['think', /(?:Think about|想一想|思考|Hãy nghĩ)\s*[:：]\s*/i],
  ['revision', /(?:Possible revision|可能的修改|可能修改|建議修改|Cách sửa)\s*[:：]\s*/i],
  ['explanation', /(?:Brief explanation|簡短說明|說明|Giải thích)\s*[:：]\s*/i],
];

function parseIssue(text: string): AdviceIssue | null {
  const hits = ISSUE_FIELDS.map(([key, pattern]) => {
    const match = pattern.exec(text);
    return match ? { key, start: match.index, body: match.index + match[0].length } : null;
  }).filter((hit): hit is { key: keyof AdviceIssue; start: number; body: number } => hit !== null)
    .sort((a, b) => a.start - b.start);
  if (!hits.some((hit) => hit.key === 'original')) return null;
  const issue: AdviceIssue = {};
  hits.forEach((hit, index) => {
    issue[hit.key] = text.slice(hit.body, hits[index + 1]?.start ?? text.length).trim();
  });
  return issue;
}

function parseBlock(lang: AdviceLang, text: string): AdviceBlock {
  const block: AdviceBlock = { lang, lead: '', issues: [], checks: [], tail: '' };
  const rest = text.trim();
  if (CHECK.test(rest)) {
    const parts = rest.split(/[□☐]\s*/);
    block.lead = parts.shift()!.trim();
    const items = parts.map((part) => part.trim()).filter(Boolean);
    // A sentence after the last item that does not start with "I" is a closing reminder, not an item.
    const last = items.at(-1);
    const split = last?.match(/^(.+?[.。!?！？])\s+(\S[\s\S]*)$/);
    if (split && !/^(I|我)\b/.test(split[2])) {
      items[items.length - 1] = split[1];
      block.tail = split[2];
    }
    block.checks = items;
    return block;
  }
  const numbered = rest.split(/(?:^|\s)\d+\.\s+(?=(?:Original|原文|Câu gốc|Bản gốc)\s*[:：])/i);
  if (numbered.length > 1) {
    block.lead = numbered.shift()!.trim();
    block.issues = numbered.map(parseIssue).filter((issue): issue is AdviceIssue => issue !== null);
    if (block.issues.length) return block;
  }
  const single = parseIssue(rest);
  if (single) {
    const start = ISSUE_FIELDS[0][1].exec(rest)!.index;
    block.lead = rest.slice(0, start).trim();
    block.issues = [single];
    return block;
  }
  block.lead = rest;
  return block;
}

function parseBlocks(text: string): AdviceBlock[] {
  const marks = [...text.matchAll(LANG)];
  if (!marks.length) return text.trim() ? [parseBlock(null, text)] : [];
  const blocks: AdviceBlock[] = [];
  const before = text.slice(0, marks[0].index).trim();
  if (before) blocks.push(parseBlock(null, before));
  marks.forEach((mark, index) => {
    const start = mark.index! + mark[0].length;
    const end = marks[index + 1]?.index ?? text.length;
    const body = text.slice(start, end).trim();
    if (body) blocks.push(parseBlock(mark[1].toUpperCase() as AdviceLang, body));
  });
  return blocks;
}

function pairBlocks(blocks: AdviceBlock[]): AdvicePair[] {
  const pairs: AdvicePair[] = [];
  for (const block of blocks) {
    const previous = pairs.at(-1);
    if ((block.lang === 'ZH' || block.lang === 'VI') && previous && previous.primary.lang === 'EN' && !previous.translation) {
      previous.translation = block;
    } else {
      pairs.push({ primary: block });
    }
  }
  return pairs;
}

export function parseAdviceFeedback(feedback: string | null | undefined): AdviceSection[] {
  const text = String(feedback ?? '').replace(/\r\n?/g, '\n').replace(TITLE, '').trim();
  if (!text) return [];
  const heads = [...text.matchAll(HEADING)];
  const sections: AdviceSection[] = [];
  const firstStart = heads[0] ? heads[0].index! + heads[0][0].indexOf(heads[0][1]) : text.length;
  const intro = text.slice(0, firstStart).trim();
  if (intro) sections.push({ title: null, pairs: pairBlocks(parseBlocks(intro)) });
  heads.forEach((head, index) => {
    const bodyStart = head.index! + head[0].length;
    const next = heads[index + 1];
    const bodyEnd = next ? next.index! + next[0].indexOf(next[1]) : text.length;
    sections.push({ title: head[1].replace(/\s+/g, ' ').trim(), pairs: pairBlocks(parseBlocks(text.slice(bodyStart, bodyEnd))) });
  });
  return sections.filter((section) => section.pairs.length || section.title);
}

const ZH_TITLES: [RegExp, string][] = [
  [/^What You Did Well$/i, '做得好的地方'],
  [/^Introduction$/i, '引言'],
  [/^Body Paragraphs?$/i, '主體段落'],
  [/^Conclusion$/i, '結論'],
  [/^Organization and Cohesion$/i, '組織與連貫'],
  [/^Important Language Improvements$/i, '重要語言修正'],
  [/^Revision Priorities$/i, '修改優先順序'],
  [/^Revision Checklist$/i, '修改檢查清單'],
  [/^Content and Task Response$/i, '內容與任務回應'],
  [/^Language Use$/i, '語言使用'],
];

/** Chinese label for a known English heading, e.g. "Priority 1: Content and Task Response" → "優先 1：內容與任務回應". */
export function adviceTitleZh(title: string): string | null {
  const priority = title.match(/^Priority\s*(\d+)\s*:\s*(.+)$/i);
  if (priority) {
    const name = ZH_TITLES.find(([pattern]) => pattern.test(priority[2].trim()))?.[1] ?? null;
    return name ? `優先 ${priority[1]}：${name}` : null;
  }
  return ZH_TITLES.find(([pattern]) => pattern.test(title))?.[1] ?? null;
}
