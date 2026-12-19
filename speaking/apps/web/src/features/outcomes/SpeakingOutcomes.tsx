import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClassReport, OutcomesFrame, type Insights, type ReportData } from '@speakingwise/ui';
import { api } from '../../lib/api';

/**
 * School > teacher > class > practice outcomes of Speaking practice, and the printable class report of one practice.
 * The report is addressed as ?section=outcomes&report=<classId>:<examId>.
 * Both sit under the page title that TeachingPage renders; their styles are in packages/ui/src/class-report.css.
 */
export function SpeakingOutcomes() {
  const [params, setParams] = useSearchParams();
  const [classId, examId] = (params.get('report') ?? '').split(':');
  const load = useCallback(() => api.get('/teaching/outcomes'), []);
  const open = useCallback((cid: string, eid: string) => setParams({ section: 'outcomes', report: `${cid}:${eid}` }), [setParams]);
  const base = `/teaching/outcomes/classes/${classId}/exams/${examId}`;
  const query = (taskId?: string) => (taskId ? `?questionId=${encodeURIComponent(taskId)}` : '');
  const report = useCallback((taskId?: string) => api.get<ReportData>(`${base}/report${query(taskId)}`), [base]);
  const insights = useCallback((taskId?: string) => api.get<Insights>(`${base}/insights${query(taskId)}`), [base]);
  if (classId && examId) {
    return (
      <ClassReport
        load={report}
        loadInsights={insights}
        backHref={`${window.location.pathname}?section=outcomes`}
        onBack={() => setParams({ section: 'outcomes' })}
      />
    );
  }
  return (
    <OutcomesFrame
      load={load}
      onReport={open}
      emptyAction={<button type="button" className="staff-btn staff-btn--primary" onClick={() => setParams({ section: 'exams' })}>前往考卷</button>}
    />
  );
}
