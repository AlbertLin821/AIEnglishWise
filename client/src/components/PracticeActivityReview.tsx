import { useEffect, useState } from 'react';
import { writingApi } from '../api';
import { LEGACY_CRITERIA, SCAFFOLD_CRITERIA, scaffoldLabel } from '../utils/practiceScaffolds';
import type { ActivityState } from './PracticeScaffoldPanel';
import EflTeacherReview from './EflTeacherReview';

/** Teacher table: each activity's scores and the scaffolds the student was shown. */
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
  if (error) return <p className="wr-note wr-note--danger" role="alert">{en ? 'Could not load activity scores.' : '無法載入活動分數。'}</p>;
  if (!review) return <p className="wr-note" role="status">{en ? 'Loading activity scores...' : '正在載入活動分數…'}</p>;
  if (review.policy === 'efl-v2') return <EflTeacherReview review={review} sessionId={sessionId} en={en} canReview={canReview} onChange={setReview} />;
  if (!review.items.some((item) => item.grade)) return <p className="wr-note">{en ? 'No activity has been scored yet.' : '還沒有已評分的活動。'}</p>;
  const criteria = review.items.some(item => item.grade?.rows.some(row => row.key === 'organization')) ? SCAFFOLD_CRITERIA : LEGACY_CRITERIA;
  return (
    <div className="staff-table-wrap staff-table-wrap--scroll wr-activity">
      <table className="staff-table">
        <caption>
          {en ? 'Activity scores and support' : '練習活動分數與輔助'}
        </caption>
        <thead>
          <tr>
            <th scope="col">{en ? 'Activity' : '活動'}</th>
            {criteria.map((key) => <th scope="col" key={key} className="staff-table__num">{scaffoldLabel(key, en)}</th>)}
            <th scope="col">{en ? 'Support shown' : '給了哪些輔助'}</th>
          </tr>
        </thead>
        <tbody>
          {review.items.map((item, index) => !chineseQuestionIds.includes(item.questionId) && (
            <tr key={item.questionId}>
              <th scope="row" className="wr-activity__name">{item.preTest ? (en ? 'Pre-test' : '前測') : (en ? `Activity ${index}` : `活動 ${index}`)}</th>
              {criteria.map((key) => {
                const row = item.grade?.rows.find((r) => r.key === key);
                const score = row?.score;
                return <td key={key} className={typeof score === 'number' && score < (row?.max_score ?? review.threshold) ? 'staff-table__num wr-low' : 'staff-table__num'}>{typeof score === 'number' ? `${score}/${row?.max_score ?? 5}` : '-'}</td>;
              })}
              <td>{item.preTest ? (en ? 'None (pre-test)' : '無（前測）') : item.scaffolds.length ? item.scaffolds.map((s) => scaffoldLabel(s.key, en)).join(en ? ', ' : '、') : (en ? 'None' : '無')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
