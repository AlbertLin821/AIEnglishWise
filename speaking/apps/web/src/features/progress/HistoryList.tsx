import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { Panel } from '@speakingwise/ui';
import { scoreLabel } from '@speakingwise/shared';
import type { HistoryItem } from './history';

export function HistoryList({ items }: { items: HistoryItem[] }) {
  const { t, i18n } = useTranslation();
  const dates = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <Panel title={t('home.recentTitle')} headerVariant="band">
      <ul className="divide-y divide-line">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              to={`/progress/${item.id}`}
              className="flex min-h-20 flex-wrap items-center justify-between gap-3 py-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
            >
              <div className="min-w-0 flex-1 basis-48">
                <p className="break-words font-medium text-ink">{item.task.title}</p>
                <p className="mt-1 text-sm text-ink-soft">
                  {t(`task.${item.task.taskType}`)} · {dates.format(new Date(item.startedAt))}
                </p>
              </div>
              <div className="text-sm text-ink-soft">
                {item.score ? (
                  <>
                    <span className="tabular font-semibold text-ink">
                      {scoreLabel(item.score)}
                    </span>
                    {item.score.details?.provider === 'synthetic' && (
                      <span className="ml-2">{t('progress.sample')}</span>
                    )}
                  </>
                ) : (
                  t(item.status === 'FAILED' ? 'speak.scoringFailed' : item.recordings[0]?.status === 'TRANSCRIBED' && !item.recordings[0]?.scoreRequestedAt ? 'history.ready' : 'speak.scoring')
                )}
              </div>
              <span className="text-sm text-ink-soft">{t('progress.view')}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
