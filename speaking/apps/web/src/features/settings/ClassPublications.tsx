import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, ErrorState, Field, LoadingState } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';

interface Publication { snapshot?: { adviceLimit?: number }; id: string; examId: string; maxRuns: number; feedbackLocale: 'ZH_TW' | 'EN' | 'VI' | null; active: boolean; exam: { name: string } }
export function ClassPublications({ classId, disabled }: { classId: string; disabled: boolean }) {
  const { t } = useTranslation(); const client = useQueryClient(); const userId = useSession(state => state.user?.id);
  const publications = useQuery({ queryKey: ['class-publications', userId, classId], queryFn: () => api.get<Publication[]>(`/teaching/classes/${classId}/publications`) });
  const exams = useQuery({ queryKey: ['exams', userId], queryFn: () => api.get<Array<{ id: string; name: string; classId?: string | null }>>('/exams') });
  const [adviceLimit, setAdviceLimit] = useState(3);
  const [examId, setExamId] = useState(''); const [maxRuns, setMaxRuns] = useState(1); const [feedbackLocale, setFeedbackLocale] = useState(''); const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState(''); const [failed, setFailed] = useState(false);
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setMessage(''); setFailed(false);
    try { await api.post(`/teaching/classes/${classId}/publications`, { examId, maxRuns, adviceLimit, feedbackLocale: feedbackLocale || null, active }); setMessage(t('publication.saved')); await publications.refetch(); await client.invalidateQueries({ queryKey: ['available-assessments'] }); }
    catch { setFailed(true); setMessage(t('security.failed')); }
    finally { setBusy(false); }
  }
  return <section className="border-t border-line pt-5">
    <h3 className="text-lg font-semibold">{t('publication.title')}</h3><p className="mt-2 text-sm text-ink-soft">{t('publication.help')}</p>
    {publications.isPending && <LoadingState label={t('common.loading')} />}
    {(publications.isError || exams.isError) && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => { void publications.refetch(); void exams.refetch(); }} />}
    {publications.data?.length === 0 && <EmptyState title={t('publication.empty')} />}
    <ul className="my-4 divide-y divide-line">{publications.data?.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p>{item.exam.name}</p><p className="text-sm text-ink-soft">{t('publication.maxRuns')}: {item.maxRuns} · {t(item.active ? 'publication.active' : 'publication.closed')}</p></div>{!disabled && <Button variant="outline" onClick={() => { setExamId(item.examId); setMaxRuns(item.maxRuns); setAdviceLimit(item.snapshot?.adviceLimit ?? 3); setFeedbackLocale(item.feedbackLocale ?? ''); setActive(item.active); setMessage(''); }}>{t('manage.edit')}</Button>}</li>)}</ul>
    {!disabled && <form onSubmit={save} className="flex flex-col gap-4">
      <label className="flex flex-col gap-2 text-sm">{t('publication.exam')}<select aria-label={t('publication.exam')} className="h-11 rounded-md border border-line bg-white px-3" required value={examId} disabled={busy} onChange={event => setExamId(event.target.value)}><option value="">{t('publication.choose')}</option>{exams.data?.filter(exam => !exam.classId || exam.classId === classId).map(exam => <option key={exam.id} value={exam.id}>{exam.name}</option>)}</select></label>
      <div className="grid gap-4 md:grid-cols-2"><Field label={t('aiSettings.adviceLimit')} type="number" required min={1} max={3} value={adviceLimit} disabled={busy} onChange={event => setAdviceLimit(Number(event.target.value))} />
        <Field label={t('publication.maxRuns')} type="number" required min={1} max={100} value={maxRuns} disabled={busy} onChange={event => setMaxRuns(Number(event.target.value))} />
        <label className="flex flex-col gap-2 text-sm">{t('publication.feedbackLocale')}<select aria-label={t('publication.feedbackLocale')} className="h-11 rounded-md border border-line bg-white px-3" value={feedbackLocale} disabled={busy} onChange={event => setFeedbackLocale(event.target.value)}><option value="">{t('publication.studentPreference')}</option><option value="ZH_TW">繁體中文</option><option value="EN">English</option><option value="VI">Tiếng Việt</option></select></label></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} disabled={busy} onChange={event => setActive(event.target.checked)} />{t('publication.active')}</label>
      <div><Button type="submit" disabled={busy || !examId}>{t('publication.save')}</Button></div>
      {message && <p role={failed ? 'alert' : 'status'} className="text-sm">{message}</p>}
    </form>}
  </section>;
}
