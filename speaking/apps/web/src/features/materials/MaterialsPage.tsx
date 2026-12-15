import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { Button, EmptyState, ErrorState, Field, LoadingState, Panel } from '@speakingwise/ui';
import { TASK_TYPE_LABEL, type TaskType } from '@speakingwise/shared';
import { api } from '../../lib/api';
import {useSession} from '../../lib/session';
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
  const actor=useSession(state=>state.user);
  const locale = useLocale((state) => state.locale);
  const [search, setSearch] = useState('');
  const copy = locale === 'zh-TW' ? {
    empty: '目前沒有教材', description: '老師尚未發布教材，請稍後再查看或向老師確認。',
    noResults: '沒有符合搜尋的教材', clear: '清除搜尋',
  } : locale === 'vi' ? {
    empty: 'Chưa có tài liệu', description: 'Giáo viên chưa đăng tài liệu. Hãy kiểm tra lại sau hoặc hỏi giáo viên.',
    noResults: 'Không có tài liệu phù hợp', clear: 'Xóa tìm kiếm',
  } : {
    empty: 'No materials yet', description: 'Your teacher has not published any materials. Check again later or ask your teacher.',
    noResults: 'No matching materials', clear: 'Clear search',
  };
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['materials', locale, actor?.role,actor?.id],
    queryFn: () => api.get<Material[]>(`/exams/materials?locale=${locale}`),
  });
  const filtered = data?.filter((item) =>
    `${item.title} ${item.exam} ${TASK_TYPE_LABEL[item.taskType]} ${['zh-TW', 'en', 'vi'].map((lng) => t(`task.${item.taskType}`, { lng })).join(' ')} ${item.hints.map((hint) => hint.text).join(' ')}`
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
      {search && <Button variant="outline" onClick={() => setSearch('')}>{copy.clear}</Button>}
      {isPending && <LoadingState label={t('common.loading')} />}
      {isError && (
        <ErrorState
          title={t('common.error')}
          retryLabel={t('common.retry')}
          onRetry={() => void refetch()}
        />
      )}
      {!isPending && !isError && data?.length === 0 && <EmptyState title={copy.empty} description={copy.description} />}
      {!isPending && !isError && data && data.length > 0 && filtered?.length === 0 && <EmptyState title={copy.noResults} action={<Button variant="outline" onClick={() => setSearch('')}>{copy.clear}</Button>} />}
      {!isError && filtered?.map((item) => (
        <Panel
          key={item.id}
          title={item.title}
          headerVariant="band"
          aside={<span className="text-sm text-ink-soft">{item.exam}</span>}
        >
          <p className="mb-3 break-words text-sm font-medium text-ink">{t(`task.${item.taskType}`)}{t(`task.${item.taskType}`) !== TASK_TYPE_LABEL[item.taskType] ? ` (${TASK_TYPE_LABEL[item.taskType]})` : ''}</p>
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
          {actor?.role==='STUDENT'?<Link
            to={`/practice/${item.id}`}
            className="mt-3 inline-flex min-h-11 items-center text-sm text-ink underline"
          >
            {t('progress.practiceAgain')}
          </Link>:<p className="mt-3 text-sm text-ink-soft">{locale==='en'?'Read-only material':locale==='vi'?'Tài liệu chỉ đọc':'教材預覽（唯讀）'}</p>}
        </Panel>
      ))}
    </div>
  );
}
