import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { speakingExamName } from '@speakingwise/shared';
import { Button, ConfirmDialog, Field, StaffDialog, StaffField } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';

export interface ManagedBank {
  id: string;
  name: string;
  type: string;
  classId: string | null;
  schoolName: string;
  folderName: string;
  scopeClass?: { name: string } | null;
}

/** What the row menu of an assessment can open: its details, a copy, or the archive confirmation. */
export type BankAction = 'edit' | 'copy' | 'archive';

/**
 * One assessment action as a dialog, opened from the row menu of the assessment list. Mount it with a
 * key of the assessment and the action, so the fields start from the saved values each time.
 */
export function BankActions({ bank, action, onClose, onDone }: {
  bank: ManagedBank;
  action: BankAction;
  onClose: () => void;
  /** Called after the server accepted the change, with the line to show above the list. */
  onDone: (message: string) => void;
}) {
  const { t, i18n } = useTranslation(),
    actor = useSession((state) => state.user),
    client = useQueryClient();
  const locale = i18n.resolvedLanguage;
  const label = (zh: string, en: string, vi: string) => (locale === 'vi' ? vi : locale === 'en' ? en : zh);
  const classes = useQuery({
    queryKey: ['bank-classes', actor?.id],
    queryFn: () => api.get<Array<{ id: string; name: string }>>('/teaching/classes'),
    enabled: action === 'copy',
  });
  const [target, setTarget] = useState(''),
    [name, setName] = useState(bank.name),
    [school, setSchool] = useState(bank.schoolName),
    [folder, setFolder] = useState(bank.folderName);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState('');
  const shownName = speakingExamName(bank.name, locale);
  async function execute(kind: 'save' | 'copy' | 'archive') {
    if (busy) return;
    setBusy(true);
    setMessage('');
    const input = { name, schoolName: school, folderName: folder };
    const key = `bank-copy:${bank.id}:${target}:${JSON.stringify(input)}`;
    try {
      if (kind === 'copy') {
        const requestId = sessionStorage.getItem(key) || crypto.randomUUID();
        sessionStorage.setItem(key, requestId);
        await api.post(`/teaching/exams/${bank.id}/copy`, { ...input, classId: target || null, requestId });
        sessionStorage.removeItem(key);
      } else if (kind === 'archive') {
        await api.delete(`/teaching/exams/${bank.id}`);
      } else await api.patch(`/teaching/exams/${bank.id}`, input);
      await client.invalidateQueries({ queryKey: ['manage-exams'] });
      await client.invalidateQueries({ queryKey: ['manage-tasks'] });
      await client.invalidateQueries({ queryKey: ['exams'] });
      onDone(
        kind === 'copy'
          ? label(`已複製「${shownName}」`, `Copied "${shownName}"`, `Đã sao chép "${shownName}"`)
          : kind === 'archive'
            ? label(`已封存「${shownName}」`, `Archived "${shownName}"`, `Đã lưu trữ "${shownName}"`)
            : t('manage.saved'),
      );
      onClose();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  }
  const failure = message && <p role="alert" className="staff-field__error">{message}</p>;
  const fields = (
    <>
      <Field
        label={t('manage.name')}
        value={name === bank.name ? shownName : name}
        maxLength={120}
        required
        disabled={busy}
        onChange={(event) => setName(event.target.value)}
      />
      <Field
        label={t('bank.school')}
        value={school}
        maxLength={120}
        disabled={busy}
        onChange={(event) => setSchool(event.target.value)}
      />
      <Field
        label={t('bank.folder')}
        value={folder}
        maxLength={120}
        disabled={busy}
        hint={t('bank.aclHelp')}
        onChange={(event) => setFolder(event.target.value)}
      />
    </>
  );
  if (action === 'archive')
    return (
      <ConfirmDialog
        open
        title={t('bank.archive')}
        confirmLabel={t('bank.archive')}
        cancelLabel={t('common.cancel')}
        busy={busy}
        onConfirm={() => void execute('archive')}
        onCancel={onClose}
      >
        <p>{t('bank.archiveHelp', { name: shownName })}</p>
        {failure}
      </ConfirmDialog>
    );
  const copy = action === 'copy';
  return (
    <StaffDialog
      open
      locale={locale}
      busy={busy}
      title={copy
        ? label('複製考卷', 'Copy assessment', 'Sao chép bài thi')
        : label('編輯考卷資訊', 'Edit assessment details', 'Sửa thông tin bài thi')}
      onClose={onClose}
      onSubmit={(event) => {
        event.preventDefault();
        void execute(copy ? 'copy' : 'save');
      }}
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" disabled={busy || !name.trim()}>{copy ? t('bank.copy') : t('manage.save')}</Button>
        </>
      }
    >
      <div className="staff-form">
        {copy && <p className="staff-field__help">{t('bank.copyHelp')}</p>}
        {copy && (
          <StaffField label={t('bank.target')} htmlFor="bank-copy-target">
            <select
              id="bank-copy-target"
              className="staff-input"
              disabled={busy}
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            >
              <option value="">{t('bank.shared')}</option>
              {classes.data?.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </StaffField>
        )}
        {fields}
        {failure}
      </div>
    </StaffDialog>
  );
}
