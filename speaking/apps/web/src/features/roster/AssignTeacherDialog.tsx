import { useTranslation } from 'react-i18next';

import { Button, StaffDialog } from '@speakingwise/ui';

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
  const { t, i18n } = useTranslation();
  const names = (platforms: Platform[]) => platforms.map((p) => t(`platform.${p}`)).join(t('roster.listJoin'));
  const enabled = (['speaking', 'writing'] as const).filter((p) => (p === 'speaking' ? teacher.speakingEnabled : teacher.writingEnabled));
  return (
    <StaffDialog
      open={open}
      title={t('roster.assign.title', { name: teacher.name })}
      busy={busy}
      locale={i18n.language}
      onClose={onClose}
      footer={<>
        <Button variant="outline" disabled={busy} onClick={onClose}>{t('roster.cancel')}</Button>
        {admin && (
          <Button disabled={busy} onClick={onEnableAndAssign}>
            {t('roster.assign.enableAndAssign', { missing: names(missing) })}
          </Button>
        )}
      </>}
    >
      <div className="roster-form">
        <p className="roster-form__text">{t('roster.assign.onlyEnabled', { enabled: names(enabled) || t('roster.assign.nothing') })}</p>
        <p className="roster-form__text">{t('roster.assign.classNeeds', { missing: names(missing) })}</p>
        {!admin && <p className="roster-form__text roster-form__text--strong">{t('roster.assign.contactAdmin')}</p>}
        {error && <p role="alert" className="staff-field__error">{error}</p>}
      </div>
    </StaffDialog>
  );
}
