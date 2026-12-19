import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useQueryClient } from '@tanstack/react-query';
import { Button, ConfirmDialog, StaffBadge } from '@speakingwise/ui';

import { rosterApi, rosterErrorKey, type Staff } from './roster-api';
import { StaffCredits } from './StaffCredits';

interface Props {
  staff: Staff;
  schools: { id: string; name: string; teachers: Staff[] }[];
  selfId: string;
}

/** One account, next to the list: role, platforms, school membership and points. Every change is saved at once. */
export function StaffPanel({ staff, schools, selfId }: Props) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Shown after a change went through, so a tick box that saves by itself says so. */
  const [saved, setSaved] = useState(false);
  const [disabling, setDisabling] = useState(false);
  const self = staff.id === selfId;
  const teacher = staff.role === 'TEACHER';

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await work();
      await client.invalidateQueries({ queryKey: ['roster'] });
      setSaved(true);
    } catch (failure) {
      setError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="roster-account">
        <div className="roster-account__who">
          <h2 className="staff-section-title roster-account__name">
            {staff.name}
            {staff.disabledAt && <StaffBadge tone="neutral">{t('roster.staff.disabledTag')}</StaffBadge>}
          </h2>
          <p className="roster-account__mail">{staff.account}</p>
          {staff.disabledAt && <p role="status" className="roster-account__mail">{t('roster.staff.disabledNote')}</p>}
        </div>
        {staff.disabledAt ? (
          <Button variant="outline" disabled={busy || self} onClick={() => void run(() => rosterApi.updateStaff(staff.id, { disabled: false }))}>{t('roster.staff.enable')}</Button>
        ) : (
          // Quiet red; the dialog it opens says what disabling does.
          <Button variant="danger" aria-haspopup="dialog" disabled={busy || self} onClick={() => setDisabling(true)}>{t('roster.staff.disable')}</Button>
        )}
      </div>
      {error && !disabling && <div role="alert" className="staff-error roster-alert"><p className="staff-error__text">{error}</p></div>}

      <div className="roster-rows">
        <section aria-labelledby="staff-role" className="roster-row">
          <h2 id="staff-role" className="roster-row__label">{t('roster.staff.role')}</h2>
          <div className="roster-row__body">
            <select className="staff-input" aria-labelledby="staff-role" value={staff.role} disabled={busy || self}
              onChange={(e) => void run(() => rosterApi.updateStaff(staff.id, { role: e.target.value as 'ADMIN' | 'TEACHER' }))}>
              <option value="TEACHER">{t('roster.staff.teacher')}</option>
              <option value="ADMIN">{t('roster.staff.admin')}</option>
            </select>
          </div>
        </section>

        <section aria-labelledby="staff-platforms" className="roster-row">
          <h2 id="staff-platforms" className="roster-row__label">{t('roster.staff.platforms')}</h2>
          <div role="group" aria-labelledby="staff-platforms" className="roster-row__body">
            {(['speaking', 'writing'] as const).map((platform) => {
              const on = platform === 'speaking' ? staff.speakingEnabled : staff.writingEnabled;
              return (
                <label key={platform} className="staff-field staff-field--inline">
                  <input type="checkbox" className="staff-check" checked={on} disabled={busy}
                    onChange={(e) => void run(() => rosterApi.updateStaff(staff.id, platform === 'speaking' ? { speakingEnabled: e.target.checked } : { writingEnabled: e.target.checked }))} />
                  {t(`platform.${platform}`)}
                </label>
              );
            })}
          </div>
        </section>

        {teacher && (
          <section aria-labelledby="staff-schools" className="roster-row">
            <h2 id="staff-schools" className="roster-row__label">{t('roster.staff.schools')}</h2>
            <div role="group" aria-labelledby="staff-schools" className="roster-row__body">
              {schools.length === 0 ? (
                <span className="staff-muted">{t('roster.staff.noSchools')}</span>
              ) : schools.map((school) => {
                const member = school.teachers.some((x) => x.id === staff.id);
                return (
                  <label key={school.id} className="staff-field staff-field--inline">
                    <input type="checkbox" className="staff-check" checked={member} disabled={busy}
                      onChange={(e) => void run(() => (e.target.checked ? rosterApi.addSchoolTeacher(school.id, staff.id) : rosterApi.removeSchoolTeacher(school.id, staff.id)))} />
                    {school.name}
                  </label>
                );
              })}
            </div>
          </section>
        )}

        {teacher && <StaffCredits staff={staff} />}
      </div>

      <div className="roster-account__foot">
        <p>{self ? t('roster.staff.self') : t('roster.staff.autosave')}</p>
        {saved && <span role="status" className="roster-account__saved">{t('roster.saved')}</span>}
      </div>

      <ConfirmDialog
        open={disabling}
        title={t('roster.staff.disableTitle', { name: staff.name })}
        confirmLabel={t('roster.staff.disable')}
        cancelLabel={t('roster.cancel')}
        busy={busy}
        onCancel={() => { setDisabling(false); setError(null); }}
        onConfirm={() => void run(() => rosterApi.updateStaff(staff.id, { disabled: true }).then(() => setDisabling(false)))}
      >
        {t('roster.staff.disableBody')}
        {error && disabling && <p role="alert" className="staff-field__error">{error}</p>}
      </ConfirmDialog>
    </>
  );
}
