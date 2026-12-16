import { useState, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { Button, EmptyState, ErrorState, Field, LoadingState, Panel } from '@speakingwise/ui';
import { speakingExamName, type TaskType } from '@speakingwise/shared';
import { api } from '../../lib/api';
import {useSession} from '../../lib/session';
import { useLocale } from '../../lib/locale';
import { taskLabels } from '../speaking/taskLabels';

interface Material {
  id: string;
  exam?: string;
  title: string;
  taskType: TaskType;
  hints: Array<{ level: number; text: string; locale: string }>;
}

export function MaterialsPage() {
  const { t } = useTranslation();
  const actor=useSession(state=>state.user);
  const locale = useLocale((state) => state.locale);
  const [search, setSearch] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  function toggleHints(open: boolean) {
    list.current?.querySelectorAll('details').forEach((hint) => { hint.open = open; });
    setExpanded(open);
  }
  const isStaff = actor?.role === 'ADMIN' || actor?.role === 'TEACHER';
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
  const filtered = data?.map((item) => ({ ...item, ...taskLabels(item, locale) })).filter((item) =>
    `${item.searchText} ${speakingExamName(item.exam ?? '', locale)} ${item.hints.map((hint) => hint.text).join(' ')}`
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase()),
  );

  return (
    <div ref={list} className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-ink">{t('materials.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('materials.subtitle')}</p>
      </div>

      <Field
        label={t('materials.search')}
        placeholder={locale === 'zh-TW' ? '輸入題名、題型或提示關鍵字' : locale === 'vi' ? 'Tên, dạng bài hoặc từ khóa trong gợi ý' : 'Search titles, task types or hints'}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        type="search"
      />
      {(search || filtered?.some(item => item.hints.length)) && <div className="flex flex-wrap justify-end gap-2">
        {search && <Button variant="outline" onClick={() => setSearch('')}>{copy.clear}</Button>}
        {filtered?.some(item => item.hints.length) && <Button variant="outline" onClick={() => toggleHints(!expanded)}>
          {expanded ? locale === 'en' ? 'Collapse all hints' : locale === 'vi' ? 'Thu gọn mọi gợi ý' : '收合所有提示'
            : locale === 'en' ? 'Expand all hints' : locale === 'vi' ? 'Mở mọi gợi ý' : '展開所有提示'}
        </Button>}
      </div>}
      {isPending && <LoadingState label={t('common.loading')} />}
      {isError && (
        <ErrorState
          title={t('common.error')}
          retryLabel={t('common.retry')}
          onRetry={() => void refetch()}
        />
      )}
      {!isPending && !isError && data?.length === 0 && <EmptyState title={copy.empty} description={copy.description} />}
      {!isPending && !isError && data && data.length > 0 && filtered?.length === 0 && <EmptyState title={copy.noResults} />}
      <div className="aew-exams">
        {!isError && filtered?.map((item, index) => (
          <Panel
            key={item.id}
            title={isStaff ? `${index + 1}. ${item.title}` : item.title}
            headerVariant="band"
          >
            {item.typeLabel && <p className="mb-3 break-words text-sm font-medium text-ink">{item.typeLabel}</p>}
            <div className="flex flex-col gap-3">
              {item.hints.map((hint) => (
                <details key={hint.level} open={expanded} onToggle={() => {
                  if (list.current && !list.current.querySelector('details[open]')) setExpanded(false);
                }} className="rounded-md border border-line px-3">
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
              className="mt-4 inline-flex min-h-11 items-center rounded-md border border-line px-4 text-sm font-medium text-brand hover:border-brand"
            >
              {t('progress.practiceAgain')}
            </Link>:<div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-base font-semibold text-ink">{locale==='en'?'Read-only material':locale==='vi'?'Tài liệu chỉ đọc':'教材預覽（唯讀）'}</p>
              {index > 0 && <button type="button" className="min-h-11 cursor-pointer px-2 text-brand underline" onClick={() => {
                list.current?.querySelector('input')?.focus({ preventScroll: true });
                window.scrollTo({top: 0});
              }}>{locale === 'en' ? 'Back to search' : locale === 'vi' ? 'Về ô tìm kiếm' : '回到頁首搜尋'}</button>}
            </div>}
          </Panel>
        ))}
      </div>
    </div>
  );
}
