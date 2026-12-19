import { RecordingTiming } from '../speaking/RecordingTiming';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { speakingTaskTitle, speakWiseFromDetails } from '@speakingwise/shared';
import { Button, ErrorState, LoadingState, StaffBadge } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';
import { ScoreSummary } from '../progress/ScoreSummary';
import { AttemptFeedback } from '../progress/AttemptFeedback';
import { DiscussionHistory } from '../progress/DiscussionHistory';
import { answerState, type ClassRun } from './ClassResultRow';
import { resultSearch } from './ClassResultFilters';
import { pick, staffDateTime } from './resultsKit';
import './staff-results.css';

interface Detail {
  id: string; startedAt: string; status: string; questionIndex: number; promptSnapshot: string | null;
  user: { name: string; email: string; deletedAt: string | null }; task: { title: string; prompt: string };
  recordings: Array<{ id: string; durationMs: number; status: string; error: string | null; transcript: { text: string; provider: string } | null }>;
  score: { overall: number | null; dimensions: Record<string, number>; details: unknown; model: string; promptVersion: string; feedback: Array<{ id: string; title: string; body: string }> } | null;
}

const STATUS: Record<string, [string, string, string]> = {
  IN_PROGRESS: ['作答中', 'In progress', 'Đang làm bài'],
  SUBMITTED: ['待評分', 'Awaiting score', 'Chờ chấm'],
  SCORING: ['評分中', 'Scoring', 'Đang chấm'],
  SCORED: ['已評分', 'Scored', 'Đã chấm'],
  FAILED: ['評分未完成', 'Scoring incomplete', 'Chưa chấm xong'],
};

/**
 * The stored prompt of an answer is the task text, a marker line and the text of the one question
 * that was answered. Staff read the question once, without the marker.
 */
function promptParts(text: string): { task: string; question: string } {
  const [task = '', ...rest] = text.split(/\r?\n\s*Current question:\s*\r?\n/);
  const question = rest.join('\n').trim();
  const lead = task.trim();
  if (!question) return { task: lead, question: '' };
  if (question.includes(lead)) return { task: question, question: '' };
  return { task: lead, question };
}

function ClassAudio({ path, transcript }: { path: string; transcript?: string }) {
  const { t } = useTranslation(); const [url, setUrl] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(false);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  async function load() { setBusy(true); setError(false); try { setUrl(URL.createObjectURL(await api.blob(path))); } catch { setError(true); } finally { setBusy(false); } }
  return <div className="sr-audio">{url ? <RecordingTiming key={url} source={url} transcript={transcript} /> : <div><Button variant="outline" disabled={busy} onClick={() => void load()}>{t('speak.playback')}</Button></div>}{error && <p role="alert" className="sr-audio__error">{t('progress.audioError')} <Button variant="outline" size="sm" disabled={busy} onClick={() => void load()}>{t('common.retry')}</Button></p>}</div>;
}

export function ClassAttemptDetail({ classId, attemptId, onClose }: { classId: string; attemptId: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage;
  const text = (zh: string, en: string, vi: string) => pick(locale, zh, en, vi);
  const user = useSession(state => state.user);
  const heading = useRef<HTMLHeadingElement>(null);
  const [params, setParams] = useSearchParams();
  const query = useQuery({ queryKey: ['class-attempt', user?.id, classId, attemptId], queryFn: () => api.get<Detail>(`/teaching/classes/${classId}/attempts/${attemptId}`) });
  useEffect(() => { heading.current?.focus(); }, [attemptId, query.data]);

  // Previous and next follow the list this answer was opened from: the same class, page and filters.
  // The key and the request are those of the list, so the two share one cached answer.
  const page = Math.min(100000, Math.max(0, Math.floor(Number(params.get('classPage')) || 0)));
  const filters = resultSearch(params);
  const list = useQuery({
    queryKey: ['class-results', user?.id, user?.role, classId, page, filters, 'runs'],
    queryFn: () => api.get<{ items: ClassRun[]; total: number }>(`/teaching/classes/${classId}/results?page=${page}&view=runs&${filters}`),
  });
  const order = (list.data?.items ?? []).flatMap(run => run.questions.filter(question => !question.skipped).map(question => question.id));
  const position = order.indexOf(attemptId);
  const go = (id: string | undefined) => {
    if (!id) return;
    setParams(previous => {
      const next = new URLSearchParams(previous);
      next.set('attempt', id);
      return next;
    });
  };

  const data = query.data;
  const statusText = (status: string) => {
    const row = STATUS[status];
    return row ? text(...row) : text('狀態待確認', 'Status unavailable', 'Chưa rõ trạng thái');
  };
  const state = data ? answerState(data, locale, statusText, t('assessment.skipped')) : null;
  const prompt = data ? promptParts(data.promptSnapshot ?? data.task.prompt) : null;
  const legacyFeedback = data?.score && !speakWiseFromDetails(data.score.details) && !data.score.promptVersion.startsWith('speaking-cafp-')
    ? data.score.feedback : [];

  return <section className="sr-detail">
    <div className="sr-detail__bar">
      <button type="button" className="staff-btn staff-btn--quiet sr-detail__back" onClick={onClose}>
        <span aria-hidden="true">‹</span> {text('返回成績列表', 'Back to results', 'Về danh sách kết quả')}
      </button>
      {position >= 0 && order.length > 1 && (
        <div className="sr-detail__step" role="group" aria-label={text('切換作答', 'Move between answers', 'Chuyển câu trả lời')}>
          <span className="sr-detail__count">{position + 1} / {order.length}</span>
          <button type="button" className="staff-btn staff-btn--compact" disabled={position === 0} onClick={() => go(order[position - 1])}>
            {text('上一筆', 'Previous', 'Trước')}
          </button>
          <button type="button" className="staff-btn staff-btn--compact" disabled={position === order.length - 1} onClick={() => go(order[position + 1])}>
            {text('下一筆', 'Next', 'Sau')}
          </button>
        </div>
      )}
    </div>
    {query.isPending && <LoadingState label={t('common.loading')} />}
    {query.isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />}
    {data && state && prompt && <>
      <header className="sr-detail__head">
        <h2 ref={heading} tabIndex={-1} className="sr-detail__title">{data.user.name} · {speakingTaskTitle(data.task.title, locale)}</h2>
        <p className="sr-detail__meta">
          <StaffBadge tone={state.tone}>{state.text}</StaffBadge>
          {state.score && <span className="sr-detail__score">{state.score}</span>}
          <span>{text(`第 ${data.questionIndex + 1} 題`, `Question ${data.questionIndex + 1}`, `Câu ${data.questionIndex + 1}`)}</span>
          <span>{text('開始', 'Started', 'Bắt đầu')} <time dateTime={data.startedAt}>{staffDateTime(data.startedAt)}</time></span>
          {data.user.deletedAt && <span>{t('security.deleted')}</span>}
        </p>
      </header>
      <div className="sr-detail__grid">
        <div className="sr-detail__answer">
          <section className="staff-panel">
            <h3 className="staff-panel__title">{text('題目', 'Question', 'Câu hỏi')}</h3>
            <p className="sr-detail__prompt" lang="en">{prompt.task}</p>
            {prompt.question && <>
              <h4 className="sr-detail__label">{text('本題', 'This question', 'Câu này')}</h4>
              <p className="sr-detail__prompt" lang="en">{prompt.question}</p>
            </>}
          </section>
          {data.recordings.length === 0 && (
            <section className="staff-panel">
              <h3 className="staff-panel__title">{text('錄音', 'Recording', 'Bản ghi')}</h3>
              <p className="sr-detail__muted">{text('這次作答沒有錄音。', 'This answer has no recording.', 'Câu trả lời này không có bản ghi.')}</p>
            </section>
          )}
          {data.recordings.map((recording, index) => <section key={recording.id} className="staff-panel">
            <div className="staff-panel__header">
              <h3 className="staff-panel__title">
                {text('錄音', 'Recording', 'Bản ghi')}{data.recordings.length > 1 ? ` ${index + 1}` : ''}
              </h3>
              <span className="sr-detail__duration">{text(`${(recording.durationMs / 1000).toFixed(1)} 秒`, `${(recording.durationMs / 1000).toFixed(1)} s`, `${(recording.durationMs / 1000).toFixed(1)} giây`)}</span>
            </div>
            <ClassAudio transcript={recording.transcript?.text} path={`/teaching/classes/${classId}/attempts/${attemptId}/recordings/${recording.id}/audio`} />
            <h4 className="sr-detail__label">{text('逐字稿', 'Transcript', 'Bản chép lời')}</h4>
            {recording.transcript?.text
              ? <p className="sr-detail__transcript" lang="en">{recording.transcript.text.trim()}</p>
              : <p className="sr-detail__muted">{text('這段錄音還沒有逐字稿。', 'This recording has no transcript yet.', 'Bản ghi này chưa có bản chép lời.')}</p>}
            {['BLANK', 'TOO_SHORT', 'NO_VALID_ANSWER'].includes(recording.error ?? '') && <p className="sr-detail__muted">{t('cafp.invalid')}</p>}
          </section>)}
          <section className="staff-panel sr-detail__discussion">
            <DiscussionHistory attemptId={attemptId} />
          </section>
        </div>
        <div className="sr-detail__review">
          <section className="staff-panel sr-detail__scores">
            <h3 className="staff-panel__title">{text('AI 評分', 'AI score', 'Điểm AI')}</h3>
            {data.score ? <>
              <ScoreSummary teacher score={data.score} />
              {legacyFeedback.map(row => <div key={row.id} className="sr-detail__feedback"><h4 className="sr-detail__label">{row.title}</h4><p className="sr-detail__prompt">{row.body}</p></div>)}
              <details className="staff-collapse sr-detail__tech">
                <summary>{text('技術資訊', 'Technical details', 'Thông tin kỹ thuật')}</summary>
                <div className="staff-collapse__body">
                  <dl className="staff-facts">
                    <div><dt>{text('評分模型', 'Scoring model', 'Mô hình chấm')}</dt><dd>{data.score.model}</dd></div>
                    <div><dt>{text('評分版本', 'Scoring version', 'Phiên bản chấm')}</dt><dd>{data.score.promptVersion}</dd></div>
                  </dl>
                </div>
              </details>
            </> : <p className="sr-detail__muted">{data.status === 'FAILED'
              ? text('評分沒有完成。請先聽錄音，再決定是否請學生重新作答。', 'Scoring did not finish. Listen to the recording, then decide whether the student should answer again.', 'Chưa chấm xong. Hãy nghe bản ghi rồi quyết định có cần học sinh trả lời lại không.')
              : text('這次作答還沒有評分結果。', 'This answer has not been scored yet.', 'Câu trả lời này chưa có kết quả chấm.')}</p>}
          </section>
          <section className="staff-panel sr-detail__teacher">
            <AttemptFeedback key={attemptId} attemptId={attemptId} teacher graded={Boolean(data.score)} />
          </section>
        </div>
      </div>
    </>}
  </section>;
}
