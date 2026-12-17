import { selectResultSessions, rubricValues, RUBRIC_COLUMNS } from '../../utils/resultRecords';
import PracticeActivityReview from '../../components/PracticeActivityReview';
import ScaffoldTrend from '../../components/ScaffoldTrend';
import { TeacherDecision } from '../../components/EflTeacherReview';
import { EflScores } from '../../components/EflPracticePanel';
import { eflHold, isEflGrade, readEflScores } from '../../utils/efl';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import api, { getServerOrigin, studentsApi, scoringApi, reviewApi } from '../../api';
import { PortfolioExport } from '../../../../speaking/packages/ui/src/components/PortfolioExport';
import type { PortfolioData } from '../../../../speaking/packages/shared/src/portfolio';
import type { AxiosError } from 'axios';
import {
  earnedPointsOnQuestion,
  formatSessionTotalScore,
  hasCompleteScores,
  sessionEarnedPoints,
  sessionMaxPoints,
} from '../../utils/sessionScore';
import { describeAnswerScoring, questionTypeLabel } from '../../utils/answerModelLabel';
import { getTeacherRole } from '../../utils/teacherRole';
import ResizableTableContainer from '../../components/ResizableTableContainer';
import { formatBilingualAiFeedback, sanitizeTechnicalAiFailureFeedback } from '../../utils/aiFeedbackLocale';
import { renderAiFeedbackMarkup } from '../../utils/aiFeedbackMarkup';
import QuestionRichContent from '../../components/QuestionRichContent';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { WritingVersionReview } from '../../components/WritingVersionReview';

function sortSessionAnswers(answers: any[] | undefined) {
  return [...(answers || [])].sort(
    (a: any, b: any) => (a.question?.orderNum ?? 0) - (b.question?.orderNum ?? 0),
  );
}

function manualGradeControlsEnabled() {
  return true;
}

function formatQuestionOptions(options: unknown): string | null {
  if (!options || !Array.isArray(options)) return null;
  const lines = options
    .map((o: any) => {
      if (o && typeof o === 'object' && ('label' in o || 'text' in o)) {
        const label = o.label != null ? String(o.label) : '';
        const text = o.text != null ? String(o.text) : '';
        return label ? `${label}. ${text}`.trim() : text;
      }
      return String(o);
    })
    .filter(Boolean);
  return lines.length ? lines.join('\n') : null;
}

function formatDuration(seconds: unknown, t: (path: string, vars?: Record<string, string | number>) => string): string {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return t('studentResult.duration', { minutes: m, seconds: s });
}

function sessionResultFlagBadge(session: any, t: (path: string) => string): { text: string; className: string } | null {
  if (session?.resultFlag === 'absent') return { text: t('studentResult.flag.absent'), className: 'badge-warning' };
  if (session?.resultFlag === 'blank') return { text: t('studentResult.flag.blank'), className: 'badge-secondary' };
  if (session?.resultFlag === 'violation') return { text: t('studentResult.flag.violation'), className: 'badge-danger' };
  return null;
}

const AnswerCard: React.FC<{
  ans: any;
  idx: number;
  isViewer: boolean;
  savingAnswerId: number | null;
  onSave: (answerId: number, aiScore: number, aiFeedback: string) => Promise<void>;
}> = ({ ans, idx, isViewer, savingAnswerId, onSave }) => {
  const { t, locale } = useTeacherLocale();
  const { notify } = useToast();
  const pending = ans.aiModel === 'pending_review';
  const efl = isEflGrade(ans.aiModel);
  const hold = eflHold(ans.aiModel, locale === 'en');
  const subscores = efl && !hold && readEflScores(ans.rubricSubscores);
  const aiQueued = ans.aiModel === 'ai_queued';
  const aiGrading = ans.aiModel === 'ai_grading';
  const teacherManual = ans.aiModel === 'teacher_manual';
  const [scoreIn, setScoreIn] = useState('');
  const [fbIn, setFbIn] = useState('');

  useEffect(() => {
    setScoreIn(
      ans.aiScore !== null && ans.aiScore !== undefined ? String(Number(ans.aiScore)) : '',
    );
    setFbIn(ans.aiFeedback ? String(ans.aiFeedback) : '');
  }, [ans.id, ans.aiScore, ans.aiFeedback, ans.aiModel]);

  const hasScore = hasCompleteScores([ans]);
  const maxPts = Math.max(1, Number(ans.question?.maxPoints) || 100);
  const qn = ans.question?.orderNum ?? idx + 1;
  const qType = questionTypeLabel(ans.question?.type);
  const optionsText = formatQuestionOptions(ans.question?.options);
  const studentText = (ans.content && String(ans.content).trim()) || t('studentResult.unanswered');
  const scoring = describeAnswerScoring(ans.aiModel);
  const chineseRubric = locale === 'en'
    ? ['Content and development', 'Organization and coherence', 'Word choice', 'Syntax and punctuation']
    : ['題意與內容發展', '組織連貫', '詞語運用', '句法與標點'];

  const submitManual = async () => {
    const v = parseFloat(scoreIn.replace(',', '.'));
    if (!Number.isFinite(v) || v < 0 || v > 100) {
      notify(t('studentResult.invalidScore'), 'error');
      return;
    }
    await onSave(ans.id, v, fbIn.trim());
  };

  return (
    <article
      className="rounded-lg overflow-hidden"
      style={{
        border: '1px solid var(--color-border)',
        boxShadow: 'var(--shadow-sm)',
        background: 'var(--color-bg-card)',
      }}
    >
      <header
        className="flex flex-wrap justify-between gap-sm items-start p-md"
        style={{
          background: 'var(--color-bg-alt)',
          borderBottom: '1px solid var(--color-border)',
        }}
      >
        <div className="flex flex-wrap items-center gap-sm">
          <span className="badge badge-secondary">{qType}</span>
          <span className="font-bold" style={{ color: 'var(--color-text)' }}>
            {t('studentResult.questionNumber', { n: qn })}
          </span>
          <span className="text-xs text-secondary">{t('studentResult.maxPoints', { points: maxPts })}</span>
        </div>
        <div className="flex flex-wrap gap-xs items-center justify-end">
          {hasScore && (
            <span className="badge badge-primary">
              {teacherManual ? `${t('studentResult.manualScorePrefix')} ` : ''}
              {t('studentResult.scoreLabel')} {earnedPointsOnQuestion(ans.aiScore, ans.question?.maxPoints)} / {maxPts}
            </span>
          )}
          {pending && <span className="badge badge-warning">{t('studentResult.pendingReview')}</span>}
          {aiQueued && <span className="badge badge-secondary">{t('studentResult.queued')}</span>}
          {aiGrading && <span className="badge badge-warning">{t('studentResult.grading')}</span>}
          {hold && <span className="badge badge-warning">{hold}</span>}
          {!hold && !hasScore && !pending && !aiQueued && !aiGrading && <span className="badge badge-secondary">{t('studentResult.notGraded')}</span>}
        </div>
      </header>

      <div className="p-md flex flex-col gap-md">
        <section>
          <h5 className="text-xs font-bold text-secondary tracking-wide mb-xs">{t('studentResult.promptSection')}</h5>
          <div
            className="p-md rounded-md text-sm"
            style={{
              background: 'var(--color-bg-alt)',
              color: 'var(--color-text)',
              lineHeight: 1.65,
            }}
          >
            <QuestionRichContent
              content={ans.question?.content}
              contentHtml={ans.question?.contentHtml}
              className="question-rich-content"
            />
          </div>
          {optionsText && (
            <div className="mt-sm">
              <h5 className="text-xs font-bold text-secondary mb-xs">{t('studentResult.optionsSection')}</h5>
              <pre
                className="p-sm rounded-md text-sm"
                style={{
                  background: 'var(--color-bg)',
                  border: '1px dashed var(--color-border)',
                  whiteSpace: 'pre-wrap',
                  fontFamily: 'inherit',
                  margin: 0,
                }}
              >
                {optionsText}
              </pre>
            </div>
          )}
        </section>

        <section>
          <h5 className="text-xs font-bold text-secondary tracking-wide mb-xs">{t('studentResult.answerSection')}</h5>
          <div
            className="p-md rounded-md text-sm"
            style={{
              border: '1px solid var(--color-border)',
              whiteSpace: 'pre-wrap',
              lineHeight: 1.65,
            }}
          >
            {studentText}
          </div>
        </section>

        {(ans.timeSpentSeconds != null || ans.writingDurationSeconds != null) && (
          <div
            className="text-xs flex flex-wrap gap-x-lg gap-y-xs py-sm px-md rounded-md"
            style={{ background: 'var(--palette-f8fafc)', color: 'var(--color-text-secondary)' }}
          >
            <span>
              <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                {t('studentResult.timeSpent')}
              </span>
              {formatDuration(ans.timeSpentSeconds ?? ans.writingDurationSeconds, t)}
            </span>
          </div>
        )}

        <div
          className="text-xs flex flex-wrap gap-x-lg gap-y-xs py-sm px-md rounded-md"
          style={{ background: 'var(--palette-f1f5f9)', color: 'var(--color-text-secondary)' }}
        >
          <span>
            <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
              {t('studentResult.scoringSource')}
            </span>
            {scoring.source}
          </span>
          {scoring.model && (
            <span>
              <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                {t('studentResult.model')}
              </span>
              {scoring.model}
            </span>
          )}
        </div>

        {['essay', 'general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion', 'chinese_writing'].includes(String(ans.question?.type)) && (
          <div
            className="text-xs flex flex-wrap gap-x-lg gap-y-xs py-sm px-md rounded-md"
            style={{ background: 'var(--palette-f8fafc)', color: 'var(--color-text-secondary)' }}
          >
            <span>
              <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                {t('studentResult.writingTime')}
              </span>
              {formatDuration(ans.writingDurationSeconds ?? ans.timeSpentSeconds, t)}
            </span>
            <span>
              <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                {t('studentResult.wordCount')}
              </span>
              {Number(ans.wordCount) || 0}
            </span>
            {!efl && (ans.cefrLevel || ans.writingScore != null) && ['general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion', 'chinese_writing'].includes(String(ans.question?.type)) && (
              <>
                {ans.question?.type !== 'chinese_writing' && <span>
                  <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                    CEFR：
                  </span>
                  {String(ans.cefrLevel || '').trim() || '—'}
                </span>}
                <span>
                  <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                    {t('studentResult.writingScore')}
                  </span>
                  {ans.writingScore !== null && ans.writingScore !== undefined
                    ? `${Number(ans.writingScore)} / 5`
                    : '—'}
                </span>
              </>
            )}
          </div>
        )}

        {subscores && <EflScores scores={subscores} en={locale === 'en'} />}
        {!efl && ans.rubricSubscores && !pending && !aiQueued && !aiGrading && ['essay', 'general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion', 'chinese_writing'].includes(ans.question?.type) && (
          <dl className="form-grid mb-md" aria-label="Writing rubric">
            {RUBRIC_COLUMNS.map(([key, label], index) => (
              <div key={key}><dt className="text-sm text-secondary">{ans.question?.type === 'chinese_writing' ? chineseRubric[index] : label}</dt>
                <dd>{rubricValues(ans.rubricSubscores)[index] ?? '—'} / 5</dd></div>
            ))}
          </dl>
        )}

        {ans.aiFeedback && (
          <div
            className="text-sm p-md rounded-md"
            style={{
              border: '1px solid var(--color-border)',
              background: 'var(--color-bg)',
            }}
          >
            <span className="font-bold">{pending || aiQueued || aiGrading ? t('studentResult.systemMessage') : t('studentResult.feedback')}</span>
            <p className="mt-xs mb-0" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.65 }}>
              {renderAiFeedbackMarkup(
                formatBilingualAiFeedback(sanitizeTechnicalAiFailureFeedback(String(ans.aiFeedback))),
              )}
            </p>
          </div>
        )}

        {manualGradeControlsEnabled() && pending && !isViewer && (
          <div
            className="p-md rounded-md border border-dashed"
            style={{ borderColor: 'var(--palette-94a3b8)', background: 'var(--color-bg)' }}
          >
            <div className="flex flex-col gap-md sm:flex-row sm:flex-wrap sm:items-end">
              <div className="flex flex-col gap-xs w-full sm:w-[8rem] sm:shrink-0">
                <label htmlFor={`teacher-score-${ans.id}`} className="text-sm leading-snug">
                  {t('studentResult.scoreRateLabel')}
                </label>
                <input
                  id={`teacher-score-${ans.id}`}
                  type="number"
                  className="form-input w-full"
                  min={0}
                  max={100}
                  step={0.5}
                  value={scoreIn}
                  onChange={(e) => setScoreIn(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-xs flex-1 min-w-0 w-full sm:min-w-[12rem]">
                <label htmlFor={`teacher-fb-${ans.id}`} className="text-sm leading-snug">
                  {t('studentResult.feedbackLabel')}
                </label>
                <input
                  id={`teacher-fb-${ans.id}`}
                  type="text"
                  className="form-input w-full"
                  value={fbIn}
                  onChange={(e) => setFbIn(e.target.value)}
                  placeholder={t('studentResult.feedbackPlaceholder')}
                />
              </div>
              <div className="flex sm:shrink-0 sm:self-end">
                <button
                  type="button"
                  className="btn btn-primary w-full sm:w-auto"
                  disabled={savingAnswerId === ans.id}
                  onClick={() => void submitManual()}
                >
                  {savingAnswerId === ans.id ? t('studentResult.saving') : t('studentResult.saveScore')}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="px-md pb-md"><WritingVersionReview sessionId={ans.sessionId} questionId={ans.questionId} locale={locale} /></div>
    </article>
  );
};

const StudentResultDetail: React.FC = () => {
  const { locale, t } = useTeacherLocale();
  const { notify } = useToast();
  const confirm = useConfirm();
  const role = getTeacherRole();
  const isViewer = role !== 'admin';
  const canRegrade = role === 'admin' || role === 'teacher';
  const { studentId } = useParams<{ studentId: string }>();
  const [searchParams] = useSearchParams();
  const filterExamId = searchParams.get('examId');
  const filterSessionId = searchParams.get('sessionId');
  const navigate = useNavigate();
  const [student, setStudent] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [savingAnswerId, setSavingAnswerId] = useState<number | null>(null);
  const [resolvingReviewSessionId, setResolvingReviewSessionId] = useState<number | null>(null);

  useEffect(() => {
    const id = studentId ? Number(studentId) : NaN;
    if (!studentId || !Number.isFinite(id) || id <= 0) {
      notify(t('studentResult.errorInvalidStudent'), 'error');
      navigate('/teacher/results');
      return;
    }
    studentsApi
      .getById(id)
      .then((res) => {
        setStudent(res.data);
        setLoading(false);
      })
      .catch((error: AxiosError<{ message?: string }>) => {
        const status = error.response?.status;
        if (status === 403) {
          notify(t('studentResult.errorNoClassAccess'), 'error');
        } else if (status === 401) {
          notify(t('studentResult.errorSessionExpired'), 'error');
        } else {
          notify(t('studentResult.errorStudentNotFound'), 'error');
        }
        navigate('/teacher/results');
      });
  }, [studentId, navigate, notify, t]);

  const reloadStudent = useCallback(() => {
    const id = studentId ? Number(studentId) : NaN;
    if (!Number.isFinite(id) || id <= 0) return;
    studentsApi.getById(id).then((res) => setStudent(res.data));
  }, [studentId]);

  const sortedSessions = useMemo(() => {
    if (!student?.sessions?.length) return [];
    return selectResultSessions<any>(student.sessions, filterExamId, filterSessionId).sort(
      (a: any, b: any) =>
        new Date(b.exam?.endTime ?? 0).getTime() - new Date(a.exam?.endTime ?? 0).getTime(),
    );
  }, [student, filterExamId, filterSessionId]);

  const handleResolveReview = async (session: any) => {
    if (!canRegrade || resolvingReviewSessionId) return;
    const examId = Number(session?.exam?.id);
    const targetStudentId = Number(student?.id);
    if (!Number.isFinite(examId) || !Number.isFinite(targetStudentId)) {
      notify(t('studentResult.errorMissingData'), 'error');
      return;
    }
    if (!(await confirm(t('studentResult.resolveConfirm')))) {
      return;
    }
    setResolvingReviewSessionId(session.id);
    try {
      await reviewApi.resolveExamReview(targetStudentId, examId, session.id);
      reloadStudent();
      notify(t('studentResult.resolveSuccess'), 'success');
    } catch {
      notify(t('studentResult.resolveFailed'), 'error');
    } finally {
      setResolvingReviewSessionId(null);
    }
  };

  if (loading || !student) return <div className="spinner"></div>;

  return (
    <div className="fade-in">
      <div className="page-header mb-xl">
        <div>
          <h1 className="mb-xs">{student.name}</h1>
          <p className="text-secondary text-sm mb-0">
            {t('studentResult.subtitle', { studentId: student.studentId })}
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => { const from = searchParams.get('from'); from?.startsWith('/teacher/results?') ? navigate(from) : navigate(-1); }}>
          {t('studentResult.back')}
        </button>
      </div>

      <PortfolioExport identifier={student.studentId} assetBase={getServerOrigin()} locale={locale} load={query => api.get<PortfolioData>(`/students/${Number(studentId)}/portfolio?${query}`).then(response => response.data)} />
      <ScaffoldTrend studentId={Number(studentId)} en={locale === 'en'} />
      {sortedSessions.length === 0 ? (
        <div className="card text-center py-3xl text-secondary">{t('studentResult.noSessions')}</div>
      ) : (
        <div className="flex flex-col gap-xl">
          {sortedSessions.length>1&&<nav className="staff-actions" aria-label={locale==='en'?'Attempts':'作答場次'}>
            {sortedSessions.map((s:any,i:number)=><a key={s.id} href={'#session-'+s.id}>{i+1} · {s.exam?.title??t('studentResult.removedExam')}</a>)}
          </nav>}
          {sortedSessions.map((session: any) => {
            const answersSorted = sortSessionAnswers(session.answers);
            const showWeightedBlock =
              (session.status === 'graded' || session.status === 'submitted') &&
              answersSorted.length > 0;
            const completeScores = hasCompleteScores(answersSorted);
            const heldAnswer = answersSorted.find(answer => eflHold(answer.aiModel, locale === 'en'));
            const resultFlagBadge = sessionResultFlagBadge(session, t);

            return (
              <div key={session.id} tabIndex={-1} id={"session-"+session.id} className="card staff-session">
                <div className="flex flex-col gap-md lg:flex-row lg:justify-between lg:items-start mb-lg">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-sm mb-xs">
                      <h4 className="mb-0" style={{ fontSize: 'var(--font-size-xl)' }}>
                        {session.exam?.title ?? t('studentResult.removedExam')}
                      </h4>
                      {session.reviewStatus === 'open' && (
                        <span className="badge badge-warning">{t('studentResult.studentConcern')}</span>
                      )}
                      {canRegrade && session.reviewStatus === 'open' && (
                        <button
                          type="button"
                          className="btn btn-xs btn-secondary"
                          disabled={resolvingReviewSessionId === session.id}
                          onClick={() => void handleResolveReview(session)}
                        >
                          {resolvingReviewSessionId === session.id ? t('studentResult.resolving') : t('studentResult.resolveButton')}
                        </button>
                      )}
                    </div>
                    <p className="text-sm text-secondary mb-0">
                      {t('studentResult.submittedAt')}
                      {session.submittedAt
                        ? new Date(session.submittedAt).toLocaleString(locale === 'en' ? 'en-US' : 'zh-TW')
                        : t('studentResult.notSubmitted')}
                    </p>
                  </div>
                  <div className="flex flex-col items-start lg:items-end gap-sm shrink-0">
                    {session.submissionReason && <p className="text-sm text-secondary">{session.submissionReason === 'timeout' ? (locale === 'en' ? 'Submitted automatically at timeout' : '時間到，自動繳交') : (locale === 'en' ? 'Submitted manually' : '學生手動繳交')}</p>}
                    <span
                      className={`badge ${session.status === 'graded' ? 'badge-success' : 'badge-warning'}`}
                    >
                      {heldAnswer ? eflHold(heldAnswer.aiModel, locale === 'en') : answersSorted.some(answer => answer.aiModel === 'pending_review') ? (locale === 'en' ? 'AI incomplete; manual review required' : 'AI 未完成，待人工複閱') : session.status === 'graded' ? t('studentResult.graded') : t('studentResult.pending')}
                    </span>
                    {resultFlagBadge && (
                      <span className={`badge ${resultFlagBadge.className}`}>
                        {resultFlagBadge.text}
                      </span>
                    )}
                    {showWeightedBlock && (
                      <div
                        className="text-2xl font-bold text-primary tabular-nums"
                      >
                        {t('studentResult.totalScore')}{' '}
                        {completeScores
                          ? `${formatSessionTotalScore(session.answers)}${t('studentResult.pointsSuffix')}`
                          : '—'}
                      </div>
                    )}
                  </div>
                </div>

                {session.exam?.kind === 'practice' && <PracticeActivityReview sessionId={session.id} en={locale === 'en'} canReview={canRegrade}
                  chineseQuestionIds={answersSorted.filter(a => a.question?.type === 'chinese_writing').map(a => a.questionId)} />}
                {showWeightedBlock && (
                  <ResizableTableContainer className="mb-lg staff-score-summary" storageKey="student-result-summary-v2">
                    <table className="table table--compact" style={{ fontSize: 'var(--font-size-sm)' }}>
                      <thead>
                        <tr>
                          <th>{t('studentResult.questionNo')}</th>
                          <th>{t('studentResult.questionType')}</th>
                          <th>{t('studentResult.maxPointsShort')}</th>
                          <th>{t('studentResult.scoreLabel')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {answersSorted.map((ans: any, idx: number) => {
                          const qn = ans.question?.orderNum ?? idx + 1;
                          const maxPts = Math.max(1, Number(ans.question?.maxPoints) || 100);
                          const hasScore = hasCompleteScores([ans]);
                          const earned = hasScore
                            ? earnedPointsOnQuestion(ans.aiScore, ans.question?.maxPoints)
                            : null;
                          return (
                            <tr key={`sum-${ans.id}`}>
                              <td className="font-medium"><button type="button" className="staff-jump" onClick={()=>{
                                const answer=document.getElementById('answer-'+ans.id) as HTMLDetailsElement|null;
                                if(answer){answer.open=true;answer.querySelector('summary')?.focus();answer.scrollIntoView({block:'start'})}
                              }}>{t('studentResult.questionNumber', { n: qn })}</button></td>
                              <td className="text-secondary">{questionTypeLabel(ans.question?.type)}</td>
                              <td className="text-secondary">{maxPts}</td>
                              <td>
                                {hasScore && earned !== null ? `${earned} / ${maxPts}` : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      {completeScores ? (
                        <tfoot>
                          <tr>
                            <td colSpan={2} className="font-medium">{t('studentResult.total')}</td>
                            <td className="text-secondary">{sessionMaxPoints(answersSorted)}</td>
                            <td className="font-medium">
                              {sessionEarnedPoints(answersSorted)} / {sessionMaxPoints(answersSorted)}
                            </td>
                          </tr>
                        </tfoot>
                      ) : null}
                    </table>
                  </ResizableTableContainer>
                )}

                {(session.overallFeedbackVi || session.overallFeedbackZh || session.overallFeedbackEn) && (
                  <div
                    className="p-md mb-lg rounded-md text-sm"
                    style={{ background: 'var(--palette-f0f9ff)', border: '1px solid var(--color-border)' }}
                  >
                    <div className="font-bold mb-xs">{t('studentResult.overallFeedback')}</div>
                    {session.overallFeedbackVi && <p lang="vi">{session.overallFeedbackVi}</p>}
                    {session.overallFeedbackZh && (
                      <p className="mb-xs" style={{ whiteSpace: 'pre-wrap' }}>
                        {session.overallFeedbackZh}
                      </p>
                    )}
                    {session.overallFeedbackEn && (
                      <p className="text-secondary mb-0" style={{ whiteSpace: 'pre-wrap' }}>
                        {session.overallFeedbackEn}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-col gap-lg">
                  {answersSorted.map((ans: any, idx: number) => (
                    <details key={ans.id} className="staff-fold" id={'answer-'+ans.id} open={idx===0||ans.aiModel==='pending_review'||Boolean(eflHold(ans.aiModel, false))}>
                    <summary>{t('studentResult.questionNumber',{n:ans.question?.orderNum??idx+1})} · {questionTypeLabel(ans.question?.type)}{ans.aiModel==='pending_review'?' · '+t('studentResult.pending'):''}
                      {eflHold(ans.aiModel, locale === 'en') && ' · ' + eflHold(ans.aiModel, locale === 'en')}
                    </summary>
                    <AnswerCard
                      ans={ans}
                      idx={idx}
                      isViewer={isViewer}
                      savingAnswerId={savingAnswerId}
                      onSave={async (answerId, aiScore, aiFeedback) => {
                        setSavingAnswerId(answerId);
                        try {
                          await scoringApi.manualGradeAnswer(answerId, {
                            aiScore,
                            aiFeedback,
                          });
                          reloadStudent();
                        } catch {
                          notify(t('studentResult.saveFailed'), 'error');
                        } finally {
                          setSavingAnswerId(null);
                        }
                      }}
                    />
                    {canRegrade && session.exam?.kind !== 'practice' && eflHold(ans.aiModel, false) && <div className="efl-review">
                      {ans.content?.trim()
                        ? <TeacherDecision formal questionId={ans.questionId} sessionId={session.id} en={locale === 'en'} onChange={reloadStudent} />
                        : <p>{locale === 'en' ? 'No response. Please arrange a separate retest.' : '本題未作答，請另行安排補測。'}</p>}
                    </div>}
                    <a className="staff-jump" href={'#session-'+session.id}>{locale==='en'?'Back to attempt':'返回場次摘要'}</a>
                    </details>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default StudentResultDetail;
