import { SCAFFOLD_CRITERIA, scaffoldLabel, type ScaffoldCriterion } from '../utils/practiceScaffolds';
import type { EflActivity, EflPlan } from '../utils/efl';

export type ActivityRow = { key: ScaffoldCriterion; score: number | 'NA' | 'REVIEW'; zh: string; en: string; quote?: string };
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
export type ActivityItem = EflActivity & {
  questionId: number;
  preTest: boolean;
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

/**
 * Dynamic-assessment support above the writing area: one card per criterion. Criteria that scored below the
 * pass mark on the previous activity come first, already open; the rest show why none is given.
 */
export default function PracticeScaffoldPanel({ item, previous, threshold, en }: {
  item: ActivityItem;
  previous?: ActivityItem;
  threshold: number;
  en: boolean;
}) {
  const earned = new Map(item.scaffolds.map((scaffold) => [scaffold.key, scaffold]));
  const lastScore = (key: ScaffoldCriterion) => previous?.grade?.rows.find((row) => row.key === key)?.score;
  const needed = SCAFFOLD_CRITERIA.filter((key) => earned.has(key));
  const order = [...needed, ...SCAFFOLD_CRITERIA.filter((key) => !earned.has(key))];
  const low = SCAFFOLD_CRITERIA.filter((key) => { const s = lastScore(key); return typeof s === 'number' && s < threshold; });
  const summary = item.preTest
    ? (en ? 'Pre-test: no support or AI advice. Your AI score here decides the support for the next activity.' : '前測：這題不給輔助，也不給 AI 建議。這題的 AI 評分會決定下一題給你哪些輔助。')
    : !previous?.grade
      ? (en ? 'Support appears after the previous activity is scored.' : '上一題完成 AI 評分後，這裡會出現你的輔助。')
      : previous.grade.rows.some((row) => typeof row.score !== 'number') && !low.length
        ? (en ? 'The previous score is incomplete, so no support can be chosen yet.' : '上一題的評分不完整，暫時無法判斷要給哪些輔助。')
      : needed.length
        ? (en ? `Based on the AI score of the previous activity, you get ${needed.length} kind(s) of support. Read them before you write.` : `依上一題的 AI 評分，你這題有 ${needed.length} 種輔助，寫之前先看一看。`)
        : low.length
          ? (en ? 'Some criteria scored low, but the teacher wrote no scaffold for them.' : '上一題有項目低於及格線，但老師沒有提供這幾項的輔助。')
          : (en ? `Every criterion reached ${threshold} last time, so this activity needs no support.` : `上一題四項都達到 ${threshold} 分，這題不需要輔助。`);

  return (
    <section className="practice-scaffolds" aria-labelledby={`scaffolds-${item.questionId}`}>
      <h4 id={`scaffolds-${item.questionId}`} className="practice-scaffolds__title">{en ? 'Dynamic assessment support' : '動態評量輔助'}</h4>
      <p className="practice-scaffolds__note">{summary}</p>
      <ul className="practice-scaffolds__list">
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
                      {en ? `Needs support · ${scoreText(scaffold.score)}/${threshold}` : `需要輔助 · ${scoreText(scaffold.score)}/${threshold}`}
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
          const reason = item.preTest || !previous?.grade
            ? (en ? 'Decided after scoring' : '評分後決定')
            : typeof score === 'number' && score < threshold
              ? (en ? 'No scaffold written for this criterion' : '老師未提供這項輔助')
              : (en ? `Reached · ${scoreText(score)}/${threshold}` : `已達標 · ${scoreText(score)}/${threshold}`);
          return (
            <li key={key} className="practice-scaffolds__card is-idle">
              <span className="practice-scaffolds__name">{label}</span>
              <span className="practice-scaffolds__reason">{reason}</span>
            </li>
          );
        })}
      </ul>
      {item.grade ? (
        <div className="practice-scaffolds__scores">
          <h4 className="practice-scaffolds__title">{en ? 'AI score for this activity' : '這一題的 AI 評分'}</h4>
          <dl>
            {item.grade.rows.map((row) => (
              <div key={row.key} className={typeof row.score === 'number' && row.score < threshold ? 'is-low' : undefined}>
                <dt>{scaffoldLabel(row.key, en)}</dt>
                <dd>{scoreText(row.score)} / 5</dd>
                <dd><Feedback row={row} en={en} /></dd>
              </div>
            ))}
          </dl>
          <p className="practice-scaffolds__note">
            {en ? `Criteria below ${threshold} (in red) get support in the next activity.` : `紅色是低於 ${threshold} 分的項目，下一題會給這幾項輔助。`}
          </p>
        </div>
      ) : null}
    </section>
  );
}
