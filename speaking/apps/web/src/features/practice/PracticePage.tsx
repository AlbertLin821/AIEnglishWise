import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { AdaptivePractice, Button, EmptyState, ErrorState, Field, Panel, SkeletonPanel } from '@speakingwise/ui';
import { AUTHORING_TASK_TYPES, speakingExamName, speakingTaskTitle, type TaskType } from '@speakingwise/shared';

import { api } from '../../lib/api';
import { useLocale } from '../../lib/locale';
import { taskLabels } from '../speaking/taskLabels';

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
  const { t, i18n } = useTranslation();
  const locale = useLocale((state) => state.locale);
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [examFilter, setExamFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const copy = i18n.language.startsWith('zh') ? {
    search: '搜尋題名或題型', exam: '考試', allExams: '全部考試', type: '題型', allTypes: '全部題型',
    empty: '目前沒有可練習的題目', unpublished: '老師尚未發布題目，請稍後再查看或向老師確認。',
    noResults: '沒有符合條件的題目', clear: '清除搜尋與篩選', questions: '題目', types: '題型',
  } : i18n.language.startsWith('vi') ? {
    search: 'Tìm tên bài hoặc dạng bài', exam: 'Kỳ thi', allExams: 'Tất cả kỳ thi', type: 'Dạng bài', allTypes: 'Tất cả dạng bài',
    empty: 'Chưa có bài để luyện tập', unpublished: 'Giáo viên chưa đăng bài. Hãy kiểm tra lại sau hoặc hỏi giáo viên.',
    noResults: 'Không có bài phù hợp', clear: 'Xóa tìm kiếm và bộ lọc', questions: 'Câu hỏi', types: 'Dạng bài',
  } : {
    search: 'Search question titles or task types', exam: 'Exam', allExams: 'All exams', type: 'Task type', allTypes: 'All task types',
    empty: 'No practice questions yet', unpublished: 'Your teacher has not published any questions. Check again later or ask your teacher.',
    noResults: 'No matching questions', clear: 'Clear search and filters', questions: 'Questions', types: 'Task types',
  };

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['exams'],
    queryFn: () => api.get<ExamSummary[]>('/exams'),
  });
  const query = search.trim().toLocaleLowerCase();
  const exams = data?.map((exam) => ({ ...exam, name: speakingExamName(exam.name, locale) }));
  const filtered = exams?.filter((exam) => !examFilter || exam.id === examFilter).map((exam) => ({
    ...exam,
    sections: exam.sections.map((section) => {
      const title = speakingTaskTitle(section.title, locale);
      const tasks = section.tasks
        .filter((task) => !typeFilter || task.taskType === typeFilter)
        .map((task) => ({ ...task, ...taskLabels(task, locale) }))
        .filter((task) => `${exam.name} ${title} ${task.searchText}`.toLocaleLowerCase().includes(query));
      return { ...section, title, tasks };
    }).filter((section) => section.tasks.length > 0),
  })).filter((exam) => exam.sections.length > 0);
  const hasTasks = data?.some((exam) => exam.sections.some((section) => section.tasks.length > 0));
  const clearFilters = () => {
    setSearch('');
    setExamFilter('');
    setTypeFilter('');
    searchRef.current?.focus();
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-ink">{t('practice.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('practice.subtitle')}</p>
      </div>

      <div className="grid items-end gap-4 md:grid-cols-3">
        <Field ref={searchRef} label={copy.search} placeholder={locale === 'zh-TW' ? '例如，朗讀短文' : locale === 'vi' ? 'Ví dụ, đọc thành tiếng' : 'e.g. Read aloud'} type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold text-ink-soft">
          {copy.exam}
          <select value={examFilter} onChange={(event) => setExamFilter(event.target.value)} className="h-11 w-full rounded-md border border-line bg-white px-3 text-base font-normal text-ink focus-visible:outline-2 focus-visible:outline-brand">
            <option value="">{copy.allExams}</option>
            {exams?.map((exam) => <option key={exam.id} value={exam.id}>{exam.name}</option>)}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold text-ink-soft">
          {copy.type}
          <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} className="h-11 w-full rounded-md border border-line bg-white px-3 text-base font-normal text-ink focus-visible:outline-2 focus-visible:outline-brand">
            <option value="">{copy.allTypes}</option>
            {AUTHORING_TASK_TYPES.map((type) => <option key={type} value={type}>{t(`task.${type}`)}</option>)}
          </select>
        </label>
      </div>
      {search || examFilter || typeFilter ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span role="status" className="text-sm font-medium text-ink">{copy.questions} ({filtered?.reduce((sum, exam) => sum + exam.sections.reduce((subtotal, section) => subtotal + section.tasks.length, 0), 0) ?? 0})</span>
          <Button variant="outline" onClick={clearFilters}>{copy.clear}</Button>
        </div>
      ) : null}
      <div className={search || examFilter || typeFilter ? 'order-last' : undefined}>
        <AdaptivePractice speaking locale={i18n.language} load={()=>api.get('/adaptive')} send={body=>body instanceof FormData?api.form('/adaptive',body):api.post('/adaptive',body)}/>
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

      {!isPending && !isError && data && !hasTasks && <EmptyState title={copy.empty} description={copy.unpublished} />}
      {!isPending && !isError && hasTasks && filtered?.length === 0 && <EmptyState title={copy.noResults} />}

      <div className="aew-exams">
        {!isError && filtered?.map((exam) => (
          <Panel
            key={exam.id}
            title={exam.name}
            headerVariant="band"
          >
            <div className="flex flex-col divide-y divide-line">
              {exam.sections.map((section) => (
                <details open
                  key={section.id}
                  data-single={section.tasks.length === 1 ? 'true' : undefined}
                  className="aew-section py-3"
                >
                  <summary className="min-h-11 cursor-pointer break-words py-2 text-base font-medium text-ink focus-visible:outline-2 focus-visible:outline-brand">
                    {section.title}
                    <span className="mt-1 block text-sm font-normal text-ink-soft">{copy.questions}: {section.tasks.length} · {copy.types}: {new Set(section.tasks.map((task) => task.taskType)).size}</span>
                  </summary>
                  <ul className="mt-2 flex flex-col divide-y divide-line">
                    {section.tasks.map((task) => (
                  <li key={task.id}>
                    <Link
                      to={`/practice/${task.id}`}
                      className="flex min-h-11 items-center justify-between gap-3 px-3 py-3 text-sm hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                    >
                      <span className="min-w-0">
                        <span className="block break-words font-medium text-ink">
                          {task.title}
                        </span>
                        {task.typeLabel && !task.title.toLowerCase().includes(task.typeLabel.toLowerCase()) && <span className="block break-words text-ink-soft">{task.typeLabel}</span>}
                      </span>
                      {task.questionNo && (
                        <span className="tabular shrink-0 text-ink-soft">{t('task.questionNo')} {task.questionNo}</span>
                      )}
                    </Link>
                  </li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
