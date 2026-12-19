import { useId, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { speakingExamName } from '@speakingwise/shared';
import { ErrorState } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';
import { staffDateTime } from './resultsKit';
import './staff-results.css';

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
    from: '作答日期起',
    to: '作答日期迄',
    exam: '考卷',
    student: '學生',
    mode: '作答模式',
    run: '作答場次',
    all: '全部',
    practice: '練習',
    examMode: '測驗',
    reset: '清除篩選',
    selected: '目前選擇',
    range: '日期以台北時間計算。',
    more: '更多篩選',
    searchHint: '姓名',
    noStudent: '沒有符合的學生，換個關鍵字試試。',
    limit: '場次選單最多取最近 200 筆作答，請縮小日期或學生範圍查找較早場次。',
  },
  en: {
    history: 'History scope',
    current: 'Current run / latest practice per student',
    title: 'Result filters',
    from: 'Response date from',
    to: 'Response date to',
    exam: 'Assessment',
    student: 'Student',
    mode: 'Response mode',
    run: 'Run',
    all: 'All',
    practice: 'Practice',
    examMode: 'Assessment',
    reset: 'Clear filters',
    selected: 'Current selection',
    range: 'Dates use Taipei time.',
    more: 'More filters',
    searchHint: 'Name',
    noStudent: 'No matching student. Try another keyword.',
    limit: 'Run options use the latest 200 responses. Narrow the date or student range to find earlier runs.',
  },
  vi: {
    history: 'Phạm vi lượt',
    current: 'Lượt hiện tại / luyện tập gần nhất mỗi học viên',
    title: 'Lọc kết quả',
    from: 'Ngày làm bài từ',
    to: 'Ngày làm bài đến',
    exam: 'Đề thi',
    student: 'Học sinh',
    mode: 'Chế độ làm bài',
    run: 'Lượt làm bài',
    all: 'Tất cả',
    practice: 'Luyện tập',
    examMode: 'Bài thi',
    reset: 'Xóa bộ lọc',
    selected: 'Lựa chọn hiện tại',
    range: 'Ngày tính theo giờ Đài Bắc.',
    more: 'Bộ lọc khác',
    searchHint: 'Họ tên',
    noStudent: 'Không có học sinh phù hợp. Hãy thử từ khóa khác.',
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
  const language = i18n.resolvedLanguage;
  const advancedCount = [keys.from, keys.to, keys.mode, keys.runId, keys.history].filter(
    (k) => params.get(k) && params.get(k) !== 'current',
  ).length;
  // The extra filters open by themselves when one of them is in use, so nothing set stays hidden.
  const [more, setMore] = useState(advancedCount > 0);
  const moreId = useId();
  const select = (
    key: 'examId' | 'userId' | 'runId',
    label: string,
    options: Array<{ id: string; name: string }>,
    wide = false,
  ) => (
    <label className={'staff-toolbar__field' + (wide ? ' sr-filters__wide' : '')}>
      {label}
      <select
        aria-label={label}
        className="staff-input"
        value={params.get(keys[key]) ?? ''}
        onChange={(event) => change(key, event.target.value)}
      >
        <option value="">{copy.all}</option>
        {params.get(keys[key]) && !options.some((option) => option.id === params.get(keys[key])) && (
          <option value={params.get(keys[key])!}>
            {key === 'userId' && selectedStudent ? selectedStudent.name : copy.selected}
          </option>
        )}
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {key === 'examId' ? speakingExamName(option.name, language) : option.name}
          </option>
        ))}
      </select>
    </label>
  );
  // Two students can share a name; only then is the account shown, to tell them apart.
  const repeated = new Set(
    students.map((student) => student.name).filter((name, index, all) => all.indexOf(name) !== index),
  );
  const studentName = (student: Options['students'][number]) =>
    repeated.has(student.name) ? `${student.name} (${student.email.split('@')[0]})` : student.name;
  return (
    <fieldset className="sr-filters">
      <legend className="staff-sr">{copy.title}</legend>
      <div className="staff-toolbar">
        {searchable && (
          <label className="staff-toolbar__field staff-toolbar__field--search">
            {searchLabel}
            <input
              className="staff-input"
              type="search"
              placeholder={copy.searchHint}
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
            />
          </label>
        )}
        {select(
          'userId',
          copy.student,
          matchingStudents.map((student) => ({ id: student.id, name: studentName(student) })),
        )}
        {select('examId', copy.exam, query.data?.exams ?? [])}
        <button
          type="button"
          className="staff-btn staff-btn--quiet"
          aria-expanded={more}
          aria-controls={moreId}
          onClick={() => setMore(!more)}
        >
          {copy.more}
          {advancedCount > 0 && <span className="sr-filters__count">{advancedCount}</span>}
        </button>
        {(queryString || studentSearch) && (
          <button
            type="button"
            className="staff-btn staff-btn--quiet"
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
          </button>
        )}
        {query.isPending && (
          <div className="staff-toolbar__end staff-loading" role="status">
            <span className="staff-spinner" />
            {t('common.loading')}
          </div>
        )}
      </div>
      {search && !matchingStudents.length && (
        <p role="status" className="sr-filters__note">{copy.noStudent}</p>
      )}
      <div className="staff-toolbar sr-filters__more" id={moreId} hidden={!more}>
        <label className="staff-toolbar__field">
          {copy.from}
          <input
            className="staff-input"
            type="date"
            value={params.get(keys.from) ?? ''}
            max={params.get(keys.to) ?? undefined}
            onChange={(event) => change('from', event.target.value)}
          />
        </label>
        <label className="staff-toolbar__field">
          {copy.to}
          <input
            className="staff-input"
            type="date"
            value={params.get(keys.to) ?? ''}
            min={params.get(keys.from) ?? undefined}
            onChange={(event) => change('to', event.target.value)}
          />
        </label>
        <label className="staff-toolbar__field">
          {copy.mode}
          <select
            aria-label={copy.mode}
            className="staff-input"
            value={params.get(keys.mode) ?? ''}
            onChange={(event) => change('mode', event.target.value)}
          >
            <option value="">{copy.all}</option>
            <option value="EXAM">{copy.examMode}</option>
            <option value="PRACTICE">{copy.practice}</option>
          </select>
        </label>
        <label className="staff-toolbar__field sr-filters__wide">
          {copy.history}
          <select
            className="staff-input"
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
            name: `${staffDateTime(run.startedAt)} · ${run.student} · ${speakingExamName(run.assessment, language)} · ${run.mode === 'EXAM' ? copy.examMode : copy.practice}`,
          })) ?? [],
          true,
        )}
        <p className="sr-filters__note sr-filters__note--row">{copy.range}</p>
      </div>
      {query.isError && (
        <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />
      )}
      {query.data?.truncated && (
        <p role="status" className="sr-filters__note">
          {copy.limit}
        </p>
      )}
    </fieldset>
  );
}
