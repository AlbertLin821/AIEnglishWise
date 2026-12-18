import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { EmptyState, ErrorState, LoadingState, Panel } from '@speakingwise/ui';

import { useSession } from '../../lib/session';
import { useSpeakingReadOnly } from '../auth/readOnly';
import { HistoryList } from '../progress/HistoryList';
import { Announcements } from '../settings/StaffDirectory';
import { useHistory } from '../progress/history';

export function HomePage() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const user = useSession((state) => state.user);
  const readOnly = useSpeakingReadOnly();
  const { data, isPending, isError, refetch } = useHistory(5);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-ink">{t('home.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{language === 'en' ? 'Practise speaking and review your recordings. Transcripts and feedback depend on valid audio and the task settings.' : language === 'vi' ? 'Luyện nói và xem lại bản ghi. Bản chép lời và phản hồi phụ thuộc vào âm thanh hợp lệ và cài đặt bài tập.' : '練習口說並回顧自己的錄音。逐字稿與回饋依有效錄音及任務設定提供。'}</p>
      </div>

      <Announcements />
      <Panel
        headerVariant="band"
        title={language === 'en' ? 'Choose how to begin' : language === 'vi' ? 'Chọn cách bắt đầu' : '選擇開始方式'}
        aside={<span className="text-sm text-ink-soft">{user?.name}</span>}
      >
        <div className="flex flex-wrap gap-3">
          {readOnly ? (
            <>
              <span aria-disabled="true" className="inline-flex min-h-12 cursor-not-allowed items-center rounded-md bg-brand px-5 text-base font-medium text-white opacity-50">{t('home.startPractice')}</span>
              <span aria-disabled="true" className="inline-flex min-h-12 cursor-not-allowed items-center rounded-md border border-line px-5 text-base font-medium text-ink opacity-50">{t('home.startMock')}</span>
            </>
          ) : (
            <>
              <Link to="/practice" className="inline-flex min-h-12 items-center rounded-md bg-brand px-5 text-base font-medium text-white hover:bg-brand-hover">{t('home.startPractice')}</Link>
              <Link to="/mock" className="inline-flex min-h-12 items-center rounded-md border border-line px-5 text-base font-medium text-ink hover:border-brand">{t('home.startMock')}</Link>
            </>
          )}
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
