import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { speakingExamName } from '@speakingwise/shared';
import { Button, ErrorState, LoadingState } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';

const keys = {
  from: 'resultFrom',
  to: 'resultTo',
  examId: 'resultExam',
  userId: 'resultStudent',
  mode: 'resultMode',
  runId: 'resultRun',
  history: 'resultHistory',
} as const;
export function resultSearch(params: URLSearchParams) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(keys)) if (params.get(value)) query.set(key, params.get(value)!);
  return query.toString();
}
export function clearResultParams(params: URLSearchParams) {
  Object.values(keys).forEach((key) => params.delete(key));
  params.delete('classPage');
  params.delete('attempt');
}
const labels = {
  'zh-TW': {
    history: '場次範圍',
    current: '各學生目前場次／最近一次練習',
    title: '成績篩選',
    from: '作答開始日期',
    to: '作答結束日期',
    exam: '篩選試卷',
    student: '學生',
    mode: '作答模式',
    run: '作答場次',
    all: '全部',
    practice: '練習',
    examMode: '測驗',
    reset: '清除篩選',
    selected: '目前選擇',
    range: '台北時間',
    limit: '場次選單最多取最近 200 筆作答，請縮小日期或學生範圍查找較早場次。',
  },
  en: {
    history: 'History scope',
    current: 'Current run / latest practice per student',
    title: 'Result filters',
    from: 'Response date from',
    to: 'Response date to',
    exam: 'Filter assessment',
    student: 'Student',
    mode: 'Response mode',
    run: 'Run',
    all: 'All',
    practice: 'Practice',
    examMode: 'Assessment',
    reset: 'Clear filters',
    selected: 'Current selection',
    range: 'Taipei time',
    limit: 'Run options use the latest 200 responses. Narrow the date or student range to find earlier runs.',
  },
  vi: {
    history: 'Phạm vi lượt',
    current: 'Lượt hiện tại / luyện tập gần nhất mỗi học viên',
    title: 'Lọc kết quả',
    from: 'Ngày làm bài từ',
    to: 'Ngày làm bài đến',
    exam: 'Lọc đề thi',
    student: 'Học sinh',
    mode: 'Chế độ làm bài',
    run: 'Lượt làm bài',
    all: 'Tất cả',
    practice: 'Luyện tập',
    examMode: 'Bài thi',
    reset: 'Xóa bộ lọc',
    selected: 'Lựa chọn hiện tại',
    range: 'Giờ Đài Bắc',
    limit: 'Danh sách lượt dùng 200 câu trả lời gần nhất. Thu hẹp ngày hoặc học sinh để tìm lượt cũ hơn.',
  },
};
interface Options {
  exams: Array<{ id: string; name: string }>;
  students: Array<{ id: string; name: string; email: string }>;
  runs: Array<{ id: string; startedAt: string; assessment: string; student: string; mode: string }>;
  truncated: boolean;
}
export function ClassResultFilters({ classId }: { classId: string }) {
  const { t, i18n } = useTranslation();
  const copy = labels[i18n.resolvedLanguage as keyof typeof labels] ?? labels.en;
  const [params, setParams] = useSearchParams();
  const userId = useSession((state) => state.user?.id);
  const queryString = resultSearch(params);
  const query = useQuery({
    queryKey: ['result-options', userId, classId, queryString],
    queryFn: () => api.get<Options>(`/teaching/classes/${classId}/result-options?${queryString}`),
  });
  const [studentSearch, setStudentSearch] = useState('');
  const students = query.data?.students ?? [];
  const searchable = students.length > 0;
  const search = searchable ? studentSearch.trim().toLocaleLowerCase() : '';
  const selectedStudent = students.find((student) => student.id === params.get(keys.userId));
  const matchingStudents = students.filter((student) =>
    `${student.name} ${student.email}`.toLocaleLowerCase().includes(search),
  );
  const searchLabel =
    i18n.resolvedLanguage === 'en'
      ? 'Search students'
      : i18n.resolvedLanguage === 'vi'
        ? 'Tìm học sinh'
        : '搜尋學生';
  function change(key: keyof typeof keys, value: string) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      value ? next.set(keys[key], value) : next.delete(keys[key]);
      next.delete('classPage');
      next.delete('attempt');
      if (key !== 'runId') next.delete(keys.runId);
      return next;
    });
  }
  const selectClass = 'h-11 min-w-0 rounded-md border border-line bg-white px-3 text-ink';
  const select = (
    key: 'examId' | 'userId' | 'runId',
    label: string,
    options: Array<{ id: string; name: string }>,
  ) => (
    <label className="flex min-w-0 flex-col gap-2 text-sm">
      {label}
      <select
        aria-label={label}
        className={selectClass}
        value={params.get(keys[key]) ?? ''}
        onChange={(event) => change(key, event.target.value)}
      >
        <option value="">{copy.all}</option>
        {params.get(keys[key]) && !options.some((option) => option.id === params.get(keys[key])) && (
          <option value={params.get(keys[key])!}>
            {key === 'userId' && selectedStudent
              ? `${selectedStudent.name} · ${selectedStudent.email}`
              : copy.selected}
          </option>
        )}
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {key === 'examId' ? speakingExamName(option.name, i18n.resolvedLanguage) : option.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <fieldset className="min-w-0">
      <legend className="sr-only">{copy.title}</legend>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {select('examId', copy.exam, query.data?.exams ?? [])}
        {searchable && (
          <label className="flex min-w-0 flex-col gap-2 text-sm">
            {searchLabel}
            <input
              className={selectClass}
              type="search"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
            />
          </label>
        )}
        {select(
          'userId',
          copy.student,
          matchingStudents.map((student) => ({ id: student.id, name: `${student.name} · ${student.email}` })),
        )}
        {search && !matchingStudents.length && <p role="status">{t('common.empty')}</p>}
      </div>
      <details className="staff-fold mt-3">
        <summary>
          {i18n.resolvedLanguage === 'vi'
            ? 'Bộ lọc nâng cao'
            : i18n.resolvedLanguage === 'en'
              ? 'Advanced filters'
              : '進階篩選'}{' '}
          (
          {
            [keys.from, keys.to, keys.mode, keys.runId, keys.history].filter(
              (k) => params.get(k) && params.get(k) !== 'current',
            ).length
          }
          )
        </summary>
        <p className="mb-3 text-sm text-ink-soft">{copy.range}</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="flex min-w-0 flex-col gap-2 text-sm">
            {copy.from}
            <input
              className={selectClass}
              type="date"
              value={params.get(keys.from) ?? ''}
              max={params.get(keys.to) ?? undefined}
              onChange={(event) => change('from', event.target.value)}
            />
          </label>
          <label className="flex min-w-0 flex-col gap-2 text-sm">
            {copy.to}
            <input
              className={selectClass}
              type="date"
              value={params.get(keys.to) ?? ''}
              min={params.get(keys.from) ?? undefined}
              onChange={(event) => change('to', event.target.value)}
            />
          </label>
          <label className="flex min-w-0 flex-col gap-2 text-sm">
            {copy.mode}
            <select
              aria-label={copy.mode}
              className={selectClass}
              value={params.get(keys.mode) ?? ''}
              onChange={(event) => change('mode', event.target.value)}
            >
              <option value="">{copy.all}</option>
              <option value="EXAM">{copy.examMode}</option>
              <option value="PRACTICE">{copy.practice}</option>
            </select>
          </label>
          <label className="flex min-w-0 flex-col gap-2 text-sm">
            {copy.history}
            <select
              className={selectClass}
              value={params.get(keys.history) ?? 'current'}
              onChange={(event) => change('history', event.target.value)}
            >
              <option value="current">{copy.current}</option>
              <option value="all">{copy.all}</option>
            </select>
          </label>
          {select(
            'runId',
            copy.run,
            query.data?.runs.map((run) => ({
              id: run.id,
              name: `${new Date(run.startedAt).toLocaleString(i18n.resolvedLanguage, { timeZone: 'Asia/Taipei' })} · ${run.student} · ${speakingExamName(run.assessment, i18n.resolvedLanguage)} · ${run.mode === 'EXAM' ? copy.examMode : copy.practice}`,
            })) ?? [],
          )}
        </div>
      </details>
      {query.isPending && <LoadingState label={t('common.loading')} />}
      {query.isError && (
        <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />
      )}
      {query.data?.truncated && (
        <p role="status" className="mt-3 text-sm text-ink-soft">
          {copy.limit}
        </p>
      )}
      {(queryString || studentSearch) && (
        <div className="mt-4">
          <Button
            variant="outline"
            onClick={() => {
              setStudentSearch('');
              setParams((previous) => {
                const next = new URLSearchParams(previous);
                clearResultParams(next);
                return next;
              });
            }}
          >
            {copy.reset}
          </Button>
        </div>
      )}
    </fieldset>
  );
}
