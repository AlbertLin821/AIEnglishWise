import React from 'react';
import { Navigate } from 'react-router-dom';
import { scoringApi } from '../../api';
import { canViewAiQueue } from '../../utils/teacherRole';
import ResizableTableContainer from '../../components/ResizableTableContainer';

function formatWait(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '—';
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `約 ${minutes} 分鐘`;
}

function stateLabel(state: string): string {
  if (state === 'grading') return 'AI 批改中';
  if (state === 'queued') return '排隊中';
  return '等待同步';
}

const AiQueueMonitor: React.FC = () => {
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
          <h3>AI序列</h3>
        </div>
      </div>

      <div className="dashboard-grid mb-lg">
        <div className="card">
          <h4 className="text-secondary">總筆數</h4>
          <div className="numeric-display">{data?.total ?? 0}</div>
        </div>
        <div className="card">
          <h4 className="text-secondary">排隊中</h4>
          <div className="numeric-display">{data?.queued ?? 0}</div>
        </div>
        <div className="card">
          <h4 className="text-secondary">AI 批改中</h4>
          <div className="numeric-display text-warning">{data?.grading ?? 0}</div>
        </div>
      </div>

      <div className="card table-card">
        {loading ? <div className="spinner" /> : (
          <ResizableTableContainer className="scroll-region-y" storageKey="ai-queue-monitor">
            <table className="table">
              <thead>
                <tr>
                  <th>狀態</th>
                  <th>序位</th>
                  <th>預估等待</th>
                  <th>班級</th>
                  <th>學號</th>
                  <th>學生</th>
                  <th>考卷</th>
                  <th>題目</th>
                </tr>
              </thead>
              <tbody>
                {(data?.items ?? []).map((item: any) => (
                  <tr key={item.sessionId}>
                    <td className="cell-nowrap">{stateLabel(item.state)}</td>
                    <td className="cell-nowrap">
                      {item.position ? `${item.position} / ${item.totalInMemoryQueue || item.position}` : '—'}
                    </td>
                    <td className="cell-nowrap">{formatWait(item.estimatedWaitSeconds)}</td>
                    <td className="cell-nowrap">
                      {item.classes?.map((row: any) => row.name).join('、') || '—'}
                    </td>
                    <td className="cell-student-id">{item.student?.studentId}</td>
                    <td className="cell-nowrap">{item.student?.name}</td>
                    <td className="cell-nowrap">{item.exam?.title}</td>
                    <td className="cell-wrap-sm">
                      {item.answers?.map((answer: any) => `第 ${answer.question?.orderNum ?? '?'} 題`).join('、') || '—'}
                    </td>
                  </tr>
                ))}
                {(data?.items ?? []).length === 0 && (
                  <tr>
                    <td colSpan={8} className="text-center text-secondary py-lg">目前沒有 AI 批改佇列。</td>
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
