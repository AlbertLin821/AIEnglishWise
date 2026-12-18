import { resultDate, rubricValues, RUBRIC_COLUMNS } from '../../utils/resultRecords';
import { axes, axisName, eflHold, isEflGrade, readEflScores, totalScores } from '../../utils/efl';
import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { readResultFilters, resultFilterParams } from '../../utils/resultFilters';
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

const ResultsView: React.FC = () => {
  const role = getTeacherRole();
  const canGrade = role === 'admin' || role === 'teacher';
  const { t, locale,interfaceLocale } = useTeacherLocale();
  const vi=interfaceLocale==='vi';
  const navigate = useNavigate();
  const { notify } = useToast();
  const confirm = useConfirm();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const entry = React.useMemo(
    () => readResultFilters(searchParams, location.state, localStorage),
    [searchParams, location.state],
  );
  const { owner, filters } = entry;
  const { classIds, examIds, historyScope, attemptNumber, date: selectedDate } = filters;
  const selectedClassId = classIds.length === 1 ? classIds[0] : null;
  const selectedExamId = examIds.length === 1 ? examIds[0] : null;
  const [allRows, setResults] = useState<any[]>([]);
  const [search, setSearch] = useState(entry.search);
  const restore = useRef(entry.row);
  const updateFilters = (change: Partial<typeof filters>) => {
    setSearchParams(resultFilterParams({ ...filters, ...change }), {
      replace: true, state: owner ? { owner, search } : null,
    });
  };
  const results=React.useMemo(()=>{
    const term=search.trim().toLowerCase();
    const pending=(row:any)=>row.reviewStatus==='open'||row.eflTrails?.length||row.answers?.some((a:any)=>a.aiModel==='pending_review'||eflHold(a.aiModel, false));
    return allRows.filter(row=>(row.student.name+' '+row.student.studentId).toLowerCase().includes(term))
      .sort((a,b)=>Number(!!pending(b))-Number(!!pending(a)));
  },[allRows,search]);
  const resultsScrollRef = useRef<HTMLDivElement | null>(null);
  const resultsVirtual = useTableVirtualizer({
    count: results.length,
    scrollRef: resultsScrollRef,
    threshold: 50,
    estimateSize: 48,
  });
  const [classes, setClasses] = useState<any[]>([]);
  const [exams, setExams] = useState<any[]>([]);

  const filterSelectionKey = `${classIds.join(',')}:${examIds.join(',')}:${historyScope}:${attemptNumber}`;
  const fetchSelectedResults = async () => {
    const combinations: [number | null, number | undefined][] = [];
    for (const classId of (classIds.length ? classIds : [null])) for (const examId of (examIds.length ? examIds : [undefined])) combinations.push([classId, examId]);
    const responses = await Promise.all(combinations.map(([classId, examId]) => examsApi.getResults(classId, examId, selectedDate || undefined, historyScope, Number(attemptNumber) || undefined)));
    return { data: [...new Map(responses.flatMap(response => response.data).map((row: any) => [row.id, row])).values()] };
  };

  const resultFilterKey = `${filterSelectionKey}:${selectedDate}`;
  const currentFilterRef = useRef(resultFilterKey);
  currentFilterRef.current = resultFilterKey;
  const [loading, setLoading] = useState(false);
  useEffect(()=>{
    if(loading||!restore.current||!results.length)return;
    const index=results.findIndex(r=>String(r.id)===restore.current);
    if(index<0)return;
    const row=document.getElementById('result-row-'+restore.current)?.querySelector('button');
    if(row){row.focus();row.scrollIntoView({block:'center'});restore.current=null}
    else if(resultsVirtual.enabled)resultsVirtual.scrollToIndex(index);
  },[loading,results,resultsVirtual]);
  const [loadFailed,setLoadFailed]=useState(false);
  const [optionsFailed,setOptionsFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  const [batchGrading, setBatchGrading] = useState(false);
  const [regradingSessionId, setRegradingSessionId] = useState<number | null>(null);
  const [exportingResearch, setExportingResearch] = useState<'metrics' | 'raw' | null>(null);

  useEffect(() => {
    let active=true;
    setOptionsFailed(false);
    Promise.all([classesApi.getHistoryOptions(),examsApi.getOptions()]).then(([rooms,papers])=>{
      if(!active)return;
      const nextClasses=Array.isArray(rooms.data)?rooms.data:[];
      setClasses(nextClasses);
      setExams(Array.isArray(papers.data)?papers.data:[]);
    }).catch(()=>{if(active)setOptionsFailed(true)});
    return ()=>{active=false};
  }, [retry]);

  useEffect(() => {
    if (owner) {
      try {
        const saved = resultFilterParams({ ...filters, historyScope: 'current', attemptNumber: '' });
        localStorage.setItem(owner, saved.toString());
      } catch {
        /* localStorage may be blocked. */
      }
    }
  }, [filters, owner]);

  useEffect(() => {
    const next = resultFilterParams(filters);
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true, state: owner ? { owner, search } : null });
    }
  }, [filters, owner, search, searchParams, setSearchParams]);

  useEffect(() => {
    setLoadFailed(false);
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
      .catch(() => { if (active) { setLoading(false);setLoadFailed(true); } });
    return () => { active = false; };
  }, [filterSelectionKey, selectedDate,retry]);

  useEffect(() => {
    if (!classIds.length && !examIds.length) return;
    const hasActiveAiWork = allRows.some(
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
    if (row.exam?.kind === 'practice' && row.eflTrails?.length)
      return { text: locale === 'en' ? 'Review practice draft' : '練習稿待複核', className: 'badge-warning' };
    const held = row.answers?.find((a: any) => eflHold(a.aiModel, false));
    if (held) return { text: eflHold(held.aiModel, locale === 'en'), className: 'badge-warning' };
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
    const reviewNotes: string[] = (row.answers ?? []).map((a: any) => eflHold(a.aiModel, locale === 'en')).filter(Boolean);
    notes.push(...reviewNotes);
    if (row.status !== 'graded' && !row.hasAiQueued && !row.hasAiGrading && !row.hasPendingReview) {
      notes.push(statusLabel(row).text);
    }
    return [...new Set(notes)].join('、');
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
        row[`${key} AI (0–100)`] = a && hasCompleteScores([a]) ? a.aiScore : '';
        if (isEflGrade(a?.aiModel)) {
          const scores = eflHold(a.aiModel, false) ? undefined : readEflScores(a.rubricSubscores);
          row[`${key} EFL (0–20)`] = scores ? totalScores(scores) : eflHold(a.aiModel, locale === 'en');
          axes.forEach(axis => { row[`${key} ${axisName(axis, locale === 'en')}`] = scores?.[axis] ?? ''; });
          continue;
        }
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

  const writingColumn = locale === 'en' ? 'Writing assessment' : vi ? 'Đánh giá bài viết' : '寫作評量';
  const writingResults = (answers: any[]) => {
    const values = answers.flatMap((a, index) => {
      const position = a.question?.orderNum ?? index + 1;
      if (!isEflGrade(a.aiModel)) return a.cefrLevel ? [`Q${position} · CEFR ${a.cefrLevel}`] : [];
      const scores = readEflScores(a.rubricSubscores);
      const value = eflHold(a.aiModel, locale === 'en') || (scores && `${totalScores(scores)} / 20`);
      return value ? [`Q${position} · ${value}`] : [];
    });
    return values.length ? values.map((text, i) => <div key={i}>{text}</div>) : '—';
  };

  const renderResultRow = (
    r: any,
    opts?: { index?: number; measureRef?: (node: Element | null) => void },
  ) => (
    <tr key={r.id} data-index={opts?.index} ref={opts?.measureRef}>
      <td data-label={t('results.studentId')}>{r.student.studentId}</td>
      <td className="cell-nowrap" data-label={t('results.studentName')}><b>{r.student.name}</b>{r.student.deletedAt ? <span className="text-sm text-secondary"> ({locale === 'en' ? 'Deleted account' : '已刪帳號'})</span> : null}</td>
      <td className="cell-wrap-sm" data-label={t('results.export.class')}>{(r.student?.classes ?? []).map((item: any) => item.class?.name).filter(Boolean).join('、')}</td>
      <td className="cell-wrap-sm" data-label={t('results.examTitle')}>{r.exam.title}</td>
      <td className="cell-nowrap" data-label={t('results.date')}>{resultDate(r) || '—'}</td>
      <td data-label={t('results.statusLabel')}>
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
      <td data-label={t('results.totalScore')}><b>{calculateTotal(r.answers)}</b></td>
      <td data-label={writingColumn}>{writingResults(r.answers ?? [])}</td>
      <td className="result-actions" id={'result-row-'+r.id} data-label={t('results.action')}>
        <ActionMenu context={[r.student.name, r.exam.title].filter(Boolean).join(' · ')}>
          <button
            type="button"
            className="action-menu__item"
            disabled={typeof r.student?.id !== 'number'}
            onClick={() => {
              if (typeof r.student?.id === 'number') {
                if (owner) {
                  setSearchParams(resultFilterParams(filters), {
                    replace: true, state: { owner, search, row: String(r.id) },
                  });
                }
                navigate(`/teacher/result/${r.student.id}?examId=${r.examId ?? r.exam.id}&sessionId=${r.id}`);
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
      <div className="staff-heading">
        <h1>{vi?'Kết quả':locale==='en'?'Results':'學生成績'}</h1>
        <div className="staff-actions">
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
              aria-describedby={!selectedClassId || selectedExamId === null ? 'batch-requirements' : undefined}
              onClick={handleBatchEssayGrade}
            >
              {batchGrading ? t('results.batchSending') : t('results.batchButton')}
            </button>
          )}
          <details className="staff-display"><summary>{vi?'Xuất kết quả':locale==='en'?'Export results':'匯出成績'}</summary>
          <div className="staff-actions">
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
          <small>{vi?'Tìm học sinh chỉ áp dụng cho Excel. CSV và chấm hàng loạt dùng bộ lọc lớp và bài thi.':locale==='en'?'Student search applies to Excel only. CSV and batch grading use the class and assessment filters.':'搜尋學生只套用於 Excel。CSV 和批次評分依班級與考卷處理。'}</small></details>
        </div>
      </div>
      {role === 'admin' && (!selectedClassId || selectedExamId === null) && (
        <p id="batch-requirements" className="text-sm text-secondary mb-md">
          {vi ? 'Chọn một lớp và một bài thi để chấm hàng loạt.' : locale === 'en' ? 'Select a class and one assessment to enable batch grading.' : '選擇班級與單一考卷後，即可批次評分。'}
        </p>
      )}
      <div className="results-filter-grid">
        <div className="field-min-sm">
          <label className="form-label">{t('results.classLabel')}</label>
          <SearchMultiSelect label={t('results.classLabel')} options={classes.map(c => ({ id: c.id, label: `${c.name}${c.deletedAt ? (locale === 'en' ? ' (Deleted)' : '（已刪除）') : ''}` }))} selected={classIds} onChange={ids => updateFilters({ classIds: ids })} />
        </div>
        <div className="field-min-md">
          <label className="form-label">{t('results.examLabel')}</label>
          <SearchMultiSelect label={t('results.examLabel')} options={exams.map(ex => ({ id: ex.id, label: ex.title }))} selected={examIds} onChange={ids => updateFilters({ examIds: ids })} />
        </div>
        <label className="field-min-sm"><span className="form-label">{vi?'Tìm học sinh':locale==='en'?'Search students':'搜尋學生'}</span>
          <input type="search" className="form-input" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      </div>
      <details className="staff-fold"><summary>{vi?'Bộ lọc nâng cao':locale==='en'?'Advanced filters':'進階篩選'} ({[historyScope==='all',attemptNumber,selectedDate].filter(Boolean).length})</summary>
      <div className="mb-lg results-filter-grid">
        <div className="field-min-sm"><label className="form-label" htmlFor="results-history">{vi?'Lịch sử':locale === 'en' ? 'History scope' : '場次範圍'}</label><select id="results-history" className="form-input" value={historyScope} onChange={event => updateFilters({ historyScope: event.target.value as 'current' | 'all' })}><option value="current">{vi?'Lượt hiện tại':locale === 'en' ? 'Current run per student' : '各學生目前場次'}</option><option value="all">{vi?'Tất cả các lượt':locale === 'en' ? 'All runs' : '全部歷史場次'}</option></select></div>
        <div className="field-min-sm"><label className="form-label" htmlFor="results-attempt">{vi?'Lượt làm bài (không bắt buộc)':locale === 'en' ? 'Attempt number (optional)' : '作答次序（選填）'}</label><input id="results-attempt" className="form-input" type="number" min={1} max={1000} value={attemptNumber} onChange={event => updateFilters({ attemptNumber: event.target.value })} /></div>
        <div className="field-min-sm">
          <label className="form-label" htmlFor="results-date">{t('results.date')}</label>
          <input id="results-date" className="form-input" type="date" value={selectedDate}
            onChange={event => updateFilters({ date: event.target.value })} />
          <span className="text-xs text-secondary">{t('results.dateHint')}</span>
        </div>

      </div></details>

      {(optionsFailed||loadFailed)&&<div role="alert">{t('results.loadFailed')} <button className="btn btn-secondary" onClick={()=>setRetry(n=>n+1)}>{vi?'Thử lại':locale==='en'?'Retry':'重試'}</button></div>}
      <div className="card table-card staff-results">
        {loadFailed?null:loading ? (
          <div className="spinner"></div>
        ) : (
          <ResizableTableContainer
            className="scroll-region-y"
            autoFit storageKey="results-view-list"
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
                  <th>{writingColumn}</th>
                  <th>{t('results.action')}</th>
                </tr>
              </thead>
              <tbody>
                {results.length === 0 && <tr><td colSpan={9}>{classIds.length === 0 && examIds.length === 0 ? (vi?'Chọn lớp để xem kết quả.':locale === 'en' ? 'Select a class to view results.' : '請先選擇班級以查看成績。') : t('results.empty')}</td></tr>}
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
