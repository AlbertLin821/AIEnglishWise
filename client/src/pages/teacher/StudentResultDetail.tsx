import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { studentsApi, scoringApi, reviewApi } from '../../api';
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

function sortSessionAnswers(answers: any[] | undefined) {
  return [...(answers || [])].sort(
    (a: any, b: any) => (a.question?.orderNum ?? 0) - (b.question?.orderNum ?? 0),
  );
}

function manualGradeControlsEnabled() {
  return false;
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

function formatDuration(seconds: unknown): string {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m} 分 ${s} 秒`;
}

function sessionResultFlagBadge(session: any): { text: string; className: string } | null {
  if (session?.resultFlag === 'absent') return { text: '缺考', className: 'badge-warning' };
  if (session?.resultFlag === 'blank') return { text: '交白卷', className: 'badge-secondary' };
  if (session?.resultFlag === 'violation') return { text: '違規', className: 'badge-danger' };
  return null;
}

const AnswerCard: React.FC<{
  ans: any;
  idx: number;
  isViewer: boolean;
  savingAnswerId: number | null;
  onSave: (answerId: number, aiScore: number, aiFeedback: string) => Promise<void>;
}> = ({ ans, idx, isViewer, savingAnswerId, onSave }) => {
  const { notify } = useToast();
  const pending = ans.aiModel === 'pending_review';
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

  const hasScore = ans.aiScore !== null && ans.aiScore !== undefined;
  const maxPts = Math.max(1, Number(ans.question?.maxPoints) || 100);
  const qn = ans.question?.orderNum ?? idx + 1;
  const qType = questionTypeLabel(ans.question?.type);
  const optionsText = formatQuestionOptions(ans.question?.options);
  const studentText = (ans.content && String(ans.content).trim()) || '（未作答）';
  const scoring = describeAnswerScoring(ans.aiModel);

  const submitManual = async () => {
    const v = parseFloat(scoreIn.replace(',', '.'));
    if (!Number.isFinite(v) || v < 0 || v > 100) {
      notify('請輸入 0 到 100 的得分率', 'error');
      return;
    }
    await onSave(ans.id, v, fbIn.trim());
  };

  return (
    <article
      className="rounded-lg overflow-hidden"
      style={{
        border: '1px solid var(--color-border)',
        borderLeft: '4px solid var(--color-primary)',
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
            第 {qn} 題
          </span>
          <span className="text-xs text-secondary">配分 {maxPts} 分</span>
        </div>
        <div className="flex flex-wrap gap-xs items-center justify-end">
          {hasScore && (
            <span className="badge badge-primary">
              {teacherManual ? '教師評分 ' : ''}
              得分 {earnedPointsOnQuestion(ans.aiScore, ans.question?.maxPoints)} / {maxPts} 分
            </span>
          )}
          {pending && <span className="badge badge-warning">待教師複閱</span>}
          {aiQueued && <span className="badge badge-secondary">排隊中</span>}
          {aiGrading && <span className="badge badge-warning">AI 批改中</span>}
          {!hasScore && !pending && !aiQueued && !aiGrading && <span className="badge badge-secondary">未評分</span>}
        </div>
      </header>

      <div className="p-md flex flex-col gap-md">
        <section>
          <h5 className="text-xs font-bold text-secondary uppercase tracking-wide mb-xs">題目敘述</h5>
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
              <h5 className="text-xs font-bold text-secondary mb-xs">選項</h5>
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
          <h5 className="text-xs font-bold text-secondary uppercase tracking-wide mb-xs">學生作答</h5>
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
            style={{ background: '#f8fafc', color: 'var(--color-text-secondary)' }}
          >
            <span>
              <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                作答時間：
              </span>
              {formatDuration(ans.timeSpentSeconds ?? ans.writingDurationSeconds)}
            </span>
          </div>
        )}

        <div
          className="text-xs flex flex-wrap gap-x-lg gap-y-xs py-sm px-md rounded-md"
          style={{ background: '#f1f5f9', color: 'var(--color-text-secondary)' }}
        >
          <span>
            <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
              評分來源：
            </span>
            {scoring.source}
          </span>
          {scoring.model && (
            <span>
              <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                模型：
              </span>
              {scoring.model}
            </span>
          )}
        </div>

        {['essay', 'general_paragraph_writing', 'paragraph_writing', 'email_writing', 'academic_discussion'].includes(String(ans.question?.type)) && (
          <div
            className="text-xs flex flex-wrap gap-x-lg gap-y-xs py-sm px-md rounded-md"
            style={{ background: '#f8fafc', color: 'var(--color-text-secondary)' }}
          >
            <span>
              <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                寫作時間：
              </span>
              {formatDuration(ans.writingDurationSeconds ?? ans.timeSpentSeconds)}
            </span>
            <span>
              <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                寫作字數：
              </span>
              {Number(ans.wordCount) || 0}
            </span>
            {['general_paragraph_writing', 'paragraph_writing', 'email_writing', 'academic_discussion'].includes(String(ans.question?.type)) && (
              <>
                <span>
                  <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                    CEFR：
                  </span>
                  {String(ans.cefrLevel || '').trim() || '—'}
                </span>
                <span>
                  <span className="font-semibold" style={{ color: 'var(--color-text)' }}>
                    寫作成績：
                  </span>
                  {ans.writingScore !== null && ans.writingScore !== undefined
                    ? `${Number(ans.writingScore)} / 5`
                    : '—'}
                </span>
              </>
            )}
          </div>
        )}

        {ans.aiFeedback && (
          <div
            className="text-sm p-md rounded-md"
            style={{
              border: '1px solid var(--color-border)',
              background: 'var(--color-bg)',
            }}
          >
            <span className="font-bold">{pending || aiQueued || aiGrading ? '系統訊息' : '評語與回饋'}</span>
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
            style={{ borderColor: '#94a3b8', background: 'var(--color-bg)' }}
          >
            <div className="flex flex-col gap-md sm:flex-row sm:flex-wrap sm:items-end">
              <div className="flex flex-col gap-xs w-full sm:w-[8rem] sm:shrink-0">
                <label htmlFor={`teacher-score-${ans.id}`} className="text-sm leading-snug">
                  得分率（0–100）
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
                  回饋
                </label>
                <input
                  id={`teacher-fb-${ans.id}`}
                  type="text"
                  className="form-input w-full"
                  value={fbIn}
                  onChange={(e) => setFbIn(e.target.value)}
                  placeholder="例如：文法尚可，字數不足"
                />
              </div>
              <div className="flex sm:shrink-0 sm:self-end">
                <button
                  type="button"
                  className="btn btn-primary w-full sm:w-auto"
                  disabled={savingAnswerId === ans.id}
                  onClick={() => void submitManual()}
                >
                  {savingAnswerId === ans.id ? '儲存中…' : '儲存教師評分'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </article>
  );
};

const StudentResultDetail: React.FC = () => {
  const { notify } = useToast();
  const confirm = useConfirm();
  const role = getTeacherRole();
  const isViewer = role !== 'admin';
  const canRegrade = role === 'admin' || role === 'teacher';
  const { studentId } = useParams<{ studentId: string }>();
  const navigate = useNavigate();
  const [student, setStudent] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [savingAnswerId, setSavingAnswerId] = useState<number | null>(null);
  const [resolvingReviewSessionId, setResolvingReviewSessionId] = useState<number | null>(null);

  useEffect(() => {
    const id = studentId ? Number(studentId) : NaN;
    if (!studentId || !Number.isFinite(id) || id <= 0) {
      notify('無效的學生編號', 'error');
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
          notify('目前登入帳號沒有此學生所屬班級的查看權限，請重新登入或確認班級管理老師設定。', 'error');
        } else if (status === 401) {
          notify('登入狀態已失效，請重新登入。', 'error');
        } else {
          notify('找不到學生資料', 'error');
        }
        navigate('/teacher/results');
      });
  }, [studentId, navigate, notify]);

  const reloadStudent = useCallback(() => {
    const id = studentId ? Number(studentId) : NaN;
    if (!Number.isFinite(id) || id <= 0) return;
    studentsApi.getById(id).then((res) => setStudent(res.data));
  }, [studentId]);

  const sortedSessions = useMemo(() => {
    if (!student?.sessions?.length) return [];
    return [...student.sessions].sort(
      (a: any, b: any) =>
        new Date(b.exam?.endTime ?? 0).getTime() - new Date(a.exam?.endTime ?? 0).getTime(),
    );
  }, [student]);

  const handleResolveReview = async (session: any) => {
    if (!canRegrade || resolvingReviewSessionId) return;
    const examId = Number(session?.exam?.id);
    const targetStudentId = Number(student?.id);
    if (!Number.isFinite(examId) || !Number.isFinite(targetStudentId)) {
      notify('缺少考卷或學生資料，無法標記處理狀態。', 'error');
      return;
    }
    if (!(await confirm('確認此學生回報的批改疑慮已處理，不需要重新批改？'))) {
      return;
    }
    setResolvingReviewSessionId(session.id);
    try {
      await reviewApi.resolveExamReview(targetStudentId, examId);
      reloadStudent();
      notify('已標記為已處理。', 'success');
    } catch {
      notify('標記失敗，請稍後再試。', 'error');
    } finally {
      setResolvingReviewSessionId(null);
    }
  };

  if (loading || !student) return <div className="spinner"></div>;

  return (
    <div className="fade-in">
      <div className="page-header mb-xl">
        <div>
          <h3 className="mb-xs">{student.name}</h3>
          <p className="text-secondary text-sm mb-0">
            學號 {student.studentId} — 考試歷程與題目成績
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => navigate(-1)}>
          返回
        </button>
      </div>

      {student.sessions.length === 0 ? (
        <div className="card text-center py-3xl text-secondary">尚無考試紀錄</div>
      ) : (
        <div className="flex flex-col gap-xl">
          {sortedSessions.map((session: any) => {
            const answersSorted = sortSessionAnswers(session.answers);
            const showWeightedBlock =
              (session.status === 'graded' || session.status === 'submitted') &&
              answersSorted.length > 0;
            const completeScores = hasCompleteScores(answersSorted);
            const resultFlagBadge = sessionResultFlagBadge(session);

            return (
              <div key={session.id} className="card">
                <div className="flex flex-col gap-md lg:flex-row lg:justify-between lg:items-start mb-lg">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-sm mb-xs">
                      <h4 className="mb-0" style={{ fontSize: 'var(--font-size-xl)' }}>
                        {session.exam?.title ?? '（已下架考卷）'}
                      </h4>
                      {session.reviewStatus === 'open' && (
                        <span className="badge badge-warning">學生回報有疑慮</span>
                      )}
                      {canRegrade && session.reviewStatus === 'open' && (
                        <button
                          type="button"
                          className="btn btn-xs btn-secondary"
                          disabled={resolvingReviewSessionId === session.id}
                          onClick={() => void handleResolveReview(session)}
                        >
                          {resolvingReviewSessionId === session.id ? '處理中…' : '標記已處理'}
                        </button>
                      )}
                    </div>
                    <p className="text-sm text-secondary mb-0">
                      提交時間：
                      {session.submittedAt
                        ? new Date(session.submittedAt).toLocaleString('zh-TW')
                        : '未提交'}
                    </p>
                  </div>
                  <div className="flex flex-col items-start lg:items-end gap-sm shrink-0">
                    <span
                      className={`badge ${session.status === 'graded' ? 'badge-success' : 'badge-warning'}`}
                    >
                      {session.status === 'graded' ? '評分完成' : '待處理'}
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
                        總分{' '}
                        {completeScores
                          ? `${formatSessionTotalScore(session.answers)} 分`
                          : '—'}
                      </div>
                    )}
                  </div>
                </div>

                {showWeightedBlock && (
                  <ResizableTableContainer className="mb-lg" storageKey="student-result-summary-v2">
                    <table className="table table--compact" style={{ fontSize: 'var(--font-size-sm)' }}>
                      <thead>
                        <tr>
                          <th>題號</th>
                          <th>題型</th>
                          <th>配分</th>
                          <th>得分</th>
                        </tr>
                      </thead>
                      <tbody>
                        {answersSorted.map((ans: any, idx: number) => {
                          const qn = ans.question?.orderNum ?? idx + 1;
                          const maxPts = Math.max(1, Number(ans.question?.maxPoints) || 100);
                          const hasScore = ans.aiScore !== null && ans.aiScore !== undefined;
                          const earned = hasScore
                            ? earnedPointsOnQuestion(ans.aiScore, ans.question?.maxPoints)
                            : null;
                          return (
                            <tr key={`sum-${ans.id}`}>
                              <td className="font-medium">第 {qn} 題</td>
                              <td className="text-secondary">{questionTypeLabel(ans.question?.type)}</td>
                              <td className="text-secondary">{maxPts} 分</td>
                              <td>
                                {hasScore && earned !== null ? `${earned} / ${maxPts} 分` : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      {completeScores ? (
                        <tfoot>
                          <tr>
                            <td colSpan={2} className="font-medium">合計</td>
                            <td className="text-secondary">{sessionMaxPoints(answersSorted)} 分</td>
                            <td className="font-medium">
                              {sessionEarnedPoints(answersSorted)} / {sessionMaxPoints(answersSorted)} 分
                            </td>
                          </tr>
                        </tfoot>
                      ) : null}
                    </table>
                  </ResizableTableContainer>
                )}

                {(session.overallFeedbackZh || session.overallFeedbackEn) && (
                  <div
                    className="p-md mb-lg rounded-md text-sm"
                    style={{ background: '#f0f9ff', border: '1px solid #bae6fd' }}
                  >
                    <div className="font-bold mb-xs">整卷總評（集體批閱）</div>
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
                    <AnswerCard
                      key={ans.id}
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
                          notify('儲存失敗，請稍後再試', 'error');
                        } finally {
                          setSavingAnswerId(null);
                        }
                      }}
                    />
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
