import '../student-pages.css';
import {useSession} from '../../lib/session';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { Button, EmptyState, ErrorState, LoadingState, PortfolioExport } from '@speakingwise/ui';
import { loadPortfolio } from '../../lib/portfolio-media';
import { HistoryList } from './HistoryList';
import { useHistory } from './history';
import { LearningInsights } from './LearningInsights';

export function ProgressPage() {
  const account = useSession(state=>state.user?.email);
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const skip = Math.max(0, Math.floor(Number(params.get('skip')) || 0));
  const setSkip = (value: number) => setParams(previous => { const next = new URLSearchParams(previous); next.set('skip', String(value)); return next; });
  const { data, isPending, isError, refetch } = useHistory(20, skip);

  return (
    <div className="student-progress flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-ink">{t('progress.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('progress.subtitle')}</p>
      </div>

      {Boolean(data?.total) && <LearningInsights />}
      {Boolean(data?.total) && <PortfolioExport identifier={account} locale={i18n.resolvedLanguage === 'vi' ? 'vi' : i18n.resolvedLanguage === 'en' ? 'en' : 'zh-TW'} load={query => loadPortfolio(`/attempts/portfolio?${query}`)} />}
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
          <div><EmptyState title={t('progress.empty')} description={t('progress.emptyBody')} /><Link className="inline-flex min-h-11 items-center text-brand underline" to="/practice">{i18n.resolvedLanguage === 'en' ? 'Start speaking practice' : i18n.resolvedLanguage === 'vi' ? 'Bắt đầu luyện nói' : '開始口說練習'}</Link></div>
        ))}
      {data && data.total > 20 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="outline"
            disabled={skip === 0}
            onClick={() => setSkip(Math.max(0, skip - 20))}
          >
            {t('progress.previous')}
          </Button>
          <p className="tabular text-sm text-ink-soft">
            {skip + 1}–{Math.min(skip + 20, data.total)} / {data.total}
          </p>
          <Button
            variant="outline"
            disabled={skip + 20 >= data.total}
            onClick={() => setSkip(skip + 20)}
          >
            {t('progress.next')}
          </Button>
        </div>
      )}
    </div>
  );
}
