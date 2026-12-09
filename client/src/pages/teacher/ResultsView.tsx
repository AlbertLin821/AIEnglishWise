import { resultDate, rubricValues, RUBRIC_COLUMNS } from '../../utils/resultRecords';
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
import SearchMultiSelect from '../../components/SearchMultiSelect';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import { useTableVirtualizer } from '../../hooks/useTableVirtualizer';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';

const RESULTS_FILTER_STORAGE_KEY = 'teacher-results-filter';

function toPositiveIdOrNull(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function readSavedFilters(): { classId: number | null; examId: number | null; date: string; classIds?: number[]; examIds?: number[] } {
  try {
    const raw = localStorage.getItem(RESULTS_FILTER_STORAGE_KEY);
    if (!raw) return { classId: null, examId: null, date: '' };
    const parsed = JSON.parse(raw);
    return {
      classId: toPositiveIdOrNull(parsed?.classId),
      examId: toPositiveIdOrNull(parsed?.examId),
      date: /^\d{4}-\d{2}-\d{2}$/.test(parsed?.date) ? parsed.date : '',
      classIds: Array.isArray(parsed?.classIds) ? parsed.classIds.filter((id: unknown) => Number.isInteger(id) && Number(id) > 0) : undefined,
      examIds: Array.isArray(parsed?.examIds) ? parsed.examIds.filter((id: unknown) => Number.isInteger(id) && Number(id) > 0) : undefined,
    };
  } catch {
    return { classId: null, examId: null, date: '' };
  }
}

const ResultsView: React.FC = () => {
  const role = getTeacherRole();
  const canGrade = role === 'admin' || role === 'teacher';
  const { t, locale } = useTeacherLocale();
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
  const readIds = (name: string, initial: number | null) => {
    const value = searchParams.get(name);
    return value === null ? (searchParams.has(name === 'classIds' ? 'classId' : 'examId') ? (initial ? [initial] : []) : ((name === 'classIds' ? savedFilters.classIds : savedFilters.examIds) ?? (initial ? [initial] : []))) : value.split(',').map(Number).filter(id => Number.isInteger(id) && id > 0);
  };
  const [classIds, setClassIds] = useState<number[]>(() => readIds('classIds', initialClassId));
  const [examIds, setExamIds] = useState<number[]>(() => readIds('examIds', initialExamId));
  const [historyScope, setHistoryScope] = useState<'current'|'all'>(searchParams.get('history') === 'all' ? 'all' : 'current');
  const [attemptNumber, setAttemptNumber] = useState(searchParams.get('attemptNo') ?? '');
  const filterSelectionKey = `${classIds.join(',')}:${examIds.join(',')}:${historyScope}:${attemptNumber}`;
  const fetchSelectedResults = async () => {
    const combinations: [number | null, number | undefined][] = [];
    for (const classId of (classIds.length ? classIds : [null])) for (const examId of (examIds.length ? examIds : [undefined])) combinations.push([classId, examId]);
    const responses = await Promise.all(combinations.map(([classId, examId]) => examsApi.getResults(classId, examId, selectedDate || undefined, historyScope, Number(attemptNumber) || undefined)));
    return { data: [...new Map(responses.flatMap(response => response.data).map((row: any) => [row.id, row])).values()] };
  };
  const [selectedDate, setSelectedDate] = useState(searchParams.get('date') ?? savedFilters.date);
  const resultFilterKey = `${filterSelectionKey}:${selectedDate}`;
  const currentFilterRef = useRef(resultFilterKey);
  currentFilterRef.current = resultFilterKey;
  const [loading, setLoading] = useState(false);
  const [batchGrading, setBatchGrading] = useState(false);
  const [regradingSessionId, setRegradingSessionId] = useState<number | null>(null);
  const [exportingResearch, setExportingResearch] = useState<'metrics' | 'raw' | null>(null);

  useEffect(() => {
    classesApi.getHistoryOptions().then(res => {
      const nextClasses = Array.isArray(res.data) ? res.data : [];
      setClasses(nextClasses);
      setSelectedClassId((current) =>
        current && !nextClasses.some((c: any) => c.id === current) ? null : current,
      );
    });
  }, []);

  useEffect(() => {
    let active = true;
    examsApi.getOptions().then((res) => {
      if (active) setExams(Array.isArray(res.data) ? res.data : []);
    });
    return () => { active = false; };
  }, [selectedClassId]);

  useEffect(() => {
    try {
      localStorage.setItem(
        RESULTS_FILTER_STORAGE_KEY,
        JSON.stringify({ classId: selectedClassId, examId: selectedExamId, classIds, examIds, date: selectedDate }),
      );
    } catch {
      /* localStorage may be blocked. */
    }

    const next = new URLSearchParams(searchParams);
    next.set('history', historyScope);
    if (attemptNumber) next.set('attemptNo', attemptNumber); else next.delete('attemptNo');
    if (classIds.length) next.set('classIds', classIds.join(',')); else next.delete('classIds');
    if (examIds.length) next.set('examIds', examIds.join(',')); else next.delete('examIds');
    if (selectedClassId) next.set('classId', String(selectedClassId));
    else next.delete('classId');
    if (selectedExamId) next.set('examId', String(selectedExamId));
    else next.delete('examId');
    if (selectedDate) next.set('date', selectedDate);
    else next.delete('date');
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [selectedClassId, selectedExamId, selectedDate, filterSelectionKey, searchParams, setSearchParams]);

  useEffect(() => {
    if (!classIds.length && !examIds.length) {
      setResults([]);
      setLoading(false);
      return;
    }
    let active = true;
    setResults([]);
    setLoading(true);
    fetchSelectedResults()
      .then((res) => {
        if (!active) return;
        setResults(res.data);
        setLoading(false);
      })
      .catch(() => { if (active) { setLoading(false); notify(t('results.loadFailed'), 'error'); } });
    return () => { active = false; };
  }, [filterSelectionKey, selectedDate]);

  useEffect(() => {
    if (!classIds.length && !examIds.length) return;
    const hasActiveAiWork = results.some(
      (row) => row.hasAiQueued || row.hasAiGrading || row.status === 'submitted',
    );
    if (!hasActiveAiWork) return;

    let active = true;
    const timer = window.setInterval(() => {
      fetchSelectedResults()
        .then((res) => { if (active) setResults(res.data); })
        .catch(() => {
          /* Keep the current table while the next poll retries. */
        });
    }, 5000);

    return () => { active = false; window.clearInterval(timer); };
  }, [results, filterSelectionKey, selectedDate]);

  const calculateTotal = (answers: any[]) =>
    hasCompleteScores(answers) ? `${formatSessionTotalScore(answers)}${t('results.scoreSuffix')}` : t('results.scoreEmpty');

  const statusLabel = (row: any) => {
    if (row.hasPendingReview) return { text: locale === 'en' ? 'AI incomplete; manual review required' : 'AI 未完成，待人工複閱', className: 'badge-warning' };
    if (row.status === 'cancelled') return { text: t('results.status.cancelled'), className: 'badge-secondary' };
    if (row.resultFlag === 'absent' || row.resultFlag === 'blank' || row.resultFlag === 'violation') {
      return { text: t('results.status.graded'), className: 'badge-success' };
    }
    if (row.hasAiQueued) {
      return { text: t('results.status.queued'), className: 'badge-secondary' };
    }
    if (row.hasAiGrading) {
      return { text: t('results.status.grading'), className: 'badge-warning' };
    }
    if (row.hasPendingReview) {
      return { text: t('results.status.gradedPendingReview'), className: 'badge-warning' };
    }
    if (row.status === 'graded') {
      return { text: t('results.status.graded'), className: 'badge-success' };
    }
    if (row.status === 'submitted') {
      const hasUnscoredAnswer = (row.answers || []).some(
        (answer: any) => answer.aiScore === null || answer.aiScore === undefined,
      );
      if (hasUnscoredAnswer) {
        return { text: t('results.status.queued'), className: 'badge-secondary' };
      }
    }
    return { text: t('results.status.pending'), className: 'badge-warning' };
  };

  const resultFlagLabel = (row: any) => {
    if (row.resultFlag === 'absent') return { text: t('results.flag.absent'), className: 'badge-warning' };
    if (row.resultFlag === 'blank') return { text: t('results.flag.blank'), className: 'badge-secondary' };
    if (row.resultFlag === 'violation') return { text: t('results.flag.violation'), className: 'badge-danger' };
    return null;
  };

  const exportStatusNote = (row: any) => {
    const notes: string[] = [];
    const flag = resultFlagLabel(row)?.text;
    if (flag) notes.push(flag);
    if (row.reviewStatus === 'open') notes.push(t('results.reviewNote'));
    if (row.hasAiQueued) notes.push(t('results.status.queued'));
    if (row.hasAiGrading) notes.push(t('results.gradingNote'));
    if (row.hasPendingReview) notes.push(t('results.pendingReviewNote'));
    if (row.status !== 'graded' && !row.hasAiQueued && !row.hasAiGrading && !row.hasPendingReview) {
      notes.push(statusLabel(row).text);
    }
    return notes.join('、');
  };

  const handleTriggerScoring = async (sessionId: number) => {
    if (!canGrade || regradingSessionId) return;
    if (!(await confirm({
      message: t('results.regradeConfirmMessage'),
      confirmLabel: t('results.regradeConfirmTitle'),
    }))) {
      return;
    }
    const requestFilterKey = currentFilterRef.current;
    setRegradingSessionId(sessionId);
    try {
      await scoringApi.scoreSession(sessionId);
      const res = await fetchSelectedResults();
      if (currentFilterRef.current === requestFilterKey) setResults(res.data);
      notify(t('results.regradeSuccess'), 'success');
    } catch (error) {
      const message = (error as { response?: { data?: { message?: string } } }).response?.data?.message;
      notify(message || t('results.regradeFailed'), 'error');
    } finally {
      setRegradingSessionId(null);
    }
  };

  const handleBatchEssayGrade = async () => {
    if (!selectedClassId || !selectedExamId) {
      notify(t('results.batchNeedFilters'), 'error');
      return;
    }
    if (!(await confirm({
      message: t('results.batchConfirmMessage'),
      confirmLabel: t('results.batchConfirmTitle'),
    }))) {
      return;
    }
    const requestFilterKey = currentFilterRef.current;
    setBatchGrading(true);
    try {
      const res = await scoringApi.batchEssayGrade(selectedExamId, selectedClassId);
      const d = res.data as {
        processed?: number;
        skipped?: number;
        failed?: { sessionId: number; reason: string }[];
        message?: string;
      };
      const failed = d.failed?.length ? `\n${t('results.failedCount', { count: d.failed.length })}` : '';
      notify(
        t('results.batchSummary', {
          message: d.message ?? t('results.batchDone'),
          processed: d.processed ?? 0,
          skipped: d.skipped ?? 0,
          failed,
        }),
        failed ? 'warning' : 'success',
      );
      const r = await fetchSelectedResults();
      if (currentFilterRef.current === requestFilterKey) setResults(r.data);
    } catch {
      notify(t('results.batchFailed'), 'error');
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
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleExportResearchCsv = async (kind: 'metrics' | 'raw') => {
    if (!selectedExamId) {
      notify(t('results.exportNeedExam'), 'error');
      return;
    }
    setExportingResearch(kind);
    try {
      const classId = selectedClassId ?? null;
      const res =
        kind === 'metrics'
          ? await writingApi.exportExamMetricsCsv(selectedExamId, classId, selectedDate || undefined)
          : await writingApi.exportExamRawLogCsv(selectedExamId, classId, selectedDate || undefined, historyScope, Number(attemptNumber) || undefined);
      const suffix = `${classId ? `-class${classId}` : ''}${selectedDate ? `-${selectedDate}` : ''}`;
      const name =
        kind === 'metrics'
          ? `writing-metrics-exam${selectedExamId}${suffix}.csv`
          : `writing-raw-log-exam${selectedExamId}${suffix}.csv`;
      downloadBlob(new Blob([res.data], { type: 'text/csv;charset=utf-8' }), name);
      notify(kind === 'metrics' ? t('results.exportMetricsDone') : t('results.exportRawDone'), 'success');
    } catch (error: any) {
      let message = '';
      try {
        const data = error?.response?.data;
        const detail = data instanceof Blob ? JSON.parse(await data.text()) : data;
        message = typeof detail?.message === 'string' ? detail.message : '';
      } catch { /* Keep the fallback when the response is not JSON. */ }
      notify(message || t('results.exportFailed'), 'error');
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
    const questionNumbers = Array.from(new Set<number>(results.flatMap(r =>
      sortedAnswers(r.answers).map((answer: any) => Number(answer.question?.orderNum)),
    ))).filter(Number.isFinite).sort((a, b) => a - b);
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
        [t('results.export.class')]: classNames,
        [t('results.export.studentId')]: r.student.studentId,
        [t('results.export.name')]: r.student.name,
        [t('results.export.exam')]: r.exam.title,
        [t('results.date')]: resultDate(r),
        [t('results.export.score')]: hasCompleteScores(r.answers) ? sessionEarnedPoints(r.answers) : '',
        [t('results.export.maxScore')]: hasCompleteScores(r.answers) ? sessionMaxPoints(r.answers) : '',
        [t('results.export.status')]: exportStatusNote(r),
      };
      for (const questionNumber of questionNumbers) {
        const a = sorted.find(answer => Number(answer.question?.orderNum) === questionNumber);
        const key = t('results.export.question', { n: questionNumber });
        row[key] = a && hasCompleteScores([a])
          ? earnedPointsOnQuestion(a.aiScore, a.question?.maxPoints)
          : '';
        row[`${key} AI (0–100)`] = a?.aiScore ?? '';
        row[`${key} Writing (0–5)`] = a?.writingScore ?? '';
        row[`${key} CEFR`] = a?.cefrLevel ?? '';
        const values = rubricValues(a?.rubricSubscores);
        RUBRIC_COLUMNS.forEach(([, label], dimension) => { row[`${key} ${label}`] = values[dimension] ?? ''; });
      }
      return row;
    });
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, t('results.sheetName'));
    XLSX.writeFile(wb, `${t('results.sheetName')}_${new Date().toLocaleDateString()}.xlsx`);
  };

  const renderResultRow = (
    r: any,
    opts?: { index?: number; measureRef?: (node: Element | null) => void },
  ) => (
    <tr key={r.id} data-index={opts?.index} ref={opts?.measureRef}>
      <td>{r.student.studentId}</td>
      <td className="cell-nowrap"><b>{r.student.name}</b>{r.student.deletedAt ? <span className="text-sm text-secondary"> ({locale === 'en' ? 'Deleted account' : '已刪帳號'})</span> : null}</td>
      <td className="cell-wrap-sm">{(r.student?.classes ?? []).map((item: any) => item.class?.name).filter(Boolean).join('、')}</td>
      <td className="cell-wrap-sm">{r.exam.title}</td>
      <td className="cell-nowrap">{resultDate(r) || '—'}</td>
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
          <span className="badge badge-warning ml-xs">{t('results.reviewNote')}</span>
        )}
      </td>
      <td><b>{calculateTotal(r.answers)}</b></td>
      <td>{(r.answers ?? []).filter((a: any) => a.cefrLevel).map((a: any) => (
        <div key={a.question.id}>Q{a.question.orderNum}: {a.cefrLevel}</div>
      ))}</td>
      <td className="action-cell">
        <ActionMenu>
          <button
            type="button"
            className="action-menu__item"
            disabled={typeof r.student?.id !== 'number'}
            onClick={() => {
              if (typeof r.student?.id === 'number') {
                navigate(`/teacher/result/${r.student.id}?examId=${r.examId ?? r.exam.id}&sessionId=${r.id}&from=${encodeURIComponent('/teacher/results?' + searchParams.toString())}`);
              }
            }}
          >{t('results.viewDetail')}</button>
          {canGrade && (
            <button
              type="button"
              className="action-menu__item"
              disabled={regradingSessionId === r.id || r.hasAiQueued || r.hasAiGrading}
              onClick={() => handleTriggerScoring(r.id)}
            >
              {regradingSessionId === r.id ? t('results.regradeSending') : t('results.regradeButton')}
            </button>
          )}
        </ActionMenu>
      </td>
    </tr>
  );

  return (
    <div>
      <div className="page-header">
        <h1>{t('results.title')}</h1>
        <div className="toolbar">
          {role === 'admin' && (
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
              {batchGrading ? t('results.batchSending') : t('results.batchButton')}
            </button>
          )}
          <button className="btn btn-secondary" onClick={handleExport} disabled={results.length === 0}>
            {t('results.exportExcel')}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!selectedExamId || exportingResearch !== null}
            onClick={() => void handleExportResearchCsv('metrics')}
            title={!selectedExamId ? t('results.exportNeedExam') : t('results.exportMetricsTitle')}
          >
            {exportingResearch === 'metrics' ? t('results.exporting') : t('results.exportMetrics')}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!selectedExamId || exportingResearch !== null}
            onClick={() => void handleExportResearchCsv('raw')}
            title={!selectedExamId ? t('results.exportNeedExam') : t('results.exportRawTitle')}
          >
            {exportingResearch === 'raw' ? t('results.exporting') : t('results.exportRaw')}
          </button>
        </div>
      </div>

      <div className="mb-lg results-filter-grid">
        <div className="field-min-sm"><label className="form-label" htmlFor="results-history">{locale === 'en' ? 'History scope' : '場次範圍'}</label><select id="results-history" className="form-input" value={historyScope} onChange={event=>setHistoryScope(event.target.value as 'current'|'all')}><option value="current">{locale === 'en' ? 'Current run per student' : '各學生目前場次'}</option><option value="all">{locale === 'en' ? 'All runs' : '全部歷史場次'}</option></select></div>
        <div className="field-min-sm"><label className="form-label" htmlFor="results-attempt">{locale === 'en' ? 'Attempt number (optional)' : '作答次序（選填）'}</label><input id="results-attempt" className="form-input" type="number" min={1} max={1000} value={attemptNumber} onChange={event=>setAttemptNumber(event.target.value)} /></div>
        <div className="field-min-sm">
          <label className="form-label" htmlFor="results-date">{t('results.date')}</label>
          <input id="results-date" className="form-input" type="date" value={selectedDate}
            onChange={(event) => setSelectedDate(event.target.value)} />
          <span className="text-xs text-secondary">{t('results.dateHint')}</span>
        </div>
        <div className="field-min-sm">
          <label className="form-label">{t('results.classLabel')}</label>
          <SearchMultiSelect label={t('results.classLabel')} options={classes.map(c => ({ id: c.id, label: `${c.name}${c.deletedAt ? (locale === 'en' ? ' (Deleted)' : '（已刪除）') : ''}` }))} selected={classIds} onChange={ids => { setClassIds(ids); setSelectedClassId(ids.length === 1 ? ids[0] : null); }} />
        </div>
        <div className="field-min-md">
          <label className="form-label">{t('results.examLabel')}</label>
          <SearchMultiSelect label={t('results.examLabel')} options={exams.map(ex => ({ id: ex.id, label: ex.title }))} selected={examIds} onChange={ids => { setExamIds(ids); setSelectedExamId(ids.length === 1 ? ids[0] : null); }} />
        </div>
      </div>

      <div className="card table-card">
        {loading ? (
          <div className="spinner"></div>
        ) : (
          <ResizableTableContainer
            className="scroll-region-y"
            storageKey="results-view-list"
            columnsSignature="results-9"
            scrollRef={resultsScrollRef}
          >
            <table className="table">
              <thead>
                <tr>
                  <th>{t('results.studentId')}</th>
                  <th>{t('results.studentName')}</th>
                  <th>{t('results.export.class')}</th>
                  <th>{t('results.examTitle')}</th>
                  <th>{t('results.date')}</th>
                  <th>{t('results.statusLabel')}</th>
                  <th>{t('results.totalScore')}</th>
                  <th>CEFR</th>
                  <th>{t('results.action')}</th>
                </tr>
              </thead>
              <tbody>
                {results.length === 0 && <tr><td colSpan={9}>{classIds.length === 0 && examIds.length === 0 ? (locale === 'en' ? 'Select a class to view results.' : '請先選擇班級以查看成績。') : t('results.empty')}</td></tr>}
                {resultsVirtual.enabled ? (
                  <>
                    {resultsVirtual.paddingTop > 0 && (
                      <tr aria-hidden="true">
                        <td colSpan={9} style={{ height: resultsVirtual.paddingTop, padding: 0, border: 0 }} />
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
                        <td colSpan={9} style={{ height: resultsVirtual.paddingBottom, padding: 0, border: 0 }} />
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
