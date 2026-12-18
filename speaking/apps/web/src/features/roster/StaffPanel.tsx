import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@speakingwise/ui';

import { rosterApi, rosterErrorKey, type Staff } from './roster-api';
import { StaffCredits } from './StaffCredits';

interface Props {
  staff: Staff;
  schools: { id: string; name: string; teachers: Staff[] }[];
  selfId: string;
}

/** The right-hand panel of the staff tree: platforms, role, status, school membership and AI credits. */
export function StaffPanel({ staff, schools, selfId }: Props) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const self = staff.id === selfId;
  const teacher = staff.role === 'TEACHER';

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      await client.invalidateQueries({ queryKey: ['roster'] });
    } catch (failure) {
      setError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-ink">{staff.name}</h2>
          <p className="text-sm text-ink-soft">{staff.account}</p>
        </div>
        <Button variant={staff.disabledAt ? 'primary' : 'danger'} size="sm" disabled={busy || self} onClick={() => void run(() => rosterApi.updateStaff(staff.id, { disabled: !staff.disabledAt }))}>
          {staff.disabledAt ? t('roster.staff.enable') : t('roster.staff.disable')}
        </Button>
      </header>
      {staff.disabledAt && <p role="status" className="rounded-md border border-line bg-brand-lighter px-4 py-3 text-sm text-ink">{t('roster.staff.disabledNote')}</p>}
      {error && <p role="alert" className="rounded-md border border-danger/40 bg-danger-light px-4 py-3 text-sm text-ink">{error}</p>}

      <section aria-labelledby="staff-role" className="flex flex-wrap items-center gap-6">
        <label className="flex items-center gap-2 whitespace-nowrap text-sm font-semibold text-ink" id="staff-role">
          {t('roster.staff.role')}
          <select className="h-11 rounded-md border border-line bg-white px-2 text-sm font-normal text-ink" value={staff.role} disabled={busy || self}
            onChange={(e) => void run(() => rosterApi.updateStaff(staff.id, { role: e.target.value as 'ADMIN' | 'TEACHER' }))}>
            <option value="TEACHER">{t('roster.staff.teacher')}</option>
            <option value="ADMIN">{t('roster.staff.admin')}</option>
          </select>
        </label>
        <div role="group" aria-label={t('roster.staff.platforms')} className="flex flex-wrap gap-4">
          {(['speaking', 'writing'] as const).map((platform) => {
            const on = platform === 'speaking' ? staff.speakingEnabled : staff.writingEnabled;
            return (
              <label key={platform} className="flex min-h-11 items-center gap-2 text-sm text-ink">
                <input type="checkbox" className="h-5 w-5" checked={on} disabled={busy}
                  onChange={(e) => void run(() => rosterApi.updateStaff(staff.id, platform === 'speaking' ? { speakingEnabled: e.target.checked } : { writingEnabled: e.target.checked }))} />
                {t(`platform.${platform}`)}
              </label>
            );
          })}
        </div>
      </section>

      {teacher && (
        <section aria-labelledby="staff-schools" className="flex flex-col gap-2">
          <h3 id="staff-schools" className="text-sm font-semibold text-ink">{t('roster.staff.schools')}</h3>
          {schools.length === 0 ? (
            <p className="text-sm text-ink-soft">{t('roster.staff.noSchools')}</p>
          ) : (
            <div className="flex flex-wrap gap-x-6">
              {schools.map((school) => {
                const member = school.teachers.some((x) => x.id === staff.id);
                return (
                  <label key={school.id} className="flex min-h-11 items-center gap-2 text-sm text-ink">
                    <input type="checkbox" className="h-5 w-5" checked={member} disabled={busy}
                      onChange={(e) => void run(() => (e.target.checked ? rosterApi.addSchoolTeacher(school.id, staff.id) : rosterApi.removeSchoolTeacher(school.id, staff.id)))} />
                    {school.name}
                  </label>
                );
              })}
            </div>
          )}
        </section>
      )}

      {teacher && <StaffCredits staff={staff} />}
    </div>
  );
}
