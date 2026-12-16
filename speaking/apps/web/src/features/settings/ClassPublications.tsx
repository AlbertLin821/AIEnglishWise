import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { speakingExamName } from '@speakingwise/shared';
import { Button, EmptyState, ErrorState, Field, LoadingState } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';

interface Publication {
  snapshot?: { adviceLimit?: number; publishedAt?: string; rubricVersion?: string; tasks?: unknown[] };
  id: string;
  examId: string;
  maxRuns: number;
  feedbackLocale: 'ZH_TW' | 'EN' | 'VI' | null;
  active: boolean;
  exam: { name: string };
}
export function ClassPublications({
  classId,
  className,
  initialExamId = '',
  disabled,
}: {
  classId: string;
  className?: string;
  initialExamId?: string;
  disabled: boolean;
}) {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const userId = useSession((state) => state.user?.id);
  const publications = useQuery({
    queryKey: ['class-publications', userId, classId],
    queryFn: () => api.get<Publication[]>(`/teaching/classes/${classId}/publications`),
  });
  const exams = useQuery({
    queryKey: ['exams', userId],
    queryFn: () =>
      api.get<Array<{ id: string; name: string; classId?: string | null; sections?: { taskCount: number }[] }>>(
        '/exams',
      ),
  });
  const [adviceLimit, setAdviceLimit] = useState(3);
  const [examId, setExamId] = useState('');
  const [maxRuns, setMaxRuns] = useState(1);
  const [feedbackLocale, setFeedbackLocale] = useState('');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const text = (zh: string, en: string, vi: string) =>
    i18n.language.startsWith('vi') ? vi : i18n.language.startsWith('en') ? en : zh;
  const [editing, setEditing] = useState(false);
  const initialized = useRef(false);
  const available = exams.data?.filter((e) => !e.classId || e.classId === classId);
  const selected = available?.find((e) => e.id === examId);
  const taskCount = selected?.sections?.reduce((count, s) => count + s.taskCount, 0);
  const previous = publications.data?.find((item) => item.examId === examId);
  const version = (item?: Publication) =>
    item?.snapshot?.publishedAt
      ? new Date(item.snapshot.publishedAt).toLocaleString(i18n.language, { timeZone: 'Asia/Taipei' })
      : '';
  const scope = [
    taskCount !== undefined ? text('題數', 'Questions', 'Số câu') + ' ' + taskCount : '',
    previous && version(previous)
      ? text('上次發布', 'Previously published', 'Đã công bố') + ' ' + version(previous)
      : '',
  ]
    .filter(Boolean)
    .join(' · ');
  function choose(id: string) {
    const item = publications.data?.find((p) => p.examId === id);
    setExamId(id);
    setMaxRuns(item?.maxRuns ?? 1);
    setAdviceLimit(item?.snapshot?.adviceLimit ?? 3);
    setFeedbackLocale(item?.feedbackLocale ?? '');
    setActive(item?.active ?? true);
    setMessage('');
    setEditing(true);
  }
  useEffect(() => {
    if (!initialExamId || initialized.current || !exams.isSuccess || !publications.isSuccess || disabled) return;
    initialized.current = true;
    if (available?.some((e) => e.id === initialExamId)) choose(initialExamId);
    else {
      setFailed(true);
      setMessage(
        text(
          '此班級無法使用指定考卷，請重新選擇。',
          'Assessment unavailable for this class.',
          'Lớp này không thể sử dụng bài thi đã chọn.',
        ),
      );
    }
  }, [initialExamId, exams.isSuccess, publications.isSuccess, disabled]);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (
      !selected ||
      busy ||
      !publications.isSuccess ||
      !exams.isSuccess ||
      !window.confirm(
        [
          className,
          speakingExamName(selected.name, i18n.resolvedLanguage),
          scope,
          t(active ? 'publication.active' : 'publication.closed'),
          t('publication.maxRuns') + ' ' + maxRuns,
          t('aiSettings.adviceLimit') + ' ' + adviceLimit,
          t('publication.feedbackLocale') + ' ' + (feedbackLocale || t('publication.studentPreference')),
          t('publication.help'),
        ]
          .filter(Boolean)
          .join('\n'),
      )
    )
      return;
    setBusy(true);
    setMessage('');
    setFailed(false);
    try {
      await api.post(`/teaching/classes/${classId}/publications`, {
        examId,
        maxRuns,
        adviceLimit,
        feedbackLocale: feedbackLocale || null,
        active,
      });
      setMessage(t('publication.saved'));
      setEditing(false);
      await publications.refetch();
      await client.invalidateQueries({ queryKey: ['available-assessments'] });
    } catch {
      setFailed(true);
      setMessage(t('security.failed'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="border-t border-line pt-5">
      <h3 className="text-lg font-semibold">{t('publication.title')}</h3>
      <p className="mt-2 text-sm text-ink-soft">{t('publication.help')}</p>
      {publications.isPending && <LoadingState label={t('common.loading')} />}
      {(publications.isError || exams.isError) && (
        <ErrorState
          title={t('common.error')}
          retryLabel={t('common.retry')}
          onRetry={() => {
            void publications.refetch();
            void exams.refetch();
          }}
        />
      )}
      {message && <p role={failed ? 'alert' : 'status'}>{message}</p>}
      {!editing && !disabled && (
        <Button className="mt-4" disabled={!publications.isSuccess || !exams.isSuccess} onClick={() => choose('')}>
          {text('新增發布', 'Publish assessment', 'Công bố bài thi')}
        </Button>
      )}
      {!editing && publications.data?.length === 0 && <EmptyState title={t('publication.empty')} />}
      {!editing && (
        <ul className="my-4 divide-y divide-line">
          {publications.data?.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <h3 className="text-base font-semibold text-ink">{speakingExamName(item.exam.name, i18n.resolvedLanguage)}</h3>
                {version(item) && (
                  <small>{[version(item), item.snapshot?.rubricVersion].filter(Boolean).join(' · ')}</small>
                )}
                <p className="text-sm text-ink-soft">
                  {t('publication.maxRuns')}: {item.maxRuns} ·{' '}
                  <span className={'inline-block rounded-md px-2 py-1 text-sm font-medium ' +
                      (item.active ? 'bg-brand-light text-brand' : 'bg-slate-050 text-ink-soft')}>
                      {t(item.active ? 'publication.active' : 'publication.closed')}
                    </span>
                </p>
              </div>
              {!disabled && (
                <Button variant="outline" onClick={() => choose(item.examId)}>
                  {t('manage.edit')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && !disabled && (
        <form onSubmit={save} className="flex flex-col gap-4">
          <h3 className="mt-4 font-semibold">
            {className} · {selected ? speakingExamName(selected.name, i18n.resolvedLanguage) : t('publication.choose')}
          </h3>
          {scope && <p>{scope}</p>}
          <label className="flex flex-col gap-2 text-sm">
            {t('publication.exam')}
            <select
              aria-label={t('publication.exam')}
              className="h-11 rounded-md border border-line bg-white px-3"
              required
              value={examId}
              disabled={busy}
              onChange={(event) => choose(event.target.value)}
            >
              <option value="">{t('publication.choose')}</option>
              {available?.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {speakingExamName(exam.name, i18n.resolvedLanguage)}
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-4 md:grid-cols-2">
            <Field
              label={t('aiSettings.adviceLimit')}
              type="number"
              required
              min={1}
              max={3}
              value={adviceLimit}
              disabled={busy}
              onChange={(event) => setAdviceLimit(Number(event.target.value))}
            />
            <Field
              label={t('publication.maxRuns')}
              type="number"
              required
              min={1}
              max={100}
              value={maxRuns}
              disabled={busy}
              onChange={(event) => setMaxRuns(Number(event.target.value))}
            />
            <label className="flex flex-col gap-2 text-sm">
              {t('publication.feedbackLocale')}
              <select
                aria-label={t('publication.feedbackLocale')}
                className="h-11 rounded-md border border-line bg-white px-3"
                value={feedbackLocale}
                disabled={busy}
                onChange={(event) => setFeedbackLocale(event.target.value)}
              >
                <option value="">{t('publication.studentPreference')}</option>
                <option value="ZH_TW">繁體中文</option>
                <option value="EN">English</option>
                <option value="VI">Tiếng Việt</option>
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={active}
              disabled={busy}
              onChange={(event) => setActive(event.target.checked)}
            />
            {t('publication.active')}
          </label>
          <div className="staff-actions">
            <Button type="submit" disabled={busy || !selected || !publications.isSuccess || !exams.isSuccess}>
              {t('publication.save')}
            </Button>
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => {
                setMessage('');
                setEditing(false);
              }}
            >
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
