import { useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useLocale } from '../../lib/locale';
import { StaffGrant, EmptyState, ErrorState, LoadingState, Panel } from '@speakingwise/ui';
import { api } from '../../lib/api';

interface TeacherBalance {
  id: string;
  name: string;
  email: string;
  remaining: number;
}

const creditsPath = '/account-security/credits';

export function SpeakingCredits({
  userId,
  admin,
  onBusy,
  target = '',
}: {
  userId: string;
  admin: boolean;
  onBusy?: (busy: boolean) => void;
  target?: string;
}) {
  const { t } = useTranslation();
  const locale = useLocale((s) => s.locale);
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
  const [teacherId, setTeacherId] = useState(target);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [failed, setFailed] = useState(false);
  const [receipt, setReceipt] = useState<{ name: string; amount: number; remaining: number }>();
  const teacher = teachers.data?.find((row) => row.id === teacherId);
  const query = admin ? teachers : mine;

  async function grant(event: FormEvent) {
    event.preventDefault();
    const count = Number(amount);
    if (!teacher || pending.current || !Number.isSafeInteger(count) || count < 1) return;
    if (
      !window.confirm(
        [
          'Speaking',
          teacher.name,
          teacher.email,
          teacher.remaining + ' + ' + count + ' → ' + (teacher.remaining + count) + ' credits',
          'NT$' + count * 15,
        ].join('\n'),
      )
    )
      return;
    pending.current = true;
    setBusy(true);
    onBusy?.(true);
    setFailed(false);
    setReceipt(undefined);
    const key = `speaking-credit-grant:${userId}:${teacher.id}:${count}`;
    try {
      const requestId = sessionStorage.getItem(key) || crypto.randomUUID();
      sessionStorage.setItem(key, requestId);
      const { remaining } = await api.post<{ remaining: number }>(
        `${creditsPath}/teachers/${teacher.id}/grants`,
        {
          requestId,
          amount: count,
        },
      );
      sessionStorage.removeItem(key);
      client.setQueryData<TeacherBalance[]>(teachersKey, (rows) =>
        rows?.map((row) => (row.id === teacher.id ? { ...row, remaining } : row)),
      );
      setReceipt({ name: teacher.name, amount: count, remaining });
      setAmount('');
      void client.invalidateQueries({ queryKey: teachersKey });
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setBusy(false);
      onBusy?.(false);
    }
  }

  if (query.isPending) return <LoadingState label={t('common.loading')} />;
  if (query.isError)
    return (
      <ErrorState
        title={t('common.error')}
        retryLabel={t('common.retry')}
        onRetry={() => void query.refetch()}
      />
    );
  if (!admin)
    return (
      <Panel title={t('credits.title')} headerVariant="band">
        <p className="mb-4 text-sm text-ink-soft">{t('credits.rule')}</p>
        {mine.data && (
          <p className="font-semibold">{t('credits.remaining', { count: mine.data.remaining })}</p>
        )}
      </Panel>
    );
  if (!teachers.data?.length) return <EmptyState title={t('credits.noTeachers')} />;
  return (
    <>
      <StaffGrant
        locale={locale}
        price={15}
        busy={busy}
        rows={teachers.data}
        id={teacherId}
        amount={amount}
        submit={grant}
        select={(id) => {
          setTeacherId(id);
          setAmount('');
          setReceipt(undefined);
          setFailed(false);
        }}
        change={(value) => {
          setAmount(value);
          setReceipt(undefined);
          setFailed(false);
        }}
      />
      {failed && <p role="alert">{t('credits.grantFailed')}</p>}
      {receipt && <p role="status">{t('credits.granted', receipt)}</p>}
    </>
  );
}
