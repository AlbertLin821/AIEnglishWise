import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { examsApi, classesApi, scoringApi, writingApi } from '../../api';
import { getTeacherRole } from '../../utils/teacherRole';
import * as XLSX from 'xlsx';
import {
  earnedPointsOnQuestion,
  formatSessionTotalScore,
  hasCompleteScores,
  sessionEarnedPoints,
  sessionMaxPoints,
} from '../../utils/sessionScore';
import ResizableTableContainer from '../../components/ResizableTableContainer';
import ActionMenu from '../../components/ActionMenu';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import { useTableVirtualizer } from '../../hooks/useTableVirtualizer';

const RESULTS_FILTER_STORAGE_KEY = 'teacher-results-filter';

function toPositiveIdOrNull(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function readSavedFilters(): { classId: number | null; examId: number | null } {
  try {
    const raw = localStorage.getItem(RESULTS_FILTER_STORAGE_KEY);
    if (!raw) return { classId: null, examId: null };
    const parsed = JSON.parse(raw);
    return {
      classId: toPositiveIdOrNull(parsed?.classId),
      examId: toPositiveIdOrNull(parsed?.examId),
    };
  } catch {
    return { classId: null, examId: null };
  }
}

const ResultsView: React.FC = () => {
  const role = getTeacherRole();
  const canGrade = role === 'admin';
  const navigate = useNavigate();
  const { notify } = useToast();
  const confirm = useConfirm();
  const [results, setResults] = useState<any[]>([]);
  const resultsScrollRef = useRef<HTMLDivElement | null>(null);
  const resultsVirtual = useTableVirtualizer({
    count: results.length,
    scrollRef: resultsScrollRef,
    threshold: 50,
    estimateSize: 48,
  });
  const [classes, setClasses] = useState<any[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [searchParams, setSearchParams] = useSearchParams();
  // URL query params take precedence so results views can be deep-linked and
  // shared; fall back to the last-used filters saved in localStorage.
  const savedFilters = readSavedFilters();
  const initialClassId = searchParams.has('classId')
    ? toPositiveIdOrNull(searchParams.get('classId'))
    : savedFilters.classId;
  const initialExamId = searchParams.has('examId')
    ? toPositiveIdOrNull(searchParams.get('examId'))
    : savedFilters.examId;
  const [selectedClassId, setSelectedClassId] = useState<number | null>(initialClassId);
  /** null = 不篩考卷（該班級全部） */
  const [selectedExamId, setSelectedExamId] = useState<number | null>(initialExamId);
  const [loading, setLoading] = useState(false);
  const [batchGrading, setBatchGrading] = useState(false);
  const [regradingSessionId, setRegradingSessionId] = useState<number | null>(null);
  const [exportingResearch, setExportingResearch] = useState<'metrics' | 'raw' | null>(null);

  useEffect(() => {
    classesApi.getOptions().then(res => {
      const nextClasses = Array.isArray(res.data) ? res.data : [];
      setClasses(nextClasses);
      setSelectedClassId((current) =>
        current && !nextClasses.some((c: any) => c.id === current) ? null : current,
      );
    });
  }, []);

  useEffect(() => {
    examsApi.getOptions(selectedClassId ?? undefined).then((res) => {
      setExams(Array.isArray(res.data) ? res.data : []);
    });
  }, [selectedClassId]);

  useEffect(() => {
    try {
      localStorage.setItem(
        RESULTS_FILTER_STORAGE_KEY,
        JSON.stringify({ classId: selectedClassId, examId: selectedExamId }),
      );
    } catch {
      /* localStorage may be blocked. */
    }

    const next = new URLSearchParams(searchParams);
    if (selectedClassId) next.set('classId', String(selectedClassId));
    else next.delete('classId');
    if (selectedExamId) next.set('examId', String(selectedExamId));
    else next.delete('examId');
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [selectedClassId, selectedExamId, searchParams, setSearchParams]);

  useEffect(() => {
    if (!selectedClassId && selectedExamId === null) {
      setResults([]);
      return;
    }
    setLoading(true);
    examsApi
      .getResults(selectedClassId, selectedExamId ?? undefined)
      .then((res) => {
        setResults(res.data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [selectedClassId, selectedExamId]);

  useEffect(() => {
    if (!selectedClassId && selectedExamId === null) return;
    const hasActiveAiWork = results.some(
      (row) => row.hasAiQueued || row.hasAiGrading || row.status === 'submitted',
    );
    if (!hasActiveAiWork) return;

    const timer = window.setInterval(() => {
      examsApi
        .getResults(selectedClassId, selectedExamId ?? undefined)
        .then((res) => setResults(res.data))
        .catch(() => {
          /* Keep the current table while the next poll retries. */
        });
    }, 5000);

    return () => window.clearInterval(timer);
  }, [results, selectedClassId, selectedExamId]);

  const calculateTotal = (answers: any[]) =>
    hasCompleteScores(answers) ? `${formatSessionTotalScore(answers)} 分` : '—';

  const statusLabel = (row: any) => {
    if (row.resultFlag === 'absent' || row.resultFlag === 'blank' || row.resultFlag === 'violation') {
      return { text: '已評分', className: 'badge-success' };
    }
    if (row.hasAiQueued) {
      return { text: '排隊中', className: 'badge-secondary' };
    }
    if (row.hasAiGrading) {
      return { text: 'AI 批改中', className: 'badge-warning' };
    }
    if (row.hasPendingReview) {
      return { text: '已評分（待複閱）', className: 'badge-warning' };
    }
    if (row.status === 'graded') {
      return { text: '已評分', className: 'badge-success' };
    }
    if (row.status === 'submitted') {
      const hasUnscoredAnswer = (row.answers || []).some(
        (answer: any) => answer.aiScore === null || answer.aiScore === undefined,
      );
      if (hasUnscoredAnswer) {
        return { text: '排隊中', className: 'badge-secondary' };
      }
    }
    return { text: '待評分', className: 'badge-warning' };
  };

  const resultFlagLabel = (row: any) => {
    if (row.resultFlag === 'absent') return { text: '缺考', className: 'badge-warning' };
    if (row.resultFlag === 'blank') return { text: '交白卷', className: 'badge-secondary' };
    if (row.resultFlag === 'violation') return { text: '違規', className: 'badge-danger' };
    return null;
  };

  const exportStatusNote = (row: any) => {
    const notes: string[] = [];
    const flag = resultFlagLabel(row)?.text;
    if (flag) notes.push(flag);
    if (row.reviewStatus === 'open') notes.push('有疑慮');
    if (row.hasAiQueued) notes.push('排隊中');
    if (row.hasAiGrading) notes.push('AI批改中');
    if (row.hasPendingReview) notes.push('待複閱');
    if (row.status !== 'graded' && !row.hasAiQueued && !row.hasAiGrading && !row.hasPendingReview) {
      notes.push(statusLabel(row).text);
    }
    return notes.join('、');
  };

  const handleTriggerScoring = async (sessionId: number) => {
    if (!canGrade || regradingSessionId) return;
    if (!(await confirm({
      message: '確定要重新送出此份考卷給 AI 批改？原有 AI 分數與評語可能會被更新。',
      confirmLabel: '重新批改',
    }))) {
      return;
    }
    setRegradingSessionId(sessionId);
    try {
      await scoringApi.scoreSession(sessionId);
      const res = await examsApi.getResults(selectedClassId, selectedExamId ?? undefined);
      setResults(res.data);
      notify('已重新送入 AI 批改佇列。', 'success');
    } catch {
      notify('重新批改失敗，請稍後再試。', 'error');
    } finally {
      setRegradingSessionId(null);
    }
  };

  const handleBatchEssayGrade = async () => {
    if (!selectedClassId || !selectedExamId) {
      notify('請先選擇班級與單一考卷', 'error');
      return;
    }
    if (!(await confirm({
      message: '將批次送出此班、此考卷所有已交卷學生的非選擇題給 AI 批改，可能耗時較久。確定繼續？',
      confirmLabel: '開始批次批改',
    }))) {
      return;
    }
    setBatchGrading(true);
    try {
      const res = await scoringApi.batchEssayGrade(selectedExamId, selectedClassId);
      const d = res.data as {
        processed?: number;
        skipped?: number;
        failed?: { sessionId: number; reason: string }[];
        message?: string;
      };
      const failed = d.failed?.length ? `\n失敗筆數：${d.failed.length}` : '';
      notify(
        `${d.message ?? '批次完成'}\n已處理：${d.processed ?? 0}、略過：${d.skipped ?? 0}${failed}`,
        failed ? 'warning' : 'success',
      );
      const r = await examsApi.getResults(selectedClassId, selectedExamId);
      setResults(r.data);
    } catch {
      notify('集體批閱失敗', 'error');
    } finally {
      setBatchGrading(false);
    }
  };

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportResearchCsv = async (kind: 'metrics' | 'raw') => {
    if (!selectedExamId) {
      notify('請先選擇單一考卷，才能匯出研究 log。', 'error');
      return;
    }
    setExportingResearch(kind);
    try {
      const classId = selectedClassId ?? null;
      const res =
        kind === 'metrics'
          ? await writingApi.exportExamMetricsCsv(selectedExamId, classId)
          : await writingApi.exportExamRawLogCsv(selectedExamId, classId);
      const suffix = classId ? `-class${classId}` : '';
      const name =
        kind === 'metrics'
          ? `writing-metrics-exam${selectedExamId}${suffix}.csv`
          : `writing-raw-log-exam${selectedExamId}${suffix}.csv`;
      downloadBlob(new Blob([res.data], { type: 'text/csv;charset=utf-8' }), name);
      notify(kind === 'metrics' ? '已匯出研究指標 CSV。' : '已匯出完整原始 log CSV。', 'success');
    } catch {
      notify('匯出研究資料失敗，請稍後再試。', 'error');
    } finally {
      setExportingResearch(null);
    }
  };

  const handleExport = () => {
    if (results.length === 0) return;
    const sortedAnswers = (answers: any[]) =>
      [...(answers || [])].sort(
        (a, b) => (a.question?.orderNum ?? 0) - (b.question?.orderNum ?? 0),
      );
    const maxQ = Math.max(
      ...results.map((r) => sortedAnswers(r.answers).length),
      0,
    );
    const classNamesForRow = (row: any) =>
      (row.student?.classes ?? [])
        .map((item: any) => item.class?.name)
        .filter(Boolean)
        .join('、');
    const exportRows = [...results].sort((a, b) => {
      const classCompare = classNamesForRow(a).localeCompare(classNamesForRow(b), 'zh-Hant-u-co-stroke', {
        numeric: true,
        sensitivity: 'base',
      });
      if (classCompare !== 0) return classCompare;
      return String(a.student?.studentId ?? '').localeCompare(String(b.student?.studentId ?? ''), undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    });
    const data = exportRows.map((r) => {
      const sorted = sortedAnswers(r.answers);
      const classNames = classNamesForRow(r);
      const row: Record<string, string | number> = {
        班級: classNames,
        座號: r.student.studentId,
        姓名: r.student.name,
        考試項目: r.exam.title,
        總分: hasCompleteScores(r.answers) ? sessionEarnedPoints(r.answers) : '',
        滿分: hasCompleteScores(r.answers) ? sessionMaxPoints(r.answers) : '',
        狀態: exportStatusNote(r),
      };
      for (let i = 0; i < maxQ; i++) {
        const a = sorted[i];
        const key = `題${i + 1}`;
        row[key] = a
          ? earnedPointsOnQuestion(a.aiScore, a.question?.maxPoints)
          : '';
      }
      return row;
    });
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '成績報表');
    XLSX.writeFile(wb, `成績報表_${new Date().toLocaleDateString()}.xlsx`);
  };

  const renderResultRow = (
    r: any,
    opts?: { index?: number; measureRef?: (node: Element | null) => void },
  ) => (
    <tr key={r.id} data-index={opts?.index} ref={opts?.measureRef}>
      <td>{r.student.studentId}</td>
      <td className="cell-nowrap"><b>{r.student.name}</b></td>
      <td className="cell-wrap-sm">{r.exam.title}</td>
      <td>
        <span className={`badge ${statusLabel(r).className}`}>
          {statusLabel(r).text}
        </span>
        {resultFlagLabel(r) && (
          <span className={`badge ${resultFlagLabel(r)!.className} ml-xs`}>
            {resultFlagLabel(r)!.text}
          </span>
        )}
        {r.reviewStatus === 'open' && (
          <span className="badge badge-warning ml-xs">有疑慮</span>
        )}
      </td>
      <td><b>{calculateTotal(r.answers)}</b></td>
      <td className="action-cell">
        <ActionMenu>
          <button
            type="button"
            className="action-menu__item"
            disabled={typeof r.student?.id !== 'number'}
            onClick={() => {
              if (typeof r.student?.id === 'number') {
                navigate(`/teacher/result/${r.student.id}`);
              }
            }}
          >查看細節</button>
          {canGrade && (
            <button
              type="button"
              className="action-menu__item"
              disabled={regradingSessionId === r.id || r.hasAiQueued || r.hasAiGrading}
              onClick={() => handleTriggerScoring(r.id)}
            >
              {regradingSessionId === r.id ? '送出中…' : '重新AI批改'}
            </button>
          )}
        </ActionMenu>
      </td>
    </tr>
  );

  return (
    <div>
      <div className="page-header">
        <h3>成績後台</h3>
        <div className="toolbar">
          {canGrade && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                batchGrading ||
                !selectedClassId ||
                selectedExamId === null ||
                loading
              }
              onClick={handleBatchEssayGrade}
            >
              {batchGrading ? '批次送出中…' : '批次AI批改'}
            </button>
          )}
          <button className="btn btn-secondary" onClick={handleExport} disabled={results.length === 0}>
            匯出 Excel
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!selectedExamId || exportingResearch !== null}
            onClick={() => void handleExportResearchCsv('metrics')}
            title={!selectedExamId ? '請先選擇單一考卷' : '匯出此考卷（可含班級篩選）全部學生的研究指標'}
          >
            {exportingResearch === 'metrics' ? '匯出中…' : '匯出研究指標 CSV'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!selectedExamId || exportingResearch !== null}
            onClick={() => void handleExportResearchCsv('raw')}
            title={!selectedExamId ? '請先選擇單一考卷' : '匯出此考卷全部學生的事件／快照／AI 使用原始 log'}
          >
            {exportingResearch === 'raw' ? '匯出中…' : '匯出完整 Log CSV'}
          </button>
        </div>
      </div>

      <div className="mb-lg action-group">
        <div className="field-min-sm">
          <label className="form-label">選擇班級</label>
          <select
            className="form-input"
            value={selectedClassId || ''}
            onChange={(e) => {
              const next = e.target.value ? Number(e.target.value) : null;
              setSelectedClassId(next);
            }}
          >
            <option value="">請選擇</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field-min-md">
          <label className="form-label">選擇考卷</label>
          <select
            className="form-input"
            value={selectedExamId === null ? '' : String(selectedExamId)}
            onChange={(e) => {
              const v = e.target.value;
              setSelectedExamId(v === '' ? null : Number(v));
            }}
          >
            <option value="">請選擇</option>
            {exams.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="card table-card">
        {loading ? (
          <div className="spinner"></div>
        ) : (
          <ResizableTableContainer
            className="scroll-region-y"
            storageKey="results-view-list"
            columnsSignature="results-6"
            scrollRef={resultsScrollRef}
          >
            <table className="table">
              <thead>
                <tr>
                  <th>學號</th>
                  <th>姓名</th>
                  <th>考試項目</th>
                  <th>狀態</th>
                  <th>總分</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {resultsVirtual.enabled ? (
                  <>
                    {resultsVirtual.paddingTop > 0 && (
                      <tr aria-hidden="true">
                        <td colSpan={6} style={{ height: resultsVirtual.paddingTop, padding: 0, border: 0 }} />
                      </tr>
                    )}
                    {resultsVirtual.items.map((vi) =>
                      renderResultRow(results[vi.index], {
                        index: vi.index,
                        measureRef: resultsVirtual.measureElement,
                      }),
                    )}
                    {resultsVirtual.paddingBottom > 0 && (
                      <tr aria-hidden="true">
                        <td colSpan={6} style={{ height: resultsVirtual.paddingBottom, padding: 0, border: 0 }} />
                      </tr>
                    )}
                  </>
                ) : (
                  results.map((r) => renderResultRow(r))
                )}
              </tbody>
            </table>
          </ResizableTableContainer>
        )}
      </div>
    </div>
  );
};

export default ResultsView;
