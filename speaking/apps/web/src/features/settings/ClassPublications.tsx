import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { speakingExamName } from '@speakingwise/shared';
import { Button, ErrorState, LoadingState, StaffBadge, StaffDialog, StaffEmpty, StaffField } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';
import { StaffHeaderActions, staffDateTime } from './resultsKit';
import './staff-results.css';

interface Publication {
  snapshot?: { adviceLimit?: number; publishedAt?: string; rubricVersion?: string; tasks?: unknown[] };
  id: string;
  examId: string;
  maxRuns: number;
  feedbackLocale: 'ZH_TW' | 'EN' | 'VI' | null;
  active: boolean;
  exam: { name: string };
}
export function ClassPublications({
  classId,
  className,
  initialExamId = '',
  disabled,
}: {
  classId: string;
  className?: string;
  initialExamId?: string;
  disabled: boolean;
}) {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const userId = useSession((state) => state.user?.id);
  const publications = useQuery({
    queryKey: ['class-publications', userId, classId],
    queryFn: () => api.get<Publication[]>(`/teaching/classes/${classId}/publications`),
  });
  const exams = useQuery({
    queryKey: ['exams', userId],
    queryFn: () =>
      api.get<Array<{ id: string; name: string; classId?: string | null; sections?: { taskCount: number }[] }>>(
        '/exams',
      ),
  });
  const [examId, setExamId] = useState('');
  const [maxRuns, setMaxRuns] = useState(1);
  const [feedbackLocale, setFeedbackLocale] = useState('');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const text = (zh: string, en: string, vi: string) =>
    i18n.language.startsWith('vi') ? vi : i18n.language.startsWith('en') ? en : zh;
  const [editing, setEditing] = useState(false);
  const initialized = useRef(false);
  const available = exams.data?.filter((e) => !e.classId || e.classId === classId);
  const selected = available?.find((e) => e.id === examId);
  const taskCount = selected?.sections?.reduce((count, s) => count + s.taskCount, 0);
  const previous = publications.data?.find((item) => item.examId === examId);
  const version = (item?: Publication) => staffDateTime(item?.snapshot?.publishedAt);
  const scope = [
    taskCount !== undefined ? text('題數', 'Questions', 'Số câu') + ' ' + taskCount : '',
    previous && version(previous)
      ? text('上次發布', 'Previously published', 'Đã công bố') + ' ' + version(previous)
      : '',
  ]
    .filter(Boolean)
    .join(' · ');
  function choose(id: string) {
    const item = publications.data?.find((p) => p.examId === id);
    setExamId(id);
    setMaxRuns(item?.maxRuns ?? 1);
    setFeedbackLocale(item?.feedbackLocale ?? '');
    setActive(item?.active ?? true);
    setMessage('');
    setEditing(true);
  }
  useEffect(() => {
    if (!initialExamId || initialized.current || !exams.isSuccess || !publications.isSuccess || disabled) return;
    initialized.current = true;
    if (available?.some((e) => e.id === initialExamId)) choose(initialExamId);
    else {
      setFailed(true);
      setMessage(
        text(
          '此班級無法使用指定考卷，請重新選擇。',
          'Assessment unavailable for this class.',
          'Lớp này không thể sử dụng bài thi đã chọn.',
        ),
      );
    }
  }, [initialExamId, exams.isSuccess, publications.isSuccess, disabled]);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || busy || !publications.isSuccess || !exams.isSuccess) return;
    setBusy(true);
    setMessage('');
    setFailed(false);
    try {
      await api.post(`/teaching/classes/${classId}/publications`, {
        examId,
        maxRuns,
        feedbackLocale: feedbackLocale || null,
        active,
      });
      setMessage(t('publication.saved'));
      setEditing(false);
      await publications.refetch();
      await client.invalidateQueries({ queryKey: ['available-assessments'] });
    } catch {
      setFailed(true);
      setMessage(t('security.failed'));
    } finally {
      setBusy(false);
    }
  }
  const locale = i18n.resolvedLanguage;
  const languages: Record<string, string> = { ZH_TW: '繁體中文', EN: 'English', VI: 'Tiếng Việt' };
  const ready = publications.isSuccess && exams.isSuccess;
  const close = () => {
    setMessage('');
    setEditing(false);
  };
  const add = !disabled && (
    <Button disabled={!ready} onClick={() => choose('')}>
      {text('新增發布', 'Publish assessment', 'Công bố bài thi')}
    </Button>
  );
  const rows = publications.data ?? [];
  return (
    <section className="sr-pubs">
      <div className="sr-pubs__head">
        <p className="sr-note">{t('publication.help')}</p>
        {add && <StaffHeaderActions only="publications">{add}</StaffHeaderActions>}
      </div>
      {publications.isPending && <LoadingState label={t('common.loading')} />}
      {(publications.isError || exams.isError) && (
        <ErrorState
          title={t('common.error')}
          retryLabel={t('common.retry')}
          onRetry={() => {
            void publications.refetch();
            void exams.refetch();
          }}
        />
      )}
      {message && !editing && (
        <p role={failed ? 'alert' : 'status'} className="sr-notice" data-tone={failed ? 'danger' : 'success'}>
          {message}
        </p>
      )}
      {publications.isSuccess && rows.length === 0 && (
        <StaffEmpty
          title={text('這個班級還沒有發布測驗', 'Nothing published for this class yet', 'Lớp này chưa có bài thi được công bố')}
          description={disabled
            ? text('這個班級已停用，無法發布新的測驗。', 'This class is inactive, so nothing new can be published.', 'Lớp này đã ngừng hoạt động nên không thể công bố bài thi mới.')
            : text('發布後，本班學生就能在首頁開始測驗。', 'Once published, students of this class can start it from their home page.', 'Sau khi công bố, học sinh của lớp có thể bắt đầu từ trang chủ.')}
          action={!disabled && (
            <Button variant="outline" disabled={!ready} onClick={() => choose('')}>
              {text('新增發布', 'Publish assessment', 'Công bố bài thi')}
            </Button>
          )}
        />
      )}
      {rows.length > 0 && (
        <div className="staff-table-wrap">
          <table className="staff-table" data-narrow="rows">
            <thead>
              <tr>
                <th>{text('考卷', 'Assessment', 'Bài thi')}</th>
                <th>{text('狀態', 'Status', 'Trạng thái')}</th>
                <th>{text('發布時間', 'Published', 'Thời điểm công bố')}</th>
                <th className="staff-table__num">{text('可作答場次', 'Sessions', 'Số lượt')}</th>
                <th>{t('publication.feedbackLocale')}</th>
                {!disabled && <th><span className="staff-sr">{text('操作', 'Actions', 'Thao tác')}</span></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => {
                const name = speakingExamName(item.exam.name, locale);
                return (
                  <tr key={item.id}>
                    <td data-cell="name">{name}</td>
                    <td data-cell="status">
                      <StaffBadge tone={item.active ? 'success' : 'neutral'}>
                        {item.active ? text('開放中', 'Open', 'Đang mở') : text('已關閉', 'Closed', 'Đã đóng')}
                      </StaffBadge>
                    </td>
                    <td data-cell="fact" data-label={text('發布', 'Published', 'Công bố')} className="staff-num">{version(item)}</td>
                    <td data-cell="fact" data-label={text('場次', 'Sessions', 'Lượt')} className="staff-table__num">{item.maxRuns}</td>
                    <td>{item.feedbackLocale ? languages[item.feedbackLocale] : text('依學生偏好', 'Student preference', 'Theo học sinh')}</td>
                    {!disabled && (
                      <td data-cell="actions">
                        <button
                          type="button"
                          className="staff-btn staff-btn--quiet staff-btn--compact"
                          aria-label={t('manage.edit') + ' · ' + name}
                          onClick={() => choose(item.examId)}
                        >
                          {t('manage.edit')}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <StaffDialog
        open={editing && !disabled}
        title={previous
          ? text('編輯發布', 'Edit publication', 'Sửa công bố')
          : text('新增發布', 'Publish assessment', 'Công bố bài thi')}
        onClose={close}
        busy={busy}
        locale={locale}
        onSubmit={save}
        footer={
          <>
            <button type="button" className="staff-btn" disabled={busy} onClick={close}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="staff-btn staff-btn--primary" disabled={busy || !selected || !ready}>
              {previous
                ? text('儲存變更', 'Save changes', 'Lưu thay đổi')
                : text('發布給本班', 'Publish to this class', 'Công bố cho lớp này')}
            </button>
          </>
        }
      >
        <div className="staff-form">
          {className && (
            <dl className="staff-facts sr-pubs__facts">
              <div>
                <dt>{text('班級', 'Class', 'Lớp')}</dt>
                <dd>{className}</dd>
              </div>
            </dl>
          )}
          <StaffField label={text('考卷', 'Assessment', 'Bài thi')} htmlFor="publication-exam" required help={scope || undefined} locale={locale}>
            <select
              id="publication-exam"
              className="staff-input"
              required
              value={examId}
              disabled={busy}
              onChange={(event) => choose(event.target.value)}
            >
              <option value="">{t('publication.choose')}</option>
              {available?.map((exam) => (
                <option key={exam.id} value={exam.id}>
                  {speakingExamName(exam.name, locale)}
                </option>
              ))}
            </select>
          </StaffField>
          <div className="staff-form__row">
            <StaffField label={t('publication.maxRuns')} htmlFor="publication-runs" required locale={locale}>
              <input
                id="publication-runs"
                className="staff-input"
                type="number"
                inputMode="numeric"
                required
                min={1}
                max={100}
                value={maxRuns}
                disabled={busy}
                onChange={(event) => setMaxRuns(Number(event.target.value))}
              />
            </StaffField>
            <StaffField label={t('publication.feedbackLocale')} htmlFor="publication-language" locale={locale}>
              <select
                id="publication-language"
                className="staff-input"
                value={feedbackLocale}
                disabled={busy}
                onChange={(event) => setFeedbackLocale(event.target.value)}
              >
                <option value="">{t('publication.studentPreference')}</option>
                <option value="ZH_TW">繁體中文</option>
                <option value="EN">English</option>
                <option value="VI">Tiếng Việt</option>
              </select>
            </StaffField>
          </div>
          <label className="staff-field staff-field--inline">
            <input
              type="checkbox"
              className="staff-check"
              checked={active}
              disabled={busy}
              onChange={(event) => setActive(event.target.checked)}
            />
            {t('publication.active')}
          </label>
          <p className="staff-field__help">
            {t('sw.examPolicy')} {t('publication.help')}
          </p>
          {message && failed && (
            <p role="alert" className="staff-field__error">
              {message}
            </p>
          )}
        </div>
      </StaffDialog>
    </section>
  );
}
