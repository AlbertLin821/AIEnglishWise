import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { Button, EmptyState, ErrorState, LoadingState, Panel } from '@speakingwise/ui';

import { useSession } from '../../lib/session';
import { HistoryList } from '../progress/HistoryList';
import { useHistory } from '../progress/history';

export function HomePage() {
  const { t } = useTranslation();
  const user = useSession((state) => state.user);
  const { data, isPending, isError, refetch } = useHistory(5);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-ink">{t('home.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('home.subtitle')}</p>
      </div>

      <Panel
        headerVariant="band"
        title={t('home.pickExam')}
        aside={<span className="text-sm text-ink-soft">{user?.name}</span>}
      >
        <div className="flex flex-wrap gap-3">
          <Link to="/practice">
            <Button size="lg">{t('home.startPractice')}</Button>
          </Link>
          <Link to="/mock">
            <Button size="lg" variant="outline">
              {t('home.startMock')}
            </Button>
          </Link>
        </div>
      </Panel>

      <section>
        {isPending && <LoadingState label={t('common.loading')} />}
        {isError && (
          <ErrorState
            title={t('common.error')}
            retryLabel={t('common.retry')}
            onRetry={() => void refetch()}
          />
        )}
        {data &&
          (data.items.length ? (
            <HistoryList items={data.items} />
          ) : (
            <EmptyState title={t('home.recentEmpty')} />
          ))}
      </section>
    </div>
  );
}
