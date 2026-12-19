import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog, DEFAULT_STUDENT_PASSWORD, ErrorState, LoadingState } from '@speakingwise/ui';

import { useSession } from '../../lib/session';

import { AssignTeacherDialog } from './AssignTeacherDialog';
import { ClassDetailView, type StudentRef } from './ClassDetailView';
import { leadByDefault } from './folders';
import { FormDialog, type FormValues } from './FormDialog';
import { ImportStudents } from './ImportStudents';
import { RosterClassCredits } from './RosterClassCredits';
import { RosterHeader } from './RosterFolders';
import { RosterError, rosterApi, rosterErrorKey, type Platform, type SchoolTeacher } from './roster-api';

type Dialog =
  | { kind: 'rename' }
  | { kind: 'delete' }
  | { kind: 'leave' }
  | { kind: 'remove-teacher'; teacher: { id: string; name: string } }
  | { kind: 'add-teacher' }
  | { kind: 'add-student' }
  | { kind: 'rename-student'; student: StudentRef }
  | { kind: 'reset'; student: StudentRef }
  | { kind: 'remove-student'; student: StudentRef };

interface Pending {
  teacher: SchoolTeacher;
  lead: boolean;
  missing: Platform[];
}

interface Props {
  classId: string;
  /** The class name the folder list already knows, for the title while the class itself loads. */
  name: string;
  /** The breadcrumb above the class name. */
  crumbs?: ReactNode;
  admin: boolean;
  onDeleted: () => void;
  /** Opens a dialog from outside, such as the class folder's menu. */
  request?: 'add-student' | 'delete' | 'add-teacher' | null;
  onRequestTaken?: () => void;
}

export function ClassPanel({ classId, name, crumbs, admin, onDeleted, request, onRequestTaken }: Props) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const viewerId = useSession((state) => state.identity?.id);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [importing, setImporting] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const detail = useQuery({ queryKey: ['roster', 'class', classId], queryFn: () => rosterApi.getClass(classId) });
  const requests = useQuery({ queryKey: ['roster', 'requests'], queryFn: rosterApi.passwordRequests });
  const schoolId = detail.data?.schoolId;
  const colleagues = useQuery({
    queryKey: ['roster', 'school-teachers', schoolId],
    queryFn: () => rosterApi.schoolTeachers(schoolId ?? ''),
    enabled: Boolean(schoolId) && dialog?.kind === 'add-teacher',
  });

  useEffect(() => {
    if (!request || !detail.data) return;
    // Deleting is for an admin or a lead teacher, the same rule as the button.
    const lead = admin || detail.data.teachers.some((x) => x.id === viewerId && x.lead);
    if (request !== 'delete' || lead) {
      setError(null);
      setDialog({ kind: request });
    } else {
      // The folder's menu cannot tell a co-teacher from a lead; say why nothing opened.
      setError(t('roster.class.deleteLeadOnly'));
    }
    onRequestTaken?.();
    // Only a new request, once the class has loaded, should open a dialog.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request, detail.data]);

  const run = async (work: () => Promise<unknown>, after?: () => void): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await work();
      await client.invalidateQueries({ queryKey: ['roster'] });
      after?.();
      return true;
    } catch (failure) {
      setError(t(rosterErrorKey(failure)));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    setDialog(null);
    setError(null);
  };

  if (detail.isPending) return <><RosterHeader crumbs={crumbs} title={name} /><LoadingState label={t('roster.loading')} /></>;
  if (detail.isError || !detail.data) {
    return (
      <>
        <RosterHeader crumbs={crumbs} title={name} />
        <ErrorState title={t('roster.loadFailed')} description={t(rosterErrorKey(detail.error))} retryLabel={t('roster.retry')} onRetry={() => void detail.refetch()} />
      </>
    );
  }
  const cls = detail.data;
  const mine = (requests.data ?? []).filter((r) => r.classes.some((c) => c.id === classId));
  const onClass = new Set(cls.teachers.map((x) => x.id));
  const candidates = (colleagues.data ?? []).filter((x) => !onClass.has(x.id));
  // A co-teacher may add co-teachers but not leads.
  const canLead = admin || cls.teachers.some((x) => x.id === viewerId && x.lead);

  const assign = async (teacher: SchoolTeacher, lead: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await rosterApi.putClassTeacher(classId, teacher.id, lead);
      await client.invalidateQueries({ queryKey: ['roster'] });
      setPending(null);
      close();
    } catch (failure) {
      if (failure instanceof RosterError && failure.code === 'TEACHER_PLATFORM_MISSING') {
        close();
        setPending({ teacher, lead, missing: failure.missing });
      } else {
        setError(t(rosterErrorKey(failure)));
      }
    } finally {
      setBusy(false);
    }
  };

  const enableAndAssign = async () => {
    if (!pending) return;
    const { teacher, lead, missing } = pending;
    setBusy(true);
    setError(null);
    try {
      await rosterApi.updateStaff(teacher.id, {
        ...(missing.includes('speaking') ? { speakingEnabled: true } : {}),
        ...(missing.includes('writing') ? { writingEnabled: true } : {}),
      });
      await rosterApi.putClassTeacher(classId, teacher.id, lead);
      await client.invalidateQueries({ queryKey: ['roster'] });
      setPending(null);
    } catch (failure) {
      setError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  // Leaving: back to the tree first, so the class (no longer ours) is not refetched into an error panel.
  const leave = async () => {
    if (!viewerId) return;
    setBusy(true);
    setError(null);
    try {
      await rosterApi.removeClassTeacher(classId, viewerId);
      close();
      onDeleted();
      client.removeQueries({ queryKey: ['roster', 'class', classId] });
      await client.invalidateQueries({ queryKey: ['roster', 'tree'] });
    } catch (failure) {
      setDialog(null);
      setError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  const text = (values: FormValues, key: string) => String(values[key] ?? '').trim();
  /** What a confirmation says, with the reason under it when the action failed. */
  const confirmBody = (body: string) => <>{body}{error && <p role="alert" className="staff-field__error">{error}</p>}</>;

  return (
    <>
      <ClassDetailView
        detail={cls}
        admin={admin}
        viewerId={viewerId}
        requests={mine}
        busy={busy}
        crumbs={crumbs}
        notice={error && !dialog && !pending ? <div role="alert" className="staff-error roster-alert"><p className="staff-error__text">{error}</p></div> : undefined}
        points={admin ? <RosterClassCredits detail={cls} /> : undefined}
        actions={{
          rename: () => setDialog({ kind: 'rename' }),
          remove: () => setDialog({ kind: 'delete' }),
          setPlatform: (platform, value) =>
            void run(() =>
              rosterApi.setClassPlatforms(classId, {
                speakingOverride: platform === 'speaking' ? value : cls.speakingOverride,
                writingOverride: platform === 'writing' ? value : cls.writingOverride,
              }),
            ),
          addTeacher: () => setDialog({ kind: 'add-teacher' }),
          toggleLead: (teacher) => void run(() => rosterApi.putClassTeacher(classId, teacher.id, !teacher.lead)),
          // Leaving and removing both ask first: either one takes the class away from a teacher.
          removeTeacher: (teacherId) => {
            const teacher = cls.teachers.find((x) => x.id === teacherId);
            if (teacherId === viewerId) setDialog({ kind: 'leave' });
            else if (teacher) setDialog({ kind: 'remove-teacher', teacher: { id: teacher.id, name: teacher.name } });
          },
          importStudents: () => setImporting(true),
          addStudent: () => setDialog({ kind: 'add-student' }),
          renameStudent: (student) => setDialog({ kind: 'rename-student', student }),
          resetPassword: (student) => setDialog({ kind: 'reset', student }),
          removeStudent: (student) => setDialog({ kind: 'remove-student', student }),
        }}
      />
      {importing && (
        <ImportStudents classId={classId} onImported={() => void client.invalidateQueries({ queryKey: ['roster'] })} onClose={() => setImporting(false)} />
      )}

      <FormDialog
        open={dialog?.kind === 'rename'}
        title={t('roster.class.rename')}
        fields={[{ name: 'name', label: t('roster.class.name'), type: 'text', initial: cls.name }]}
        submitLabel={t('roster.save')}
        busy={busy}
        error={error}
        onCancel={close}
        onSubmit={(v) => void run(() => rosterApi.renameClass(classId, text(v, 'name')), close)}
      />
      <FormDialog
        open={dialog?.kind === 'add-student'}
        title={t('roster.student.add')}
        description={t('roster.import.passwordHint', { password: DEFAULT_STUDENT_PASSWORD })}
        fields={[
          { name: 'studentNumber', label: t('roster.student.number'), type: 'text' },
          { name: 'name', label: t('roster.student.name'), type: 'text' },
        ]}
        submitLabel={t('roster.student.add')}
        busy={busy}
        error={error}
        onCancel={close}
        onSubmit={(v) => void run(() => rosterApi.createStudent(classId, { studentNumber: text(v, 'studentNumber'), name: text(v, 'name') }), close)}
      />
      <FormDialog
        open={dialog?.kind === 'rename-student'}
        title={t('roster.student.rename')}
        fields={[{ name: 'name', label: t('roster.student.name'), type: 'text', initial: dialog?.kind === 'rename-student' ? dialog.student.name : '' }]}
        submitLabel={t('roster.save')}
        busy={busy}
        error={error}
        onCancel={close}
        onSubmit={(v) => dialog?.kind === 'rename-student' && void run(() => rosterApi.renameStudent(dialog.student.id, text(v, 'name')), close)}
      />
      <FormDialog
        open={dialog?.kind === 'reset'}
        title={t('roster.student.resetTitle', { account: dialog?.kind === 'reset' ? dialog.student.account : '' })}
        description={t('roster.student.resetHint', { password: DEFAULT_STUDENT_PASSWORD })}
        fields={[]}
        submitLabel={t('roster.student.resetPassword')}
        busy={busy}
        error={error}
        onCancel={close}
        onSubmit={() => dialog?.kind === 'reset' && void run(() => rosterApi.resetPassword(dialog.student.id), close)}
      />
      <FormDialog
        open={dialog?.kind === 'add-teacher'}
        title={t('roster.class.addCoTeacher')}
        description={colleagues.isPending ? t('roster.loading') : candidates.length ? undefined : t('roster.class.noCandidates')}
        fields={[
          { name: 'teacherId', label: t('roster.class.teacher'), type: 'select', options: candidates.map((x) => ({ value: x.id, label: x.name })) },
          ...(canLead ? [{ name: 'lead', label: t('roster.class.lead'), type: 'checkbox' as const, initial: leadByDefault(cls.teachers), help: t('roster.class.leadHelp') }] : []),
        ]}
        submitLabel={t('roster.class.addTeacher')}
        busy={busy || colleagues.isPending}
        error={error ?? (colleagues.isError ? t(rosterErrorKey(colleagues.error)) : null)}
        onCancel={close}
        onSubmit={(v) => {
          const teacher = candidates.find((x) => x.id === (String(v.teacherId || '') || candidates[0]?.id));
          if (teacher) void assign(teacher, canLead && Boolean(v.lead));
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        title={t('roster.class.deleteTitle', { name: cls.name })}
        confirmLabel={t('roster.class.delete')}
        cancelLabel={t('roster.cancel')}
        busy={busy}
        onCancel={close}
        onConfirm={() => void run(() => rosterApi.deleteClass(classId), () => { close(); onDeleted(); })}
      >
        {confirmBody(t('roster.class.deleteBody'))}
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.kind === 'remove-teacher'}
        title={t('roster.class.removeTeacherTitle', { name: dialog?.kind === 'remove-teacher' ? dialog.teacher.name : '', class: cls.name })}
        confirmLabel={t('roster.remove')}
        cancelLabel={t('roster.cancel')}
        busy={busy}
        onCancel={close}
        onConfirm={() => dialog?.kind === 'remove-teacher' && void run(() => rosterApi.removeClassTeacher(classId, dialog.teacher.id), close)}
      >
        {confirmBody(t('roster.class.removeTeacherBody'))}
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.kind === 'leave'}
        title={t('roster.class.leaveTitle', { name: cls.name })}
        confirmLabel={t('roster.class.leave')}
        cancelLabel={t('roster.cancel')}
        busy={busy}
        onCancel={close}
        onConfirm={() => void leave()}
      >
        {confirmBody(t('roster.class.leaveBody'))}
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.kind === 'remove-student'}
        title={t('roster.student.removeTitle', { name: dialog?.kind === 'remove-student' ? dialog.student.name : '' })}
        confirmLabel={t('roster.student.remove')}
        cancelLabel={t('roster.cancel')}
        busy={busy}
        onCancel={close}
        onConfirm={() => dialog?.kind === 'remove-student' && void run(() => rosterApi.removeStudent(classId, dialog.student.id), close)}
      >
        {confirmBody(t('roster.student.removeBody'))}
      </ConfirmDialog>
      {pending && (
        <AssignTeacherDialog
          open
          teacher={pending.teacher}
          missing={pending.missing}
          admin={admin}
          busy={busy}
          error={error}
          onEnableAndAssign={() => void enableAndAssign()}
          onClose={() => { setPending(null); setError(null); }}
        />
      )}
    </>
  );
}
