import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { EmptyState, ErrorState, Field, LoadingState, Panel } from '@speakingwise/ui';
import { TASK_TYPE_LABEL, type TaskType } from '@speakingwise/shared';
import { api } from '../../lib/api';
import { useLocale } from '../../lib/locale';

interface Material {
  id: string;
  title: string;
  taskType: TaskType;
  exam: string;
  hints: Array<{ level: number; text: string; locale: string }>;
}

export function MaterialsPage() {
  const { t } = useTranslation();
  const locale = useLocale((state) => state.locale);
  const [search, setSearch] = useState('');
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['materials', locale],
    queryFn: () => api.get<Material[]>(`/exams/materials?locale=${locale}`),
  });
  const filtered = data?.filter((item) =>
    `${item.title} ${item.exam} ${TASK_TYPE_LABEL[item.taskType]} ${item.hints.map((hint) => hint.text).join(' ')}`
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase()),
  );

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-ink">{t('materials.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('materials.subtitle')}</p>
      </div>

      <Field
        label={t('materials.search')}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        type="search"
      />
      {isPending && <LoadingState label={t('common.loading')} />}
      {isError && (
        <ErrorState
          title={t('common.error')}
          retryLabel={t('common.retry')}
          onRetry={() => void refetch()}
        />
      )}
      {filtered?.length === 0 && <EmptyState title={t('common.empty')} />}
      {filtered?.map((item) => (
        <Panel
          key={item.id}
          title={item.title}
          headerVariant="band"
          aside={<span className="text-sm text-ink-soft">{item.exam}</span>}
        >
          <p className="mb-3 text-sm font-medium text-ink">{TASK_TYPE_LABEL[item.taskType]}</p>
          <div className="flex flex-col gap-3">
            {item.hints.map((hint) => (
              <details key={hint.level} className="rounded-md border border-line px-3">
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-ink">
                  {t('task.hintLevel', { level: hint.level })}
                  {hint.locale !== locale ? ` (${hint.locale})` : ''}
                </summary>
                <p
                  className="whitespace-pre-wrap break-words pb-4 text-sm leading-relaxed text-ink-soft"
                  lang={hint.locale}
                >
                  {hint.text}
                </p>
              </details>
            ))}
          </div>
          <Link
            to={`/practice/${item.id}`}
            className="mt-3 inline-flex min-h-11 items-center text-sm text-ink underline"
          >
            {t('progress.practiceAgain')}
          </Link>
        </Panel>
      ))}
    </div>
  );
}
