import { speakingCreditMessage } from '../../lib/speakingCreditError';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, ErrorState, LoadingState } from '@speakingwise/ui';
import { CAFP_DIMENSIONS, SPEAKWISE_AXES, type SpeakWiseResult, type CafpAssessment } from '@speakingwise/shared';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';
import { ScoreSummary } from './ScoreSummary';
import { RevisionText } from './RevisionText';

interface History {
  speakWise?: SpeakWiseResult | null;
  requests: Array<{ id: string; kind: string; status: string; errorCode: string | null; createdAt: string; resultJson: { assessment: Partial<CafpAssessment>; model: string; promptVersion: string } | null }>;
  reviews: Array<{ id: string; reviewer: { name: string }; overall: number; dimensions: Record<string,number>; reason: string; createdAt: string }>;
}
export function AttemptFeedback({ attemptId, teacher = false, graded = false }: { attemptId: string; teacher?: boolean; graded?: boolean }) {
  const { t, i18n } = useTranslation(), userId = useSession(state => state.user?.id);
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' });
  const query = useQuery({ queryKey: ['attempt-ai', userId, attemptId], queryFn: () => api.get<History>(`/attempt-ai/${attemptId}`) });
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [reason, setReason] = useState('');
  const [changes, setChanges] = useState<Record<string, number>>({});
  const current = query.data?.speakWise;
  const axes = current ? SPEAKWISE_AXES : CAFP_DIMENSIONS;
  const choices = current ? [0,1,2,3,4,5] : [1,1.5,2,2.5,3,3.5,4,4.5,5];
  const latestReview = query.data?.reviews.at(-1);
  const dimensions: Record<string, number> = { ...(latestReview?.dimensions ?? current?.scores), ...changes };
  async function review() {
    const body = { dimensions, reason }, key = `score-review:${attemptId}`, content = JSON.stringify(body), cached = JSON.parse(localStorage.getItem(key) ?? 'null') as { content: string; id: string } | null;
    const id = cached?.content === content ? cached.id : crypto.randomUUID(); localStorage.setItem(key, JSON.stringify({ content, id }));
    setBusy(true); setError('');
    try { await api.post(`/attempt-ai/${attemptId}/reviews`, { ...body, requestId: id }); setReason(''); localStorage.removeItem(key); await query.refetch(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : t('common.error')); }
    finally { setBusy(false); }
  }
  if (!teacher && query.data && !query.data.requests.length && !query.data.reviews.length) return null;
  return <section className="flex flex-col gap-4 border-t border-line pt-4"><h3 className="font-semibold">{t(teacher ? 'feedback.review' : 'feedback.title')}</h3>
    {query.isPending && <LoadingState label={t('common.loading')} />}{query.isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />}
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    {query.data && <>
      {query.data.requests.map(row => <article key={row.id} className="flex flex-col gap-3 border-t border-line pt-3"><h4 className="font-medium">{t(`feedback.${row.kind}`)} / {date.format(new Date(row.createdAt))}</h4>
        {row.status !== 'complete' && <p role="status">{t(speakingCreditMessage(row.errorCode) ?? (row.status === 'failed' ? 'feedback.failed' : 'feedback.pending'))}</p>}
        {row.resultJson && <>{row.kind === 'score' ? <ScoreSummary score={{ overall: (row.resultJson.assessment.overall ?? 0)*20, dimensions: {}, details: { cafp: row.resultJson.assessment } }} /> : <><p>{row.resultJson.assessment.overallEvaluation}</p>{row.resultJson.assessment.revisions?.map((revision,i) => <div key={i}><RevisionText original={revision.original} revised={revision.revised} /><p className="mt-2 text-base leading-relaxed">{revision.explanation}</p></div>)}{row.resultJson.assessment.revisionException && <p>{row.resultJson.assessment.revisionException}</p>}</>}<p className="break-words text-xs text-ink-soft">{row.resultJson.model} / {row.resultJson.promptVersion}</p></>}
      </article>)}
      {teacher && graded && current?.kind !== 1 && current?.kind !== 6 && (
        <form className="flex flex-col gap-3" onSubmit={event => { event.preventDefault(); void review(); }}>
          <p className="text-sm text-ink-soft">{t(current ? 'sw.assessor' : 'feedback.reviewNote')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {axes.map(key => <label key={key} className="flex flex-col gap-2 text-sm">
              {current ? key + ' · ' + t('sw.' + key) : t('cafp.' + key)}
              <select required className="h-11 rounded-md border border-line bg-white px-3" value={dimensions[key] ?? ''}
                onChange={event => setChanges({ ...changes, [key]: Number(event.target.value) })}>
                <option value="" disabled>{t('manage.score')}</option>
                {choices.map(value => <option key={value} value={value}>{value} / 5</option>)}
              </select>
            </label>)}
          </div>
          <label className="flex flex-col gap-2 text-sm">{t('feedback.reason')}
            <textarea required minLength={4} maxLength={4000} className="min-h-28 rounded-md border border-line bg-white p-3"
              value={reason} onChange={event => setReason(event.target.value)} />
          </label>
          <div><Button type="submit" disabled={busy || reason.trim().length < 4}>{t('feedback.saveReview')}</Button></div>
        </form>
      )}
      {query.data.reviews.map(row => {
        const revised = SPEAKWISE_AXES.every(key => Number.isFinite(row.dimensions[key]));
        const label = revised ? SPEAKWISE_AXES.reduce((sum, key) => sum + row.dimensions[key]!, 0) + ' / 20' : row.overall.toFixed(1) + ' / 5';
        return <article key={row.id} className="border-t border-line pt-3">
          <h4 className="font-semibold">{t('feedback.review')} {label}</h4>
          <p className="text-sm text-ink-soft">{row.reviewer.name} / {date.format(new Date(row.createdAt))}</p>
          <dl className="my-3 grid gap-2 sm:grid-cols-2">{(revised ? SPEAKWISE_AXES : CAFP_DIMENSIONS).map(key => <div key={key}>
            <dt>{t((revised ? 'sw.' : 'cafp.') + key)}</dt>
            <dd>{row.dimensions[key]} / 5</dd>
          </div>)}</dl>
          <p className="whitespace-pre-wrap">{row.reason}</p>
        </article>;
      })}
      {!query.data.requests.length && !query.data.reviews.length && <p className="text-sm text-ink-soft">{t('feedback.empty')}</p>}
    </>}
  </section>;
}
