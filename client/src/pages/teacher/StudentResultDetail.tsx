import { selectResultSessions, rubricValues, RUBRIC_COLUMNS } from '../../utils/resultRecords';
import PracticeActivityReview from '../../components/PracticeActivityReview';
import ScaffoldTrend from '../../components/ScaffoldTrend';
import { TeacherDecision } from '../../components/EflTeacherReview';
import { EflScores } from '../../components/EflPracticePanel';
import { isEflGrade, readEflScores } from '../../utils/efl';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useLocation, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import api, { getServerOrigin, studentsApi, scoringApi, reviewApi } from '../../api';
import { PortfolioExport } from '../../../../speaking/packages/ui/src/components/PortfolioExport';
import { StaffBadge, StaffEmpty, StaffPageHeader } from '../../../../speaking/packages/ui/src/components/StaffPatterns';
import type { PortfolioData } from '../../../../speaking/packages/shared/src/portfolio';
import type { AxiosError } from 'axios';
import {
  earnedPointsOnQuestion,
  formatSessionTotalScore,
  hasCompleteScores,
} from '../../utils/sessionScore';
import { describeAnswerScoring, questionTypeLabel } from '../../utils/answerModelLabel';
import { getTeacherRole } from '../../utils/teacherRole';
import { formatBilingualAiFeedback, sanitizeTechnicalAiFailureFeedback } from '../../utils/aiFeedbackLocale';
import { renderAiFeedbackMarkup } from '../../utils/aiFeedbackMarkup';
import QuestionRichContent from '../../components/QuestionRichContent';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { WritingVersionReview } from '../../components/WritingVersionReview';
import { readResultOrder, rememberReturnRow, resultNeighbours, staffDateTime, type ResultStop } from './resultsFormat';
import './results.css';

type Translate = (path: string, vars?: Record<string, string | number>) => string;
/** Page text without a dictionary key: Traditional Chinese, English, Vietnamese. */
type Phrase = (zh: string, en: string, vi: string) => string;
type Tone = 'success' | 'warn' | 'danger' | 'info' | 'neutral';

const WRITING_TYPES = ['essay', 'general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion', 'chinese_writing'];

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

function formatDuration(seconds: unknown, t: Translate): string {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return t('studentResult.duration', { minutes: m, seconds: s });
}

/** Dictionary labels end in a colon for the old inline layout; a fact row has its own column. */
const bare = (label: string) => label.replace(/[：:]\s*$/, '');

function sessionResultFlagBadge(session: any, t: Translate): { text: string; tone: Tone } | null {
  if (session?.resultFlag === 'absent') return { text: t('studentResult.flag.absent'), tone: 'warn' };
  if (session?.resultFlag === 'blank') return { text: t('studentResult.flag.blank'), tone: 'neutral' };
  if (session?.resultFlag === 'violation') return { text: t('studentResult.flag.violation'), tone: 'danger' };
  return null;
}

/** Labels and system notices that come from shared code or the server still say 複閱 / 複核; the spec word is 覆核. */
const specWording = (text: string) => text.replace(/複閱|複核/g, '覆核');

/** The answer is held for a teacher (review) or needs a new sitting (retest). */
function holdLabel(aiModel: unknown, phrase: Phrase): string {
  if (aiModel === 'efl-v2:review') return phrase('待覆核', 'Needs review', 'Cần duyệt');
  if (aiModel === 'efl-v2:retest') return phrase('需要補測', 'Retest needed', 'Cần thi lại');
  return '';
}

/** The summary line of one answer; a click on a question in the attempt summary opens it. */
function openAnswer(answerId: number) {
  const answer = document.getElementById('answer-' + answerId) as HTMLDetailsElement | null;
  if (!answer) return;
  answer.open = true;
  answer.querySelector('summary')?.focus();
  answer.scrollIntoView({ block: 'start' });
}

const AnswerReview: React.FC<{
  ans: any;
  isViewer: boolean;
  savingAnswerId: number | null;
  onSave: (answerId: number, aiScore: number, aiFeedback: string) => Promise<void>;
  phrase: Phrase;
  /** The formal-exam review form of an answer on hold, when this staff member may decide. */
  decision?: React.ReactNode;
}> = ({ ans, isViewer, savingAnswerId, onSave, phrase, decision }) => {
  const { t, locale } = useTeacherLocale();
  const { notify } = useToast();
  const pending = ans.aiModel === 'pending_review';
  const efl = isEflGrade(ans.aiModel);
  const hold = holdLabel(ans.aiModel, phrase);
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
    // While an answer waits for the teacher its feedback is the system notice shown above the
    // form; the teacher's own note starts empty instead of starting from that notice.
    setFbIn(ans.aiFeedback && ans.aiModel !== 'pending_review' ? String(ans.aiFeedback) : '');
  }, [ans.id, ans.aiScore, ans.aiFeedback, ans.aiModel]);

  const hasScore = hasCompleteScores([ans]);
  const maxPts = Math.max(1, Number(ans.question?.maxPoints) || 100);
  const optionsText = formatQuestionOptions(ans.question?.options);
  const studentText = (ans.content && String(ans.content).trim()) || '';
  const scoring = describeAnswerScoring(ans.aiModel);
  const writing = WRITING_TYPES.includes(String(ans.question?.type));
  const chinese = ans.question?.type === 'chinese_writing';
  const rubricNames = chinese
    ? (locale === 'en'
      ? ['Content and development', 'Organization and coherence', 'Word choice', 'Syntax and punctuation']
      : ['題意與內容發展', '組織連貫', '詞語運用', '句法與標點'])
    : (locale === 'en'
      ? RUBRIC_COLUMNS.map(([, label]) => label)
      : ['任務完成度 (TC)', '連貫與銜接 (CC)', '詞彙運用 (LR)', '文法範圍與準確度 (GRA)']);
  const timeSpent = ans.timeSpentSeconds ?? ans.writingDurationSeconds;
  const writingTime = ans.writingDurationSeconds ?? ans.timeSpentSeconds;
  const showRubric = !efl && ans.rubricSubscores && !pending && !aiQueued && !aiGrading && writing;
  const showLevel = writing && !efl && (ans.cefrLevel || ans.writingScore != null) && ans.question?.type !== 'essay';

  const submitManual = async () => {
    const v = parseFloat(scoreIn.replace(',', '.'));
    if (!Number.isFinite(v) || v < 0 || v > 100) {
      notify(t('studentResult.invalidScore'), 'error');
      return;
    }
    await onSave(ans.id, v, fbIn.trim());
  };

  // A short system notice belongs with the score; the written feedback is read next to the writing it is about.
  const systemNote = pending || aiQueued || aiGrading;
  const feedbackBlock = ans.aiFeedback ? (
    <section className="wr-feedback">
      <h3 className="wr-label">{systemNote ? t('studentResult.systemMessage') : t('studentResult.feedback')}</h3>
      <p className="wr-feedback__text">
        {renderAiFeedbackMarkup(
          formatBilingualAiFeedback(sanitizeTechnicalAiFailureFeedback(systemNote ? specWording(String(ans.aiFeedback)) : String(ans.aiFeedback))),
        )}
      </p>
    </section>
  ) : null;

  return (
    <div className="wr-answer__grid">
      <div className="wr-answer__main">
        <section>
          <h3 className="wr-label">{t('studentResult.promptSection')}</h3>
          <div className="wr-prompt">
            <QuestionRichContent
              content={ans.question?.content}
              contentHtml={ans.question?.contentHtml}
              className="question-rich-content"
            />
          </div>
          {optionsText && (
            <>
              <h3 className="wr-label wr-label--next">{t('studentResult.optionsSection')}</h3>
              <pre className="wr-options">{optionsText}</pre>
            </>
          )}
        </section>

        <section>
          <h3 className="wr-label">{t('studentResult.answerSection')}</h3>
          {studentText
            ? <div className="wr-essay" lang={chinese ? 'zh-Hant' : 'en'}>{studentText}</div>
            : <div className="wr-essay wr-essay--empty">{t('studentResult.unanswered')}</div>}
        </section>

        {!systemNote && feedbackBlock}

        <WritingVersionReview sessionId={ans.sessionId} questionId={ans.questionId} locale={locale} />
      </div>

      <aside className="wr-answer__side" aria-label={phrase('分數與覆核', 'Score and review', 'Điểm và duyệt')}>
        <div className="wr-score">
          <div className="wr-score__figure">
            <span className="wr-score__label">
              {teacherManual ? bare(t('studentResult.manualScorePrefix').trim()) : t('studentResult.scoreLabel')}
            </span>
            <span className="wr-score__value">
              {hasScore ? earnedPointsOnQuestion(ans.aiScore, ans.question?.maxPoints) : '—'}
              <span className="wr-score__max"> / {maxPts}</span>
            </span>
          </div>
        </div>

        <dl className="staff-facts wr-facts">
          {timeSpent != null && (
            <div><dt>{bare(t('studentResult.timeSpent'))}</dt><dd>{formatDuration(timeSpent, t)}</dd></div>
          )}
          {writing && writingTime != null && writingTime !== timeSpent && (
            <div><dt>{bare(t('studentResult.writingTime'))}</dt><dd>{formatDuration(writingTime, t)}</dd></div>
          )}
          {writing && (
            <div><dt>{bare(t('studentResult.wordCount'))}</dt><dd>{Number(ans.wordCount) || 0}</dd></div>
          )}
          {showLevel && !chinese && (
            <div><dt>CEFR</dt><dd>{String(ans.cefrLevel || '').trim() || '—'}</dd></div>
          )}
          {showLevel && (
            <div>
              <dt>{bare(t('studentResult.writingScore'))}</dt>
              <dd>{ans.writingScore !== null && ans.writingScore !== undefined ? `${Number(ans.writingScore)} / 5` : '—'}</dd>
            </div>
          )}
          {showRubric && rubricNames.map((name, index) => (
            <div key={name}><dt>{name}</dt><dd>{rubricValues(ans.rubricSubscores)[index] ?? '—'} / 5</dd></div>
          ))}
          {/* The model code is an internal string: it stays out of the page and shows on hover only. */}
          <div><dt>{bare(t('studentResult.scoringSource'))}</dt><dd title={scoring.model}>{specWording(scoring.source)}</dd></div>
        </dl>

        {subscores && <EflScores scores={subscores} en={locale === 'en'} />}

        {systemNote && feedbackBlock}

        {manualGradeControlsEnabled() && pending && !isViewer && (
          <section className="wr-grade">
            <h3 className="wr-label">{phrase('教師評分', 'Teacher score', 'Điểm của giáo viên')}</h3>
            <div className="staff-field">
              <label htmlFor={`teacher-score-${ans.id}`} className="staff-field__label">
                {t('studentResult.scoreRateLabel')}
              </label>
              <input
                id={`teacher-score-${ans.id}`}
                type="number"
                className="staff-input wr-grade__score"
                min={0}
                max={100}
                step={0.5}
                value={scoreIn}
                onChange={(e) => setScoreIn(e.target.value)}
              />
            </div>
            <div className="staff-field">
              <label htmlFor={`teacher-fb-${ans.id}`} className="staff-field__label">
                {t('studentResult.feedbackLabel')}
              </label>
              <textarea
                id={`teacher-fb-${ans.id}`}
                className="staff-input staff-input--full"
                rows={3}
                value={fbIn}
                onChange={(e) => setFbIn(e.target.value)}
                placeholder={t('studentResult.feedbackPlaceholder')}
              />
            </div>
            <div className="wr-grade__actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={savingAnswerId === ans.id}
                onClick={() => void submitManual()}
              >
                {savingAnswerId === ans.id ? t('studentResult.saving') : t('studentResult.saveScore')}
              </button>
            </div>
          </section>
        )}

        {decision}
      </aside>
    </div>
  );
};

const StudentResultDetail: React.FC = () => {
  const { locale, interfaceLocale, t } = useTeacherLocale();
  const phrase: Phrase = useCallback(
    (zh, en, vi) => (interfaceLocale === 'vi' ? vi : locale === 'en' ? en : zh),
    [interfaceLocale, locale],
  );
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
  const location = useLocation();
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
    let active = true;
    // Moving to the previous / next student reuses this page: do not keep showing the old one.
    setLoading(true);
    setStudent(null);
    studentsApi
      .getById(id)
      .then((res) => {
        if (!active) return;
        setStudent(res.data);
        setLoading(false);
      })
      .catch((error: AxiosError<{ message?: string }>) => {
        if (!active) return;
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
    return () => { active = false; };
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

  // Previous / next student: the order of the results list this page was opened from.
  const here = useMemo(() => {
    const session = Number(filterSessionId);
    if (!filterSessionId || !Number.isSafeInteger(session)) return null;
    const found = resultNeighbours(readResultOrder(), session);
    return found.index >= 0 ? found : null;
  }, [filterSessionId, studentId]);
  useEffect(() => {
    // The list puts the focus back on the row of the answer shown last.
    if (here && filterSessionId) rememberReturnRow(Number(filterSessionId));
  }, [here, filterSessionId]);

  const cameFromList = Boolean((location.state as { fromResults?: boolean } | null)?.fromResults);
  const backToList = (event: React.MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const from = searchParams.get('from');
    if (from?.startsWith('/teacher/results?')) navigate(from);
    else if (cameFromList) navigate(-1); // back to the list as it was left: filters, search and row
    else navigate('/teacher/results'); // the list restores the last class and exam itself
  };
  const listLink = (href: string, label: string) => <Link to={href} onClick={backToList}>{label}</Link>;
  const resultsLabel = phrase('學生成績', 'Results', 'Kết quả');

  const stepTo = (stop: ResultStop | null, label: string, icon: 'previous' | 'next') => {
    const content = icon === 'previous'
      ? <><ChevronLeft size={16} aria-hidden="true" />{label}</>
      : <>{label}<ChevronRight size={16} aria-hidden="true" /></>;
    if (!stop) return <button type="button" className="staff-btn" disabled>{content}</button>;
    return (
      <Link
        className="staff-btn"
        to={`/teacher/result/${stop.student}?examId=${stop.exam}&sessionId=${stop.session}`}
        replace
        state={location.state}
        title={stop.name}
      >
        {content}
      </Link>
    );
  };
  const stepper = here && here.total > 1 ? (
    <nav className="wr-stepper" aria-label={phrase('切換學生', 'Move between students', 'Chuyển học sinh')}>
      {stepTo(here.previous, phrase('上一位', 'Previous', 'Trước'), 'previous')}
      <span className="wr-stepper__count" aria-label={phrase(`第 ${here.index + 1} 位，共 ${here.total} 位`, `Student ${here.index + 1} of ${here.total}`, `Học sinh ${here.index + 1} trên ${here.total}`)}>
        {here.index + 1} / {here.total}
      </span>
      {stepTo(here.next, phrase('下一位', 'Next', 'Sau'), 'next')}
    </nav>
  ) : null;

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

  if (loading || !student) {
    return (
      <div className="wr-detail" data-staff-width="wide">
        <StaffPageHeader
          title={here?.current?.name || phrase('作答與成績', 'Answer and scores', 'Bài làm và điểm')}
          breadcrumb={[{ label: resultsLabel, href: '/teacher/results' }, { label: here?.current?.name || phrase('作答與成績', 'Answer and scores', 'Bài làm và điểm') }]}
          link={listLink}
          actions={stepper}
          locale={interfaceLocale}
        />
        <div className="staff-loading" role="status" aria-busy="true"><span className="staff-spinner" aria-hidden="true" />{phrase('載入中', 'Loading', 'Đang tải')}</div>
      </div>
    );
  }

  return (
    <div className="wr-detail" data-staff-width="wide">
      <StaffPageHeader
        title={student.name}
        description={t('studentResult.subtitle', { studentId: student.studentId })}
        breadcrumb={[{ label: resultsLabel, href: '/teacher/results' }, { label: student.name }]}
        link={listLink}
        actions={stepper}
        locale={interfaceLocale}
      />

      {sortedSessions.length === 0 ? (
        <StaffEmpty
          title={t('studentResult.noSessions')}
          description={phrase('這位學生在目前的條件下沒有作答。回到學生成績選擇其他考卷。', 'This student has no attempt for this selection. Go back to Results and choose another exam.', 'Học sinh này chưa có bài làm cho lựa chọn này. Quay lại Kết quả để chọn bài thi khác.')}
          action={<Link className="staff-btn" to="/teacher/results" onClick={backToList}>{phrase('回到學生成績', 'Back to Results', 'Quay lại Kết quả')}</Link>}
        />
      ) : (
        <div className="wr-sessions">
          {sortedSessions.length > 1 && (
            <nav className="wr-sessions__nav" aria-label={phrase('作答場次', 'Attempts', 'Lượt làm bài')}>
              {sortedSessions.map((s: any, i: number) => (
                <a key={s.id} className="staff-link" href={'#session-' + s.id}>{i + 1} · {s.exam?.title ?? t('studentResult.removedExam')}</a>
              ))}
            </nav>
          )}
          {sortedSessions.map((session: any) => {
            const answersSorted = sortSessionAnswers(session.answers);
            const showWeightedBlock =
              (session.status === 'graded' || session.status === 'submitted') &&
              answersSorted.length > 0;
            const completeScores = hasCompleteScores(answersSorted);
            const heldAnswer = answersSorted.find(answer => holdLabel(answer.aiModel, phrase));
            const waitsForTeacher = answersSorted.some(answer => answer.aiModel === 'pending_review');
            const resultFlagBadge = sessionResultFlagBadge(session, t);
            const status: { text: string; tone: Tone; title?: string } = heldAnswer
              ? { text: holdLabel(heldAnswer.aiModel, phrase), tone: 'warn' }
              : waitsForTeacher
                ? { text: phrase('待覆核', 'Needs review', 'Cần duyệt'), tone: 'warn', title: phrase('AI 未完成，待人工覆核', 'AI incomplete; manual review required', 'AI chưa hoàn tất, cần giáo viên duyệt') }
                : session.status === 'graded'
                  ? { text: t('studentResult.graded'), tone: 'success' }
                  : session.status === 'in_progress'
                    ? { text: phrase('作答中', 'In progress', 'Đang làm bài'), tone: 'neutral' }
                    : { text: t('studentResult.pending'), tone: 'warn' };
            const submitted = staffDateTime(session.submittedAt);
            const reason = session.submissionReason
              ? (session.submissionReason === 'timeout'
                ? phrase('時間到，自動繳交', 'Submitted automatically at timeout', 'Hết giờ, tự động nộp')
                : phrase('學生手動繳交', 'Submitted manually', 'Học sinh tự nộp'))
              : '';

            return (
              <section key={session.id} tabIndex={-1} id={'session-' + session.id} className="wr-session">
                <div className="staff-panel wr-summary">
                  <div className="wr-summary__head">
                    <div className="wr-summary__text">
                      <div className="wr-summary__title">
                        <h2 className="staff-section-title">{session.exam?.title ?? t('studentResult.removedExam')}</h2>
                        <StaffBadge tone={status.tone} title={status.title}>{status.text}</StaffBadge>
                        {resultFlagBadge && <StaffBadge tone={resultFlagBadge.tone}>{resultFlagBadge.text}</StaffBadge>}
                        {session.reviewStatus === 'open' && <StaffBadge tone="warn">{t('studentResult.studentConcern')}</StaffBadge>}
                      </div>
                      <p className="wr-summary__meta">
                        {bare(t('studentResult.submittedAt'))} {submitted || t('studentResult.notSubmitted')}
                        {reason && <> · {reason}</>}
                      </p>
                    </div>
                    {showWeightedBlock && (
                      <div className="wr-summary__total">
                        <span className="wr-score__label">{t('studentResult.totalScore')}</span>
                        <span className="wr-score__value">{completeScores ? formatSessionTotalScore(session.answers) : '—'}</span>
                      </div>
                    )}
                  </div>

                  {canRegrade && session.reviewStatus === 'open' && (
                    <div className="wr-summary__concern">
                      <span>{phrase('學生對這次批改有疑慮。處理後請標記。', 'The student raised a concern about this grading. Mark it once handled.', 'Học sinh có thắc mắc về kết quả chấm. Đánh dấu sau khi xử lý.')}</span>
                      <button
                        type="button"
                        className="staff-btn staff-btn--compact"
                        disabled={resolvingReviewSessionId === session.id}
                        onClick={() => void handleResolveReview(session)}
                      >
                        {resolvingReviewSessionId === session.id ? t('studentResult.resolving') : t('studentResult.resolveButton')}
                      </button>
                    </div>
                  )}

                  {showWeightedBlock && answersSorted.length > 1 && (
                    <nav className="wr-qnav" aria-label={phrase('各題分數', 'Score by question', 'Điểm từng câu')}>
                      {answersSorted.map((ans: any, idx: number) => {
                        const maxPts = Math.max(1, Number(ans.question?.maxPoints) || 100);
                        const scored = hasCompleteScores([ans]);
                        return (
                          <button key={`sum-${ans.id}`} type="button" className="wr-qnav__item" onClick={() => openAnswer(ans.id)}>
                            <span className="wr-qnav__name">{t('studentResult.questionNumber', { n: ans.question?.orderNum ?? idx + 1 })}</span>
                            <span className="wr-qnav__score">
                              {scored ? earnedPointsOnQuestion(ans.aiScore, ans.question?.maxPoints) : '—'} / {maxPts}
                            </span>
                          </button>
                        );
                      })}
                    </nav>
                  )}

                  {(session.overallFeedbackVi || session.overallFeedbackZh || session.overallFeedbackEn) && (
                    <div className="wr-overall">
                      <h3 className="wr-label">{t('studentResult.overallFeedback')}</h3>
                      {session.overallFeedbackVi && <p className="wr-feedback__text" lang="vi">{session.overallFeedbackVi}</p>}
                      {session.overallFeedbackZh && <p className="wr-feedback__text">{session.overallFeedbackZh}</p>}
                      {session.overallFeedbackEn && <p className="wr-feedback__text wr-feedback__text--muted">{session.overallFeedbackEn}</p>}
                    </div>
                  )}
                </div>

                {session.exam?.kind === 'practice' && (
                  <PracticeActivityReview sessionId={session.id} en={locale === 'en'} canReview={canRegrade}
                    chineseQuestionIds={answersSorted.filter(a => a.question?.type === 'chinese_writing').map(a => a.questionId)} />
                )}

                <div className="wr-answers">
                  {answersSorted.map((ans: any, idx: number) => {
                    const hold = holdLabel(ans.aiModel, phrase);
                    const state: { text: string; tone: Tone; title?: string } | null = hold ? { text: hold, tone: 'warn' }
                      : ans.aiModel === 'pending_review' ? { text: phrase('待覆核', 'Needs review', 'Cần duyệt'), tone: 'warn', title: t('studentResult.pendingReview') }
                        : ans.aiModel === 'ai_queued' ? { text: t('studentResult.queued'), tone: 'neutral' }
                          : ans.aiModel === 'ai_grading' ? { text: t('studentResult.grading'), tone: 'info' }
                            : !hasCompleteScores([ans]) ? { text: t('studentResult.notGraded'), tone: 'neutral' } : null;
                    return (
                      <details key={ans.id} className="wr-answer" id={'answer-' + ans.id} open={idx === 0 || ans.aiModel === 'pending_review' || Boolean(hold)}>
                        <summary>
                          <span className="wr-answer__name">{t('studentResult.questionNumber', { n: ans.question?.orderNum ?? idx + 1 })}</span>
                          <span className="wr-answer__type">{questionTypeLabel(ans.question?.type)}</span>
                          {state && <StaffBadge tone={state.tone} title={state.title}>{state.text}</StaffBadge>}
                          <span className="wr-answer__points">{t('studentResult.maxPoints', { points: Math.max(1, Number(ans.question?.maxPoints) || 100) })}</span>
                        </summary>
                        <AnswerReview
                          ans={ans}
                          isViewer={isViewer}
                          savingAnswerId={savingAnswerId}
                          phrase={phrase}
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
                          decision={canRegrade && session.exam?.kind !== 'practice' && hold ? (
                            <section className="wr-grade efl-review">
                              <h3 className="wr-label">{phrase('教師覆核', 'Teacher review', 'Giáo viên duyệt')}</h3>
                              {ans.content?.trim()
                                ? <TeacherDecision formal questionId={ans.questionId} sessionId={session.id} en={locale === 'en'} onChange={reloadStudent} />
                                : <p>{phrase('本題未作答，請另行安排補測。', 'No response. Please arrange a separate retest.', 'Chưa trả lời. Vui lòng sắp xếp thi lại.')}</p>}
                            </section>
                          ) : undefined}
                        />
                        {answersSorted.length > 1 && (
                          <a className="staff-link wr-answer__back" href={'#session-' + session.id}>{phrase('返回場次摘要', 'Back to attempt', 'Về tóm tắt lượt làm')}</a>
                        )}
                      </details>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <section className="wr-insights" aria-label={phrase('學習分析', 'Learning analysis', 'Phân tích học tập')}>
        <h2 className="staff-section-title">{phrase('學習分析', 'Learning analysis', 'Phân tích học tập')}</h2>
        <ScaffoldTrend studentId={Number(studentId)} en={locale === 'en'} />
        <PortfolioExport identifier={student.studentId} assetBase={getServerOrigin()} locale={locale} load={query => api.get<PortfolioData>(`/students/${Number(studentId)}/portfolio?${query}`).then(response => response.data)} />
      </section>
    </div>
  );
};

export default StudentResultDetail;
