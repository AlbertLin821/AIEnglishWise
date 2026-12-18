import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, EmptyState } from '@speakingwise/ui';

import { AssignTeacherDialog } from './AssignTeacherDialog';
import { FormDialog, type FormValues } from './FormDialog';
import { RosterError, rosterApi, rosterErrorKey, type Platform, type SchoolTeacher, type Staff, type TreeSchool } from './roster-api';

interface Props {
  school: TreeSchool;
  admin: boolean;
  /** The signed-in account center id. A teacher who creates a class leads it. */
  actorId: string;
  /** leadTeacherId is empty when the class has no teacher yet. */
  onClassCreated: (classId: string, leadTeacherId: string) => void;
}

interface Pending {
  /** Null when the class itself could not be created (a teacher lacking a platform). */
  classId: string | null;
  teacher: SchoolTeacher;
  missing: Platform[];
}

const link = 'inline-flex min-h-11 items-center px-2 text-sm font-semibold text-brand underline disabled:opacity-50';

export function SchoolPanel({ school, admin, actorId, onClassCreated }: Props) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [dialog, setDialog] = useState<'class' | 'teacher' | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const staff = useQuery({ queryKey: ['roster', 'staff-candidates'], queryFn: rosterApi.staffTree, enabled: admin });

  const colleagues = useQuery({ queryKey: ['roster', 'school-teachers', school.id], queryFn: () => rosterApi.schoolTeachers(school.id) });
  const flags = new Map((colleagues.data ?? []).map((x) => [x.id, x]));
  const members = new Map(school.teachers.map((x) => [x.id, x.name]));
  const everyone = new Map<string, Staff>();
  for (const x of [...(staff.data?.unassigned ?? []), ...(staff.data?.schools.flatMap((s) => s.teachers) ?? [])]) everyone.set(x.id, x);
  const candidates = [...everyone.values()].filter((x) => !members.has(x.id) && !x.disabledAt);
  const close = () => {
    setDialog(null);
    setError(null);
  };
  const refresh = () => client.invalidateQueries({ queryKey: ['roster'] });

  const run = async (work: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      await refresh();
      after?.();
    } catch (failure) {
      setError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  const createClass = async (v: FormValues) => {
    const leadId = admin ? String(v.teacherId ?? '') : actorId;
    setBusy(true);
    setError(null);
    let classId: string | null = null;
    try {
      classId = (await rosterApi.createClass({ schoolId: school.id, name: String(v.name ?? '').trim() })).id;
      if (admin && leadId) await rosterApi.putClassTeacher(classId, leadId, true);
      await refresh();
      close();
      onClassCreated(classId, leadId);
    } catch (failure) {
      if (failure instanceof RosterError && failure.code === 'TEACHER_PLATFORM_MISSING') {
        // The class (if it was created) is left under 尚未指派老師; the dialog explains what to do.
        const teacher = flags.get(leadId) ?? { id: leadId, name: '', speakingEnabled: false, writingEnabled: false };
        close();
        if (classId) await refresh();
        setPending({ classId, teacher, missing: failure.missing });
        return;
      }
      if (classId) {
        await refresh();
        close();
        onClassCreated(classId, '');
        return;
      }
      setError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  const enableAndAssign = async () => {
    if (!pending) return;
    const { classId, teacher, missing } = pending;
    setBusy(true);
    setError(null);
    try {
      await rosterApi.updateStaff(teacher.id, {
        ...(missing.includes('speaking') ? { speakingEnabled: true } : {}),
        ...(missing.includes('writing') ? { writingEnabled: true } : {}),
      });
      if (classId) await rosterApi.putClassTeacher(classId, teacher.id, true);
      await refresh();
      setPending(null);
      if (classId) onClassCreated(classId, teacher.id);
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
          <h2 className="text-xl font-semibold text-ink">{school.name}</h2>
          <p className="text-sm text-ink-soft">{t('roster.school.code', { code: school.code })}</p>
        </div>
        <Button size="sm" disabled={busy} onClick={() => setDialog('class')}>{t('roster.school.addClass')}</Button>
      </header>
      {error && !dialog && !pending && <p role="alert" className="rounded-md border border-danger/40 bg-danger-light px-4 py-3 text-sm text-ink">{error}</p>}

      <section aria-labelledby="school-platforms" className="flex flex-col gap-2">
        <h3 id="school-platforms" className="text-sm font-semibold text-ink">{t('roster.school.defaults')}</h3>
        <div className="flex flex-wrap gap-4">
          {(['speaking', 'writing'] as const).map((platform) => {
            const on = platform === 'speaking' ? school.speakingDefault : school.writingDefault;
            return admin ? (
              <label key={platform} className="flex min-h-11 items-center gap-2 text-sm text-ink">
                <input type="checkbox" className="h-5 w-5" checked={on} disabled={busy}
                  onChange={(e) => void run(() => rosterApi.updateSchool(school.id, platform === 'speaking' ? { speakingDefault: e.target.checked } : { writingDefault: e.target.checked }))} />
                {t(`platform.${platform}`)}
              </label>
            ) : (
              on && <span key={platform} data-chip={platform} className="inline-flex min-h-7 items-center rounded-md bg-brand-light px-2 text-xs font-semibold text-brand">{t(`platform.${platform}`)}</span>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="school-teachers" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="school-teachers" className="text-sm font-semibold text-ink">{t('roster.school.teachers', { count: school.teachers.length })}</h3>
          {admin && <Button variant="outline" size="sm" disabled={busy} onClick={() => setDialog('teacher')}>{t('roster.school.addTeacher')}</Button>}
        </div>
        {school.teachers.length === 0 ? (
          <EmptyState title={t('roster.school.noTeachers')} />
        ) : (
          <ul className="m-0 divide-y divide-line rounded-md border border-line p-0">
            {school.teachers.map((teacher) => (
              <li key={teacher.id} className="flex min-h-11 flex-wrap items-center gap-2 px-3 text-sm text-ink">
                <span className="font-medium">{teacher.name}</span>
                <span className="text-ink-soft">{t('roster.node.teacher', { classes: teacher.classes.length })}</span>
                {admin && (
                  <button type="button" className={`${link} ms-auto`} disabled={busy} onClick={() => void run(() => rosterApi.removeSchoolTeacher(school.id, teacher.id))}>
                    {t('roster.remove')}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <FormDialog
        open={dialog === 'class'}
        title={t('roster.school.addClass')}
                fields={[
          { name: 'name', label: t('roster.class.name'), type: 'text' },
          ...(admin ? [{ name: 'teacherId', label: t('roster.class.leadTeacher'), type: 'select' as const, options: [{ value: '', label: t('roster.school.noLead') }, ...school.teachers.map((x) => ({ value: x.id, label: x.name }))] }] : []),
        ]}
        submitLabel={t('roster.school.addClass')}
        busy={busy}
        error={error}
        onCancel={close}
        onSubmit={(v) => void createClass(v)}
      />
      <FormDialog
        open={dialog === 'teacher'}
        title={t('roster.school.addTeacher')}
        description={staff.isPending ? t('roster.loading') : candidates.length ? undefined : t('roster.school.noCandidates')}
        fields={[{ name: 'teacherId', label: t('roster.class.teacher'), type: 'select', options: candidates.map((x) => ({ value: x.id, label: x.name })) }]}
        submitLabel={t('roster.school.addTeacher')}
        busy={busy || candidates.length === 0}
        error={error ?? (staff.isError ? t(rosterErrorKey(staff.error)) : null)}
        onCancel={close}
        onSubmit={(v) => {
          const id = String(v.teacherId || candidates[0]?.id || '');
          if (id) void run(() => rosterApi.addSchoolTeacher(school.id, id), close);
        }}
      />
      {pending && (
        <AssignTeacherDialog open teacher={pending.teacher} missing={pending.missing} admin={admin} busy={busy} error={error}
          onEnableAndAssign={() => void enableAndAssign()} onClose={() => { setPending(null); setError(null); }} />
      )}
    </div>
  );
}
