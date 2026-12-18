type Section = { title: string; lines: string[] };
type Criterion = Section & { score: string; level?: string };
const heading = /^(?:Analytic Results|分項分析|分項評量|分析結果|各項評分|Essay Structure Review|文章結構檢視|Important Language Corrections|重要語言(?:更正|修正|訂正)|Strengths|優點|優勢|Priority Improvements|優先改進(?:方向|項目|事項)?|Final Learning Message|最終學習(?:訊息|建議)|學習寄語)[:：]?$/i;
const score = /^(?:Score|分數|得分|評分|Điểm)\s*[:：]\s*(.+)$/i;
const level = /^(?:CEFR\s*(?:Indicator|指標|等級|級別)|Chỉ số CEFR)\s*[:：]\s*(.+)$/i;
const totalLabel = /^(?:(?:overall|total)(?:\s+(?:writing|essay|paragraph))?\s+(?:score|marks?)|總分|總得分|總評分|總成績|整體(?:寫作)?(?:分數|評分|得分|成績)|寫作總分|Tổng điểm)\s*[:：]\s*/i;
const dimension = /^(.+?[（(](TC|CC|LR|GRA)[）)])\s*[:：]?\s*(.*)$/i;

function parseDimensions(lines: string[], totalIndex: number) {
  const criteria = new Map<string, Criterion>();
  const metadata = lines.slice(1, totalIndex);
  let current: Criterion | undefined;
  let analysis = '';
  for (const line of lines.slice(totalIndex + 1)) {
    const mark = line.match(dimension);
    if (mark) {
      const [, title, id, value] = mark;
      const key = id.toUpperCase();
      if (!criteria.has(key)) {
        if (!value) return null;
        criteria.set(key, { title, score: value, lines: [] });
      } else {
        current = criteria.get(key)!;
        if (value) current.lines.push(value);
      }
    } else if (current) {
      current.lines.push(line);
    } else if (criteria.size === 4 && !analysis) {
      analysis = line;
    } else if (!/^(?:Dimension Scores|分項分數|各向度分數|各項得分)[:：]?$/i.test(line)) {
      metadata.push(line);
    }
  }
  if (criteria.size !== 4) return null;
  return {
    title: lines[0], total: lines[totalIndex].replace(totalLabel, ''), metadata,
    overview: { title: '', lines: [] }, analysis, criteria: [...criteria.values()], sections: [],
  };
}

function parseDiagnostic(lines: string[]) {
  const criteria: Criterion[] = [];
  for (const line of lines.slice(1)) {
    const mark = line.match(/^([A-D] \S+)\s+(\d \/ 5)$/);
    if (mark) criteria.push({ title: mark[1], score: mark[2], lines: [] });
    else if (criteria.length) criteria[criteria.length - 1].lines.push(line);
    else return null;
  }
  if (criteria.length !== 4) return null;
  return {
    title: '英語四向度評分', total: lines[0].slice('英語四向度評分'.length).trim(), metadata: [],
    overview: { title: '', lines: [] }, analysis: '', criteria, sections: [],
  };
}

export function parseWritingAssessment(text: string) {
  const lines = text.split('\n').map(line => line.trim().replace(/^#{1,6}\s+/, '')
    .replace(/^[-•]\s+(?=[^:：]+[:：])/, '').replace(/^\*\*(.+?)\*\*/, '$1')).filter(Boolean);
  if (/^英語四向度評分\s+\d+ \/ 20$/.test(lines[0])) return parseDiagnostic(lines);
  const totalIndex = lines.findIndex(line => totalLabel.test(line));
  if (totalIndex < 0) return null;
  if (lines.some(line => dimension.test(line))) {
    const report = parseDimensions(lines, totalIndex);
    if (report) return report;
  }
  if (!lines.some(line => score.test(line))) return null;

  const title = lines[0];
  const total = lines[totalIndex].replace(/^[^:：]+[:：]\s*/, '');
  const overview: Section = { title: '', lines: [] };
  const criteria: Criterion[] = [];
  const sections: Section[] = [];
  const metadata = lines.slice(1, totalIndex);
  let current: Section | undefined;
  let analysis = '';
  for (let i = totalIndex + 1; i < lines.length; i++) {
    const line = lines[i];
    const mark = lines[i + 1]?.match(score);
    if (mark) {
      const indicator = lines[i + 2]?.match(level);
      const criterion: Criterion = { title: line, score: mark[1], level: indicator?.[1], lines: [] };
      criteria.push(criterion);
      current = criterion;
      i += indicator ? 2 : 1;
    } else if (/^(?:Overall Comments?|整體評語|整體評論|總體評論|總體評語|總評|Nhận xét chung)[:：]?$/i.test(line)) {
      overview.title = line;
      current = overview;
    } else if (heading.test(line)) {
      if (!criteria.length) {
        analysis = line;
        current = overview;
      } else {
        current = { title: line, lines: [] };
        sections.push(current);
      }
    } else if (current) {
      current.lines.push(line);
    } else {
      metadata.push(line);
    }
  }
  if (!criteria.length || !total) return null;
  return { title: totalIndex ? title : title.split(/[:：]/)[0], total, metadata, overview, analysis, criteria, sections };
}
