import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { scoreLabel, speakWiseFromDetails, speakingExamName, speakingTaskTitle, type Locale } from '@speakingwise/shared';
import { ResultActions, StaffBadge, type StaffTone } from '@speakingwise/ui';
import { staffDateTime } from './resultsKit';
import './staff-results.css';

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
    open: '查看',
    review: '覆核',
    view: '查看考卷',
    hide: '收合考卷',
    practice: '練習',
    exam: '測驗',
    question: (n: number) => `第 ${n} 題`,
    questions: (n: number) => `${n} 題`,
    graded: '已評',
    average: '已評題目平均',
    mixed: '評分量尺不同',
    submitted: '交卷',
    started: '開始',
    needsReview: '待覆核',
    needsRetest: '待補測',
    scoring: '評分中',
    partly: '部分已評',
    onlyStudent: '只看這位學生',
  },
  en: {
    actions: 'More actions',
    detail: 'View details',
    open: 'View',
    review: 'Review',
    view: 'View assessment',
    hide: 'Collapse assessment',
    practice: 'Practice',
    exam: 'Assessment',
    question: (n: number) => `Question ${n}`,
    questions: (n: number) => `${n} questions`,
    graded: 'Scored',
    average: 'Average of scored answers',
    mixed: 'Different scoring scales',
    submitted: 'Submitted',
    started: 'Started',
    needsReview: 'Review needed',
    needsRetest: 'Retest needed',
    scoring: 'Scoring',
    partly: 'Partly scored',
    onlyStudent: 'Only this student',
  },
  vi: {
    actions: 'Thao tác khác',
    detail: 'Xem chi tiết',
    open: 'Xem',
    review: 'Xem xét',
    view: 'Xem bài thi',
    hide: 'Thu gọn bài thi',
    practice: 'Luyện tập',
    exam: 'Bài thi',
    question: (n: number) => `Câu ${n}`,
    questions: (n: number) => `${n} câu`,
    graded: 'Đã chấm',
    average: 'Điểm trung bình các câu đã chấm',
    mixed: 'Khác thang điểm',
    submitted: 'Đã nộp',
    started: 'Bắt đầu',
    needsReview: 'Cần xem xét',
    needsRetest: 'Cần thi lại',
    scoring: 'Đang chấm',
    partly: 'Đã chấm một phần',
    onlyStudent: 'Chỉ học sinh này',
  },
};

const statusTone: Record<string, StaffTone> = {
  IN_PROGRESS: 'neutral',
  SUBMITTED: 'warn',
  SCORING: 'info',
  SCORED: 'success',
  FAILED: 'danger',
};

/**
 * What one answer shows in a list: a status badge, the score when there is a number, and whether a
 * teacher has to look at it. Shared by the result rows and the answer page.
 */
export function answerState(
  answer: { status: string; skipped?: boolean; score: { overall: number | null; details?: unknown } | null },
  locale: string | undefined,
  statusText: (status: string) => string,
  skippedText: string,
): { tone: StaffTone; text: string; score: string; review: boolean } {
  const copy = labels[locale as keyof typeof labels] ?? labels.en;
  if (answer.skipped) return { tone: 'neutral', text: skippedText, score: '', review: false };
  if (!answer.score) {
    return { tone: statusTone[answer.status] ?? 'neutral', text: statusText(answer.status), score: '', review: false };
  }
  const label = scoreLabel(answer.score, locale);
  if (/\d/.test(label)) return { tone: 'success', text: statusText('SCORED'), score: label, review: false };
  const state = speakWiseFromDetails(answer.score.details)?.status;
  if (state === 'review') return { tone: 'warn', text: copy.needsReview, score: '', review: true };
  if (state === 'retest') return { tone: 'warn', text: copy.needsRetest, score: '', review: false };
  return { tone: 'info', text: state === 'ready' ? label : copy.scoring, score: '', review: false };
}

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
  const copy = labels[locale] ?? labels.en;
  const client = useQueryClient();
  const [, setParams] = useSearchParams();
  const [open, setOpen] = useState(() =>
    run.questions.some((question) => question.id === attemptId),
  );
  const practice = run.mode === 'PRACTICE' ? run.questions[0] : null;
  const scoring = run.questions.some(
    (question) => !question.skipped && !question.score && ['SUBMITTED', 'SCORING'].includes(question.status),
  );
  const skipped = run.questions.filter((question) => question.skipped).length;
  const time = run.submittedAt ?? run.startedAt;
  const state = (question: ResponseResult) => answerState(question, locale, statusText, t('assessment.skipped'));
  const title = practice ? speakingTaskTitle(practice.task.title, locale) : speakingExamName(run.assessment, locale);

  // The student filter works on ids, which a result row does not carry. The filter bar has already
  // loaded the students of this class, so the id is looked up there by the sign-in address.
  const studentId = () => {
    for (const [, data] of client.getQueriesData<{ students?: Array<{ id: string; email: string }> }>({ queryKey: ['result-options'] })) {
      const match = data?.students?.find((student) => student.email === run.user.email);
      if (match) return match.id;
    }
    return null;
  };
  const onlyStudent = () => {
    const id = studentId();
    if (!id) return;
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('resultStudent', id);
      next.delete('resultRun');
      next.delete('classPage');
      next.delete('attempt');
      return next;
    });
  };

  const viewButton = (question: ResponseResult, wideOnly: boolean) => {
    const answer = state(question);
    return (
      <button
        type="button"
        id={wideOnly ? undefined : 'attempt-' + question.id}
        data-result-view
        className={'staff-btn staff-btn--quiet staff-btn--compact' + (wideOnly ? ' staff-only-wide' : '')}
        aria-label={[answer.review ? copy.review : copy.detail, run.user.name, speakingTaskTitle(question.task.title, locale)].join(' · ')}
        onClick={() => onView(question.id)}
      >
        {answer.review ? copy.review : copy.open}
      </button>
    );
  };

  let badge: { tone: StaffTone; text: string };
  let score = '';
  let scoreTitle: string | undefined;
  if (practice) {
    const answer = state(practice);
    badge = answer;
    score = answer.score;
  } else {
    const answered = run.questionCount - skipped;
    badge = scoring
      ? { tone: 'info', text: copy.scoring }
      : !run.submittedAt
        ? { tone: 'neutral', text: statusText('IN_PROGRESS') }
        : run.scoredCount >= answered
          ? { tone: 'success', text: statusText('SCORED') }
          : { tone: 'warn', text: run.scoredCount ? copy.partly : statusText('SUBMITTED') };
    if (run.average !== null && run.scale !== null) {
      score = `${run.average.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 2 })} / ${run.scale}`;
      scoreTitle = copy.average;
    }
  }
  const kind = practice
    ? [copy.practice, copy.question(practice.questionIndex + 1)]
    : [
        copy.exam,
        `${copy.graded} ${run.scoredCount} / ${run.questionCount}`,
        skipped > 0 ? `${t('assessment.skipped')} ${skipped}` : '',
        run.average === null && run.scoredCount > 0 ? copy.mixed : '',
      ].filter(Boolean);

  return (
    <li className="sr-row" data-mode={run.mode} data-open={open || undefined}>
      <span className="sr-row__name">
        {practice && !practice.skipped ? (
          // The name opens the answer at every width; closing the answer puts the focus back here.
          <button type="button" className="sr-row__open" id={'attempt-' + practice.id} onClick={() => onView(practice.id)}>
            {run.user.name}
          </button>
        ) : practice ? (
          run.user.name
        ) : (
          <button
            type="button"
            className="sr-row__open"
            aria-expanded={open}
            aria-controls={'questions-' + run.id}
            onClick={() => setOpen(!open)}
          >
            {run.user.name}
          </button>
        )}
        {run.user.deletedAt && <small className="sr-row__flag">{t('security.deleted')}</small>}
      </span>
      <span className="sr-row__exam">
        <span className="sr-row__title">{title}</span>
        <small className="sr-row__kind">{kind.join(' · ')}</small>
      </span>
      <span className="sr-row__status" data-cell="status">
        <StaffBadge tone={badge.tone}>{badge.text}</StaffBadge>
      </span>
      <span className="sr-row__time">
        <small>{run.submittedAt ? copy.submitted : copy.started}</small>{' '}
        <time dateTime={time}>{staffDateTime(time)}</time>
      </span>
      <span className="sr-row__score" title={scoreTitle}>{score}</span>
      <span className="sr-row__actions">
        {practice && !practice.skipped && viewButton(practice, true)}
        {!practice && (
          <button
            type="button"
            className="staff-btn staff-btn--quiet staff-btn--compact staff-only-wide"
            aria-expanded={open}
            aria-controls={'questions-' + run.id}
            onClick={() => setOpen(!open)}
          >
            {open ? copy.hide : copy.view}
          </button>
        )}
        <ResultActions label={[copy.actions, run.user.name, title].join(' · ')}>
          {practice && !practice.skipped && (
            <button type="button" role="menuitem" onClick={() => onView(practice.id)}>{copy.detail}</button>
          )}
          {!practice && (
            <button type="button" role="menuitem" onClick={() => setOpen(!open)}>{open ? copy.hide : copy.view}</button>
          )}
          <button type="button" role="menuitem" onClick={onlyStudent}>{copy.onlyStudent}</button>
        </ResultActions>
      </span>
      {!practice && (
        <ol
          hidden={!open}
          id={'questions-' + run.id}
          aria-label={title}
          className="sr-row__questions"
        >
          {open &&
            run.questions.map((question, index) => {
              const answer = state(question);
              return (
                <li key={question.id}>
                  <span className="sr-row__qtitle">
                    {index + 1}. {speakingTaskTitle(question.task.title, locale)}
                  </span>
                  <StaffBadge tone={answer.tone}>{answer.text}</StaffBadge>
                  <span className="sr-row__score">{answer.score}</span>
                  <span className="sr-row__qaction">{!question.skipped && viewButton(question, false)}</span>
                </li>
              );
            })}
        </ol>
      )}
    </li>
  );
}
