import React from 'react';
import { scoringApi } from '../../api';
import { canViewAiQueue } from '../../utils/teacherRole';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { Link } from 'react-router-dom';

function formatWait(seconds: number | null | undefined, minutesUnit: string): string {
  if (seconds === null || seconds === undefined) return '—';
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return minutesUnit.replace('{{minutes}}', String(minutes));
}

const AiQueueMonitor: React.FC = () => {
  const { t, locale } = useTeacherLocale();
  const [term, setTerm] = React.useState('');
  const matches = (row: any) =>
    [row.student?.name, row.student?.studentId, row.exam?.title, ...(row.classes ?? []).map((c: any) => c.name)]
      .join(' ')
      .toLowerCase()
      .includes(term.trim().toLowerCase());
  const [data, setData] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    if (!canViewAiQueue()) return;
    const load = () => {
      scoringApi
        .getQueueOverview()
        .then((res) => {
          setData(res.data);
          setFailed(false);
        })
        .catch((err) => {
          console.error(err);
          setFailed(true);
        })
        .finally(() => setLoading(false));
    };
    load();
    const id = window.setInterval(load, 5000);
    return () => window.clearInterval(id);
  }, []);

  if (!canViewAiQueue()) {
    return (
      <div className="card" role="status">
        <h1>{t('aiQueue.title')}</h1>
        <p className="mt-md">此帳號沒有 AI 評分佇列的檢視權限。</p>
      </div>
    );
  }

  return (
    <div className="fade-in">
      {failed && <p role="alert">{t('aiQueue.loadFailed')}</p>}
      <div className="page-header">
        <div>
          <h1>{t('aiQueue.title')}</h1>
        </div>
      </div>

      <label className="staff-select queue-search">
        {locale === 'en' ? 'Search class, assessment or student' : '搜尋班級、考卷或學生'}
        <input type="search" className="form-input" value={term} onChange={(e) => setTerm(e.target.value)} />
      </label>
      {!!data?.reviews?.filter(matches).length && (
        <>
          <h2>{locale === 'en' ? 'Needs review (latest 100)' : '需人工複閱（最近 100 筆）'}</h2>
          <ul className="staff-list">
            {data.reviews.filter(matches).map((r: any) => (
              <li key={r.sessionId}>
                <div>
                  <strong>
                    {r.student.name} · {r.exam.title}
                  </strong>
                  <small>
                    {r.student.studentId} · {r.classes.map((c: any) => c.name).join('、')}
                  </small>
                </div>
                <div className="staff-actions">
                  <Link
                    to={'/teacher/result/' + r.student.id + '?examId=' + r.exam.id + '&sessionId=' + r.sessionId}
                  >
                    {t('results.viewDetail')}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="my-lg">
        {t('aiQueue.total')} {data?.total ?? '…'} · {t('aiQueue.queued')} {data?.queued ?? '…'} ·{' '}
        {t('aiQueue.grading')} {data?.grading ?? '…'}
      </p>
      {loading ? (
        <div className="spinner" role="status" aria-label={locale === 'en' ? 'Loading queue' : '正在載入評分佇列'} />
      ) : !data?.items?.filter(matches).length ? (
        !failed && <p className="card" role="status">{term.trim() ? (locale === 'en' ? 'No matching jobs in the queue.' : '佇列中沒有符合搜尋條件的工作。') : t('aiQueue.empty')}</p>
      ) : (
        <ul className="staff-list">
          {data.items.filter(matches).map((item: any) => (
            <li key={item.sessionId}>
              <div>
                <strong>
                  {item.student?.name} · {item.exam?.title}
                </strong>
                <small>
                  {[
                    item.student?.studentId,
                    item.classes?.map((c: any) => c.name).join('、'),
                    item.answers
                      ?.map((a: any) => t('aiQueue.questionNumber', { n: a.question?.orderNum ?? '?' }))
                      .join('、'),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
              <div>
                {item.state === 'grading'
                  ? t('aiQueue.state.grading')
                  : item.state === 'queued'
                    ? t('aiQueue.state.queued')
                    : t('aiQueue.state.idle')}
                {item.position > 0 && (
                  <small>
                    {t('aiQueue.position')} {item.position} / {item.totalInMemoryQueue || item.position}
                  </small>
                )}
                {item.estimatedWaitSeconds != null && (
                  <small>
                    {t('aiQueue.estimatedWait')} {formatWait(item.estimatedWaitSeconds, t('aiQueue.waitMinutes'))}
                  </small>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default AiQueueMonitor;
