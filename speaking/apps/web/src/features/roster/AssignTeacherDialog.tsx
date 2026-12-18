import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@speakingwise/ui';

import type { Platform } from './roster-api';

interface Props {
  open: boolean;
  teacher: { id: string; name: string; speakingEnabled: boolean; writingEnabled: boolean };
  /** Platforms the class needs but the teacher lacks (TEACHER_PLATFORM_MISSING). */
  missing: Platform[];
  admin: boolean;
  busy: boolean;
  error?: string | null;
  onEnableAndAssign: () => void;
  onClose: () => void;
}

/** Shown when assigning a teacher is rejected because the class uses a platform the teacher lacks. */
export function AssignTeacherDialog({ open, teacher, missing, admin, busy, error, onEnableAndAssign, onClose }: Props) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);

  const names = (platforms: Platform[]) => platforms.map((p) => t(`platform.${p}`)).join(t('roster.listJoin'));
  const enabled = (['speaking', 'writing'] as const).filter((p) => (p === 'speaking' ? teacher.speakingEnabled : teacher.writingEnabled));
  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto w-[calc(100vw-2rem)] max-w-sm rounded-lg border border-line bg-white p-6 text-ink backdrop:bg-ink/40"
    >
      <h2 id={`${id}-title`} className="text-xl font-semibold">{t('roster.assign.title', { name: teacher.name })}</h2>
      <div className="mt-4 space-y-2 break-words text-sm text-ink-soft">
        <p>{t('roster.assign.onlyEnabled', { enabled: names(enabled) || t('roster.assign.nothing') })}</p>
        <p>{t('roster.assign.classNeeds', { missing: names(missing) })}</p>
        {!admin && <p className="font-semibold text-ink">{t('roster.assign.contactAdmin')}</p>}
        {error && <p role="alert" className="text-danger">{error}</p>}
      </div>
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button variant="outline" disabled={busy} onClick={onClose}>{t('roster.cancel')}</Button>
        {admin && (
          <Button disabled={busy} onClick={onEnableAndAssign}>
            {t('roster.assign.enableAndAssign', { missing: names(missing) })}
          </Button>
        )}
      </div>
    </dialog>
  );
}
