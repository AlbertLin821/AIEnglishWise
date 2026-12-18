import { useEffect, useState } from 'react';
import { writingApi } from '../api';
import './ScaffoldTrend.css';

export type ScaffoldHistory = {
  items: { sessionId: number; questionId: number; examTitle: string; attemptNo: number; createdAt: string; preTest: boolean; scaffoldCount: number }[];
  summary: { activities: number; early: number | null; late: number | null; change: number | null };
};

const fmt = (n: number | null) => (n === null ? '-' : n.toFixed(1));

/**
 * Learning-history view of scaffold dependence: how many of the four scaffolds each practice activity needed.
 * Fewer scaffolds over time means the student is doing more on their own.
 */
export function ScaffoldTrendView({ history, en }: { history: ScaffoldHistory; en: boolean }) {
  const activities = history.items.filter((item) => !item.preTest);
  const { change, early, late } = history.summary;
  const verdict = change === null
    ? (en ? 'Needs at least two activities after a pre-test.' : '前測後至少完成兩題，才能比較變化。')
    : change < 0
      ? (en ? 'Needing less support' : '需要的輔助變少了')
      : change > 0
        ? (en ? 'Needing more support' : '需要的輔助變多了')
        : (en ? 'No change yet' : '目前沒有變化');
  return (
    <section className="card scaffold-trend" aria-labelledby="scaffold-trend-title">
      <h2 id="scaffold-trend-title" className="scaffold-trend__title">{en ? 'Scaffold dependence' : 'AI 輔助鷹架依賴度'}</h2>
      <div className="scaffold-trend__stats">
        <div>
          <span className="scaffold-trend__label">{en ? 'Change' : '依賴度變化'}</span>
          <strong className={'scaffold-trend__change' + (change !== null && change < 0 ? ' is-down' : change ? ' is-up' : '')}>
            {change === null ? '-' : (change > 0 ? '+' : '') + change + '%'}
          </strong>
          <span className="scaffold-trend__verdict">{verdict}</span>
        </div>
        <div>
          <span className="scaffold-trend__label">{en ? 'Average scaffolds per activity' : '每題平均輔助數'}</span>
          <strong>{fmt(early)} → {fmt(late)}</strong>
          <span className="scaffold-trend__verdict">{en ? 'Earlier half → later half' : '前半段 → 後半段'}</span>
        </div>
        <div>
          <span className="scaffold-trend__label">{en ? 'Activities' : '已完成練習題'}</span>
          <strong>{activities.length}</strong>
          <span className="scaffold-trend__verdict">{en ? 'Pre-tests not counted' : '不含前測'}</span>
        </div>
      </div>
      {activities.length ? (
        <ol className="scaffold-trend__bars" aria-label={en ? 'Scaffolds per activity, oldest first' : '每題輔助數，由舊到新'}>
          {activities.map((item, index) => (
            <li key={item.sessionId + '-' + item.questionId} title={item.examTitle}>
              <span className="scaffold-trend__bar" style={{ height: `${(item.scaffoldCount / 4) * 100}%` }} />
              <span className="scaffold-trend__count">{item.scaffoldCount}</span>
              <span className="scaffold-trend__index">{index + 1}</span>
              <span className="exam-setup-sr-only">{item.examTitle}：{en ? `${item.scaffoldCount} of 4 scaffolds` : `4 種中用了 ${item.scaffoldCount} 種輔助`}</span>
            </li>
          ))}
        </ol>
      ) : null}
      <p className="scaffold-trend__note">{en ? 'Each bar is one practice activity (0–4 scaffolds), oldest on the left.' : '每一條是一題練習用到的輔助數（0 至 4 種），左邊最早。'}</p>
    </section>
  );
}

/** Loads the history for the signed-in student, or for one student when a teacher passes studentId. */
export default function ScaffoldTrend({ studentId, en }: { studentId?: number; en: boolean }) {
  const [history, setHistory] = useState<ScaffoldHistory | null>(null);
  useEffect(() => {
    let live = true;
    (studentId ? writingApi.studentScaffoldHistory(studentId) : writingApi.myScaffoldHistory())
      .then((response) => { if (live) setHistory(response.data as ScaffoldHistory); })
      .catch(() => { if (live) setHistory(null); });
    return () => { live = false; };
  }, [studentId]);
  if (!history || !history.items.length) return null;
  return <ScaffoldTrendView history={history} en={en} />;
}
