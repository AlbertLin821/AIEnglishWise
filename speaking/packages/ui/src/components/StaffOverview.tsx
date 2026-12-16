import { useEffect, useRef, useState } from 'react';
import { isLocale, TASK_LABELS, speakingExamName } from '@speakingwise/shared';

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
};
type Item = [string, number, string, string];
export function OverviewSkeleton({ locale }: { locale: string }) {
  return (
  <div className="ops">
    <div className="ops-top" role="status">{locale.startsWith('en') ? 'Loading dashboard…' : locale.startsWith('vi') ? 'Đang tải tổng quan…' : '正在載入儀表板…'}</div>
    <div className="ops-metrics" aria-hidden="true">
      {[0, 1, 2, 3].map(i => <div key={i} className="ops-panel ops-placeholder"><i /><i /><i /></div>)}
    </div>
    <div className="ops-columns" aria-hidden="true">
      {[0, 1, 2, 3].map(i => <div key={i} className="ops-panel ops-placeholder"><i /><i /><i /><i /><i /></div>)}
    </div>
  </div>
  );
}

export function StaffOverview({ locale, writing, load, go, refresh, initialData }: Props) {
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
      className="ops-refresh"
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
  const warning = failed && (
    <p role="alert">
      {t('無法取得最新資料，請重新整理。', 'Refresh failed. Try again.', 'Không thể cập nhật. Vui lòng thử lại.')}
    </p>
  );
  if (!data) return failed
    ? <div className="ops">{warning}{retry}</div>
    : <OverviewSkeleton locale={locale} />;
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
  const publication = 'publications';
  const list: Item[] = [];
  if (writing) {
    if (data.admin)
      list.push([
        t('未處理考場異常', 'Exam incidents', 'Sự cố thi'),
        writing.pendingAlerts,
        'cheat',
        t('查看監控紀錄', 'Inspect alerts', 'Xem cảnh báo'),
      ]);
    list.push(
      [
        t('學生提出批改疑慮', 'Student appeals', 'Yêu cầu chấm lại'),
        data.reviews,
        'logs',
        t('查看申請', 'Review requests', 'Xem yêu cầu'),
      ],
      [
        t('需要人工複閱', 'Manual review', 'Cần xem lại'),
        writing.sessionsPendingReview,
        data.admin?'ai-queue':'results',
        t('核對成績', 'Check scores', 'Xem điểm'),
      ],
      [
        t('交卷後等待批改', 'Awaiting grading', 'Đang chờ chấm'),
        writing.sessionsAwaitingScore,
        data.admin ? 'ai-queue' : 'results',
        data.admin ? t('AI 批改進度', 'AI grading', 'Chấm điểm AI') : t('查看成績', 'Results', 'Kết quả'),
      ],
    );
  } else {
    list.push(
      [
        t('錄音中斷待審查', 'Interrupted recordings', 'Ghi âm gián đoạn'),
        data.reviews,
        'review',
        t('審查補錄申請', 'Review retries', 'Xem yêu cầu'),
      ],
      [
        t('近七天錄音處理失敗', 'Failed recordings · 7 days', 'Ghi âm lỗi · 7 ngày'),
        data.failed ?? 0,
        data.admin?'ai-queue':'results',
        t('查閱作答', 'Inspect attempts', 'Xem bài làm'),
      ],
      [
        t('已申請評分，尚未出分', 'Awaiting score', 'Đang chờ điểm'),
        data.waiting ?? 0,
        data.admin?'ai-queue':'results',
        t('查看成績', 'Results', 'Kết quả'),
      ],
    );
  }
  if (g.review)
    list.push([
      t('適性活動需複核', 'Adaptive reviews', 'Cần kiểm tra'),
      g.review,
      'results',
      t('查看歷程', 'View history', 'Xem lịch sử'),
    ]);
  if (data.admin)
    list.push(
      [
        t('密碼重設申請', 'Password requests', 'Đặt lại mật khẩu'),
        data.resets ?? 0,
        'password-requests',
        t('處理申請', 'Process requests', 'Xử lý'),
      ],
      [
        t('班級點數已用完', 'Classes out of credits', 'Lớp hết lượt'),
        data.empty,
        'classes',
        t('管理點數', 'Manage credits', 'Quản lý lượt'),
      ],
    );
  const urgent = ['cheat','review','logs','password-requests'];
  const sorted = list.sort((a,b)=>Number(b[1]>0)-Number(a[1]>0)||Number(urgent.includes(b[2]))-Number(urgent.includes(a[2])));
  const cards: Item[] = [
    [
      writing
        ? t('今日交卷', 'Submitted today', 'Nộp hôm nay')
        : t('今日錄音', 'Recorded today', 'Ghi âm hôm nay'),
      today.total,
      'results',
      complete + ' ' + today.done,
    ],
    [
      t('考試進行中', 'Live exams', 'Đang thi'),
      writing?.activeSessions ?? data.live ?? 0,
      writing && data.admin ? 'cheat' : 'results',
      t('作答場次', 'Active sessions', 'Lượt làm bài'),
    ],
    [
      t('班級學生', 'Enrolled students', 'Học viên'),
      data.students,
      'students',
      data.classes + ' ' + t('個班級', 'classes', 'lớp'),
    ],
    writing
      ? [
          t('已發布且未結束', 'Open or scheduled', 'Đã công bố'),
          data.publications,
          publication,
          t('考試與單次練習', 'Exams & practice', 'Thi và luyện tập'),
        ]
      : [
          t('近七天錄音時長', 'Audio · 7 days', 'Âm thanh · 7 ngày'),
          data.minutes ?? 0,
          'results',
          t('分鐘，排除失敗錄音', 'Minutes, excluding failures', 'Phút, trừ bản ghi lỗi'),
        ],
  ];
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
  const showSetup = !max && !g.started && !sorted.some((x) => x[1]);
  const tracking = (
    <>
      {' '}
      <section className="ops-panel">
        <h2>
          {title}
          <small>{t('近七天', 'Last 7 days', '7 ngày qua')}</small>
        </h2>
        {!max && (
          <p>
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
        {max > 0 && <>
        <div className="ops-key">
          <span>
            {t('總計', 'Total', 'Tổng')} <b>{total}</b>
          </span>
          <span>
            {complete} <b>{done}</b>
          </span>
        </div>
        <div className="ops-plot">
          {days.map((d) => (
            <button
              type="button"
              key={d.date}
              onClick={() => select(d.date)}
              aria-pressed={d === current}
              aria-label={d.date + ' ' + title + ' ' + d.total + ' ' + complete + ' ' + d.done}
            >
              <span>{d.total}</span>
              <i style={{ height: (max ? (100 * d.total) / max : 0) + '%' }}>
                <i style={{ height: (d.total ? (100 * d.done) / d.total : 0) + '%' }} />
              </i>
              <small>{d.date.slice(5).replace('-', '/')}</small>
            </button>
          ))}
        </div>
        <p aria-live="polite">
          {current.date} · {title} {current.total} · {complete} {current.done}
        </p>
        </>}
        <small>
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
        </small>
      </section>
      <section className="ops-panel staff-pending">
        <h2>
          {t('待辦與追蹤', 'Attention & follow-up', 'Cần theo dõi')}
          <small>
            {sorted.some((x) => x[1])
              ? t('有項目待追蹤', 'Follow up', 'Cần xử lý')
              : t('目前無待辦', 'All clear', 'Đã xong')}
          </small>
        </h2>
        {sorted.map(([label, n, path, hint]) => (
          <button type="button" className="ops-row" data-alert={n > 0} key={label} onClick={() => go(path)}>
            <span>
              {label}
              {n > 0 && <small>{hint}</small>}
            </span>
            <b>{n}</b>
            <span aria-hidden="true">›</span>
          </button>
        ))}
      </section>
    </>
  );
  const learning = (
    <>
      {' '}
      <section className="ops-panel">
        <h2>
          {t('適性學習進度', 'Adaptive progress', 'Tiến độ thích ứng')}
          <small>
            {data.plans} {t('項活動', 'sequences', 'chuỗi')}
          </small>
        </h2>
        {g.started ? (
          <>
            <div className="ops-progress">
              <div
                className="ops-ring"
                style={{ background: 'conic-gradient(var(--ops-blue) ' + pct + '%, var(--ops-soft) 0)' }}
              >
                <b>{pct}%</b>
              </div>
              <p>
                {t('完成後測 / 已完成前測', 'Post-tests / pre-tests', 'Hậu kiểm / tiền kiểm')}
                <strong>
                  {g.finished} / {g.started}
                </strong>
                <small>{t('每位學生每項活動計一次', 'Per learner per sequence', 'Mỗi người mỗi chuỗi')}</small>
              </p>
            </div>
            {measured > 0 && (
              <>
                <div className="ops-stack" aria-hidden="true">
                  {[g.up, g.same, g.down].map((v, i) => (
                    <i key={i} style={{ width: (100 * v) / measured + '%' }} />
                  ))}
                </div>
                <p>
                  CEFR · {t('進步', 'Up', 'Tăng')} {g.up} · {t('持平', 'Stable', 'Giữ nguyên')} {g.same} ·{' '}
                  {t('退步', 'Down', 'Giảm')} {g.down}
                </p>
                <small>
                  {t('比較前後測，排除需複核的歷程。', 'Reviewed pairs only.', 'Không tính bài cần kiểm tra.')}
                </small>
              </>
            )}
          </>
        ) : (
          <>
            <p>
              {t(
                '完成前測後，這裡會顯示後測完成率與程度變化。',
                'Post-test progress appears after the first pre-test.',
                'Tiến độ hiển thị sau bài đầu vào.',
              )}
            </p>
            {checks.map(([label, ok, key]) => (
              <button className="ops-row" type="button" key={label} onClick={() => go(key)}>
                <span>{label}</span>
                <b>{ok ? '✓' : t('前往', 'Open', 'Mở')}</b>›
              </button>
            ))}
          </>
        )}
        <button type="button" className="ops-link" onClick={() => go('results')}>
          {t('查看學生成績與歷程', 'View results and histories', 'Xem kết quả và quá trình')} →
        </button>
      </section>
      <section className="ops-panel">
        <h2>
          {writing
            ? t('考卷發布狀態', 'Assessment status', 'Trạng thái đề thi')
            : t('口說題庫分布', 'Speaking questions', 'Ngân hàng câu hỏi')}
          <small>
            {inventoryTotal} {writing ? t('份考卷', 'assessments', 'đề') : t('道題目', 'questions', 'câu')}
          </small>
        </h2>
        {Object.entries(inventory)
          .sort(([a], [b]) => (writing ? 0 : a.localeCompare(b)))
          .map(([key, n]) => (
            <div className="ops-bar" key={key}>
              <span>{inventoryLabels[key] ?? speakingExamName(key, locale)}</span>
              <i>
                <i style={{ width: (inventoryTotal ? (100 * n) / inventoryTotal : 0) + '%' }} />
              </i>
              <b>{n}</b>
            </div>
          ))}
        {!inventoryTotal && <p>{t('尚無資料', 'No data yet', 'Chưa có dữ liệu')}</p>}
        <button type="button" className="ops-link" onClick={() => go(writing ? 'exams' : 'tasks')}>
          {t('管理考卷與題庫', 'Manage assessments', 'Quản lý bài thi')} →
        </button>
      </section>
    </>
  );
  return (
    <div className="ops">
      <div className="ops-top">
        <b>
          {writing ? 'Writing' : 'Speaking'} ·{' '}
          {data.admin ? t('全站管理', 'Administrator', 'Quản trị') : t('我的班級', 'My classes', 'Lớp của tôi')}
        </b>
        <span>
          {new Date(data.asOf).toLocaleTimeString(locale, {
            timeZone: 'Asia/Taipei',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          })}{' '}
          UTC+8
        </span>
        {retry}
      </div>
      {warning}
      <div className="dashboard-grid ops-metrics">
        {cards.map(([label, value, target, note]) => (
          <button type="button" key={label} onClick={() => go(target)}>
            <span>{label}</span>
            <strong>{value.toLocaleString()}</strong>
            <small>{note}</small>
          </button>
        ))}
      </div>
      <div className="ops-columns">
        {showSetup ? (
          <>
            {learning}
            {tracking}
          </>
        ) : (
          <>
            {tracking}
            {learning}
          </>
        )}
      </div>
    </div>
  );
}
