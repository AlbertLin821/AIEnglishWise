import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { speakingExamName, speakingTaskTitle } from '@speakingwise/shared';
import { Link } from 'react-router-dom';
import { Button, EmptyState, ErrorState, LoadingState, cn } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { speakingCreditMessage } from '../../lib/speakingCreditError';
import { useSession } from '../../lib/session';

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
  if (status === 'FAILED') return 'bg-danger-light text-danger';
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
export function MonitorRow({ row, incidents, locale, states, label }: MonitorRowProps) {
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
    <li className="col-span-full grid grid-cols-subgrid items-center gap-y-1 py-3">
      <span className="col-span-full min-w-0 break-words sm:col-span-1">
        {row.name} · {row.task}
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
      <time dateTime={row.date} className="justify-self-end text-sm whitespace-nowrap tabular-nums">
        {new Date(row.date).toLocaleString(locale, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })}
      </time>
      {incidents && row.status === 'REVIEW_REQUIRED' && (
        <Link className="col-span-full justify-self-start text-brand underline sm:col-span-1" to={'?section=review&case=' + encodeURIComponent(row.id)}>
          {t('recording.review')}
        </Link>
      )}
      {row.reason && <span className="col-span-full">{row.reason}</span>}
      {failed && query.isFetching && <p role="status" className="col-span-full text-sm">{t('common.loading')}</p>}
      {answered && (
        <div className="col-span-full flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <p role="status">{explanation}</p>
          <Link className="inline-flex min-h-11 items-center rounded-md border border-line px-3 font-medium text-brand" to={'?' + result}>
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
  const priority = (r: Row) =>
    ['FAILED', 'REVIEW_REQUIRED'].includes(r.status) ? 0 : r.status === 'SCORED' ? 2 : 1;
  const rows = (query.data ?? [])
    .map(row => ({
      ...row,
      original: row,
      task: speakingTaskTitle(row.task, locale),
      exam: row.exam && speakingExamName(row.exam, locale),
    }))
    .filter((r) =>
      [r.name, r.task, r.className, r.exam].join(' ').toLowerCase().includes(term.trim().toLowerCase()),
    )
    .sort((a, b) => priority(a) - priority(b));
  const failed = rows.filter(row => row.status === 'FAILED');
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <p>
          {incidents
            ? label(
                '最近 100 筆暫停或待審查的考試錄音',
                'Latest 100 suspended or flagged exam recordings',
                '100 bản ghi thi tạm dừng hoặc cần kiểm tra mới nhất',
              )
            : label(
                '最近 100 筆錄音的轉錄與評分狀態',
                'Transcription and scoring for the latest 100 recordings',
                'Trạng thái của 100 bản ghi mới nhất',
              )}
        </p>
        <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>
          {t('security.refresh')}
        </Button>
        {incidents && (
          <Link className="inline-flex min-h-11 items-center rounded-md bg-brand px-4 font-medium text-white" to="?section=review">
            {t('recording.review')}
          </Link>
        )}
      </div>
      <label className="staff-select">
        {incidents
          ? label('搜尋學生或題目', 'Search student or task', 'Tìm học sinh hoặc câu hỏi')
          : label('搜尋班級、考卷或學生', 'Search class, assessment or student', 'Tìm lớp, bài thi hoặc học sinh')}
        <input
          placeholder={label('輸入姓名或題目關鍵字', 'Enter a name or task keyword', 'Nhập tên hoặc từ khóa')}
          type="search"
          className="h-11 rounded-md border border-line px-3"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </label>
      {query.isLoading && <LoadingState label={t('common.loading')} />}
      {query.isError && (
        <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />
      )}
      {query.isSuccess && rows.length === 0 && <EmptyState title={t('common.empty')} />}
      {!incidents && failed.length > 0 && <div className="rounded-md border border-line bg-slate-050 p-4">
        <p className="font-semibold text-danger">{states.FAILED} · {failed.length} / {rows.length}</p>
        <p className="mt-1 text-sm">{label(
          '請先核對錄音。若作答頁提供重試，請學生本人從學習紀錄操作。管理員無法代為重送。',
          'Check the recording first. Only the student can retry from their history if the option is available.',
          'Kiểm tra bản ghi trước. Chỉ học sinh mới có thể thử lại trong lịch sử nếu có nút thử lại.',
        )}</p>
      </div>}
      {/* The status column sits where the widest status needs it, the same for every row. */}
      <ul className={cn('grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 divide-y divide-line', incidents ? 'sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]' : 'sm:grid-cols-[minmax(0,1fr)_auto_auto]')}>
        {rows.map((row) => (
          <MonitorRow key={row.id} row={row} incidents={incidents} locale={locale} states={states} label={label} />
        ))}
      </ul>
    </section>
  );
}
