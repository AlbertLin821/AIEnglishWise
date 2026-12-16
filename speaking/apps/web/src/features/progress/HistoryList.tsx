import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { Panel } from '@speakingwise/ui';
import { scoreLabel, speakingTaskTitle } from '@speakingwise/shared';
import { useLocale } from '../../lib/locale';
import type { HistoryItem } from './history';

export function HistoryList({ items }: { items: HistoryItem[] }) {
  const { t } = useTranslation();
  const locale = useLocale((state) => state.locale);
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <Panel title={t('home.recentTitle')} headerVariant="band">
      <ul className="divide-y divide-line">
        {items.map((item) => {
          const title = speakingTaskTitle(item.task.title, locale);
          const type = t(`task.${item.task.taskType}`);
          return (
            <li key={item.id}>
              <Link
                to={`/progress/${item.id}`}
                className="flex min-h-20 flex-wrap items-center justify-between gap-3 py-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
              >
                <div className="min-w-0 flex-1 basis-48">
                  <p className="break-words font-medium text-ink">{title}</p>
                  <p className="mt-1 text-sm text-ink-soft">
                    {!title.toLocaleLowerCase().includes(type.toLocaleLowerCase()) && `${type} · `}{dates.format(new Date(item.startedAt))}
                  </p>
                </div>
                <div className={item.status === 'FAILED' ? 'rounded-md bg-danger-light px-3 py-2 text-sm text-danger' : 'rounded-md bg-brand-lighter px-3 py-2 text-sm text-brand'}>
                  {item.score ? (
                    <>
                      <span className="tabular font-semibold text-ink">
                        {scoreLabel(item.score, locale)}
                      </span>
                      {item.score.details?.provider === 'synthetic' && (
                        <span className="ml-2">{t('progress.sample')}</span>
                      )}
                    </>
                  ) : (
                    t(item.status === 'FAILED' ? 'speak.scoringFailed' : item.recordings[0]?.status === 'TRANSCRIBED' && !item.recordings[0]?.scoreRequestedAt ? 'history.ready' : 'speak.scoring')
                  )}
                </div>
                <span className="text-sm font-medium text-brand underline-offset-4">{t('progress.view')}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
