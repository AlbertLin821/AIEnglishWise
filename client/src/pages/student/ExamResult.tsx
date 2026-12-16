import { selectedChoiceText } from '../../utils/choiceQuestion';
import { isEflGrade, eflHold, readEflScores } from '../../utils/efl';
import { EflScores } from '../../components/EflPracticePanel';
import { hasAnswerContent } from '../../utils/examTypeInstructions';
import React from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle } from 'lucide-react';
import Layout from '../../components/Layout';
import { getServerOrigin, reviewApi, studentsApi } from '../../api';
import { useStudentLocale } from '../../i18n/StudentLocaleContext';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import {
  earnedPointsOnQuestion,
  formatSessionTotalScore,
  hasCompleteScores,
} from '../../utils/sessionScore';
import QuestionRichContent from '../../components/QuestionRichContent';
import AiFeedbackDisplay from '../../components/AiFeedbackDisplay';
import QuestionLearningMaterial from '../../components/QuestionLearningMaterial';
import { parseStructuredWritingFeedback } from '../../utils/parseStructuredWritingFeedback';

type AnswerRow = {
  id: number;
  content?: string | null;
  aiScore?: number | null;
  aiFeedback?: string | null;
  aiModel?: string | null;
  rubricSubscores?: unknown;
  writingScore?: number | null;
  cefrLevel?: string | null;
  question?: {
    id: number;
    orderNum: number;
    type: string;
    content?: string | null;
    contentHtml?: string | null;
    imageUrl?: string | null;
    imageAlt?: string | null;
    options?: unknown;
    maxPoints?: number | null;
  } | null;
};

function resolveCefrLevel(answer: AnswerRow): string | null {
  const direct = String(answer.cefrLevel ?? '').trim();
  if (direct) return direct;
  const parsed = parseStructuredWritingFeedback(answer.aiFeedback);
  const fromFeedback = String(parsed?.cefrLevel ?? '').trim();
  return fromFeedback || null;
}

function resolveWritingScore(answer: AnswerRow): number | null {
  if (answer.writingScore !== null && answer.writingScore !== undefined) {
    const n = Number(answer.writingScore);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

type StudentExamResultPayload = {
  runs?: Array<{ id: number; attemptNo: number; status: string; startedAt: string | null }>;
  exam: {
    id: number;
    kind?: string;
    title: string;
    questionCount: number;
    timeLimit: number;
  };
  session: null | {
    id: number;
    status: string;
    submittedAt?: string | null;
    submissionReason?: string | null;
    reviewRequestedAt?: string | null;
    reviewResolvedAt?: string | null;
    reviewStatus?: string | null;
    overallFeedbackVi?: string | null;
    overallFeedbackEn?: string | null;
    overallFeedbackZh?: string | null;
    hasAiQueued: boolean;
    hasAiGrading: boolean;
    hasPendingReview: boolean;
    queueState: {
      state: 'queued' | 'grading' | 'idle';
      position: number | null;
      total: number;
      estimatedWaitSeconds: number | null;
    };
    answers: AnswerRow[];
  };
};

function statusLabel(session: NonNullable<StudentExamResultPayload['session']>, t: (key: string, vars?: Record<string, string | number>) => string) {
  if (session.hasPendingReview) return t('result.statusPendingReview');
  if (session.hasAiGrading || session.queueState.state === 'grading') return t('result.statusGrading');
  if (session.hasAiQueued || session.queueState.state === 'queued' || session.status === 'submitted') return t('result.statusQueued');
  return t('result.statusDone');
}

const ExamResult: React.FC = () => {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedSessionId = searchParams.get('sessionId');
  const { t, locale } = useStudentLocale();
  const { notify } = useToast();
  const confirm = useConfirm();
  const [result, setResult] = React.useState<StudentExamResultPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [reviewSubmitting, setReviewSubmitting] = React.useState(false);

  const studentData = localStorage.getItem('student');
  const student = React.useMemo(() => {
    try { return studentData ? JSON.parse(studentData) : null; }
    catch { return null; }
  }, [studentData]);

  const fetchResult = React.useCallback(async () => {
    if (!student?.id || !examId) return;
    try {
      const response = await studentsApi.getExamResult(student.id, Number(examId), requestedSessionId ? Number(requestedSessionId) : undefined);
      if (!response.data) {
        setError(t('result.error'));
        return;
      }
      setResult(response.data);
      setError('');
    } catch {
      setError(t('result.error'));
    } finally {
      setLoading(false);
    }
  }, [examId, student?.id, t, requestedSessionId]);

  React.useEffect(() => {
    if (!student) {
      navigate('/student/login');
      return;
    }
    if (!examId) {
      navigate('/student/exams');
      return;
    }
    void fetchResult();
  }, [student, examId, navigate, fetchResult]);

  React.useEffect(() => {
    if (!result?.session || result.session.hasPendingReview || result.session.answers.some(a => eflHold(a.aiModel, false))) return;
    const shouldPoll =
      result.session.status === 'submitted' ||
      result.session.hasAiQueued ||
      result.session.hasAiGrading;
    if (!shouldPoll) return;

    const timer = window.setInterval(() => {
      void fetchResult();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [result, fetchResult]);

  const sortedAnswers = React.useMemo(
    () =>
      [...(result?.session?.answers || [])].sort(
        (a, b) => (a.question?.orderNum ?? 0) - (b.question?.orderNum ?? 0),
      ),
    [result?.session?.answers],
  );

  if (loading) {
    return (
      <Layout>
        <h1>{locale === 'en' ? 'Assessment result' : '作答結果'}</h1>
        <div className="flex justify-center items-center" style={{ minHeight: '300px' }}>
          <div className="spinner" />
          <span className="text-secondary text-sm ml-sm">{t('result.loading')}</span>
        </div>
      </Layout>
    );
  }

  if (error || !result?.exam || !result.session) {
    return (
      <Layout>
        <h1>{locale === 'en' ? 'Assessment result' : '作答結果'}</h1>
        <div className="card text-center py-3xl">
          <p className="text-danger" role="alert">{error || t('result.error')}</p>
          <p className="text-secondary text-sm">{locale === 'en' ? 'Reload this page, or go back to the list and open the result again.' : '請重新整理本頁，或回到列表再開啟一次結果。'}</p>
          <div className="card-actions justify-center">
            <Link to="/student/exams" className="btn btn-primary">{t('result.backList')}</Link>
          </div>
        </div>
      </Layout>
    );
  }

  const session = result.session;
  const eflPending = sortedAnswers.find(answer => eflHold(answer.aiModel, false));
  const showQueueBlock = !eflPending && !session.hasPendingReview && (
    session.status === 'submitted' ||
    session.hasAiQueued ||
    session.hasAiGrading);
  const isFullyGraded = session.status === 'graded' && !eflPending && !session.hasPendingReview && !session.hasAiQueued && !session.hasAiGrading;
  const scoreAnswers = sortedAnswers.map((answer) => ({
    aiScore: answer.aiScore,
    aiModel: answer.aiModel,
    question: answer.question ? { maxPoints: answer.question.maxPoints } : undefined,
  }));
  const totalScoreLabel = formatSessionTotalScore(scoreAnswers);
  const estimatedMinutes =
    session.queueState.estimatedWaitSeconds && session.queueState.estimatedWaitSeconds > 0
      ? Math.max(1, Math.ceil(session.queueState.estimatedWaitSeconds / 60))
      : null;
  const handleReviewRequest = async () => {
    if (!student?.id || !examId || reviewSubmitting || session.reviewStatus === 'open') return;
    if (!(await confirm({
      title: locale === 'en' ? 'Contact your teacher' : '向老師反映',
      message: locale === 'en' ? 'Your assigned teacher will receive a review request linked to this exam, your answer and grading feedback. Send this request?' : '將通知這份考卷的授權老師，並附上你的作答場次、答案與批改結果，請老師複閱。確定送出嗎？',
      confirmLabel: locale === 'en' ? 'Send request' : '確認送出',
      cancelLabel: locale === 'en' ? 'Cancel' : '取消',
      focusCancel: true,
    }))) return;
    setReviewSubmitting(true);
    try {
      await reviewApi.requestExamReview(student.id, Number(examId), session.id);
      await fetchResult();
      notify(t('result.reviewRequested'), 'success');
    } catch {
      notify(t('result.reviewFailed'), 'error');
    } finally {
      setReviewSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="flex flex-col gap-lg">
        <div className="card">
          <div className="flex items-center gap-md mb-md">
            <CheckCircle size={32} className="text-success" aria-hidden="true" />
            <h1 className="mb-0">{result.exam.kind === 'practice' ? (locale === 'en' ? 'Practice submitted' : '練習已送出') : t('result.title')}</h1>
          </div>
          {session.submissionReason && <p role="status" className="text-secondary mt-sm">{session.submissionReason === 'timeout' ? (locale === 'en' ? 'Time is up. Your answers were submitted automatically.' : '時間到，已自動繳交。') : (locale === 'en' ? 'You submitted your answers manually.' : '你已手動繳交。')}</p>}
          {eflPending ? <p role="status" className="text-secondary mt-sm">
            {locale === 'en' ? 'Some responses need a retest or teacher review. Check the notes below and contact your teacher.' : '部分作答需要補測或複核，請查看下方各題說明，再與老師確認。'}
          </p> : session.hasPendingReview && <p role="status" className="text-secondary mt-sm">{locale === 'en' ? 'AI grading could not be completed. Your teacher will review your answer.' : 'AI 暫時無法批改，已交由老師複閱。'}</p>}
          {result.runs && result.runs.length > 1 && <div className="form-group"><label className="form-label" htmlFor="result-run">{locale === 'en' ? 'Session' : '作答場次'}</label><select id="result-run" className="form-input" value={session.id} onChange={event => setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('sessionId', event.target.value); return next; })}>{result.runs.map(run => <option key={run.id} value={run.id}>{locale === 'en' ? 'Session' : '第'} {run.attemptNo}{locale === 'en' ? '' : ' 次'} · {run.startedAt ? new Date(run.startedAt).toLocaleString() : ''}</option>)}</select></div>}

          <div className="flex flex-col gap-sm text-sm mb-lg">
            <div><span className="font-bold">{t('result.examTitle')}：</span>{result.exam.title}</div>
            <div>
              <span className="font-bold">{t('result.submittedAt')}：</span>
              {result.session.submittedAt
                ? new Date(result.session.submittedAt).toLocaleString(locale === 'en' ? 'en-US' : 'zh-TW')
                : '—'}
            </div>
            {!showQueueBlock && !session.hasPendingReview && !eflPending && <div><span className="font-bold">{t('result.currentStatus')}：</span>{statusLabel(result.session, t)}</div>}
          </div>

          {showQueueBlock ? (
            <div role="status" className="content-section mb-lg" style={{ background: 'var(--color-bg-alt)' }}>
              <h2 className="text-lg mb-sm">{statusLabel(session, t)}</h2>
              {session.queueState.position && session.queueState.total ? (
                <p className="text-lg font-bold mb-xs">
                  {t('result.queueRank', {
                    n: session.queueState.position,
                    m: session.queueState.total,
                  })}
                </p>
              ) : null}
              {estimatedMinutes ? (
                <p className="text-secondary text-sm mt-sm mb-0">
                  {t('result.queueEstimate', { minutes: estimatedMinutes })}
                </p>
              ) : null}
              <p className="text-secondary text-sm mt-sm mb-0">{t('result.waitingHint')}</p>
            </div>
          ) : null}

          {isFullyGraded && (
            <div className="flex items-center gap-md flex-wrap mb-md">
              <span className="font-bold">{t('result.scoreLabel')}</span>
              <span className="text-2xl font-bold text-primary">{totalScoreLabel} {t('result.pointsUnit')}</span>
            </div>
          )}

          {(session.overallFeedbackVi || session.overallFeedbackZh || session.overallFeedbackEn) && (
            <div className="content-section mb-lg exam-result-overall">
              <AiFeedbackDisplay
                title={t('result.overallFeedback')}
                locale={locale}
                feedback={{ 'zh-TW': session.overallFeedbackZh, en: session.overallFeedbackEn, vi: session.overallFeedbackVi }}
              />
            </div>
          )}

          <div className="flex flex-col gap-md exam-result-questions">
            {sortedAnswers.map((answer, index) => {
              const maxPoints = Math.max(1, Number(answer.question?.maxPoints) || 100);
              const hold = eflHold(answer.aiModel, locale === 'en');
              const efl = isEflGrade(answer.aiModel);
              const subscores = efl && !hold && readEflScores(answer.rubricSubscores);
              const hasScore = hasCompleteScores([answer]);
              const earned = hasScore ? earnedPointsOnQuestion(answer.aiScore, answer.question?.maxPoints) : null;
              const isWritingType = ['general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion', 'chinese_writing'].includes(
                String(answer.question?.type),
              );
              const writingScoreValue = resolveWritingScore(answer);
              const cefrLevelValue = resolveCefrLevel(answer);
              // Only call it pending while grading is actually running; a graded answer without
              // written feedback must not read as "still grading" next to its final score.
              const gradingInProgress = !hasScore && !isFullyGraded && !hold;
              const feedbackPending = !answer.aiFeedback?.trim() && gradingInProgress;
              const content = hasAnswerContent(answer.content) ? answer.content?.trim() ?? '' : '';
              const choice = answer.question?.type === 'multiple_choice' || answer.question?.type === 'multiple_selection';
              const answerText = (choice ? selectedChoiceText(content, answer.question?.options) : content) || t('result.noAnswer');
              const imageUrl = answer.question?.imageUrl;
              const writingScoreLabel =
                writingScoreValue !== null
                  ? `${writingScoreValue} / 5`
                  : feedbackPending
                    ? t('result.scorePending')
                    : t('result.scoreUnavailable');
              const cefrLabel =
                cefrLevelValue ||
                (feedbackPending ? t('result.scorePending') : t('result.scoreUnavailable'));

              return (
                <article key={answer.id} className="content-section exam-result-question">
                  <header className="exam-result-question__header">
                    <div className="exam-result-question__title-wrap">
                      <h4 className="mb-0">
                        {t('result.question', { n: answer.question?.orderNum ?? index + 1 })}
                      </h4>
                    </div>
                    <div className="exam-result-question__score">
                      <div className="exam-result-score-pill">
                        {hasScore && earned !== null ? `${earned} / ${maxPoints}` : hold || statusLabel(session, t)}
                      </div>
                    </div>
                  </header>

                  <section className="exam-result-block">
                    <h5 className="exam-result-block__label">{t('exam.questionSection')}</h5>
                    <QuestionRichContent
                      content={answer.question?.content}
                      contentHtml={answer.question?.contentHtml}
                      className="text-secondary text-sm question-rich-content"
                    />
                    {imageUrl && <figure className="exam-question-image">
                      <img src={/^https?:\/\//i.test(imageUrl) ? imageUrl : getServerOrigin() + imageUrl}
                        alt={answer.question?.imageAlt || t('exam.questionImageAlt')} />
                      {answer.question?.imageAlt && <figcaption>{answer.question.imageAlt}</figcaption>}
                    </figure>}
                  </section>

                  <section className="exam-result-block">
                    <h5 className="exam-result-block__label">{t('result.yourAnswer')}</h5>
                    <div className={`exam-result-answer${content ? '' : ' exam-result-answer--empty'}`}>{answerText}</div>
                  </section>

                  {subscores && <EflScores scores={subscores} en={locale === 'en'} />}
                  {!efl && content && isWritingType && (cefrLevelValue || writingScoreValue !== null || feedbackPending) ? (
                    <div className="exam-result-metrics" aria-label={t('result.answerFeedback')}>
                      {answer.question?.type !== 'chinese_writing' && <div className="exam-result-metric">
                        <span className="exam-result-metric__label">{t('result.cefrLevel')}</span>
                        <span className="exam-result-metric__value">{cefrLabel}</span>
                      </div>}
                      <div className="exam-result-metric">
                        <span className="exam-result-metric__label">{t('result.toeflScore')}</span>
                        <span className="exam-result-metric__value">{writingScoreLabel}</span>
                      </div>
                    </div>
                  ) : null}

                  {(content || hold) && <section className="exam-result-feedback">
                    <AiFeedbackDisplay
                      title={t('result.answerFeedback')}
                      answer={content}
                      feedback={answer.aiFeedback}
                      locale={locale}
                      pending={feedbackPending}
                      pendingLabel={gradingInProgress ? t('result.pendingFeedback') : t('result.noFeedback')}
                    />
                  </section>}
                  {content && answer.question && <QuestionLearningMaterial questionId={answer.question.id} sessionId={session.id} locale={locale} />}
                </article>
              );
            })}
          </div>

          <div className="card-actions justify-center mt-xl">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={reviewSubmitting || session.reviewStatus === 'open'}
              onClick={handleReviewRequest}
            >
              <AlertCircle size={16} />
              {session.reviewStatus === 'open' ? (locale === 'en' ? 'Sent to teacher' : '已送出') : (locale === 'en' ? 'Contact teacher' : '向老師反映')}
            </button>
            <Link to="/student/exams" className="btn btn-primary">{t('result.backList')}</Link>
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default ExamResult;
