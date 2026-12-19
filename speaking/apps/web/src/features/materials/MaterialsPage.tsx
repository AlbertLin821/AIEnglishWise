import { useEffect, useState, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { Button, EmptyState, ErrorState, Field, LoadingState, Panel, StaffEmpty, StaffPageHeader, StaffPager, usePagination } from '@speakingwise/ui';
import { TASK_LABELS, speakingExamName, type TaskType } from '@speakingwise/shared';
import { api } from '../../lib/api';
import {useSession} from '../../lib/session';
import { useLocale } from '../../lib/locale';
import { taskLabels } from '../speaking/taskLabels';
import '../settings/staff-results.css';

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

  // Staff: one list, a row per task, filtered by search and task type.
  const [type, setType] = useState('');
  const types = [...new Set((data ?? []).map((item) => item.taskType))];
  const staffRows = isStaff ? (filtered ?? []).filter((item) => !type || item.taskType === type) : [];
  const paging = usePagination(staffRows, 25);
  useEffect(() => paging.setPage(1), [search, type]);
  const text = (zh: string, en: string, vi: string) => (locale === 'en' ? en : locale === 'vi' ? vi : zh);
  if (isStaff) {
    const clear = () => {
      setSearch('');
      setType('');
    };
    const anyHints = staffRows.some((item) => item.hints.length);
    return (
      <div ref={list} className="sr-materials">
        <StaffPageHeader
          title={t('materials.title')}
          description={text(
            '學生練習時會看到的提示，依題目列出。這一頁只供查閱，要修改請到題庫編輯題目。',
            'The hints students see while practising, listed by task. This page is for reference; edit a task in the question bank to change them.',
            'Các gợi ý học sinh thấy khi luyện tập, liệt kê theo câu hỏi. Trang này chỉ để tra cứu; hãy sửa câu hỏi trong ngân hàng câu hỏi để thay đổi.',
          )}
          locale={locale}
        />
        <div className="staff-toolbar">
          <label className="staff-toolbar__field staff-toolbar__field--search">
            {text('搜尋教材', 'Search materials', 'Tìm tài liệu')}
            <input
              type="search"
              className="staff-input"
              placeholder={text('題名、題型或提示內容', 'Title, task type or hint text', 'Tên, dạng bài hoặc nội dung gợi ý')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <label className="staff-toolbar__field">
            {text('題型', 'Task type', 'Dạng bài')}
            <select className="staff-input" value={type} onChange={(event) => setType(event.target.value)}>
              <option value="">{text('全部', 'All', 'Tất cả')}</option>
              {types.map((key) => (
                <option key={key} value={key}>{TASK_LABELS[locale][key]}</option>
              ))}
            </select>
          </label>
          {(search || type) && (
            <button type="button" className="staff-btn staff-btn--quiet" onClick={clear}>
              {text('清除篩選', 'Clear filters', 'Xóa bộ lọc')}
            </button>
          )}
          {anyHints && (
            <div className="staff-toolbar__end">
              <button type="button" className="staff-btn staff-btn--quiet" aria-pressed={expanded} onClick={() => toggleHints(!expanded)}>
                {expanded ? text('收合所有提示', 'Collapse all hints', 'Thu gọn mọi gợi ý') : text('展開所有提示', 'Expand all hints', 'Mở mọi gợi ý')}
              </button>
            </div>
          )}
        </div>
        {isPending && <LoadingState label={t('common.loading')} />}
        {isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void refetch()} />}
        {!isPending && !isError && data?.length === 0 && (
          <StaffEmpty
            title={text('還沒有教材', 'No materials yet', 'Chưa có tài liệu')}
            description={text(
              '在題庫為題目加上提示後，會列在這裡。',
              'Hints added to a task in the question bank are listed here.',
              'Gợi ý được thêm cho câu hỏi trong ngân hàng câu hỏi sẽ hiện ở đây.',
            )}
          />
        )}
        {!isPending && !isError && data && data.length > 0 && staffRows.length === 0 && (
          <StaffEmpty
            title={text('沒有符合條件的教材', 'No matching materials', 'Không có tài liệu phù hợp')}
            description={text('換個關鍵字，或清除篩選。', 'Try another keyword, or clear the filters.', 'Hãy thử từ khóa khác hoặc xóa bộ lọc.')}
            action={<button type="button" className="staff-btn" onClick={clear}>{text('清除篩選', 'Clear filters', 'Xóa bộ lọc')}</button>}
          />
        )}
        {!isError && staffRows.length > 0 && (
          <ul className="staff-list sr-materials__list">
            {paging.pageItems.map((item) => (
              <li key={item.id}>
                <details
                  className="sr-material"
                  open={expanded}
                  onToggle={() => {
                    if (list.current && !list.current.querySelector('details[open]')) setExpanded(false);
                  }}
                >
                  <summary>
                    <span className="sr-material__title">{item.title}</span>
                    <span className="sr-material__meta">
                      {[TASK_LABELS[locale][item.taskType], item.exam ? speakingExamName(item.exam, locale) : '']
                        .filter((part) => part && part !== item.title)
                        .join(' · ')}
                    </span>
                    <span className="sr-material__count">
                      {item.hints.length
                        ? text(`${item.hints.length} 則提示`, `${item.hints.length} ${item.hints.length === 1 ? 'hint' : 'hints'}`, `${item.hints.length} gợi ý`)
                        : text('沒有提示', 'No hints', 'Không có gợi ý')}
                    </span>
                  </summary>
                  <div className="sr-material__hints">
                    {item.hints.length === 0 && (
                      <p className="sr-detail__muted">{text('這個題目還沒有提示內容。', 'This task has no hints yet.', 'Câu hỏi này chưa có gợi ý.')}</p>
                    )}
                    {item.hints.map((hint) => (
                      <div key={hint.level} className="sr-material__hint">
                        <h2>
                          {t('task.hintLevel', { level: hint.level })}
                          {hint.locale !== locale ? ` (${hint.locale})` : ''}
                        </h2>
                        <p lang={hint.locale}>{hint.text}</p>
                      </div>
                    ))}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
        <StaffPager {...paging.pager} locale={locale} />
      </div>
    );
  }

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
