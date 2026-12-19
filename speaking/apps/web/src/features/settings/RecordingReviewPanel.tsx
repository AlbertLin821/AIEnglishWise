import { useSearchParams } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, ErrorState, LoadingState, StaffBadge, StaffDialog, StaffEmpty, StaffField, StaffPager, usePagination } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';
import { StaffHeaderActions, pick, staffDateTime } from './resultsKit';
import './staff-results.css';

interface Review {
  id: string;
  createdAt: string;
  student: { name: string; email: string };
  events: Array<{ kind: string; at: string; evidence?: string }>;
}

// What the recorder logged, in words. Codes that are not listed are shown as they are.
const KINDS: Record<string, [string, string, string]> = {
  START: ['開始錄音', 'Recording started', 'Bắt đầu ghi âm'],
  STOP: ['停止錄音', 'Recording stopped', 'Dừng ghi âm'],
  DEVICE: ['錄音裝置變更', 'Recording device changed', 'Thiết bị ghi âm thay đổi'],
  CANCEL: ['取消錄音', 'Recording cancelled', 'Hủy ghi âm'],
  ROLE: ['切換發言者', 'Speaker changed', 'Đổi người nói'],
  SUSPEND: ['錄音中斷', 'Recording interrupted', 'Ghi âm bị gián đoạn'],
  RESUME: ['恢復錄音', 'Recording resumed', 'Tiếp tục ghi âm'],
  REVIEW: ['已審查', 'Reviewed', 'Đã xem xét'],
};
const EVIDENCE: Record<string, [string, string, string]> = {
  'track-ended': ['麥克風訊號中斷', 'Microphone signal ended', 'Mất tín hiệu micro'],
  'recorder-error': ['錄音程式發生錯誤', 'The recorder reported an error', 'Trình ghi âm báo lỗi'],
  'permission-revoked': ['麥克風權限被收回', 'Microphone permission was withdrawn', 'Quyền micro bị thu hồi'],
  unknown: ['原因不明', 'Cause unknown', 'Không rõ nguyên nhân'],
};

export function RecordingReviewPanel() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage;
  const text = (zh: string, en: string, vi: string) => pick(locale, zh, en, vi);
  const user = useSession((state) => state.user);
  const query = useQuery({
    queryKey: ['recording-reviews', user?.id, user?.role],
    queryFn: () => api.get<Review[]>('/recording-runs/review'),
  });
  const [reason, setReason] = useState<Record<string, string>>({});
  const [params, setParams] = useSearchParams();
  const selected = params.get('case');
  function choose(id?: string) {
    const next = new URLSearchParams(params);
    if (id) next.set('case', id);
    else next.delete('case');
    setParams(next);
  }
  const rows = query.data ?? [];
  const paging = usePagination(rows, 25);
  const selectedIndex = selected ? rows.findIndex((row) => row.id === selected) : -1;
  useEffect(() => {
    // A case opened from a link may sit on a later page.
    if (selectedIndex >= 0) paging.setPage(Math.floor(selectedIndex / 25) + 1);
  }, [selectedIndex]);
  useEffect(() => {
    if (selected && query.isSuccess) document.getElementById('case-' + selected)?.focus();
  }, [selected, query.isSuccess, paging.page]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [decision, setDecision] = useState<{ id: string; refund: boolean } | null>(null);
  const deciding = decision ? rows.find((row) => row.id === decision.id) : undefined;
  async function resolve(id: string, refund: boolean) {
    const row = rows.find((r) => r.id === id);
    if (!row || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.post(`/recording-runs/${id}/review`, { refund, reason: reason[id] });
      setDecision(null);
      await query.refetch();
      choose();
    } catch {
      setDecision(null);
      setError(t('common.error'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="sr-review">
      <p className="sr-note">
        {text(
          '考試錄音中斷且需要老師判定時，會列在這裡。確認是裝置問題，就回補學生 1 次錄音。',
          'Exam recordings that were interrupted and need a teacher’s decision are listed here. When the device was at fault, give the student the take back.',
          'Các bản ghi bài thi bị gián đoạn và cần giáo viên quyết định sẽ hiện ở đây. Nếu do thiết bị, hãy hoàn lại 1 lượt ghi cho học sinh.',
        )}
      </p>
      <StaffHeaderActions only="review">
        <Button variant="outline" disabled={busy || query.isFetching} onClick={() => void query.refetch()}>
          {t('security.refresh')}
        </Button>
      </StaffHeaderActions>
      {query.isPending && <LoadingState label={t('common.loading')} />}
      {query.isError && (
        <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />
      )}
      {error && (
        <p role="alert" className="sr-notice" data-tone="danger">
          {error}
        </p>
      )}
      {selected && query.data && selectedIndex < 0 && (
        <div role="status" className="sr-notice">
          {text('找不到這筆待審查的錄音，可能已經處理完了。', 'This recording is no longer waiting for review. It may already be closed.', 'Không tìm thấy bản ghi này. Có thể đã được xử lý.')}
          <button type="button" className="staff-btn staff-btn--quiet staff-btn--compact" onClick={() => choose()}>
            {text('查看全部', 'Show all', 'Xem tất cả')}
          </button>
        </div>
      )}
      {query.isSuccess && rows.length === 0 && (
        <StaffEmpty
          title={text('目前沒有待審查的錄音', 'No recordings are waiting for review', 'Không có bản ghi nào chờ xem xét')}
          description={text(
            '學生考試時錄音被中斷，而系統無法判定原因，才會出現在這裡。',
            'A recording appears here when it was interrupted during an exam and the cause could not be determined.',
            'Bản ghi chỉ xuất hiện ở đây khi bị gián đoạn trong bài thi và hệ thống không xác định được nguyên nhân.',
          )}
        />
      )}
      {rows.length > 0 && (
        <ul className="staff-list sr-cases">
          {paging.pageItems.map((row) => {
            const open = row.id === selected;
            const value = reason[row.id] ?? '';
            const short = value.trim().length < 4;
            return (
              <li key={row.id} data-open={open || undefined}>
                <div className="sr-cases__row">
                  <button
                    type="button"
                    disabled={busy}
                    id={'case-' + row.id}
                    className="sr-row__open sr-cases__name"
                    aria-expanded={open}
                    aria-controls={'case-panel-' + row.id}
                    onClick={() => choose(open ? undefined : row.id)}
                  >
                    {row.student.name}
                  </button>
                  <StaffBadge tone="warn">{text('待審查', 'To review', 'Chờ xem xét')}</StaffBadge>
                  <time className="sr-cases__time" dateTime={row.createdAt}>{staffDateTime(row.createdAt)}</time>
                  <button
                    type="button"
                    disabled={busy}
                    className="staff-btn staff-btn--quiet staff-btn--compact staff-only-wide"
                    tabIndex={-1}
                    aria-hidden="true"
                    onClick={() => choose(open ? undefined : row.id)}
                  >
                    {open ? text('收合', 'Close', 'Thu gọn') : text('審查', 'Review', 'Xem xét')}
                  </button>
                </div>
                {open && (
                  <div className="sr-cases__panel" id={'case-panel-' + row.id}>
                    <h3 className="sr-detail__label">{text('錄音紀錄', 'Recorder log', 'Nhật ký ghi âm')}</h3>
                    {row.events.length === 0 ? (
                      <p className="sr-detail__muted">{text('沒有錄音紀錄。', 'No recorder log.', 'Không có nhật ký ghi âm.')}</p>
                    ) : (
                      <ol className="sr-cases__events">
                        {row.events.map((e, i) => (
                          <li key={i}>
                            <time dateTime={e.at}>{staffDateTime(e.at)}</time>
                            <span>
                              {KINDS[e.kind] ? text(...KINDS[e.kind]!) : e.kind}
                              {e.evidence && (
                                <small> {EVIDENCE[e.evidence] ? text(...EVIDENCE[e.evidence]!) : e.evidence}</small>
                              )}
                            </span>
                          </li>
                        ))}
                      </ol>
                    )}
                    <StaffField
                      label={t('recording.reviewReason')}
                      htmlFor={`review-${row.id}`}
                      required
                      locale={locale}
                    >
                      <input
                        id={`review-${row.id}`}
                        className="staff-input"
                        value={value}
                        maxLength={500}
                        onChange={(event) => setReason((current) => ({ ...current, [row.id]: event.target.value }))}
                      />
                    </StaffField>
                    <div className="sr-cases__actions">
                      <Button variant="outline" disabled={busy || short} onClick={() => setDecision({ id: row.id, refund: false })}>
                        {t('recording.noRefund')}
                      </Button>
                      <Button disabled={busy || short} onClick={() => setDecision({ id: row.id, refund: true })}>
                        {t('recording.refund')}
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <StaffPager {...paging.pager} locale={locale} />
      <StaffDialog
        open={Boolean(decision && deciding)}
        title={text('確認審查結果', 'Confirm the decision', 'Xác nhận kết quả xem xét')}
        onClose={() => setDecision(null)}
        busy={busy}
        locale={locale}
        footer={
          <>
            <button type="button" className="staff-btn" disabled={busy} onClick={() => setDecision(null)}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="staff-btn staff-btn--primary"
              disabled={busy}
              onClick={() => decision && void resolve(decision.id, decision.refund)}
            >
              {text('確認結案', 'Confirm and close', 'Xác nhận và đóng')}
            </button>
          </>
        }
      >
        {decision && deciding && (
          <dl className="staff-facts">
            <div>
              <dt>{text('學生', 'Student', 'Học sinh')}</dt>
              <dd>{deciding.student.name}</dd>
            </div>
            <div>
              <dt>{text('決定', 'Decision', 'Quyết định')}</dt>
              <dd>{t(decision.refund ? 'recording.refund' : 'recording.noRefund')}</dd>
            </div>
            <div>
              <dt>{text('處理原因', 'Reason', 'Lý do')}</dt>
              <dd>{reason[decision.id]}</dd>
            </div>
          </dl>
        )}
      </StaffDialog>
    </section>
  );
}
