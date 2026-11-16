import React from 'react';
import { Navigate } from 'react-router-dom';
import { scoringApi } from '../../api';
import { canViewAiQueue } from '../../utils/teacherRole';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import ResizableTableContainer from '../../components/ResizableTableContainer';

function formatWait(seconds: number | null | undefined, minutesUnit: string): string {
  if (seconds === null || seconds === undefined) return '—';
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return minutesUnit.replace('{{minutes}}', String(minutes));
}

const AiQueueMonitor: React.FC = () => {
  const { t } = useTeacherLocale();
  const [data, setData] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    if (!canViewAiQueue()) return;
    const load = () => {
      scoringApi.getQueueOverview()
        .then((res) => setData(res.data))
        .catch((err) => {
          console.error(err);
          setData({ total: 0, queued: 0, grading: 0, items: [] });
        })
        .finally(() => setLoading(false));
    };
    load();
    const id = window.setInterval(load, 5000);
    return () => window.clearInterval(id);
  }, []);

  if (!canViewAiQueue()) {
    return <Navigate to="/teacher/overview" replace />;
  }

  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h3>{t('aiQueue.title')}</h3>
        </div>
      </div>

      <div className="dashboard-grid mb-lg">
        <div className="card">
          <h4 className="text-secondary">{t('aiQueue.total')}</h4>
          <div className="numeric-display">{data?.total ?? 0}</div>
        </div>
        <div className="card">
          <h4 className="text-secondary">{t('aiQueue.queued')}</h4>
          <div className="numeric-display">{data?.queued ?? 0}</div>
        </div>
        <div className="card">
          <h4 className="text-secondary">{t('aiQueue.grading')}</h4>
          <div className="numeric-display text-warning">{data?.grading ?? 0}</div>
        </div>
      </div>

      <div className="card table-card">
        {loading ? <div className="spinner" /> : (
          <ResizableTableContainer className="scroll-region-y" storageKey="ai-queue-monitor">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('aiQueue.statusLabel')}</th>
                  <th>{t('aiQueue.position')}</th>
                  <th>{t('aiQueue.estimatedWait')}</th>
                  <th>{t('aiQueue.class')}</th>
                  <th>{t('aiQueue.studentId')}</th>
                  <th>{t('aiQueue.student')}</th>
                  <th>{t('aiQueue.exam')}</th>
                  <th>{t('aiQueue.question')}</th>
                </tr>
              </thead>
              <tbody>
                {(data?.items ?? []).map((item: any) => (
                  <tr key={item.sessionId}>
                    <td className="cell-nowrap">{t(`aiQueue.state.${item.state === 'grading' ? 'grading' : item.state === 'queued' ? 'queued' : 'idle'}`)}</td>
                    <td className="cell-nowrap">
                      {item.position ? `${item.position} / ${item.totalInMemoryQueue || item.position}` : '—'}
                    </td>
                    <td className="cell-nowrap">{formatWait(item.estimatedWaitSeconds, t('aiQueue.waitMinutes'))}</td>
                    <td className="cell-nowrap">
                      {item.classes?.map((row: any) => row.name).join('、') || '—'}
                    </td>
                    <td className="cell-student-id">{item.student?.studentId}</td>
                    <td className="cell-nowrap">{item.student?.name}</td>
                    <td className="cell-nowrap">{item.exam?.title}</td>
                    <td className="cell-wrap-sm">
                      {(item.answers?.map((answer: any) => t('aiQueue.questionNumber', { n: answer.question?.orderNum ?? '?' })).join('、')) || '—'}
                    </td>
                  </tr>
                ))}
                {(data?.items ?? []).length === 0 && (
                  <tr>
                    <td colSpan={8} className="text-center text-secondary py-lg">{t('aiQueue.empty')}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </ResizableTableContainer>
        )}
      </div>
    </div>
  );
};

export default AiQueueMonitor;
