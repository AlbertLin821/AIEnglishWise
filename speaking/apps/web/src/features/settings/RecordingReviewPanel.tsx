import { useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, ErrorState, Field, LoadingState, Panel } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';

interface Review {
  id: string;
  createdAt: string;
  student: { name: string; email: string };
  events: Array<{ kind: string; at: string; evidence?: string }>;
}
export function RecordingReviewPanel() {
  const { t, i18n } = useTranslation();
  const user = useSession((state) => state.user);
  const query = useQuery({
    queryKey: ['recording-reviews', user?.id, user?.role],
    queryFn: () => api.get<Review[]>('/recording-runs/review'),
  });
  const [reason, setReason] = useState<Record<string, string>>({});
  const [params, setParams] = useSearchParams();
  const selected = params.get('case');
  function choose(id?: string) {
    const next = new URLSearchParams(params);
    if (id) next.set('case', id);
    else next.delete('case');
    setParams(next);
  }
  useEffect(() => {
    if (selected && query.isSuccess) document.getElementById('case-' + selected)?.focus();
  }, [selected, query.isSuccess]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function resolve(id: string, refund: boolean) {
    const row = query.data?.find((r) => r.id === id);
    if (
      !row ||
      busy ||
      !window.confirm(
        [
          row.student.name,
          row.student.email,
          reason[id],
          t(refund ? 'recording.refund' : 'recording.noRefund'),
        ].join('\n'),
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/recording-runs/${id}/review`, { refund, reason: reason[id] });
      await query.refetch();
      choose();
    } catch {
      setError(t('common.error'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title={t('recording.review')} headerVariant="band">
      <div className="review-refresh">
        <Button variant="outline" disabled={busy || query.isFetching} onClick={() => void query.refetch()}>
          {t('security.refresh')}
        </Button>
      </div>
      {query.isPending && <LoadingState label={t('common.loading')} />}
      {query.isError && (
        <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />
      )}
      {query.data?.length === 0 && <EmptyState title={t('common.empty')} description={i18n.language === 'vi'
        ? 'Bản ghi bị gián đoạn sẽ xuất hiện ở đây khi cần giáo viên xem xét.'
        : i18n.language === 'en' ? 'Interrupted recordings appear here when they require a teacher’s review.'
        : '錄音中斷且需要老師判定時，這裡會列出待審查的作答。'} />}
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
      {selected && query.data && !query.data.some((r) => r.id === selected) && (
        <p role="status">
          {t('common.empty')}{' '}
          <Button variant="outline" onClick={() => choose()}>
            {t('common.cancel')}
          </Button>
        </p>
      )}
      <ul className="divide-y divide-line">
        {query.data?.map((row) => (
          <li key={row.id} className="flex flex-col gap-3 py-4">
            <button
              disabled={busy}
              id={'case-' + row.id}
              className="min-h-11 break-words text-left font-semibold text-brand underline"
              aria-expanded={row.id === selected}
              onClick={() => choose(row.id === selected ? undefined : row.id)}
            >
              {row.student.name} · {row.student.email}
            </button>
            <p className="text-sm text-ink-soft">
              {new Date(row.createdAt).toLocaleString()} · {t('recording.review')}
            </p>
            {selected === row.id && (
              <>
                {row.events.map((e, i) => (
                  <p className="break-words" key={i}>
                    {new Date(e.at).toLocaleString()} · {e.kind} {e.evidence}
                  </p>
                ))}
                <Field
                  id={`review-${row.id}`}
                  label={t('recording.reviewReason')}
                  value={reason[row.id] ?? ''}
                  maxLength={500}
                  onChange={(event) => setReason((current) => ({ ...current, [row.id]: event.target.value }))}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={busy || (reason[row.id]?.trim().length ?? 0) < 4}
                    onClick={() => void resolve(row.id, true)}
                  >
                    {t('recording.refund')}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy || (reason[row.id]?.trim().length ?? 0) < 4}
                    onClick={() => void resolve(row.id, false)}
                  >
                    {t('recording.noRefund')}
                  </Button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
