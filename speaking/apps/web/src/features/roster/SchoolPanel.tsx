import { useEffect, useState } from 'react';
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
  /** Opens one of the dialogs from outside, such as the tree's right-click menu. */
  request?: { kind: 'class' | 'teacher'; leadId?: string } | null;
  onRequestTaken?: () => void;
}

interface Pending {
  /** Null when the class itself could not be created (a teacher lacking a platform). */
  classId: string | null;
  teacher: SchoolTeacher;
  missing: Platform[];
}

const link = 'inline-flex min-h-11 items-center px-2 text-sm font-semibold text-brand underline disabled:opacity-50';

export function SchoolPanel({ school, admin, actorId, onClassCreated, request, onRequestTaken }: Props) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [dialog, setDialog] = useState<'class' | 'teacher' | null>(null);
  /** Lead teacher preselected in the new-class dialog. */
  const [leadId, setLeadId] = useState('');
  useEffect(() => {
    if (!request) return;
    setError(null);
    setLeadId(request.leadId ?? '');
    setDialog(request.kind === 'teacher' && !admin ? null : request.kind);
    onRequestTaken?.();
    // Only a new request should reopen a dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);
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
  // Lead teacher choices: this school first, then (admins) teachers elsewhere. Namesakes show their account.
  const leadPool = [...school.teachers.map((x) => ({ id: x.id, name: x.name, account: x.account, member: true })), ...candidates.filter((x) => x.role === 'TEACHER').map((x) => ({ id: x.id, name: x.name, account: x.account, member: false }))];
  const leadLabel = (x: { name: string; account: string }) => (leadPool.filter((y) => y.name.trim() === x.name.trim()).length > 1 ? `${x.name}（${x.account}）` : x.name);
  /** The teacher a typed name means: the exact label, else the only name that contains it. */
  const findLead = (text: string) => {
    const exact = leadPool.filter((x) => leadLabel(x) === text || x.name.trim() === text);
    if (exact.length === 1) return exact[0]!;
    const partial = exact.length ? exact : leadPool.filter((x) => x.name.includes(text) || x.account.toLowerCase().includes(text.toLowerCase()));
    return partial.length === 1 ? partial[0]! : partial.length ? 'many' as const : null;
  };
  /** Name of a teacher that does not exist yet; the new-class dialog then asks for an email and a password. */
  const [newLead, setNewLead] = useState<string | null>(null);
  const close = () => {
    setNewLead(null);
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
    const typed = String(v.teacher ?? '').trim();
    const lead = admin && typed ? findLead(typed) : null;
    if (lead === 'many') {
      setError(t('roster.school.leadAmbiguous', { name: typed }));
      return;
    }
    const email = String(v.email ?? '').trim();
    const password = String(v.password ?? '');
    const creating = admin && Boolean(typed) && !lead;
    if (creating && newLead !== typed) {
      // First time this unknown name is submitted: ask for the account details.
      setNewLead(typed);
      setError(null);
      return;
    }
    if (creating && (!email || password.length < 8)) {
      setError(t('roster.school.newLeadMissing'));
      return;
    }
    if (!creating) setNewLead(null);
    let leadId = admin ? (lead ? lead.id : '') : actorId;
    setBusy(true);
    setError(null);
    let classId: string | null = null;
    try {
      if (creating) {
        // Enabled for the platforms this school gives its classes, so the new teacher can lead one.
        const both = !school.speakingDefault && !school.writingDefault;
        const created = await rosterApi.createStaff({ name: typed, email, password, role: 'TEACHER', speakingEnabled: both || school.speakingDefault, writingEnabled: both || school.writingDefault, schoolIds: [school.id] });
        leadId = created.id;
        setNewLead(null);
      }
      // A teacher from elsewhere joins this school first.
      if (lead && !lead.member) await rosterApi.addSchoolTeacher(school.id, lead.id);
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
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="text-xl font-semibold text-ink">{school.name}</h2>
          <p className="text-sm text-ink-soft">{t('roster.school.code', { code: school.code })}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {admin && <Button variant="outline" size="sm" disabled={busy} onClick={() => setDialog('teacher')}>{t('roster.school.addTeacher')}</Button>}
          <Button size="sm" disabled={busy} onClick={() => { setLeadId(''); setDialog('class'); }}>{t('roster.school.addClass')}</Button>
        </div>
      </header>
      {error && !dialog && !pending && <p role="alert" className="rounded-md border border-danger/40 bg-danger-light px-4 py-3 text-sm text-ink">{error}</p>}

      <section aria-labelledby="school-teachers" className="flex flex-col gap-2">
        <h3 id="school-teachers" className="text-sm font-semibold text-ink">{t('roster.school.teachers', { count: school.teachers.length })}</h3>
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
        description={newLead ? t('roster.school.newLead', { name: newLead }) : undefined}
                fields={[
          { name: 'name', label: t('roster.class.name'), type: 'text' },
          ...(admin ? [{ name: 'teacher', label: t('roster.class.leadTeacher'), type: 'combo' as const, initial: leadPool.filter((x) => x.id === leadId).map(leadLabel)[0] ?? '', options: leadPool.map(leadLabel), placeholder: t('roster.school.noLead'), hint: t('roster.school.leadHint') }] : []),
          ...(newLead ? [
            { name: 'email', label: t('roster.staff.email'), type: 'email' as const, required: false },
            { name: 'password', label: t('roster.staff.password'), type: 'password' as const, hint: t('roster.staff.passwordHint'), required: false },
          ] : []),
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
