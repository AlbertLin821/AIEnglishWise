import { useState } from 'react';
import { DIMENSION_KEYS, LEGACY_CRITERIA, scaffoldLabel, type ScaffoldCriterion } from '../utils/practiceScaffolds';
import type { EflActivity, EflPlan } from '../utils/efl';

export type ActivityRow = { key: ScaffoldCriterion; max_score?: 4; score: number | 'NA' | 'REVIEW'; zh: string; en: string; quote?: string };
/** The teacher-style explanation written from the student's previous answer. */
export type ScaffoldGuide = { mistake: string; examples: string[]; steps: string[]; grammar?: string; vocabulary?: string[]; more?: string };

function Feedback({ row, en }: { row?: ActivityRow; en: boolean }) {
  if (!row) return null;
  const comment = en ? row.en || row.zh : row.zh || row.en;
  return <>
    {row.quote && <p><strong>{en ? 'Your words' : '你的原句'}</strong> <q>{row.quote}</q></p>}
    {comment && <p>{comment}</p>}
  </>;
}
export type WritingDimension = {
  key: (typeof DIMENSION_KEYS)[ScaffoldCriterion];
  label: string;
  score: 1 | 2 | 3 | 4;
  max_score: 4;
  needs_support: boolean;
  quote: string;
  diagnosis: string;
  action_hint: string;
  self_check: string;
};
export type ActivityItem = EflActivity & {
  questionId: number;
  preTest: boolean;
  overall_summary?: string;
  dimensions?: WritingDimension[];
  grade: { rows: ActivityRow[]; level: string } | null;
  scaffolds: { key: ScaffoldCriterion; text: string; score: number | 'NA' | 'REVIEW' | null; guide?: ScaffoldGuide }[];
};
export type ActivityState = EflPlan & { threshold: number; current: number; items: ActivityItem[] };

const scoreText = (score: ActivityRow['score'] | null | undefined) => (typeof score === 'number' ? String(score) : '-');

/** What went wrong last time with the student's own sentences, then what to do this time. */
function Guide({ guide, teacherText, en }: { guide: ScaffoldGuide; teacherText: string; en: boolean }) {
  return (
    <div className="practice-guide">
      <h5>{en ? 'In your last practice' : '上一次的練習'}</h5>
      <p>{guide.mistake}</p>
      {guide.examples.length > 0 && <>
        <p className="practice-guide__label">{en ? 'You wrote' : '你寫的句子'}</p>
        <ul className="practice-guide__quotes">{guide.examples.map((quote) => <li key={quote}><q>{quote}</q></li>)}</ul>
      </>}
      <h5>{en ? 'This time you can' : '這一次你可以'}</h5>
      <ol>{guide.steps.map((step) => <li key={step}>{step}</li>)}</ol>
      {guide.grammar && <>
        <p className="practice-guide__label">{en ? 'Grammar note' : '文法補充'}</p>
        <p>{guide.grammar}</p>
      </>}
      {guide.vocabulary?.length ? <>
        <p className="practice-guide__label">{en ? 'Useful words' : '單字補充'}</p>
        <ul className="practice-guide__words">{guide.vocabulary.map((word) => <li key={word}>{word}</li>)}</ul>
      </> : null}
      {teacherText && <>
        <p className="practice-guide__label">{en ? 'Your teacher’s hint' : '老師的提示'}</p>
        <p>{teacherText}</p>
      </>}
      {guide.more && (
        <details className="practice-guide__more">
          <summary>{en ? 'Explain in more detail' : '看更仔細的說明'}</summary>
          <p>{guide.more}</p>
        </details>
      )}
    </div>
  );
}

const shortLabel: Record<WritingDimension['key'], [string, string]> = {
  content_task_completion: ['內容', 'Task'],
  organization_coherence: ['組織', 'Flow'],
  complexity: ['複雜度', 'Range'],
  accuracy: ['準確度', 'Accuracy'],
  pragmatic_appropriateness: ['語用', 'Tone'],
};

function MediationList({ item, en }: { item: ActivityItem; en: boolean }) {
  const dimensions = item.dimensions ?? [];
  const priority = dimensions.reduce((a, b) => a.score <= b.score ? a : b, dimensions[0]);
  const [selected, select] = useState(priority?.key);
  if (!priority) return null;
  return (
    <details className="practice-scaffolds__review" open={!item.grade}>
      <summary>
        <span className="when-closed">{en ? 'View feedback' : '查看回饋'}</span>
        <span className="when-open">{en ? 'Hide feedback' : '收合回饋'}</span>
      </summary>
      <div className="practice-scaffolds__choices" role="group" aria-label={en ? 'Previous task scores' : '上一題五向度分數'}>
        {dimensions.map(d => (
          <button key={d.key} type="button" aria-pressed={selected === d.key} onClick={() => select(d.key)}
            aria-controls={`feedback-${item.questionId}-${d.key}`} title={d.label}>
            {shortLabel[d.key][en ? 1 : 0]}
            <span>{d.score}/{d.max_score}</span>
          </button>
        ))}
      </div>
      {dimensions.map((d, i) => {
        const teacher = item.scaffolds.find((s) => DIMENSION_KEYS[s.key] === d.key)?.text;
        return (
          <div key={d.key} className="practice-guide" id={`feedback-${item.questionId}-${d.key}`} hidden={selected !== d.key}>
            <h5>
              {i + 1}. {d.label}{' · '}
              <span className="practice-guide__result">{d.needs_support ? (en ? 'Needs support' : '需要輔助') : (en ? 'Independent' : '獨立完成')} · {d.score}/{d.max_score}</span>
            </h5>
            <p><strong>{en ? 'Previous attempt' : '上一題診斷'}</strong> {d.quote && <>{en ? 'You wrote' : '你的原句'} <q lang="en">{d.quote}</q> </>}{d.diagnosis}</p>
            <p><strong>{d.needs_support ? (en ? 'What to try this time' : '這一題怎麼改') : (en ? 'Stretch goal' : '進階目標')}</strong> {d.action_hint}</p>
            {teacher && <p><strong>{en ? 'Teacher’s hint' : '老師的提示'}</strong> {teacher}</p>}
            {d.self_check && <p><strong>{en ? 'Self-check' : '自我檢查'}</strong> {d.self_check}</p>}
          </div>
        );
      })}
    </details>
  );
}

export default function PracticeScaffoldPanel({ item, previous, threshold, en }: {
  item: ActivityItem;
  previous?: ActivityItem;
  threshold: number;
  en: boolean;
}) {
  const earned = new Map(item.scaffolds.map((scaffold) => [scaffold.key, scaffold]));
  const lastScore = (key: ScaffoldCriterion) => previous?.grade?.rows.find((row) => row.key === key)?.score;
  const needed = LEGACY_CRITERIA.filter((key) => earned.has(key));
  const order = [...needed, ...LEGACY_CRITERIA.filter((key) => !earned.has(key))];
  const hasFeedback = !item.preTest && !!item.dimensions?.length;

  function summaryText() {
    if (hasFeedback) return item.overall_summary;
    if (item.preTest) return en ? 'Pre-test: no support or AI advice. Your AI score here decides the support for the next activity.' : '前測：這題不給輔助，也不給 AI 建議。這題的 AI 評分會決定下一題給你哪些輔助。';
    if (!previous?.grade) return en ? 'Support appears after the previous activity is scored.' : '上一題完成 AI 評分後，這裡會出現你的輔助。';

    const { rows } = previous.grade;
    const hasLowScore = LEGACY_CRITERIA.some((key) => {
      const score = lastScore(key);
      return typeof score === 'number' && score < threshold;
    });
    if (!hasLowScore && (!rows.length || rows.some((row) => typeof row.score !== 'number'))) {
      return en ? 'The previous score is incomplete, so no support can be chosen yet.' : '上一題的評分不完整，暫時無法判斷要給哪些輔助。';
    }
    if (needed.length) {
      return en ? `Based on the AI score of the previous activity, you get ${needed.length} kind(s) of support. Read them before you write.` : `依上一題的 AI 評分，你這題有 ${needed.length} 種輔助，寫之前先看一看。`;
    }
    if (hasLowScore) return en ? 'Some criteria scored low, but the teacher wrote no scaffold for them.' : '上一題有項目低於及格線，但老師沒有提供這幾項的輔助。';
    return en ? `Every criterion reached ${threshold} last time, so this activity needs no support.` : `上一題各項都達到 ${threshold} 分，這題不需要輔助。`;
  }
  const summary = summaryText();

  return (
    <section className="practice-scaffolds" aria-labelledby={`scaffolds-${item.questionId}`}>
      <h4 id={`scaffolds-${item.questionId}`} className="practice-scaffolds__title">{en ? 'Your AI tutor' : '懂你的 AI 小老師'}</h4>
      {summary && <p className="practice-scaffolds__note">{summary}</p>}
      {hasFeedback ? <MediationList key={item.questionId} item={item} en={en} /> : !item.preTest && previous?.grade && <ul className="practice-scaffolds__list">
        {order.map((key) => {
          const scaffold = earned.get(key);
          const label = scaffoldLabel(key, en);
          if (scaffold) {
            return (
              <li key={key} className="practice-scaffolds__card is-needed">
                <details open>
                  <summary>
                    <span className="practice-scaffolds__name">{label}</span>
                    <span className="practice-scaffolds__reason">
                      {en ? `Needs support · ${scoreText(scaffold.score)}/5` : `需要輔助 · ${scoreText(scaffold.score)}/5`}
                    </span>
                  </summary>
                  {scaffold.guide ? <Guide guide={scaffold.guide} teacherText={scaffold.text} en={en} /> : <>
                    {previous?.grade && <>
                      <p><strong>{en ? 'Previous feedback' : '上一題評語'}</strong></p>
                      <Feedback row={previous.grade.rows.find(row => row.key === key)} en={en} />
                    </>}
                    <p><strong>{en ? 'How to revise' : '這一題怎麼改'}</strong></p>
                    <p>{scaffold.text}</p>
                  </>}
                </details>
              </li>
            );
          }
          const score = lastScore(key);
          const reason = typeof score !== 'number'
            ? (en ? 'Not scored' : '尚未評分')
            : score < threshold
              ? (en ? 'No scaffold written for this criterion' : '老師未提供這項輔助')
              : (en ? `Reached · ${scoreText(score)}/5` : `已達標 · ${scoreText(score)}/5`);
          return (
            <li key={key} className="practice-scaffolds__card is-idle">
              <span className="practice-scaffolds__name">{label}</span>
              <span className="practice-scaffolds__reason">{reason}</span>
            </li>
          );
        })}
      </ul>}
      {item.grade ? (
        <div className="practice-scaffolds__scores">
          <h4 className="practice-scaffolds__title">{en ? 'AI score for this activity' : '這一題的 AI 評分'}</h4>
          <dl>
            {item.grade.rows.map((row) => (
              <div key={row.key} className={typeof row.score === 'number' && row.score < (row.max_score ?? threshold) ? 'is-low' : undefined}>
                <dt>{scaffoldLabel(row.key, en)}</dt>
                <dd>{scoreText(row.score)} / {row.max_score ?? 5}</dd>
                <dd><Feedback row={row} en={en} /></dd>
              </div>
            ))}
          </dl>
          <p className="practice-scaffolds__note">
            {item.grade.rows.some(row => row.max_score === 4)
              ? (en ? 'Scores of 1–3 receive support. A 4 earns a stretch goal.' : '1 至 3 分需要輔助，4 分代表獨立完成。')
              : en ? `Criteria below ${threshold} (in red) get support in the next activity.` : `紅色是低於 ${threshold} 分的項目，下一題會給這幾項輔助。`}
          </p>
        </div>
      ) : null}
    </section>
  );
}
