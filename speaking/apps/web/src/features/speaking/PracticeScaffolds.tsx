import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { ScaffoldCriterion } from '@speakingwise/shared';
import { emptyScaffoldStatus } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { useLocale } from '../../lib/locale';

type ScaffoldState = {
  preTest: boolean;
  threshold: number;
  previous: { taskId: string; title: string; rows: { key: ScaffoldCriterion; score: number | null }[] } | null;
  scaffolds: { key: ScaffoldCriterion; text: string; score: number | null }[];
};

/** Practice-set support: pre-test note, or the scaffolds earned on the previous task and why. */
export function PracticeScaffolds({ taskId, refreshKey }: { taskId: string; refreshKey?: unknown }) {
  const { t } = useTranslation();
  const locale = useLocale((state) => state.locale);
  const { data, isPending, isError } = useQuery({
    queryKey: ['scaffolds', taskId, locale, refreshKey],
    queryFn: () => api.get<ScaffoldState>(`/exams/tasks/${taskId}/scaffolds?locale=${locale}`),
  });
  if (isPending) return <p role="status" className="text-sm text-ink-soft">{t('common.loading')}</p>;
  if (isError || !data) return <p role="alert" className="text-sm text-danger">{t('scaffold.error')}</p>;
  if (data.preTest) return <p className="rounded-md bg-brand-lighter px-3 py-2 text-sm text-ink">{t('scaffold.preTest')}</p>;
  if (!data.scaffolds.length) {
    const status = emptyScaffoldStatus(data.previous?.rows, data.threshold);
    return <p className="text-sm text-ink-soft">{t(`scaffold.${status}`, { threshold: data.threshold })}</p>;
  }
  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-medium">{t('scaffold.title')}</h3>
      <ul className="flex flex-col gap-2">
        {data.scaffolds.map(item => (
          <li key={item.key} className="rounded-md border-l-4 border-brand bg-brand-lighter px-3 py-2 text-sm text-ink">
            <span className="block text-ink-soft">
              {t('scaffold.reason', { criterion: t(`scaffold.${item.key}`), score: item.score ?? '-', threshold: data.threshold })}
            </span>
            <span className="whitespace-pre-line">{item.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
