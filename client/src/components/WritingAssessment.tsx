import { renderAiFeedbackMarkup as markup } from '../utils/aiFeedbackMarkup';
import type { parseWritingAssessment } from '../utils/writingAssessment';
import type { FeedbackLanguage } from '../utils/aiFeedbackLocale';
import { criterionEvidence } from '../utils/writingEvidence';
import './WritingAssessment.css';

type Report = NonNullable<ReturnType<typeof parseWritingAssessment>>;

function FeedbackLine({ line }: { line: string }) {
  const pair = line.match(/^([^:：]{1,38})[:：]\s*(.+)$/);
  if (!pair) return <p>{markup(line)}</p>;
  const [, label, value] = pair;
  if (/^(?:Comment|評論|評語)$/i.test(label)) return <p>{markup(value)}</p>;
  const original = /^(?:Original|原文|原句)$/i.test(label);
  const correction = /^(?:Suggested correction|建議修正|建議更正|修正建議|建議改寫)$/i.test(label);
  if (original || correction) {
    return <div className={original ? 'wa-original' : 'wa-correction'}>
      <strong>{label}</strong>{markup(value)}
    </div>;
  }
  if (/^(?:Issue|Brief explanation|問題|簡短說明|簡要說明)$/i.test(label))
    return <p><b>{label}</b> {markup(value)}</p>;
  return <p>{markup(line)}</p>;
}

function FeedbackLines({ lines }: { lines: string[] }) {
  if (!lines.length) return null;
  if (lines.every(line => /^\d+[.、)]\s*/.test(line))) {
    return <ol>{lines.map((line, i) => <li key={i}>{markup(line.replace(/^\d+[.、)]\s*/, ''))}</li>)}</ol>;
  }
  const groups: string[][] = [];
  for (const line of lines) {
    if (!groups.length || /^(?:Original|原文|原句)[:：]/i.test(line)) groups.push([]);
    groups[groups.length - 1].push(line);
  }
  return groups.map((group, i) => <div className="wa-lines" key={i}>
    {group.map((line, j) => <FeedbackLine line={line} key={j} />)}
  </div>);
}

const evidenceLabels = {
  'zh-TW': ['證據', '評分說明', '查看作答原文'],
  en: ['Evidence', 'Observation', 'View original response'],
  vi: ['Dẫn chứng', 'Nhận xét', 'Xem bài làm gốc'],
};

export default function WritingAssessment({ report, answer, sources, locale }: {
  report: Report;
  answer: string;
  sources: Report['criteria'][];
  locale: FeedbackLanguage;
}) {
  const [evidence, observation, viewAnswer] = evidenceLabels[locale];
  const { title, total, metadata, overview, analysis, criteria, sections } = report;
  const parts = total.split(/\s*[/／]\s*/);
  return <div className="writing-assessment">
    <div className="wa-overview">
      <div className="wa-summary">
        <div>
          <strong>{markup(title)}</strong>
          <div className="wa-meta">{metadata.map((line, i) => <span key={i}>{markup(line)}</span>)}</div>
        </div>
        <div className="wa-total">{parts.length === 2
          ? <><strong>{parts[0]}</strong> / {parts[1]}</> : total}</div>
      </div>
      {overview.title && <h6>{overview.title}</h6>}
      <FeedbackLines lines={overview.lines} />
    </div>
    {analysis && <h6>{analysis}</h6>}
    {criteria.map((criterion, i) => {
      const { quotes, observations, comments } = criterionEvidence(
        answer, criterion.lines, sources.map(source => source[i].lines),
      );
      return <div className="wa-criterion" key={i}>
      <div className="wa-heading">
        <strong>{markup(criterion.title)}</strong>
        {criterion.level && <span>CEFR {criterion.level}</span>}
        <b>{criterion.score}</b>
      </div>
      {quotes.length > 0 && <blockquote>
        <span>{evidence}</span> {quotes.map((quote, index) =>
          <q key={index} lang="en" translate="no">{quote}</q>)}
      </blockquote>}
      {observations.map((text, index) => <p className="wa-observation" key={index}>
        <b>{observation}</b> {markup(text)}
      </p>)}
      <FeedbackLines lines={comments} />
      {observations.length > 0 && answer && <details className="wa-source">
        <summary>{viewAnswer}</summary>
        <p lang="en" translate="no">{answer}</p>
      </details>}
    </div>;
    })}
    {sections.map((section, i) => <section className="wa-section" key={i}>
      <h6>{section.title}</h6>
      <FeedbackLines lines={section.lines} />
    </section>)}
  </div>;
}
