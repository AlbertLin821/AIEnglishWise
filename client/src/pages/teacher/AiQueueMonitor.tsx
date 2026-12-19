import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { scoringApi } from '../../api';
import { canViewAiQueue, getTeacherRole } from '../../utils/teacherRole';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import {
  StaffBadge,
  StaffEmpty,
  StaffPageHeader,
  StaffPager,
  StaffStats,
  usePagination,
  type StaffTone,
} from '../../../../speaking/packages/ui/src/components/StaffPatterns';
import { staffLabel } from '../../../../speaking/packages/ui/src/components/StaffWorkspace';
import { staffNavigation } from '../../../../speaking/packages/ui/src/staff-navigation';
import { formatStaffDateTime, formatWaitMinutes, matchesTerm } from './monitorFormat';
import './StaffAdminPages.css';

type QueuePerson = { id?: number; name?: string; studentId?: string };
type QueueClass = { id?: number; name: string };
type QueueExam = { id?: number; title?: string };
type QueueItem = {
  sessionId: number;
  state?: string;
  position?: number;
  totalInMemoryQueue?: number;
  estimatedWaitSeconds?: number | null;
  submittedAt?: string | null;
  student?: QueuePerson;
  classes?: QueueClass[];
  exam?: QueueExam;
  answers?: Array<{ question?: { orderNum?: number } }>;
};
type ReviewRow = {
  sessionId: number;
  student: QueuePerson;
  classes?: QueueClass[];
  exam: QueueExam;
};
type QueueOverview = {
  total?: number;
  queued?: number;
  grading?: number;
  items?: QueueItem[];
  reviews?: ReviewRow[];
};

/** The server sends at most this many papers that need review. */
const REVIEW_LIMIT = 100;
const NO_ITEMS: QueueItem[] = [];
const NO_REVIEWS: ReviewRow[] = [];

const classNames = (classes?: QueueClass[]) => (classes ?? []).map((item) => item.name).join('、');

const AiQueueMonitor: React.FC = () => {
  const { t, interfaceLocale } = useTeacherLocale();
  const navigate = useNavigate();
  const [term, setTerm] = React.useState('');
  const [data, setData] = React.useState<QueueOverview | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [failed, setFailed] = React.useState(false);
  const allowed = canViewAiQueue();

  React.useEffect(() => {
    if (!allowed) return;
    const load = () => {
      scoringApi
        .getQueueOverview()
        .then((res) => {
          setData(res.data);
          setFailed(false);
        })
        .catch((err) => {
          console.error(err);
          setFailed(true);
        })
        .finally(() => setLoading(false));
    };
    load();
    const id = window.setInterval(load, 5000);
    return () => window.clearInterval(id);
  }, [allowed]);

  const allItems = data?.items ?? NO_ITEMS;
  const allReviews = data?.reviews ?? NO_REVIEWS;
  const items = React.useMemo(
    () =>
      allItems.filter((row) =>
        matchesTerm(term, [row.student?.name, row.student?.studentId, row.exam?.title, classNames(row.classes)]),
      ),
    [allItems, term],
  );
  const reviews = React.useMemo(
    () =>
      allReviews.filter((row) =>
        matchesTerm(term, [row.student?.name, row.student?.studentId, row.exam?.title, classNames(row.classes)]),
      ),
    [allReviews, term],
  );
  const reviewPaging = usePagination(reviews, 25);
  const setReviewPage = reviewPaging.setPage;
  React.useEffect(() => setReviewPage(1), [term, setReviewPage]);

  // The h1 is the sidebar label of this page, so the title, the menu and the browser tab agree.
  const title =
    staffLabel(staffNavigation(interfaceLocale, getTeacherRole(), 'writing'), 'ai-queue') ?? t('aiQueue.title');

  if (!allowed) {
    return (
      <div className="wadmin-page">
        <StaffPageHeader title={title} />
        <div role="status">
          <StaffEmpty title={t('aiQueue.noAccessTitle')} description={t('aiQueue.noAccessText')} />
        </div>
      </div>
    );
  }

  const searching = term.trim() !== '';
  // The search covers both lists. When neither has a match the page says so once, with the way out.
  const nothingMatches =
    searching && items.length === 0 && reviews.length === 0 && allItems.length + allReviews.length > 0;
  const stateBadge = (state?: string): { tone: StaffTone; text: string } =>
    state === 'grading'
      ? { tone: 'info', text: t('aiQueue.state.grading') }
      : state === 'queued'
        ? { tone: 'neutral', text: t('aiQueue.state.queued') }
        : { tone: 'neutral', text: t('aiQueue.state.idle') };

  return (
    <div className="wadmin-page fade-in">
      <StaffPageHeader title={title} description={t('aiQueue.liveNote')} />

      {failed && (
        <div className="staff-error wadmin-notice" role="alert">
          <p className="staff-error__title">{t('aiQueue.loadFailedTitle')}</p>
          <p className="staff-error__text">{t(data ? 'aiQueue.loadFailedText' : 'aiQueue.loadFailedFirst')}</p>
        </div>
      )}

      {loading ? (
        <div className="staff-loading" role="status">
          <span className="staff-spinner" aria-hidden="true" />
          {t('aiQueue.loading')}
        </div>
      ) : data ? (
        <>
          <StaffStats
            label={t('aiQueue.statsLabel')}
            items={[
              { label: t('aiQueue.total'), value: data.total ?? 0 },
              { label: t('aiQueue.queued'), value: data.queued ?? 0 },
              { label: t('aiQueue.grading'), value: data.grading ?? 0 },
              {
                label: t('aiQueue.needsReview'),
                value: allReviews.length >= REVIEW_LIMIT ? `${REVIEW_LIMIT}+` : allReviews.length,
                tone: 'warn',
              },
            ]}
          />

          <div className="staff-toolbar">
            <label className="staff-toolbar__field staff-toolbar__field--search">
              {t('aiQueue.search')}
              <input
                type="search"
                className="staff-input"
                value={term}
                placeholder={t('aiQueue.searchPlaceholder')}
                onChange={(e) => setTerm(e.target.value)}
              />
            </label>
            {searching && (
              <button type="button" className="staff-btn staff-btn--quiet" onClick={() => setTerm('')}>
                {t('aiQueue.clearSearch')}
              </button>
            )}
          </div>

          {nothingMatches ? (
            <div role="status">
              <StaffEmpty
                title={t('aiQueue.noMatchTitle')}
                description={t('aiQueue.noMatchText')}
                action={
                  <button type="button" className="staff-btn" onClick={() => setTerm('')}>
                    {t('aiQueue.clearSearch')}
                  </button>
                }
              />
            </div>
          ) : (
            <>
              <section aria-labelledby="wadmin-queue-title">
                <div className="staff-section-head">
                  <h2 className="staff-section-title" id="wadmin-queue-title">
                    {t('aiQueue.queueTitle')}
                  </h2>
                </div>
                {items.length === 0 ? (
                  <div role="status">
                    {searching && allItems.length > 0 ? (
                      <StaffEmpty title={t('aiQueue.noMatchTitle')} description={t('aiQueue.noMatchText')} />
                    ) : (
                      <StaffEmpty title={t('aiQueue.queueEmptyTitle')} description={t('aiQueue.queueEmptyText')} />
                    )}
                  </div>
                ) : (
                  <div className="staff-table-wrap">
                    <table className="staff-table wadmin-table" data-narrow="rows">
                      <thead>
                        <tr>
                          <th className="wadmin-col-student">{t('aiQueue.student')}</th>
                          <th className="wadmin-col-class">{t('aiQueue.class')}</th>
                          <th>{t('aiQueue.exam')}</th>
                          <th className="wadmin-col-status">{t('aiQueue.statusLabel')}</th>
                          <th className="wadmin-col-time wadmin-hide-tight">{t('aiQueue.submittedAt')}</th>
                          <th className="staff-table__num wadmin-col-position">{t('aiQueue.position')}</th>
                          <th className="wadmin-col-wait">{t('aiQueue.estimatedWait')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item) => {
                          const badge = stateBadge(item.state);
                          const questions = (item.answers ?? [])
                            .map((answer) =>
                              t('aiQueue.questionNumber', {
                                n: answer.question?.orderNum ?? '?',
                              }),
                            )
                            .join('、');
                          const position = item.position ?? 0;
                          const wait = formatWaitMinutes(item.estimatedWaitSeconds, t('aiQueue.waitMinutes'));
                          return (
                            <tr key={item.sessionId}>
                              <td data-cell="name">
                                {item.student?.name}
                                <span className="staff-table__sub">{item.student?.studentId}</span>
                              </td>
                              <td>{classNames(item.classes)}</td>
                              <td data-cell="fact">
                                {item.exam?.title}
                                {questions && <span className="staff-table__sub staff-only-wide">{questions}</span>}
                              </td>
                              <td data-cell="status" className="wadmin-col-status">
                                <StaffBadge tone={badge.tone}>{badge.text}</StaffBadge>
                              </td>
                              <td className="wadmin-col-time wadmin-hide-tight staff-num">{formatStaffDateTime(item.submittedAt)}</td>
                              <td className="staff-table__num">
                                {position > 0 ? `${position} / ${item.totalInMemoryQueue || position}` : ''}
                              </td>
                              <td
                                className="wadmin-col-wait"
                                {...(wait
                                  ? {
                                      'data-cell': 'fact',
                                      'data-label': t('aiQueue.estimatedWait'),
                                    }
                                  : {})}
                              >
                                {wait}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {allReviews.length > 0 && (
                <section aria-labelledby="wadmin-review-title">
                  <div className="staff-section-head">
                    <h2 className="staff-section-title" id="wadmin-review-title">
                      {t('aiQueue.reviewTitle')}
                    </h2>
                  </div>
                  <p className="wadmin-section-note">{t('aiQueue.reviewNote')}</p>
                  {reviews.length === 0 ? (
                    <div role="status">
                      <StaffEmpty title={t('aiQueue.noMatchTitle')} description={t('aiQueue.noMatchText')} />
                    </div>
                  ) : (
                    <>
                      <div className="staff-table-wrap">
                        <table className="staff-table wadmin-table" data-narrow="rows">
                          <thead>
                            <tr>
                              <th className="wadmin-col-student">{t('aiQueue.student')}</th>
                              <th className="wadmin-col-class">{t('aiQueue.class')}</th>
                              <th>{t('aiQueue.exam')}</th>
                              <th className="wadmin-col-status">{t('aiQueue.statusLabel')}</th>
                              <th className="wadmin-col-tail">
                                <span className="staff-sr">{t('aiQueue.actions')}</span>
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {reviewPaging.pageItems.map((row) => {
                              const detail = `/teacher/result/${row.student.id}?examId=${row.exam.id}&sessionId=${row.sessionId}`;
                              return (
                                <tr
                                  key={row.sessionId}
                                  className="staff-table__row--link"
                                  onClick={(event) => {
                                    // The whole row opens the paper; the links inside it navigate by themselves.
                                    if (!(event.target as Element).closest('a, button')) navigate(detail);
                                  }}
                                >
                                  <td data-cell="name">
                                    <Link to={detail}>{row.student.name}</Link>
                                    <span className="staff-table__sub">{row.student.studentId}</span>
                                  </td>
                                  <td data-cell="fact">{classNames(row.classes)}</td>
                                  <td data-cell="fact">{row.exam.title}</td>
                                  <td data-cell="status" className="wadmin-col-status">
                                    <StaffBadge tone="warn">{t('aiQueue.needsReview')}</StaffBadge>
                                  </td>
                                  {/* The same link as the name, shown as a button on wide screens; the keyboard and screen readers use the name. */}
                                  <td className="wadmin-cell-open">
                                    <Link
                                      className="staff-btn staff-btn--quiet staff-btn--compact"
                                      to={detail}
                                      tabIndex={-1}
                                      aria-hidden="true"
                                    >
                                      {t('aiQueue.viewDetail')}
                                    </Link>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      <StaffPager {...reviewPaging.pager} locale={interfaceLocale} />
                    </>
                  )}
                </section>
              )}
            </>
          )}
        </>
      ) : null}
    </div>
  );
};

export default AiQueueMonitor;
