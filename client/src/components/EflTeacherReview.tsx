import { useState, type FormEvent } from 'react';
import { writingApi } from '../api';
import { axes, axisName, type EflRecord, type Scores } from '../utils/efl';
import { EflScores } from './EflPracticePanel';
import { staffDateTime } from '../pages/teacher/resultsFormat';
import type { ActivityItem, ActivityState } from './PracticeScaffoldPanel';

const statusText = {
  new: ['尚未開始', 'Not started'],
  ready: ['已提供提示', 'Hint given'],
  review: ['等待覆核', 'Needs review'],
  retest: ['請學生重答', 'Retry requested'],
  independent: ['自主完成', 'Independent'],
  completed: ['已完成', 'Complete'],
};

function Round({ entry, en }: { entry: EflRecord; en: boolean }) {
  const { evidence, focus, student, answer, reason, scores, status, source } = entry;
  const origin = source === 'teacher' ? (en ? 'Teacher' : '教師')
    : source === 'baseline' ? (en ? 'Pre-test planning' : '前測規劃') : 'AI';
  return <article>
    <p className="efl-caption">
      <time dateTime={entry.createdAt}>{staffDateTime(entry.createdAt)}</time>
      {' · '}{origin}{status && ' · ' + statusText[status][en ? 1 : 0]}
    </p>
    {answer && <blockquote lang="en">{answer}</blockquote>}
    {reason && <p>{reason}</p>}
    {scores && <EflScores scores={scores} en={en} />}
    {Boolean(entry.primary?.length) && <p>{en ? 'First priority' : '優先練習'} · {entry.primary?.map(axis => axisName(axis, en)).join(en ? ', ' : '、')}</p>}
    {Boolean(entry.secondary?.length) && <p>{en ? 'Second priority' : '次要練習'} · {entry.secondary?.map(axis => axisName(axis, en)).join(en ? ', ' : '、')}</p>}
    {evidence && axes.map(axis => {
      const row = evidence[axis];
      return row && <p key={axis}>
        <strong>{axisName(axis, en)}</strong> <q lang="en">{row.quote}</q> {row.why_zh}
      </p>;
    })}
    {student && <>
      <p><strong>{focus && axisName(focus, en)} · L{entry.level}</strong> {student.quote && <q lang="en">{student.quote}</q>}</p>
      <p lang="zh-Hant">{student.hint_zh}</p>
      <p lang="en">{student.hint_en} {student.cue_en}</p>
    </>}
    {entry.after_retry && <p>
      <strong>{en ? 'Self-check after revising' : '修改後自評'}</strong>{' '}
      <span lang="zh-Hant">{entry.after_retry.check_zh}</span>{' '}
      <span lang="en">{entry.after_retry.check_en}</span>
    </p>}
  </article>;
}

type Props = {
  sessionId: number;
  en: boolean;
  onChange: (data: ActivityState) => void;
};

export function TeacherDecision({ questionId, sessionId, en, onChange, formal }: Props & { questionId: number; formal?: boolean }) {
  const [approve, setApprove] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const reason = String(form.get('reason') ?? '').trim();
    if (!reason) {
      setError(en ? 'Enter a review note.' : '請填寫覆核說明。');
      return;
    }
    const scores = approve ? Object.fromEntries(axes.map(key => [key, Number(form.get(key))])) as Scores : undefined;
    setBusy(true);
    setError('');
    try {
      const response = await writingApi.reviewActivity(sessionId, questionId, { scores, reason });
      onChange(response.data);
    } catch {
      setError(en ? 'Review not saved. Reload to check the latest status.' : '未能儲存覆核結果，請重新載入確認最新狀態。');
    } finally { setBusy(false); }
  }

  return <form onSubmit={submit}>
    {formal ? <p>{en ? 'Confirm the four scores if this response has enough evidence. Otherwise arrange a separate retest.' : '若原稿足以評量，可核定四項分數。若仍缺乏證據，請另行安排補測。'}</p> : <label>{en ? 'Review decision' : '覆核決定'}
      <select className="form-input" value={approve ? 'complete' : 'retry'} disabled={busy}
        onChange={e => setApprove(e.target.value === 'complete')}>
        <option value="complete">{en ? 'Confirm scores and complete task' : '核定分數，完成本題'}</option>
        <option value="retry">{en ? 'Return to student for a new response' : '退回重答'}</option>
      </select>
    </label>}
    {approve && <fieldset disabled={busy}>
      <legend className="efl-caption">{en ? 'Confirm all four scores (0 to 5)' : '四項分數各 0 至 5 分'}</legend>
      {axes.map(key => <label key={key}>{axisName(key, en)}
        <select className="form-input" name={key} required defaultValue="">
          <option value="" disabled>{en ? 'Select score' : '請選分數'}</option>
          {[0, 1, 2, 3, 4, 5].map(n => <option value={n} key={n}>{n}</option>)}
        </select>
      </label>)}
    </fieldset>}
    <label className="mt-md">{en ? 'Reason or revision guidance' : '覆核說明或重答方向'}
      <textarea name="reason" className="form-input" rows={2} required maxLength={1500} disabled={busy} />
    </label>
    {error && <p className="text-danger" role="alert">{error}</p>}
    <button type="submit" className="btn btn-primary" disabled={busy}>
      {busy ? (en ? 'Saving…' : '儲存中…') : approve ? (en ? 'Confirm scores' : '確認核定分數') : (en ? 'Request another response' : '確認退回重答')}
    </button>
  </form>;
}

export default function EflTeacherReview({ review, canReview, ...props }: Props & { review: ActivityState; canReview: boolean }) {
  const { en } = props;
  const [saved, setSaved] = useState('');
  const title = (item: ActivityItem, index: number) => (en ? 'Question ' : '第 ') + (index + 1) + (en ? '' : ' 題') + (item.preTest ? (en ? ' · Pre-test' : ' · 前測') : '');
  return <section className="efl-review">
    <h4>{en ? 'Adaptive writing history' : '寫作適性練習歷程'}</h4>
    <p className="efl-caption">
      {en ? 'Hint language level' : '提示英文難度'} {review.levelBand ?? 'A2'}
      {en ? ' · Each round is separate from the final grade.' : ' · 逐輪分數與整卷成績分開保存。'}
    </p>
    {review.baseline && <>
      <strong>{en ? 'Writing baseline' : '原始寫作前測'}</strong>
      <EflScores scores={review.baseline} en={en} />
    </>}
    {saved && <p role="status">{saved}</p>}
    {!review.items.some(row => row.efl) && <p>{en ? 'No English writing tasks.' : '本卷沒有英文寫作題。'}</p>}
    {review.items.map((item, index) => item.efl && (
      <details key={item.questionId} open={item.status === 'review' || undefined}>
        <summary>{title(item, index)} · {statusText[item.status ?? 'new'][en ? 1 : 0]}</summary>
        {item.history?.length
          ? item.history.map((entry, i) => <Round key={i} en={en} entry={entry} />)
          : <p>{en ? 'No drafts submitted yet.' : '尚無送出的稿件。'}</p>}
        {canReview && item.status === 'review' && <TeacherDecision {...props} questionId={item.questionId}
          onChange={data => {
            props.onChange(data);
            setSaved(title(item, index) + (en ? ' · Review saved.' : ' · 覆核結果已儲存。'));
          }} />}
      </details>
    ))}
  </section>;
}
