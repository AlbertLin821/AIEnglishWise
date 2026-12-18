import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { speakingExamName } from '@speakingwise/shared';
import { Button, ConfirmDialog, Field } from '@speakingwise/ui';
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
export function BankActions({ banks, initial }: { banks: ManagedBank[]; initial?: ManagedBank }) {
  const { t, i18n } = useTranslation(),
    actor = useSession((state) => state.user),
    client = useQueryClient();
  const classes = useQuery({
    queryKey: ['bank-classes', actor?.id],
    queryFn: () => api.get<Array<{ id: string; name: string }>>('/teaching/classes'),
  });
  const [selected, setSelected] = useState(initial?.id ?? ''),
    [target, setTarget] = useState(''),
    [name, setName] = useState(initial?.name ?? ''),
    [school, setSchool] = useState(initial?.schoolName ?? ''),
    [folder, setFolder] = useState(initial?.folderName ?? '');
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [failed, setFailed] = useState(false),
    [remove, setRemove] = useState(false);
  const bank = banks.find((item) => item.id === selected);
  async function execute(kind: 'save' | 'copy' | 'archive') {
    if (!bank || busy) return;
    setBusy(true);
    setMessage('');
    setFailed(false);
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
        setSelected('');
        setRemove(false);
      } else await api.patch(`/teaching/exams/${bank.id}`, input);
      setMessage(t('manage.saved'));
      await client.invalidateQueries({ queryKey: ['manage-exams'] });
      await client.invalidateQueries({ queryKey: ['manage-tasks'] });
      await client.invalidateQueries({ queryKey: ['exams'] });
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="flex flex-col gap-4 border-t border-line pt-4">
      <h3 className="font-medium">{t('bank.organize')}</h3>
      {!initial && (
        <label className="flex flex-col gap-2 text-sm">
          {t('publication.exam')}
          <select
            className="h-11 min-w-0 rounded-md border border-line bg-white px-3"
            value={selected}
            disabled={busy}
            onChange={(event) => {
              const item = banks.find((row) => row.id === event.target.value);
              setSelected(event.target.value);
              setName(item?.name ?? '');
              setSchool(item?.schoolName ?? '');
              setFolder(item?.folderName ?? '');
              setMessage('');
            }}
          >
            <option value="">{t('publication.choose')}</option>
            {banks.map((item) => (
              <option key={item.id} value={item.id}>
                {[item.schoolName, item.folderName, item.scopeClass?.name, speakingExamName(item.name, i18n.resolvedLanguage)].filter(Boolean).join(' / ')}
              </option>
            ))}
          </select>
        </label>
      )}
      {bank && (
        <>
          <Field
            label={t('manage.name')}
            value={name === bank.name ? speakingExamName(name, i18n.resolvedLanguage) : name}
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
            onChange={(event) => setFolder(event.target.value)}
          />
          <p className="text-sm text-ink-soft">{t('bank.aclHelp')}</p>
          <div className="flex flex-wrap justify-between gap-6">
            <Button disabled={busy || !name.trim()} onClick={() => void execute('save')}>
              {t('manage.save')}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setRemove(true)}>
              {t('bank.archive')}
            </Button>
          </div>
          {actor?.role === 'ADMIN' && (
            <div className="flex flex-col gap-3 border-t border-line pt-4">
              <p>{t('bank.copyHelp')}</p>
              <label className="flex flex-col gap-2 text-sm">
                {t('bank.target')}
                <select
                  className="h-11 min-w-0 rounded-md border border-line bg-white px-3"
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
              </label>
              <div>
                <Button variant="outline" disabled={busy || !name.trim()} onClick={() => void execute('copy')}>
                  {t('bank.copy')}
                </Button>
              </div>
            </div>
          )}
        </>
      )}
      {message && <p role={failed ? 'alert' : 'status'}>{message}</p>}
      <ConfirmDialog
        open={remove}
        title={t('bank.archive')}
        confirmLabel={t('bank.archive')}
        cancelLabel={t('common.cancel')}
        busy={busy}
        onConfirm={() => void execute('archive')}
        onCancel={() => setRemove(false)}
      >
        <p>{t('bank.archiveHelp', { name: speakingExamName(bank?.name ?? '', i18n.resolvedLanguage) })}</p>
        {failed && <p role="alert">{message}</p>}
      </ConfirmDialog>
    </section>
  );
}
