import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { EmptyState, ErrorState, Panel, SkeletonPanel } from '@speakingwise/ui';
import { TASK_TYPE_LABEL, type TaskType } from '@speakingwise/shared';

import { api } from '../../lib/api';

interface ExamSummary {
  id: string;
  type: string;
  name: string;
  subtitle: string | null;
  sections: Array<{
    id: string;
    order: number;
    title: string;
    taskCount: number;
    taskTypes: TaskType[];
    tasks: Array<{ id: string; taskType: TaskType; questionNo: string | null; title: string }>;
  }>;
}

export function PracticePage() {
  const { t } = useTranslation();

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['exams'],
    queryFn: () => api.get<ExamSummary[]>('/exams'),
  });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-ink">{t('practice.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('practice.subtitle')}</p>
      </div>

      {isPending && (
        <div className="flex flex-col gap-6">
          {[0, 1, 2].map((index) => (
            <SkeletonPanel key={index} rows={index === 0 ? 5 : 3} />
          ))}
        </div>
      )}

      {isError && (
        <ErrorState
          title={t('common.error')}
          description={t('common.retry')}
          retryLabel={t('common.retry')}
          onRetry={() => void refetch()}
        />
      )}

      {data && data.length === 0 && <EmptyState title={t('common.empty')} />}

      {data?.map((exam) => (
        <Panel
          key={exam.id}
          title={exam.name}
          headerVariant="band"
        >
          <ul className="flex flex-col divide-y divide-line">
            {exam.sections.map((section) => (
              <li
                key={section.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <p className="text-base font-medium text-ink">{section.title}</p>
                <span className="text-sm text-ink-soft">
                  {t('practice.taskCount', { count: section.taskCount })}
                </span>
              </li>
            ))}
          </ul>

          <ul className="mt-4 flex flex-col gap-2 border-t border-line pt-4">
            {exam.sections
              .flatMap((section) => section.tasks)
              .map((task) => (
                <li key={task.id}>
                  <Link
                    to={`/practice/${task.id}`}
                    className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2.5 text-sm hover:border-brand hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                  >
                    <span className="min-w-0">
                      <span className="block font-medium text-ink">
                        {TASK_TYPE_LABEL[task.taskType]}
                      </span>
                      <span className="block text-ink-soft">{t(`task.${task.taskType}`)}</span>
                      <span className="block truncate text-ink-soft">{task.title}</span>
                    </span>
                    {task.questionNo && (
                      <span className="tabular shrink-0 text-ink-soft">{task.questionNo}</span>
                    )}
                  </Link>
                </li>
              ))}
          </ul>
        </Panel>
      ))}
    </div>
  );
}
