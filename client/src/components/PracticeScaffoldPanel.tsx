import { scaffoldLabel, type ScaffoldCriterion } from '../utils/practiceScaffolds';
import { emptyScaffoldStatus } from '../../../speaking/packages/ui/src/lib/scaffold-status';
import type { EflActivity, EflPlan } from '../utils/efl';

export type ActivityRow = { key: ScaffoldCriterion; score: number | 'NA' | 'REVIEW'; zh: string; en: string };
export type ActivityItem = EflActivity & {
  questionId: number;
  preTest: boolean;
  grade: { rows: ActivityRow[]; level: string } | null;
  scaffolds: { key: ScaffoldCriterion; text: string; score: number | 'NA' | 'REVIEW' | null }[];
};
export type ActivityState = EflPlan & { threshold: number; current: number; items: ActivityItem[] };

const scoreText = (score: ActivityRow['score'] | null) => (typeof score === 'number' ? String(score) : '-');

function supportNote(previous: ActivityItem | undefined, threshold: number, en: boolean) {
  switch (emptyScaffoldStatus(previous?.grade?.rows, threshold)) {
    case 'waiting':
      return en ? 'Complete the previous activity to check for hints.' : '請先完成上一題，評分後再查看輔助。';
    case 'incomplete':
      return en ? 'Some scores are unavailable for the previous activity. There are no hints for this one.' : '上一題的評分不完整，這一題暫無輔助。';
    case 'unavailable':
      return en ? 'Some scores were below the pass mark. This activity has no matching hints.' : '上一題有項目未達及格線，這一題未提供對應的輔助。';
    case 'passed':
      return en ? `You scored at least ${threshold} on all four criteria in the previous activity.` : `上一題四項分數都達到 ${threshold} 分，這一題不需要輔助。`;
  }
}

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
          {supportNote(previous, threshold, en)}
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
