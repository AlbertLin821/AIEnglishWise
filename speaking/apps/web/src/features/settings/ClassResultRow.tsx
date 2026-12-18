import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { scoreLabel, speakingExamName, speakingTaskTitle, type Locale } from '@speakingwise/shared';
import { ResultActions } from '@speakingwise/ui';

interface ResponseResult {
  id: string;
  questionIndex: number;
  task: { title: string };
  startedAt: string | null;
  status: string;
  skipped: boolean;
  score: { overall: number | null; details?: unknown } | null;
}

export interface ClassRun {
  id: string;
  mode: 'EXAM' | 'PRACTICE';
  assessment: string;
  startedAt: string;
  submittedAt: string | null;
  user: { name: string; email: string; deletedAt: string | null };
  average: number | null;
  scale: 5 | 20 | 100 | null;
  scoredCount: number;
  questionCount: number;
  questions: ResponseResult[];
}

const labels = {
  'zh-TW': {
    actions: '更多操作',
    detail: '查看細節',
    view: '查看考卷',
    hide: '收合考卷',
    practice: '練習',
    graded: '已評',
    average: '已評題目平均',
    mixed: '評分量尺不同',
    pending: '尚無分數',
    submitted: '交卷',
    started: '開始',
  },
  en: {
    actions: 'More actions',
    detail: 'View details',
    view: 'View assessment',
    hide: 'Collapse assessment',
    practice: 'Practice',
    graded: 'Scored',
    average: 'Average of scored answers',
    mixed: 'Different scoring scales',
    pending: 'No scores yet',
    submitted: 'Submitted',
    started: 'Started',
  },
  vi: {
    actions: 'Thao tác khác',
    detail: 'Xem chi tiết',
    view: 'Xem bài thi',
    hide: 'Thu gọn bài thi',
    practice: 'Luyện tập',
    graded: 'Đã chấm',
    average: 'Điểm trung bình các câu đã chấm',
    mixed: 'Khác thang điểm',
    pending: 'Chưa có điểm',
    submitted: 'Đã nộp',
    started: 'Bắt đầu',
  },
};

export function ClassResultRow({
  run,
  locale,
  attemptId,
  onView,
  statusText,
}: {
  run: ClassRun;
  locale: Locale;
  attemptId: string | null;
  onView: (id: string) => void;
  statusText: (status: string) => string;
}) {
  const { t } = useTranslation();
  const copy = labels[locale];
  const [open, setOpen] = useState(() =>
    run.questions.some((question) => question.id === attemptId),
  );
  const practice = run.mode === 'PRACTICE' ? run.questions[0] : null;
  const scoring = run.questions.some(
    (question) => !question.skipped && !question.score && ['SUBMITTED', 'SCORING'].includes(question.status),
  );
  const skipped = run.questions.filter((question) => question.skipped).length;
  const time = run.submittedAt ?? run.startedAt;
  const average =
    run.average !== null && run.scale !== null
      ? `${run.average.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 2 })} / ${run.scale}`
      : run.scoredCount
        ? copy.mixed
        : copy.pending;
  const scoringLabel = (
    <span className="inline-block rounded-md bg-brand-light px-2 py-1 text-sm font-medium text-brand">
      {locale === 'en' ? 'Scoring' : locale === 'vi' ? 'Đang chấm' : '評分中'}
    </span>
  );
  const response = (question: ResponseResult) => (
    <div className="flex min-w-0 flex-wrap items-center gap-3 sm:justify-end">
      <span className="text-sm tabular-nums">
        {question.skipped
          ? t('assessment.skipped')
          : question.score
            ? scoreLabel(question.score, locale)
            : <span className="inline-block rounded-md bg-brand-light px-2 py-1 text-sm font-medium text-brand">
                {statusText(question.status)}
              </span>}
      </span>
      {!question.skipped && (
        <ResultActions id={'attempt-' + question.id} label={[copy.actions, run.user.name, speakingTaskTitle(question.task.title, locale)].join(' · ')}>
          <button type="button" onClick={() => onView(question.id)}>{copy.detail}</button>
        </ResultActions>
      )}
    </div>
  );
  return (
    <li className="min-w-0 py-4 [overflow-wrap:anywhere]">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">
            {run.user.name} ·{' '}
            {practice
              ? `${copy.practice} · ${speakingTaskTitle(practice.task.title, locale)} · ${practice.questionIndex + 1}`
              : speakingExamName(run.assessment, locale)}
          </p>
          <p className="mt-1 text-sm text-ink-soft">
            {run.submittedAt ? copy.submitted : copy.started}{' '}
            <time dateTime={time}>
              {new Date(time).toLocaleString(locale, { timeZone: 'Asia/Taipei' })}
            </time>
            {' · '}
            {run.user.email}
            {run.user.deletedAt && ` · ${t('security.deleted')}`}
          </p>
        </div>
        {practice ? (
          response(practice)
        ) : (
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <div className="text-sm tabular-nums">
              <p>
                {copy.graded} {run.scoredCount} / {run.questionCount}
                {scoring && <> {scoringLabel}</>}
                {skipped > 0 && ' · ' + t('assessment.skipped') + ' ' + skipped}
              </p>
              <p className="font-medium">
                {run.average !== null && copy.average + ' '}
                {average}
              </p>
            </div>
            <ResultActions label={[copy.actions, run.user.name, speakingExamName(run.assessment, locale)].join(' · ')}>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={'questions-' + run.id}
                onClick={() => setOpen(!open)}
              >
                {open ? copy.hide : copy.view}
              </button>
            </ResultActions>
          </div>
        )}
      </div>
      {!practice && (
        <ol
          hidden={!open}
          id={'questions-' + run.id}
          aria-label={speakingExamName(run.assessment, locale)}
          className="mt-3 divide-y divide-line border-l-2 border-line pl-3 sm:pl-5"
        >
          {open &&
            run.questions.map((question, index) => (
              <li
                key={question.id}
                className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2"
              >
                <p className="min-w-0 text-sm">
                  {index + 1}. {speakingTaskTitle(question.task.title, locale)}
                </p>
                {response(question)}
              </li>
            ))}
        </ol>
      )}
    </li>
  );
}
