import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Button, EmptyState, ErrorState, LoadingState } from '@speakingwise/ui';
import { api } from '../../lib/api';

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
    .filter((r) =>
      [r.name, r.task, r.className, r.exam].join(' ').toLowerCase().includes(term.trim().toLowerCase()),
    )
    .sort((a, b) => priority(a) - priority(b));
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
          <Link className="text-brand underline" to="?section=review">
            {t('recording.review')}
          </Link>
        )}
      </div>
      <label className="staff-select">
        {incidents
          ? label('搜尋學生或題目', 'Search student or task', 'Tìm học sinh hoặc câu hỏi')
          : label('搜尋班級、考卷或學生', 'Search class, assessment or student', 'Tìm lớp, bài thi hoặc học sinh')}
        <input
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
      <ul className="divide-y divide-line">
        {rows.map((row) => (
          <li key={row.id} className="flex flex-wrap justify-between gap-3 py-3">
            <span>
              {row.name} · {row.task}
              <small className="block">{[row.className, row.exam].filter(Boolean).join(' / ')}</small>
            </span>
            <span>
              {states[row.status] ?? row.status} {row.reason}
            </span>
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
