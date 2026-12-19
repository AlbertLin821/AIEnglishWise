import { useEffect, useRef, useState } from 'react';
import { isLocale, TASK_LABELS, speakingExamName } from '@speakingwise/shared';
import { StaffEmpty, StaffStats, type StaffStat } from './StaffPatterns.js';

export interface StaffSummary {
  admin: boolean;
  asOf: string;
  students: number;
  classes: number;
  empty: number;
  resets: number | null;
  plans: number;
  days: { date: string; total: number; done: number }[];
  progress: { started: number; finished: number; review: number; up: number; down: number; same: number };
  inventory: Record<string, number>;
  publications: number;
  reviews: number;
  failed?: number;
  minutes?: number;
  waiting?: number;
  live?: number;
}
type WritingStats = {
  activeSessions: number;
  pendingAlerts: number;
  sessionsAwaitingScore: number;
  sessionsPendingReview: number;
};
type Props = {
  locale: string;
  writing?: WritingStats;
  load: () => Promise<StaffSummary>;
  initialData?: StaffSummary;
  go: (target: string) => void;
  refresh?: () => void;
  /**
   * AI points the signed-in teacher has left. Optional: leave it out (or pass null) when the account
   * has no balance of its own. Shown as a figure, and as the first thing to do when it reaches 0.
   */
  points?: number | null;
};
/** One line of the to-do list. `target` is what `go` receives; without it the line is not a link. */
type Task = { label: string; count: number; target?: string; action?: string; tone: 'warn' | 'danger' };

export function OverviewSkeleton({ locale }: { locale: string }) {
  return (
    <div className="staff-wb">
      <div className="staff-wb__meta">
        <p className="staff-wb__scope" role="status">
          {locale.startsWith('en') ? 'Loading the dashboard…' : locale.startsWith('vi') ? 'Đang tải tổng quan…' : '正在載入工作台…'}
        </p>
      </div>
      <div className="staff-wb__grid" aria-hidden="true">
        <div className="staff-wb__main">
          <div className="staff-skeleton" data-wb="todo" style={{ height: 208 }} />
          <div className="staff-skeleton" data-wb="chart" style={{ height: 296 }} />
        </div>
        <div className="staff-wb__side">
          <div className="staff-skeleton" data-wb="stats" style={{ height: 168 }} />
          <div className="staff-skeleton" data-wb="inventory" style={{ height: 176 }} />
        </div>
      </div>
    </div>
  );
}

export function StaffOverview({ locale, writing, load, go, refresh, initialData, points }: Props) {
  const t = (zh: string, en: string, vi: string) =>
    locale.startsWith('en') ? en : locale.startsWith('vi') ? vi : zh;
  const [data, update] = useState(initialData);
  const [failed, error] = useState(false);
  const [pending, wait] = useState(false);
  const [day, select] = useState('');
  const [revision, reload] = useState(0);
  const source = useRef(load);
  source.current = load;
  useEffect(() => {
    let active = true,
      busy = false;
    async function run() {
      if (busy) return;
      busy = true;
      wait(true);
      try {
        const result = await source.current();
        if (active) {
          update(result);
          error(false);
        }
      } catch {
        if (active) error(true);
      } finally {
        busy = false;
        if (active) wait(false);
      }
    }
    void run();
    const timer = setInterval(() => {
      if (!document.hidden) void run();
    }, 60000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [revision]);
  const retry = (
    <button
      className="staff-btn staff-btn--compact"
      type="button"
      disabled={pending}
      onClick={() => {
        reload((v) => v + 1);
        refresh?.();
      }}
    >
      {pending ? t('更新中', 'Updating', 'Đang tải') : t('更新資料', 'Refresh', 'Cập nhật')}
    </button>
  );
  if (!data)
    return failed ? (
      <div className="staff-wb">
        <div className="staff-error" role="alert">
          <p className="staff-error__title">{t('無法載入工作台', 'The dashboard could not be loaded', 'Không tải được tổng quan')}</p>
          <p className="staff-error__text">
            {t('請檢查網路後再試一次。', 'Check your connection and try again.', 'Hãy kiểm tra kết nối rồi thử lại.')}
          </p>
          {retry}
        </div>
      </div>
    ) : (
      <OverviewSkeleton locale={locale} />
    );
  const { days, progress: g, inventory } = data;
  const today = days[6]!;
  const max = Math.max(...days.map((d) => d.total));
  const total = days.reduce((n, d) => n + d.total, 0);
  const done = days.reduce((n, d) => n + d.done, 0);
  const current = days.find((d) => d.date === day) ?? today;
  const title = writing
    ? t('寫作交卷', 'Writing submissions', 'Bài viết đã nộp')
    : t('口說錄音', 'Speaking recordings', 'Bản ghi nói');
  const complete = writing ? t('已批改', 'Graded', 'Đã chấm') : t('已轉錄', 'Transcribed', 'Đã phiên âm');
  const live = writing?.activeSessions ?? data.live ?? 0;
  const liveTarget = writing && data.admin ? 'cheat' : 'results';
  const queue = data.admin ? 'ai-queue' : 'results';

  /* What needs doing. Every line was a line of the old list too; only the order of reading changed. */
  const list: Task[] = [];
  if (points === 0)
    list.push({
      label: t('AI 點數已用完', 'No AI points left', 'Đã hết điểm AI'),
      count: 0,
      action: t('請聯絡管理員補充點數', 'Ask an administrator for more', 'Hãy liên hệ quản trị viên'),
      tone: 'danger',
    });
  if (writing) {
    if (data.admin)
      list.push({
        label: t('未處理考場異常', 'Exam incidents', 'Sự cố thi'),
        count: writing.pendingAlerts,
        target: 'cheat',
        action: t('查看監控紀錄', 'Inspect alerts', 'Xem cảnh báo'),
        tone: 'danger',
      });
    list.push(
      {
        label: t('學生提出批改疑慮', 'Student appeals', 'Yêu cầu chấm lại'),
        count: data.reviews,
        target: 'logs',
        action: t('查看申請', 'Review requests', 'Xem yêu cầu'),
        tone: 'warn',
      },
      {
        label: t('需要人工覆核', 'Manual review', 'Cần xem lại'),
        count: writing.sessionsPendingReview,
        target: queue,
        action: t('核對成績', 'Check scores', 'Xem điểm'),
        tone: 'warn',
      },
      {
        label: t('交卷後等待批改', 'Awaiting grading', 'Đang chờ chấm'),
        count: writing.sessionsAwaitingScore,
        target: queue,
        action: data.admin ? t('AI 批改進度', 'AI grading', 'Chấm điểm AI') : t('查看成績', 'Results', 'Kết quả'),
        tone: 'warn',
      },
    );
  } else {
    list.push(
      {
        label: t('錄音中斷待審查', 'Interrupted recordings', 'Ghi âm gián đoạn'),
        count: data.reviews,
        target: 'review',
        action: t('審查補錄申請', 'Review retries', 'Xem yêu cầu'),
        tone: 'warn',
      },
      {
        label: t('近七天錄音處理失敗', 'Failed recordings, 7 days', 'Ghi âm lỗi, 7 ngày'),
        count: data.failed ?? 0,
        target: queue,
        action: t('查閱作答', 'Inspect attempts', 'Xem bài làm'),
        tone: 'danger',
      },
      {
        label: t('已申請評分，尚未出分', 'Awaiting score', 'Đang chờ điểm'),
        count: data.waiting ?? 0,
        target: queue,
        action: t('查看成績', 'Results', 'Kết quả'),
        tone: 'warn',
      },
    );
  }
  if (g.review)
    list.push({
      label: t('適性活動需覆核', 'Adaptive reviews', 'Cần kiểm tra'),
      count: g.review,
      target: 'results',
      action: t('查看歷程', 'View history', 'Xem lịch sử'),
      tone: 'warn',
    });
  if (data.admin)
    list.push(
      {
        label: t('密碼重設申請', 'Password requests', 'Đặt lại mật khẩu'),
        count: data.resets ?? 0,
        target: 'password-requests',
        action: t('處理申請', 'Process requests', 'Xử lý'),
        tone: 'warn',
      },
      {
        label: t('班級點數已用完', 'Classes out of credits', 'Lớp hết lượt'),
        count: data.empty,
        target: 'classes',
        action: t('管理點數', 'Manage credits', 'Quản lý lượt'),
        tone: 'warn',
      },
    );
  if (live > 0)
    list.push({
      label: t('考試進行中', 'Live exams', 'Đang thi'),
      count: live,
      target: liveTarget,
      action: t('查看作答場次', 'View sessions', 'Xem lượt làm bài'),
      tone: 'warn',
    });
  const urgent = ['cheat', 'review', 'logs', 'password-requests'];
  const open = list
    .filter((x) => x.count > 0 || !x.target)
    .sort((a, b) => Number(!b.target) - Number(!a.target) || Number(urgent.includes(b.target ?? '')) - Number(urgent.includes(a.target ?? '')));
  const clear = list.filter((x) => x.count <= 0 && x.target);
  // With nothing open the line reads "仍可查看：", so it lists only what can be opened: the appeals
  // list ('logs') has no page of its own and is not on screen while it is empty.
  const shown = open.length > 0 ? clear : clear.filter((x) => x.target !== 'logs');

  const figure = (n: number) => n.toLocaleString(locale);
  const stats: StaffStat[] = [
    {
      label: writing ? t('今日交卷', 'Submitted today', 'Nộp hôm nay') : t('今日錄音', 'Recorded today', 'Ghi âm hôm nay'),
      value: figure(today.total),
      note: complete + ' ' + figure(today.done),
      onClick: () => go('results'),
    },
    {
      label: t('考試進行中', 'Live exams', 'Đang thi'),
      value: figure(live),
      note: t('作答場次', 'Active sessions', 'Lượt làm bài'),
      onClick: () => go(liveTarget),
    },
    {
      label: t('班級學生', 'Enrolled students', 'Học viên'),
      value: figure(data.students),
      note: figure(data.classes) + ' ' + t('個班級', 'classes', 'lớp'),
      onClick: () => go('students'),
    },
    writing
      ? {
          label: t('已發布且未結束', 'Open or scheduled', 'Đã công bố'),
          value: figure(data.publications),
          note: t('考試與單次練習', 'Exams and practice', 'Thi và luyện tập'),
          onClick: () => go('publications'),
        }
      : {
          label: t('近七天錄音時長', 'Audio, 7 days', 'Âm thanh, 7 ngày'),
          value: figure(data.minutes ?? 0),
          note: t('分鐘，排除失敗錄音', 'Minutes, excluding failures', 'Phút, trừ bản ghi lỗi'),
          onClick: () => go('results'),
        },
  ];
  if (points != null)
    stats.push({
      label: t('AI 點數', 'AI points', 'Điểm AI'),
      value: figure(points),
      note: t('AI 批改與建議可用', 'For AI grading and advice', 'Dùng cho chấm và gợi ý AI'),
    });

  const inventoryLabels: Record<string, string> = {
    ...TASK_LABELS[isLocale(locale) ? locale : 'zh-TW'],
    draft: t('草稿', 'Draft', 'Bản nháp'),
    published: t('已發布', 'Published', 'Đã công bố'),
    closed: t('已關閉', 'Closed', 'Đã đóng'),
  };
  const inventoryTotal = Object.values(inventory).reduce((a, b) => a + b, 0);
  const checks: [string, boolean, string][] = [
    [t('建立班級', 'Create a class', 'Tạo lớp'), data.classes > 0, 'classes'],
    [t('加入學生', 'Enroll students', 'Thêm học viên'), data.students > 0, 'students'],
    [t('發布練習卷', 'Publish a practice set', 'Giao bài luyện tập'), data.plans > 0 || data.publications > 0, 'exams'],
  ];
  const measured = g.up + g.down + g.same;
  const pct = g.started ? Math.round((100 * g.finished) / g.started) : 0;
  /* The first-steps list goes away for good once its three steps are done. Until then it leads the
     page while nothing else is going on, and waits in the side column once work has started. */
  const setupLeft = checks.filter((check) => !check[1]).length;
  const setupFirst = setupLeft > 0 && !max && !g.started && !open.length;
  const slash = (date: string) => date.replace(/-/g, '/');

  const todo = (
    <section className="staff-panel staff-panel--flush staff-wb__todo" data-wb="todo" aria-labelledby="staff-wb-todo">
      <div className="staff-panel__header">
        <h2 className="staff-panel__title" id="staff-wb-todo">
          {t('待處理', 'To do', 'Cần xử lý')}
        </h2>
        {open.length > 0 && (
          <span className="staff-badge" data-tone="warn">
            {open.length} {t('項', open.length === 1 ? 'item' : 'items', 'mục')}
          </span>
        )}
      </div>
      {open.length > 0 ? (
        <ul className="staff-wb__tasks">
          {open.map((task) => {
            const inner = (
              <>
                <span className="staff-wb__count" data-tone={task.tone}>
                  {figure(task.count)}
                </span>
                <span className="staff-wb__task-name">{task.label}</span>
                {task.action && (
                  <span className="staff-wb__task-go" data-link={task.target ? 'true' : undefined}>
                    {task.action}
                  </span>
                )}
              </>
            );
            return (
              <li key={task.label}>
                {task.target ? (
                  <button type="button" className="staff-wb__task" onClick={() => go(task.target!)}>
                    {inner}
                  </button>
                ) : (
                  <div className="staff-wb__task">{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <StaffEmpty
          plain
          className="staff-wb__empty"
          title={t('目前沒有待處理的工作', 'Nothing needs your attention', 'Hiện không có việc cần xử lý')}
          description={t(
            '有新的交卷、申請或異常時，會列在這裡。',
            'New submissions, requests and incidents will be listed here.',
            'Bài nộp, yêu cầu và sự cố mới sẽ hiện ở đây.',
          )}
        />
      )}
      {shown.length > 0 && (
        <div className="staff-wb__clear">
          <span className="staff-wb__clear-label">
            {open.length > 0 ? t('目前沒有：', 'None right now:', 'Hiện không có:') : t('仍可查看：', 'You can still open:', 'Vẫn có thể mở:')}
          </span>
          {shown.map((task) =>
            task.target === 'logs' ? (
              <span key={task.label} className="staff-wb__clear-text">
                {task.label}
              </span>
            ) : (
              <button
                type="button"
                key={task.label}
                className="staff-btn staff-btn--quiet staff-btn--compact"
                onClick={() => go(task.target!)}
              >
                {task.label}
              </button>
            ),
          )}
        </div>
      )}
    </section>
  );

  const chart = (
    <section className="staff-panel staff-wb__chart" data-wb="chart" aria-labelledby="staff-wb-chart">
      <div className="staff-panel__header">
        <h2 className="staff-panel__title" id="staff-wb-chart">
          {title}
        </h2>
        <span className="staff-wb__aside">{t('近七天', 'Last 7 days', '7 ngày qua')}</span>
      </div>
      {max > 0 ? (
        <>
          <div className="staff-wb__key">
            <span>
              {t('總計', 'Total', 'Tổng')} <b>{figure(total)}</b>
            </span>
            <span>
              {complete} <b>{figure(done)}</b>
            </span>
          </div>
          <div className="staff-wb__plot ops-plot">
            {days.map((d) => (
              <button
                type="button"
                key={d.date}
                onClick={() => select(d.date)}
                aria-pressed={d === current}
                aria-label={slash(d.date) + ' ' + title + ' ' + d.total + ' ' + complete + ' ' + d.done}
              >
                <span>{d.total}</span>
                <i style={{ height: (max ? (100 * d.total) / max : 0) + '%' }}>
                  <i style={{ height: (d.total ? (100 * d.done) / d.total : 0) + '%' }} />
                </i>
                <span className="staff-wb__date">{d.date.slice(5).replace('-', '/')}</span>
              </button>
            ))}
          </div>
          <p className="staff-wb__day" aria-live="polite">
            {slash(current.date)}
            {t('：', ': ', ': ')}
            {title} {figure(current.total)}
            {t('，', ', ', ', ')}
            {complete} {figure(current.done)}
          </p>
        </>
      ) : (
        <p className="staff-wb__text">
          {writing
            ? t(
                '這七天尚無交卷。可先確認考卷是否已指派給班級。',
                'No submissions this week. Check class assignments.',
                'Chưa có bài nộp. Kiểm tra bài đã giao.',
              )
            : t(
                '這七天尚無錄音。可先確認班級是否已發布口說任務。',
                'No recordings this week. Check published tasks.',
                'Chưa có bản ghi. Kiểm tra nhiệm vụ.',
              )}
        </p>
      )}
      <p className="staff-wb__note">
        {writing
          ? t(
              '依交卷日統計考試及單次練習。',
              'Exams and standalone practice by submission date.',
              'Thi và luyện tập theo ngày nộp.',
            )
          : t(
              '按錄音建立日統計，含處理失敗的錄音。',
              'By recording date, including processing failures.',
              'Theo ngày ghi, gồm bản ghi lỗi.',
            )}
        {t('適性活動另計。', ' Adaptive activities counted separately.', ' Tính riêng bài thích ứng.')}
      </p>
    </section>
  );

  const stock = (
    <section className="staff-panel staff-wb__stock" data-wb="inventory" aria-labelledby="staff-wb-stock">
      <div className="staff-panel__header">
        <h2 className="staff-panel__title" id="staff-wb-stock">
          {writing
            ? t('考卷發布狀態', 'Assessment status', 'Trạng thái đề thi')
            : t('口說題庫分布', 'Speaking questions', 'Ngân hàng câu hỏi')}
        </h2>
        <span className="staff-wb__aside">
          {figure(inventoryTotal)} {writing ? t('份考卷', 'assessments', 'đề') : t('道題目', 'questions', 'câu')}
        </span>
      </div>
      {inventoryTotal > 0 ? (
        <dl className="staff-wb__bars">
          {Object.entries(inventory)
            .sort(([a], [b]) => (writing ? 0 : a.localeCompare(b)))
            .map(([key, n]) => (
              <div key={key} data-zero={n ? undefined : 'true'}>
                <dt>{inventoryLabels[key] ?? speakingExamName(key, locale)}</dt>
                <dd>
                  <i aria-hidden="true">
                    <i style={{ width: (100 * n) / inventoryTotal + '%' }} />
                  </i>
                  <b>{figure(n)}</b>
                </dd>
              </div>
            ))}
        </dl>
      ) : (
        <p className="staff-wb__text">
          {writing
            ? t('還沒有考卷。建立第一份考卷後，這裡會顯示草稿與發布數量。', 'No assessments yet. Create one to see drafts and published counts here.', 'Chưa có đề. Hãy tạo đề đầu tiên để xem số bản nháp và đã công bố.')
            : t('題庫還沒有題目。新增題目後，這裡會依題型顯示數量。', 'No questions yet. Add questions to see them by task type here.', 'Chưa có câu hỏi. Hãy thêm câu hỏi để xem số lượng theo dạng bài.')}
        </p>
      )}
      <button type="button" className="staff-btn staff-btn--quiet staff-btn--compact staff-wb__more" onClick={() => go(writing ? 'exams' : 'tasks')}>
        {t('管理考卷與題庫', 'Manage assessments', 'Quản lý bài thi')}
      </button>
    </section>
  );

  const adaptive = (
    <section className="staff-panel staff-wb__adaptive" data-wb="adaptive" aria-labelledby="staff-wb-adaptive">
      <div className="staff-panel__header">
        <h2 className="staff-panel__title" id="staff-wb-adaptive">
          {t('適性學習進度', 'Adaptive progress', 'Tiến độ thích ứng')}
        </h2>
        <span className="staff-wb__aside">
          {figure(data.plans)} {t('項活動', 'sequences', 'chuỗi')}
        </span>
      </div>
      {g.started ? (
        <>
          <div className="staff-wb__progress">
            <div
              className="staff-wb__ring"
              style={{ background: 'conic-gradient(var(--aew-deep) ' + pct + '%, var(--aew-line) 0)' }}
            >
              <b>{pct}%</b>
            </div>
            <p>
              {t('完成後測 / 已完成前測', 'Post-tests / pre-tests', 'Hậu kiểm / tiền kiểm')}
              <strong>
                {figure(g.finished)} / {figure(g.started)}
              </strong>
              <span className="staff-wb__per">{t('每位學生每項活動計一次', 'Per learner per sequence', 'Mỗi người mỗi chuỗi')}</span>
            </p>
          </div>
          {measured > 0 && (
            <>
              <div className="staff-wb__stack" aria-hidden="true">
                {[g.up, g.same, g.down].map((v, i) => (
                  <i key={i} style={{ width: (100 * v) / measured + '%' }} />
                ))}
              </div>
              <p className="staff-wb__text">
                CEFR{t('：', ': ', ': ')}
                {t('進步', 'Up', 'Tăng')} {g.up}
                {t('，', ', ', ', ')}
                {t('持平', 'Stable', 'Giữ nguyên')} {g.same}
                {t('，', ', ', ', ')}
                {t('退步', 'Down', 'Giảm')} {g.down}
              </p>
              <p className="staff-wb__note">
                {t('比較前後測，排除需覆核的歷程。', 'Reviewed pairs only.', 'Không tính bài cần kiểm tra.')}
              </p>
            </>
          )}
        </>
      ) : (
        <p className="staff-wb__text">
          {t(
            '完成前測後，這裡會顯示後測完成率與程度變化。',
            'Post-test progress appears after the first pre-test.',
            'Tiến độ hiển thị sau bài đầu vào.',
          )}
        </p>
      )}
      <button type="button" className="staff-btn staff-btn--quiet staff-btn--compact staff-wb__more" onClick={() => go('results')}>
        {t('查看學生成績與歷程', 'View results and histories', 'Xem kết quả và quá trình')}
      </button>
    </section>
  );

  const setup = setupLeft > 0 && (
    <section
      className="staff-panel staff-panel--flush staff-wb__setup"
      data-wb="setup"
      data-first={setupFirst ? 'true' : undefined}
      aria-labelledby="staff-wb-setup"
    >
      <div className="staff-panel__header">
        <h2 className="staff-panel__title" id="staff-wb-setup">
          {t('開始使用', 'Getting started', 'Bắt đầu')}
        </h2>
        <span className="staff-wb__aside">
          {t(`還有 ${setupLeft} 步`, setupLeft === 1 ? '1 step left' : `${setupLeft} steps left`, `Còn ${setupLeft} bước`)}
        </span>
      </div>
      <ul className="staff-wb__tasks">
        {checks.map(([label, ok, key]) => (
          <li key={label}>
            <button type="button" className="staff-wb__task" data-done={ok ? 'true' : undefined} onClick={() => go(key)}>
              <span className="staff-wb__check" aria-hidden="true">
                {ok ? '✓' : ''}
              </span>
              <span className="staff-wb__task-name">{label}</span>
              <span className="staff-wb__task-go" data-link={ok ? undefined : 'true'}>
                {ok ? t('已完成', 'Done', 'Đã xong') : t('前往', 'Open', 'Mở')}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="staff-wb">
      <div className="staff-wb__meta">
        <p className="staff-wb__scope">
          {data.admin ? t('全站資料', 'All classes', 'Toàn hệ thống') : t('我的班級', 'My classes', 'Lớp của tôi')}
          {t('，更新於 ', ', updated ', ', cập nhật lúc ')}
          <time dateTime={data.asOf}>
            {new Date(data.asOf).toLocaleTimeString(locale, {
              timeZone: 'Asia/Taipei',
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            })}
          </time>
        </p>
        {retry}
      </div>
      {failed && (
        <div className="staff-error" role="alert">
          <p className="staff-error__text">
            {t('無法取得最新資料，請按「更新資料」再試一次。', 'The latest figures could not be loaded. Press Refresh to try again.', 'Không tải được số liệu mới nhất. Hãy bấm Cập nhật để thử lại.')}
          </p>
        </div>
      )}
      <div className="staff-wb__grid">
        <div className="staff-wb__main">
          {setupFirst && setup}
          {todo}
          {chart}
        </div>
        <div className="staff-wb__side">
          <StaffStats className="staff-wb__stats" label={t('今日概況', 'Today', 'Hôm nay')} items={stats} />
          {stock}
          {adaptive}
          {!setupFirst && setup}
        </div>
      </div>
    </div>
  );
}
