import { useEffect, useState } from 'react';
import { writingApi } from '../api';
import { SCAFFOLD_CRITERIA, scaffoldLabel } from '../utils/practiceScaffolds';
import type { ActivityState } from './PracticeScaffoldPanel';
import EflTeacherReview from './EflTeacherReview';

/** Teacher table: each activity's four scores and the scaffolds the student was shown. */
export default function PracticeActivityReview({ sessionId, en, canReview, chineseQuestionIds }: {
  sessionId: number; en: boolean; canReview: boolean; chineseQuestionIds: number[];
}) {
  const [review, setReview] = useState<ActivityState | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    writingApi.activityReview(sessionId).then((res) => { if (alive) setReview(res.data); }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [sessionId]);
  if (error) return <p className="text-sm text-danger mb-lg" role="alert">{en ? 'Could not load activity scores.' : '無法載入活動分數。'}</p>;
  if (!review) return <p className="text-sm text-secondary mb-lg" role="status">{en ? 'Loading activity scores...' : '正在載入活動分數…'}</p>;
  if (review.policy === 'efl-v2') return <EflTeacherReview review={review} sessionId={sessionId} en={en} canReview={canReview} onChange={setReview} />;
  if (!review.items.some((item) => item.grade)) return <p className="text-sm text-secondary mb-lg">{en ? 'No activity has been scored yet.' : '還沒有已評分的活動。'}</p>;
  const cell = (score: unknown) => (typeof score === 'number' ? score : '-');
  return (
    <div className="mb-lg table-scroll">
      <table className="table table--compact" style={{ fontSize: 'var(--font-size-sm)' }}>
        <caption className="text-left text-secondary">
          {en ? `Practice activities (support below ${review.threshold})` : `練習活動分數（低於 ${review.threshold} 分給輔助）`}
        </caption>
        <thead>
          <tr>
            <th scope="col">{en ? 'Activity' : '活動'}</th>
            {SCAFFOLD_CRITERIA.map((key) => <th scope="col" key={key}>{scaffoldLabel(key, en)}</th>)}
            <th scope="col">{en ? 'Support shown' : '給了哪些輔助'}</th>
          </tr>
        </thead>
        <tbody>
          {review.items.map((item, index) => !chineseQuestionIds.includes(item.questionId) && (
            <tr key={item.questionId}>
              <th scope="row">{item.preTest ? (en ? 'Pre-test' : '前測') : (en ? `Activity ${index}` : `活動 ${index}`)}</th>
              {SCAFFOLD_CRITERIA.map((key) => {
                const score = item.grade?.rows.find((row) => row.key === key)?.score;
                return <td key={key} className={typeof score === 'number' && score < review.threshold ? 'text-danger' : undefined}>{cell(score)}</td>;
              })}
              <td>{item.preTest ? (en ? 'None (pre-test)' : '無（前測）') : item.scaffolds.length ? item.scaffolds.map((s) => scaffoldLabel(s.key, en)).join(en ? ', ' : '、') : (en ? 'None' : '無')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
