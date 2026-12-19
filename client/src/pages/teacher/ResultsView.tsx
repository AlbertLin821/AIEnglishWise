import { resultDate, rubricValues, RUBRIC_COLUMNS } from '../../utils/resultRecords';
import { axes, axisName, eflHold, isEflGrade, readEflScores, totalScores } from '../../utils/efl';
import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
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
import ActionMenu from '../../components/ActionMenu';
import SearchMultiSelect from '../../components/SearchMultiSelect';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { StaffBadge, StaffEmpty, StaffPager, usePagination } from '../../../../speaking/packages/ui/src/components/StaffPatterns';
import {
  clearReturnRow,
  readReturnRow,
  resultMoment,
  resultNeedsReview,
  resultStatus,
  saveResultOrder,
  type ResultStatusKind,
} from './resultsFormat';
import './results.css';

const PAGE_SIZE = 25;

/**
 * The export button in the page header. It is a <details> so the choices stay ordinary buttons, but
 * the panel floats under the button: opening it moves nothing else on the page.
 */
function ExportDisclosure({ label, children }: { label: string; children: React.ReactNode }) {
  const box = useRef<HTMLDetailsElement | null>(null);
  useEffect(() => {
    const onPointer = (event: PointerEvent) => {
      const element = box.current;
      if (element?.open && !element.contains(event.target as Node)) element.open = false;
    };
    const onKey = (event: KeyboardEvent) => {
      const element = box.current;
      if (event.key !== 'Escape' || !element?.open) return;
      element.open = false;
      element.querySelector('summary')?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  return (
    <details className="wr-export" ref={box}>
      <summary className="staff-btn">{label}</summary>
      <div
        className="staff-menu wr-export__panel"
        onClick={(event) => {
          if ((event.target as Element).closest('button') && box.current) box.current.open = false;
        }}
      >
        {children}
      </div>
    </details>
  );
}

const ResultsView: React.FC = () => {
  const role = getTeacherRole();
  const canGrade = role === 'admin' || role === 'teacher';
  const { t, locale,interfaceLocale } = useTeacherLocale();
  const vi=interfaceLocale==='vi';
  /** Page text that has no dictionary key: Traditional Chinese, English, Vietnamese. */
  const tr = (zh: string, en: string, viText: string) => (vi ? viText : locale === 'en' ? en : zh);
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
  // The row to put the focus back on: the one the review page showed last, else the one opened from here.
  const restore = useRef(readReturnRow() ?? entry.row);
  useEffect(() => clearReturnRow(), []);
  const updateFilters = (change: Partial<typeof filters>) => {
    setSearchParams(resultFilterParams({ ...filters, ...change }), {
      replace: true, state: owner ? { owner, search } : null,
    });
  };
  const updateFiltersRef = useRef(updateFilters);
  updateFiltersRef.current = updateFilters;
  const currentPick = useRef('');
  currentPick.current = `${classIds.join(',')}:${examIds.join(',')}`;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const results=React.useMemo(()=>{
    const term=search.trim().toLowerCase();
    const pending=(row:any)=>row.reviewStatus==='open'||row.eflTrails?.length||row.answers?.some((a:any)=>a.aiModel==='pending_review'||eflHold(a.aiModel, false));
    return allRows.filter(row=>(row.student.name+' '+row.student.studentId).toLowerCase().includes(term))
      .sort((a,b)=>Number(!!pending(b))-Number(!!pending(a)));
  },[allRows,search]);
  const paging = usePagination(results, PAGE_SIZE);
  const [classes, setClasses] = useState<any[]>([]);
  const [exams, setExams] = useState<any[]>([]);
  const [optionsReady, setOptionsReady] = useState(false);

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
  // A new search or filter starts from the first page; a background refresh keeps the page.
  const setPage = paging.setPage;
  useEffect(() => { setPage(1); }, [search, resultFilterKey, setPage]);
  useEffect(()=>{
    if(loading||!restore.current||!results.length)return;
    const index=results.findIndex(r=>String(r.id)===restore.current);
    if(index<0)return;
    const page=Math.floor(index/PAGE_SIZE)+1;
    if(page!==paging.page){setPage(page);return;}
    const row=document.getElementById('result-row-'+restore.current)?.querySelector<HTMLElement>('a[href], button');
    if(row){row.focus();row.scrollIntoView({block:'center'});restore.current=null}
  },[loading,results,paging.page,setPage]);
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
      setOptionsReady(true);
    }).catch(()=>{if(active)setOptionsFailed(true)});
    return ()=>{active=false};
  }, [retry]);

  // Nothing to choose from, nothing to ask: a staff member with one class gets it picked, and when
  // that class has one exam it is picked too. Each is tried once, so clearing a choice stays cleared.
  const autoPick = useRef<{ classTried: boolean; examTriedFor: number | null }>({ classTried: false, examTriedFor: null });
  useEffect(() => {
    if (!optionsReady || autoPick.current.classTried) return;
    autoPick.current.classTried = true;
    const open = classes.filter(c => !c.deletedAt);
    if (!classIds.length && !examIds.length && open.length === 1) updateFilters({ classIds: [open[0].id] });
  }, [optionsReady]);
  useEffect(() => {
    if (!optionsReady || selectedClassId === null || examIds.length || autoPick.current.examTriedFor === selectedClassId) return;
    autoPick.current.examTriedFor = selectedClassId;
    examsApi.getOptions(selectedClassId).then((res) => {
      const own = Array.isArray(res.data) ? res.data : [];
      // Only when the page is still open on that class with no exam chosen.
      if (mounted.current && own.length === 1 && currentPick.current === `${selectedClassId}:`) updateFiltersRef.current({ examIds: [own[0].id] });
    }).catch(() => { /* the class stays picked; the exam can still be chosen by hand */ });
  }, [optionsReady, selectedClassId, examIds.length]);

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

  /** The one status badge of a row: a short label, plus the full wording for the tooltip and the Excel file. */
  const statusOf = (row: any): { text: string; long: string; tone: 'success' | 'warn' | 'danger' | 'info' | 'neutral' } => {
    const { kind, tone } = resultStatus(row);
    const needsReview = tr('待覆核', 'Needs review', 'Cần duyệt');
    const labels: Record<ResultStatusKind, [string, string?]> = {
      practiceReview: [needsReview, tr('練習稿待覆核', 'Practice draft needs review', 'Bản nháp luyện tập cần duyệt')],
      review: [needsReview, tr('等待教師覆核', 'Awaiting teacher review', 'Chờ giáo viên duyệt')],
      aiIncomplete: [needsReview, tr('AI 未完成，待人工覆核', 'AI incomplete; manual review required', 'AI chưa hoàn tất, cần giáo viên duyệt')],
      retest: [tr('需要補測', 'Retest needed', 'Cần thi lại')],
      cancelled: [tr('已停止', 'Stopped', 'Đã dừng'), t('results.status.cancelled')],
      absent: [t('results.flag.absent')],
      blank: [t('results.flag.blank')],
      violation: [t('results.flag.violation')],
      queued: [t('results.status.queued')],
      grading: [t('results.status.grading')],
      graded: [t('results.status.graded')],
      inProgress: [tr('作答中', 'In progress', 'Đang làm bài')],
      pending: [t('results.status.pending')],
    };
    const [text, long] = labels[kind];
    return { text, long: long ?? text, tone };
  };

  const resultFlagText = (row: any) =>
    row.resultFlag === 'absent' ? t('results.flag.absent')
      : row.resultFlag === 'blank' ? t('results.flag.blank')
        : row.resultFlag === 'violation' ? t('results.flag.violation') : '';

  const exportStatusNote = (row: any) => {
    const notes: string[] = [];
    const flag = resultFlagText(row);
    if (flag) notes.push(flag);
    if (row.reviewStatus === 'open') notes.push(t('results.reviewNote'));
    if (row.hasAiQueued) notes.push(t('results.status.queued'));
    if (row.hasAiGrading) notes.push(t('results.gradingNote'));
    if (row.hasPendingReview) notes.push(t('results.pendingReviewNote'));
    for (const answer of row.answers ?? []) {
      if (answer.aiModel === 'efl-v2:review') notes.push(tr('等待教師覆核', 'Awaiting teacher review', 'Chờ giáo viên duyệt'));
      if (answer.aiModel === 'efl-v2:retest') notes.push(tr('需要補測', 'Retest needed', 'Cần thi lại'));
    }
    if (row.status !== 'graded' && !row.hasAiQueued && !row.hasAiGrading && !row.hasPendingReview) {
      notes.push(statusOf(row).long);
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

  const nothingPicked = classIds.length === 0 && examIds.length === 0;
  // A column that only repeats the filter is left out.
  const showClass = classIds.length !== 1;
  const showExam = examIds.length !== 1;
  const batchReady = Boolean(selectedClassId) && selectedExamId !== null;
  const advancedCount = [historyScope === 'all', attemptNumber, selectedDate].filter(Boolean).length;
  const canClear = Boolean(search) || advancedCount > 0;
  const clearFilters = () => {
    setSearch('');
    if (advancedCount) updateFilters({ historyScope: 'current', attemptNumber: '', date: '' });
  };
  const classField = useRef<HTMLDivElement | null>(null);
  const openClassPicker = () => classField.current?.querySelector<HTMLButtonElement>('.search-multi__trigger')?.click();

  const writingColumn = tr('寫作評量', 'Writing assessment', 'Đánh giá bài viết');
  const needsReviewText = tr('待覆核', 'Needs review', 'Cần duyệt');
  const writingResults = (answers: any[]) => {
    const values = answers.flatMap((a, index): [string, string][] => {
      const position = String(a.question?.orderNum ?? index + 1);
      if (!isEflGrade(a.aiModel)) return a.cefrLevel ? [[position, String(a.cefrLevel)]] : [];
      const scores = readEflScores(a.rubricSubscores);
      const value = a.aiModel === 'efl-v2:review' ? needsReviewText
        : a.aiModel === 'efl-v2:retest' ? tr('需要補測', 'Retest needed', 'Cần thi lại')
          : scores ? `${totalScores(scores)} / 20` : '';
      return value ? [[position, value]] : [];
    });
    if (!values.length) return <span className="staff-muted">—</span>;
    return (
      <span className="wr-marks">
        {values.map(([position, value], i) => <span key={i}><span className="staff-muted">Q{position}</span> {value}</span>)}
      </span>
    );
  };

  const canOpen = (r: any) => typeof r.student?.id === 'number';
  const detailPath = (r: any) => `/teacher/result/${r.student.id}?examId=${r.examId ?? r.exam.id}&sessionId=${r.id}`;
  const openDetail = (r: any) => {
    if (!canOpen(r)) return;
    if (owner) {
      setSearchParams(resultFilterParams(filters), {
        replace: true, state: { owner, search, row: String(r.id) },
      });
    }
    // The review page walks this list with its previous / next links.
    saveResultOrder(results.filter(canOpen).map((row) => ({
      session: row.id, student: row.student.id, exam: row.examId ?? row.exam.id, name: String(row.student.name ?? ''),
    })));
    navigate(detailPath(r), { state: { fromResults: true } });
  };
  const followLink = (event: React.MouseEvent, r: any) => {
    // A modified click (new tab, new window) is left to the browser.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openDetail(r);
  };

  const renderResultRow = (r: any) => {
    const status = statusOf(r);
    const review = canGrade && resultNeedsReview(r);
    const total = hasCompleteScores(r.answers) ? formatSessionTotalScore(r.answers) : null;
    const classNames = (r.student?.classes ?? []).map((item: any) => item.class?.name).filter(Boolean).join('、');
    return (
      <tr key={r.id} id={'result-row-' + r.id}>
        <td data-cell="name">
          {canOpen(r)
            ? <Link to={detailPath(r)} onClick={(event) => followLink(event, r)}>{r.student.name}</Link>
            : r.student.name}
          {r.student.deletedAt ? <span className="wr-deleted">{tr('（已刪帳號）', ' (deleted account)', ' (tài khoản đã xóa)')}</span> : null}
          <span className="staff-table__sub">{r.student.studentId}</span>
        </td>
        {showClass && <td>{classNames || <span className="staff-muted">—</span>}</td>}
        {showExam && <td data-cell="fact">{r.exam.title}</td>}
        <td className="wr-when" data-cell={showExam ? undefined : 'fact'}>{resultMoment(r) || <span className="staff-muted">—</span>}</td>
        <td data-cell="status">
          <StaffBadge tone={status.tone} title={status.long !== status.text ? status.long : undefined}>{status.text}</StaffBadge>
          {r.reviewStatus === 'open' && <span className="wr-concern">{t('results.reviewNote')}</span>}
        </td>
        <td className="staff-table__num" data-cell="fact" data-label={t('results.totalScore')}>
          {total ?? <span className="staff-muted">—</span>}
        </td>
        <td className="wr-col-marks">{writingResults(r.answers ?? [])}</td>
        <td data-cell="actions">
          {canOpen(r) && (
            <Link
              className="staff-btn staff-btn--quiet staff-btn--compact staff-only-wide"
              to={detailPath(r)}
              onClick={(event) => followLink(event, r)}
              aria-label={`${review ? tr('覆核', 'Review', 'Duyệt') : tr('查看', 'View', 'Xem')} ${r.student.name}`}
            >
              {review ? tr('覆核', 'Review', 'Duyệt') : tr('查看', 'View', 'Xem')}
            </Link>
          )}
          <ActionMenu context={[r.student.name, r.exam.title].filter(Boolean).join(' · ')}>
            <button
              type="button"
              className="action-menu__item"
              disabled={!canOpen(r)}
              onClick={() => openDetail(r)}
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
  };

  const listBody = () => {
    if (loadFailed) return null;
    if (nothingPicked) {
      if (!optionsReady) {
        return optionsFailed ? null : (
          <div className="staff-table-wrap"><div className="staff-loading" role="status" aria-busy="true"><span className="staff-spinner" aria-hidden="true" />{tr('載入中', 'Loading', 'Đang tải')}</div></div>
        );
      }
      return (
        <StaffEmpty
          title={tr('尚未選擇班級', 'No class selected', 'Chưa chọn lớp')}
          description={tr('請先選擇班級以查看成績。', 'Select a class to view results.', 'Chọn lớp để xem kết quả.')}
          action={classes.length > 0 ? <button type="button" className="staff-btn" onClick={openClassPicker}>{t('results.classLabel')}</button> : undefined}
        />
      );
    }
    if (loading) {
      return (
        <div className="staff-table-wrap"><div className="staff-loading" role="status" aria-busy="true"><span className="staff-spinner" aria-hidden="true" />{tr('載入中', 'Loading', 'Đang tải')}</div></div>
      );
    }
    if (results.length === 0) {
      return (
        <StaffEmpty
          title={search.trim()
            ? tr(`找不到「${search.trim()}」`, `No student matches "${search.trim()}"`, `Không tìm thấy "${search.trim()}"`)
            : tr('沒有成績紀錄', 'No results', 'Không có kết quả')}
          description={canClear
            ? `${t('results.empty')}${tr('換個關鍵字，或清除篩選。', ' Try another keyword, or clear the filters.', ' Thử từ khóa khác hoặc xóa bộ lọc.')}`
            : t('results.empty')}
          action={canClear ? <button type="button" className="staff-btn" onClick={clearFilters}>{tr('清除篩選', 'Clear filters', 'Xóa bộ lọc')}</button> : undefined}
        />
      );
    }
    return (
      <>
        <div className="staff-table-wrap">
          <table className="staff-table wr-table" data-narrow="rows">
            <thead>
              <tr>
                <th>{tr('學生', 'Student', 'Học sinh')}</th>
                {showClass && <th>{t('results.export.class')}</th>}
                {showExam && <th>{tr('考卷', 'Exam', 'Bài thi')}</th>}
                <th className="wr-col-when">{tr('作答時間', 'Answered', 'Thời gian làm bài')}</th>
                <th className="wr-col-status">{t('results.statusLabel')}</th>
                <th className="staff-table__num wr-col-total">{t('results.totalScore')}</th>
                <th className="wr-col-marks">{writingColumn}</th>
                <th data-cell="actions"><span className="staff-sr">{t('results.action')}</span></th>
              </tr>
            </thead>
            <tbody>{paging.pageItems.map((r) => renderResultRow(r))}</tbody>
          </table>
        </div>
        <StaffPager {...paging.pager} locale={interfaceLocale} />
      </>
    );
  };

  return (
    <div className="wr-results staff-page--wide">
      <div className="staff-heading">
        <div className="staff-heading__text">
          <h1>{tr('學生成績', 'Results', 'Kết quả')}</h1>
        </div>
        <div className="staff-heading__actions">
          <ExportDisclosure label={tr('匯出成績', 'Export results', 'Xuất kết quả')}>
            <button type="button" className="staff-menu__item" onClick={handleExport} disabled={results.length === 0}>
              {t('results.exportExcel')}
            </button>
            <button
              type="button"
              className="staff-menu__item"
              disabled={!selectedExamId || exportingResearch !== null}
              onClick={() => void handleExportResearchCsv('metrics')}
              title={!selectedExamId ? t('results.exportNeedExam') : t('results.exportMetricsTitle')}
            >
              {exportingResearch === 'metrics' ? t('results.exporting') : t('results.exportMetrics')}
            </button>
            <button
              type="button"
              className="staff-menu__item"
              disabled={!selectedExamId || exportingResearch !== null}
              onClick={() => void handleExportResearchCsv('raw')}
              title={!selectedExamId ? t('results.exportNeedExam') : t('results.exportRawTitle')}
            >
              {exportingResearch === 'raw' ? t('results.exporting') : t('results.exportRaw')}
            </button>
            <p className="wr-export__note">
              {!selectedExamId && <>{tr('匯出 CSV 前，請先選擇單一考卷。', 'Select a single exam before exporting CSV.', 'Chọn một bài thi trước khi xuất CSV.')}<br /></>}
              {tr('搜尋學生只套用於 Excel。CSV 和批次評分依班級與考卷處理。', 'Student search applies to Excel only. CSV and batch grading use the class and exam filters.', 'Tìm học sinh chỉ áp dụng cho Excel. CSV và chấm hàng loạt dùng bộ lọc lớp và bài thi.')}
            </p>
          </ExportDisclosure>
          {role === 'admin' && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={batchGrading || !batchReady || loading}
              aria-describedby={!batchReady ? 'batch-requirements' : undefined}
              onClick={handleBatchEssayGrade}
            >
              {batchGrading ? t('results.batchSending') : t('results.batchButton')}
            </button>
          )}
        </div>
      </div>

      <div className="staff-toolbar wr-toolbar">
        <label className="staff-toolbar__field staff-toolbar__field--search">
          {tr('搜尋學生', 'Search students', 'Tìm học sinh')}
          <input
            type="search"
            className="staff-input"
            value={search}
            placeholder={tr('姓名或學號', 'Name or student ID', 'Tên hoặc mã học sinh')}
            onChange={e => setSearch(e.target.value)}
          />
        </label>
        <div className="staff-toolbar__field" ref={classField}>
          <span>{tr('班級', 'Class', 'Lớp')}</span>
          <SearchMultiSelect label={t('results.classLabel')} options={classes.map(c => ({ id: c.id, label: `${c.name}${c.deletedAt ? tr('（已刪除）', ' (Deleted)', ' (Đã xóa)') : ''}` }))} selected={classIds} onChange={ids => updateFilters({ classIds: ids })} />
        </div>
        <div className="staff-toolbar__field wr-toolbar__exam">
          <span>{tr('考卷', 'Exam', 'Bài thi')}</span>
          <SearchMultiSelect label={t('results.examLabel')} options={exams.map(ex => ({ id: ex.id, label: ex.title }))} selected={examIds} onChange={ids => updateFilters({ examIds: ids })} />
        </div>
        {canClear && (
          <button type="button" className="staff-btn staff-btn--quiet" onClick={clearFilters}>
            {tr('清除篩選', 'Clear filters', 'Xóa bộ lọc')}
          </button>
        )}
        <div className="staff-toolbar__end">
          {role === 'admin' && !batchReady ? (
            <p id="batch-requirements" className="wr-toolbar__note">
              {tr('選擇班級與單一考卷後，即可批次評分。', 'Select a class and one exam to enable batch grading.', 'Chọn một lớp và một bài thi để chấm hàng loạt.')}
            </p>
          ) : !nothingPicked && !loading && !loadFailed ? (
            <p className="wr-toolbar__note" role="status">
              {tr(`共 ${results.length} 筆`, `${results.length} results`, `${results.length} kết quả`)}
            </p>
          ) : null}
        </div>
      </div>

      <details className="wr-advanced">
        <summary>{tr('進階篩選', 'Advanced filters', 'Bộ lọc nâng cao')} ({advancedCount})</summary>
        <div className="staff-toolbar">
          <label className="staff-toolbar__field" htmlFor="results-history">
            {tr('場次範圍', 'History scope', 'Lịch sử')}
            <select id="results-history" className="staff-input" value={historyScope} onChange={event => updateFilters({ historyScope: event.target.value as 'current' | 'all' })}>
              <option value="current">{tr('各學生目前場次', 'Current run per student', 'Lượt hiện tại')}</option>
              <option value="all">{tr('全部歷史場次', 'All runs', 'Tất cả các lượt')}</option>
            </select>
          </label>
          <label className="staff-toolbar__field" htmlFor="results-attempt">
            {tr('作答次序（選填）', 'Attempt number (optional)', 'Lượt làm bài (không bắt buộc)')}
            <input id="results-attempt" className="staff-input" type="number" min={1} max={1000} value={attemptNumber} onChange={event => updateFilters({ attemptNumber: event.target.value })} />
          </label>
          <label className="staff-toolbar__field" htmlFor="results-date">
            {t('results.date')}
            <input id="results-date" className="staff-input" type="date" value={selectedDate} aria-describedby="results-date-help"
              onChange={event => updateFilters({ date: event.target.value })} />
          </label>
        </div>
        <p className="staff-field__help wr-advanced__help" id="results-date-help">{t('results.dateHint')}</p>
      </details>

      {(optionsFailed || loadFailed) && (
        <div className="staff-error" role="alert">
          <p className="staff-error__title">{tr('讀取失敗', 'Loading failed', 'Tải thất bại')}</p>
          <p className="staff-error__text">{t('results.loadFailed')}</p>
          <button type="button" className="staff-btn" onClick={() => setRetry(n => n + 1)}>{tr('重試', 'Retry', 'Thử lại')}</button>
        </div>
      )}
      {listBody()}
    </div>
  );
};

export default ResultsView;
