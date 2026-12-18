import { useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { outcomesApi } from '../../api';
import { OutcomesFrame } from '../../../../speaking/packages/ui/src/components/outcomes/OutcomesFrame';
import { ClassReport } from '../../../../speaking/packages/ui/src/components/outcomes/ClassReport';
import '../../../../speaking/packages/ui/src/class-report.css';

/** School > teacher > class > practice outcomes of Writing practice sets. */
export default function TeacherOutcomes() {
  const navigate = useNavigate();
  const load = useCallback(() => outcomesApi.dashboard().then((r) => r.data), []);
  const report = useCallback((classId: string, examId: string) => navigate(`/teacher/outcomes/report/${classId}/${examId}`), [navigate]);
  return <OutcomesFrame load={load} onReport={report} />;
}

/** Printable class report of one Writing practice set. */
export function TeacherClassReport() {
  const navigate = useNavigate();
  const { classId, examId } = useParams();
  const cid = Number(classId), eid = Number(examId);
  const load = useCallback((questionId?: string) => outcomesApi.report(cid, eid, questionId ? Number(questionId) : undefined).then((r) => r.data), [cid, eid]);
  const loadInsights = useCallback((questionId?: string) => outcomesApi.insights(cid, eid, questionId ? Number(questionId) : undefined).then((r) => r.data), [cid, eid]);
  return <ClassReport load={load} loadInsights={loadInsights} onBack={() => navigate(-1)} />;
}
