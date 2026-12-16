import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { speakingExamName, speakingTaskTitle } from '@speakingwise/shared';
import { Link } from 'react-router-dom';
import { Button, EmptyState, ErrorState, LoadingState } from '@speakingwise/ui';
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

function FailureDetails({row, label}: {row: Row; label: (zh: string, en: string, vi: string) => string}) {
  const { t } = useTranslation();
  const user = useSession(state => state.user?.id);
  const [requested, setRequested] = useState(false);
  const query = useQuery({
    queryKey: ['monitor-recording', user, row.id],
    queryFn: () => locateFailure(row),
    enabled: requested,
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
  return <div className="flex max-w-md flex-col items-start gap-2 text-sm">
    {row.className && (!requested || query.isError) && <Button variant="outline" disabled={query.isFetching}
      onClick={() => requested ? void query.refetch() : setRequested(true)}>
      {label('查詢失敗原因','Check failure details','Xem nguyên nhân lỗi')}
    </Button>}
    {query.isFetching && <p role="status">{t('common.loading')}</p>}
    {(!row.className || (requested && !query.isFetching)) && <>
      <p role="status">{explanation}</p>
      <Link className="inline-flex min-h-11 items-center rounded-md border border-line px-3 font-medium text-brand" to={'?' + result}>
        {file ? t('progress.view') : label('查閱學生成績', 'Check student results', 'Xem kết quả học sinh')}
      </Link>
    </>}
  </div>;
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
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap justify-between gap-3 py-3">
            <span>
              {row.name} · {row.task}
              <small className="block">{[row.className, row.exam].filter(Boolean).join(' / ')}</small>
            </span>
            {/* The failure-details button sits on the same line as the status badge. */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className={row.status === 'FAILED' ? 'rounded-md bg-danger-light px-2 py-1 font-semibold text-danger' : 'font-medium'}>
                {states[row.status] ?? row.status}
              </span>
              {row.status === 'FAILED' && !incidents && (
                <FailureDetails row={row.original} label={label} />
              )}
              {row.reason && <span className="basis-full">{row.reason}</span>}
            </div>
            {incidents && row.status === 'REVIEW_REQUIRED' && (
              <Link className="text-brand underline" to={'?section=review&case=' + encodeURIComponent(row.id)}>
                {t('recording.review')}
              </Link>
            )}
            <time dateTime={row.date}>{new Date(row.date).toLocaleString(locale)}</time>
          </li>
        ))}
      </ul>
    </section>
  );
}
