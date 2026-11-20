import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, ErrorState, Field, LoadingState, Panel } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';

interface Review { id: string; createdAt: string; student: { name: string; email: string }; events: Array<{ kind: string; at: string; evidence?: string }> }
export function RecordingReviewPanel() {
  const { t } = useTranslation();
  const user = useSession(state => state.user);
  const query = useQuery({ queryKey: ['recording-reviews', user?.id, user?.role], queryFn: () => api.get<Review[]>('/recording-runs/review') });
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function resolve(id: string, refund: boolean) {
    setBusy(true); setError('');
    try { await api.post(`/recording-runs/${id}/review`, { refund, reason: reason[id] }); await query.refetch(); }
    catch { setError(t('common.error')); }
    finally { setBusy(false); }
  }
  return <Panel title={t('recording.review')} headerVariant="band">
    <Button variant="outline" disabled={busy || query.isFetching} onClick={() => void query.refetch()}>{t('security.refresh')}</Button>
    {query.isPending && <LoadingState label={t('common.loading')} />}
    {query.isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />}
    {query.data?.length === 0 && <EmptyState title={t('common.empty')} />}
    {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
    <ul className="divide-y divide-line">{query.data?.map(row => <li key={row.id} className="flex flex-col gap-3 py-4">
      <p className="break-words font-medium text-ink">{row.student.name} · {row.student.email}</p>
      <p className="text-sm text-ink-soft">{new Date(row.createdAt).toLocaleString()} · {row.events.at(-1)?.evidence ?? row.events.at(-1)?.kind}</p>
      <Field id={`review-${row.id}`} label={t('recording.reviewReason')} value={reason[row.id] ?? ''} maxLength={500} onChange={event => setReason(current => ({ ...current, [row.id]: event.target.value }))} />
      <div className="flex flex-wrap gap-2"><Button disabled={busy || (reason[row.id]?.trim().length ?? 0) < 4} onClick={() => void resolve(row.id, true)}>{t('recording.refund')}</Button><Button variant="outline" disabled={busy || (reason[row.id]?.trim().length ?? 0) < 4} onClick={() => void resolve(row.id, false)}>{t('recording.noRefund')}</Button></div>
    </li>)}</ul>
  </Panel>;
}
