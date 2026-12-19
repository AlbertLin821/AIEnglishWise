import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { speakingExamName, speakingTaskTitle } from '@speakingwise/shared';
import { Link } from 'react-router-dom';
import { Button, ErrorState, LoadingState, StaffEmpty, StaffPager, cn, usePagination } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { speakingCreditMessage } from '../../lib/speakingCreditError';
import { useSession } from '../../lib/session';
import { StaffHeaderActions, staffDateTime } from './resultsKit';
import './staff-results.css';

type Row = {
  id: string;
  date: string;
  name: string;
  task: string;
  status: string;
  reason?: string;
  className?: string;
  exam?: string;
};

type Candidate = {id: string; status: string; user: { name: string }; task: { title: string }};
type Recording = {id: string; status: string; error: string | null; transcript: unknown};

// The monitor identifies recordings, whereas class results identify attempts.
// Names only narrow the search. Link a record only after verifying the recording ID.
async function locateFailure(row: Row) {
  const rooms = await api.get<Array<{ id: string; name: string }>>('/teaching/classes?includeDeleted=true');
  const matching = rooms.filter(room => room.name === row.className);
  if (matching.length !== 1) return null;
  const room = matching[0]!;
  const path = '/teaching/classes/' + encodeURIComponent(room.id);
  const {items} = await api.get<{items: Candidate[]}>(path + '/results?history=all');
  const candidates = items.filter(item => item.user.name === row.name && item.task.title === row.task && item.status === 'FAILED');
  for (const item of candidates.slice(0, 5)) {
    const detail = await api.get<{recordings: Recording[]}>(path + '/attempts/' + encodeURIComponent(item.id));
    const recording = detail.recordings.find(file => file.id === row.id);
    if (recording) return {recording, room, attempt: item.id};
  }
  return {room, recording: null, attempt: null};
}

export type MonitorItem = Row & { original: Row };

type Label = (zh: string, en: string, vi: string) => string;

const PILL = 'badge inline-grid border border-transparent font-semibold whitespace-nowrap';

function tone(status: string) {
  if (status === 'FAILED') return 'badge-danger';
  if (status === 'SCORED') return 'badge-success';
  return ['SUSPENDED', 'REVIEW_REQUIRED'].includes(status) ? 'badge-warning' : 'badge-secondary';
}

interface MonitorRowProps {
  row: MonitorItem;
  incidents: boolean;
  locale: string;
  states: Record<string, string>;
  label: Label;
}

/**
 * One recording. The list is a grid and each row takes its columns from it (subgrid), so the
 * statuses and the times line up down the page however long the names are.
 */
export function MonitorRow({ row, incidents, states, label }: MonitorRowProps) {
  const { t } = useTranslation();
  const user = useSession(state => state.user?.id);
  const failed = row.status === 'FAILED' && !incidents;
  const [requested, setRequested] = useState(false);
  const query = useQuery({
    queryKey: ['monitor-recording', user, row.id],
    queryFn: () => locateFailure(row.original),
    enabled: failed && requested,
    retry: false,
  });
  const file = query.data?.recording;
  const code = file?.error;
  const credit = speakingCreditMessage(code);
  const result = new URLSearchParams({section: 'results'});
  if (query.data?.room) result.set('class', query.data.room.id);
  if (query.data?.attempt) result.set('attempt', query.data.attempt);
  const explanation = !file ? label('未能核對這筆錄音，請依班級、題目與時間查閱成績。','No exact recording match. Check results by class, task and time.','Không xác định được bản ghi. Kiểm tra kết quả theo lớp, bài và thời gian.')
    : file.status !== 'FAILED' ? label('狀態已變更，請重新整理。','Status changed. Refresh the list.','Trạng thái đã thay đổi. Hãy làm mới.')
    : credit ? t(credit)
    : ['BLANK','TOO_SHORT','NO_VALID_ANSWER'].includes(code ?? '') ? t('cafp.invalid')
    : code === 'AI_UNAVAILABLE' ? t('cafp.unavailable')
    : file.transcript ? label('已有逐字稿，評分未完成。','Transcript available. Scoring did not finish.','Đã có bản chép lời. Chưa chấm điểm xong.')
    : label('未取得逐字稿，請先核對錄音。','No transcript available. Check the audio first.','Chưa có bản chép lời. Hãy kiểm tra âm thanh.');
  const status = states[row.status] ?? row.status;
  const ask = label('查詢原因', 'Check the reason', 'Xem nguyên nhân');
  // The reason is looked up by class, so a recording without one has nothing to ask.
  const canAsk = failed && Boolean(row.original.className) && (!requested || query.isError) && !query.isFetching;
  const answered = failed && !query.isFetching && (!row.original.className || requested);
  return (
    <li className="sr-mon__row col-span-full grid grid-cols-subgrid items-center gap-y-1">
      <span className="sr-mon__name col-span-full min-w-0 break-words sm:col-span-1">
        <strong>{row.name}</strong> · {row.task}
        <small className="block">{[row.className, row.exam].filter(Boolean).join(' / ')}</small>
      </span>
      <span data-cell="status" className="justify-self-start">
        {canAsk ? (
          // The status is the button: it names the state at rest and the action under the pointer or
          // on focus. Both wordings share one cell, so the width stays put. A touch screen has no
          // pointer to rest, so it shows both.
          <button
            type="button"
            aria-label={status + label('，', ', ', ', ') + ask}
            className="group inline-flex min-h-11 cursor-pointer items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            onClick={() => (requested ? void query.refetch() : setRequested(true))}
          >
            <span className={cn(PILL, tone('FAILED'), 'group-hover:border-brand group-hover:bg-white group-hover:text-brand group-focus-visible:border-brand group-focus-visible:bg-white group-focus-visible:text-brand [@media(hover:none)]:flex [@media(hover:none)]:gap-2')}>
              <span data-rest className="[grid-area:1/1] group-hover:invisible group-focus-visible:invisible">{status}</span>
              <span data-act className="invisible [grid-area:1/1] group-hover:visible group-focus-visible:visible [@media(hover:none)]:visible [@media(hover:none)]:underline">{ask}</span>
            </span>
          </button>
        ) : (
          <span className={cn(PILL, tone(row.status))}>{status}</span>
        )}
      </span>
      <time dateTime={row.date} className="sr-mon__time justify-self-end whitespace-nowrap tabular-nums">
        {staffDateTime(row.date)}
      </time>
      {incidents && row.status === 'REVIEW_REQUIRED' && (
        <Link className="staff-btn staff-btn--quiet staff-btn--compact col-span-full justify-self-start sm:col-span-1 sm:justify-self-end" to={'?section=review&case=' + encodeURIComponent(row.id)}>
          {label('審查', 'Review', 'Xem xét')}
        </Link>
      )}
      {row.reason && <span className="sr-mon__reason col-span-full">{row.reason}</span>}
      {failed && query.isFetching && <p role="status" className="sr-mon__reason col-span-full">{t('common.loading')}</p>}
      {answered && (
        <div className="sr-mon__answer col-span-full">
          <p role="status">{explanation}</p>
          <Link className="staff-btn staff-btn--quiet staff-btn--compact" to={'?' + result}>
            {file ? t('progress.view') : label('查閱學生成績', 'Check student results', 'Xem kết quả học sinh')}
          </Link>
        </div>
      )}
    </li>
  );
}

export function StaffMonitor({ incidents, locale }: { incidents: boolean; locale: string }) {
  const { t } = useTranslation();
  const label = (zh: string, en: string, vi: string) => (locale === 'vi' ? vi : locale === 'en' ? en : zh);
  const endpoint = incidents ? 'incidents' : 'grading-progress';
  const query = useQuery({
    queryKey: ['staff-monitor', endpoint],
    queryFn: () => api.get<Row[]>('/teaching/' + endpoint),
    refetchInterval: 30000,
  });
  const states: Record<string, string> = {
    FAILED: label('處理失敗', 'Failed', 'Lỗi'),
    UPLOADED: label('等待轉錄', 'Awaiting transcription', 'Chờ phiên âm'),
    TRANSCRIBING: label('轉錄中', 'Transcribing', 'Đang phiên âm'),
    TRANSCRIBED: label('已轉錄', 'Transcribed', 'Đã phiên âm'),
    SCORING: label('等待評分結果', 'Awaiting score', 'Chờ điểm'),
    SCORED: label('已評分', 'Scored', 'Đã chấm'),
    SUSPENDED: label('錄音暫停', 'Suspended', 'Tạm dừng'),
    REVIEW_REQUIRED: label('待審查', 'Review required', 'Chờ kiểm tra'),
  };
  const [term, setTerm] = useState('');
  const [group, setGroup] = useState('');
  // The status filter offers what a person looks for, not every step of the pipeline.
  const groups: Array<[string, string, string[]]> = incidents
    ? [
        ['review', states.REVIEW_REQUIRED!, ['REVIEW_REQUIRED']],
        ['suspended', states.SUSPENDED!, ['SUSPENDED']],
      ]
    : [
        ['failed', states.FAILED!, ['FAILED']],
        ['running', label('處理中', 'In progress', 'Đang xử lý'), ['UPLOADED', 'TRANSCRIBING', 'TRANSCRIBED', 'SCORING']],
        ['done', states.SCORED!, ['SCORED']],
      ];
  const wanted = groups.find(([key]) => key === group)?.[2];
  const priority = (r: Row) =>
    ['FAILED', 'REVIEW_REQUIRED'].includes(r.status) ? 0 : r.status === 'SCORED' ? 2 : 1;
  const all = (query.data ?? []).map(row => ({
    ...row,
    original: row,
    task: speakingTaskTitle(row.task, locale),
    exam: row.exam && speakingExamName(row.exam, locale),
  }));
  const rows = all
    .filter((r) =>
      [r.name, r.task, r.className, r.exam].join(' ').toLowerCase().includes(term.trim().toLowerCase()),
    )
    .filter((r) => !wanted || wanted.includes(r.status))
    .sort((a, b) => priority(a) - priority(b));
  const failed = all.filter(row => row.status === 'FAILED');
  const paging = usePagination(rows, 25);
  useEffect(() => paging.setPage(1), [term, group]);
  const filtered = Boolean(term.trim() || group);
  const clear = () => {
    setTerm('');
    setGroup('');
  };
  return (
    <section className="sr-mon">
      <p className="sr-note">
        {incidents
          ? label(
              '最近 100 筆暫停或待審查的考試錄音。',
              'The latest 100 suspended or flagged exam recordings.',
              '100 bản ghi thi tạm dừng hoặc cần kiểm tra mới nhất.',
            )
          : label(
              '最近 100 筆錄音的轉錄與評分狀態，每 30 秒更新一次。',
              'Transcription and scoring for the latest 100 recordings, refreshed every 30 seconds.',
              'Trạng thái phiên âm và chấm điểm của 100 bản ghi mới nhất, cập nhật mỗi 30 giây.',
            )}
      </p>
      <StaffHeaderActions>
        {incidents && (
          <Link className="staff-btn staff-btn--quiet" to="?section=review">
            {label('前往錄音審查', 'Go to recording review', 'Đến mục xem xét bản ghi')}
          </Link>
        )}
        <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>
          {t('security.refresh')}
        </Button>
      </StaffHeaderActions>
      <div className="staff-toolbar">
        <label className="staff-toolbar__field staff-toolbar__field--search">
          {incidents
            ? label('搜尋學生或題目', 'Search student or task', 'Tìm học sinh hoặc câu hỏi')
            : label('搜尋班級、考卷或學生', 'Search class, assessment or student', 'Tìm lớp, bài thi hoặc học sinh')}
          <input
            placeholder={label('輸入姓名或題目關鍵字', 'Enter a name or task keyword', 'Nhập tên hoặc từ khóa')}
            type="search"
            className="staff-input"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </label>
        <label className="staff-toolbar__field">
          {label('狀態', 'Status', 'Trạng thái')}
          <select className="staff-input" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">{label('全部', 'All', 'Tất cả')}</option>
            {groups.map(([key, name, list]) => (
              <option key={key} value={key}>
                {name} ({all.filter((row) => list.includes(row.status)).length})
              </option>
            ))}
          </select>
        </label>
        {filtered && (
          <button type="button" className="staff-btn staff-btn--quiet" onClick={clear}>
            {label('清除篩選', 'Clear filters', 'Xóa bộ lọc')}
          </button>
        )}
      </div>
      {query.isLoading && <LoadingState label={t('common.loading')} />}
      {query.isError && (
        <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />
      )}
      {query.isSuccess && rows.length === 0 && (filtered ? (
        <StaffEmpty
          title={label('沒有符合條件的紀錄', 'No matching records', 'Không có bản ghi phù hợp')}
          description={label('換個關鍵字，或清除篩選。', 'Try another keyword, or clear the filters.', 'Hãy thử từ khóa khác hoặc xóa bộ lọc.')}
          action={<button type="button" className="staff-btn" onClick={clear}>{label('清除篩選', 'Clear filters', 'Xóa bộ lọc')}</button>}
        />
      ) : incidents ? (
        <StaffEmpty
          title={label('目前沒有考場異常', 'No exam incidents', 'Không có sự cố phòng thi')}
          description={label(
            '學生考試時錄音被暫停或需要審查，就會列在這裡。',
            'Exam recordings that were suspended or need a review are listed here.',
            'Các bản ghi thi bị tạm dừng hoặc cần xem xét sẽ hiện ở đây.',
          )}
        />
      ) : (
        <StaffEmpty
          title={label('還沒有錄音紀錄', 'No recordings yet', 'Chưa có bản ghi')}
          description={label(
            '學生交出錄音後，轉錄與評分的進度會列在這裡。',
            'Once students hand in recordings, their transcription and scoring progress is listed here.',
            'Khi học sinh nộp bản ghi, tiến độ phiên âm và chấm điểm sẽ hiện ở đây.',
          )}
        />
      ))}
      {!incidents && failed.length > 0 && rows.length > 0 && <div className="sr-notice sr-notice--block" data-tone="danger">
        <p className="sr-notice__title">{states.FAILED} · {failed.length} / {all.length}</p>
        <p>{label(
          '請先核對錄音。若作答頁提供重試，請學生本人從學習紀錄操作。管理員無法代為重送。',
          'Check the recording first. Only the student can retry from their history if the option is available.',
          'Kiểm tra bản ghi trước. Chỉ học sinh mới có thể thử lại trong lịch sử nếu có nút thử lại.',
        )}</p>
      </div>}
      {/* The status column sits where the widest status needs it, the same for every row. */}
      {rows.length > 0 && (
        <ul className={cn('sr-mon__list grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 divide-y divide-line', incidents ? 'sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]' : 'sm:grid-cols-[minmax(0,1fr)_auto_auto]')}>
          {paging.pageItems.map((row) => (
            <MonitorRow key={row.id} row={row} incidents={incidents} locale={locale} states={states} label={label} />
          ))}
        </ul>
      )}
      <StaffPager {...paging.pager} locale={locale} />
    </section>
  );
}
