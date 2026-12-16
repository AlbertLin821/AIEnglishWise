import { scaffoldLabel, type ScaffoldCriterion } from '../utils/practiceScaffolds';

export type ActivityRow = { key: ScaffoldCriterion; score: number | 'NA' | 'REVIEW'; zh: string; en: string };
export type ActivityItem = {
  questionId: number;
  preTest: boolean;
  grade: { rows: ActivityRow[]; level: string } | null;
  scaffolds: { key: ScaffoldCriterion; text: string; score: number | 'NA' | 'REVIEW' | null }[];
};
export type ActivityState = { threshold: number; current: number; items: ActivityItem[] };

const scoreText = (score: ActivityRow['score'] | null) => (typeof score === 'number' ? String(score) : '-');

/** Shows the pre-test note, the scaffolds this student earned and why, and this activity's scores once graded. */
export default function PracticeScaffoldPanel({ item, previous, threshold, en }: {
  item: ActivityItem;
  previous?: ActivityItem;
  threshold: number;
  en: boolean;
}) {
  return (
    <section className="practice-scaffolds" aria-label={en ? 'System support' : '系統輔助'}>
      {item.preTest ? (
        <p className="practice-scaffolds__note">
          <strong>{en ? 'Pre-test' : '前測'}</strong>
          {en ? ' No hints or AI advice here. Answer on your own; your scores decide the support you get next.' : '：這題不提供提示和 AI 建議，請自己作答。分數會決定下一題給你哪些輔助。'}
        </p>
      ) : item.scaffolds.length ? (
        <>
          <h3 className="practice-scaffolds__title">{en ? 'Support for this activity' : '這一題的輔助'}</h3>
          <ul className="practice-scaffolds__list">
            {item.scaffolds.map((scaffold) => (
              <li key={scaffold.key}>
                <span className="practice-scaffolds__reason">
                  {en
                    ? `${scaffoldLabel(scaffold.key, true)}: last score ${scoreText(scaffold.score)}, below ${threshold}`
                    : `${scaffoldLabel(scaffold.key, false)}：上一題 ${scoreText(scaffold.score)} 分，低於 ${threshold} 分`}
                </span>
                <p>{scaffold.text}</p>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="practice-scaffolds__note">
          {previous?.grade
            ? en ? `Every criterion reached ${threshold} last time, so this activity needs no support.` : `上一題每一項都達到 ${threshold} 分，這一題不需要輔助。`
            : en ? 'No support for this activity.' : '這一題沒有輔助。'}
        </p>
      )}
      {item.grade ? (
        <div className="practice-scaffolds__scores">
          <h3 className="practice-scaffolds__title">{en ? 'Scores for this activity' : '這一題的分數'}</h3>
          <dl>
            {item.grade.rows.map((row) => (
              <div key={row.key} className={typeof row.score === 'number' && row.score < threshold ? 'is-low' : undefined}>
                <dt>{scaffoldLabel(row.key, en)}</dt>
                <dd>{scoreText(row.score)} / 5</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </section>
  );
}
