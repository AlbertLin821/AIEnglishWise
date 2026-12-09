import { useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, ErrorState, Field, LoadingState, Panel } from '@speakingwise/ui';
import { api } from '../../lib/api';

interface TeacherBalance {
  id: string;
  name: string;
  email: string;
  remaining: number;
}

const creditsPath = '/account-security/credits';

export function SpeakingCredits({ userId, admin }: { userId: string; admin: boolean }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const teachersKey = ['speaking-credit-teachers', userId];
  const teachers = useQuery({
    queryKey: teachersKey,
    queryFn: () => api.get<TeacherBalance[]>(`${creditsPath}/teachers`),
    enabled: admin,
  });
  const mine = useQuery({
    queryKey: ['speaking-credits', userId],
    queryFn: () => api.get<{ remaining: number }>(`${creditsPath}/me`),
    enabled: !admin,
  });
  const [teacherId, setTeacherId] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [failed, setFailed] = useState(false);
  const [receipt, setReceipt] = useState<{ name: string; amount: number; remaining: number }>();
  const teacher = teachers.data?.find(row => row.id === teacherId);
  const query = admin ? teachers : mine;

  async function grant(event: FormEvent) {
    event.preventDefault();
    const count = Number(amount);
    if (!teacher || pending.current || !Number.isSafeInteger(count) || count < 1) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    setReceipt(undefined);
    const key = `speaking-credit-grant:${userId}:${teacher.id}:${count}`;
    try {
      const requestId = sessionStorage.getItem(key) || crypto.randomUUID();
      sessionStorage.setItem(key, requestId);
      const { remaining } = await api.post<{ remaining: number }>(
        `${creditsPath}/teachers/${teacher.id}/grants`, { requestId, amount: count },
      );
      sessionStorage.removeItem(key);
      client.setQueryData<TeacherBalance[]>(teachersKey, rows => rows?.map(row =>
        row.id === teacher.id ? { ...row, remaining } : row));
      setReceipt({ name: teacher.name, amount: count, remaining });
      setAmount('');
      void client.invalidateQueries({ queryKey: teachersKey });
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <Panel title={t('credits.title')} headerVariant="band">
    <p className="mb-4 text-sm text-ink-soft">{t('credits.rule')}</p>
    {query.isPending && <LoadingState label={t('common.loading')} />}
    {query.isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />}
    {!admin && mine.data && <p className="font-semibold">{t('credits.remaining', { count: mine.data.remaining })}</p>}
    {admin && teachers.data?.length === 0 && <EmptyState title={t('credits.noTeachers')} />}
    {admin && !!teachers.data?.length && <form aria-label={t('credits.grant')} onSubmit={grant} className="flex max-w-xl flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm font-semibold" htmlFor="speaking-credit-teacher">{t('security.teacher')}
        <select id="speaking-credit-teacher" required disabled={busy} value={teacherId} onChange={event => {
          setTeacherId(event.target.value); setAmount(''); setReceipt(undefined); setFailed(false);
        }} className="min-h-11 w-full rounded-md border border-line bg-white px-3 text-base font-normal">
          <option value="">{t('credits.choose')}</option>
          {teachers.data.map(row => <option key={row.id} value={row.id}>{row.name} ({row.email})</option>)}
        </select>
      </label>
      {teacher && <div>
        <p className="break-all text-sm text-ink-soft">{teacher.email}</p>
        <p>{t('credits.remaining', { count: teacher.remaining })}</p>
      </div>}
      <Field id="speaking-credit-amount" label={t('credits.amount')} type="number" inputMode="numeric" min={1} max={2147483647}
        step={1} required disabled={busy || !teacher} value={amount} onChange={event => {
          setAmount(event.target.value); setReceipt(undefined); setFailed(false);
        }} />
      <div><Button type="submit" disabled={busy || !teacher || !amount}>{t('credits.grant')}</Button></div>
      {failed && <p role="alert" className="text-sm text-danger">{t('credits.grantFailed')}</p>}
      {receipt && <p role="status">{t('credits.granted', receipt)}</p>}
    </form>}
  </Panel>;
}
