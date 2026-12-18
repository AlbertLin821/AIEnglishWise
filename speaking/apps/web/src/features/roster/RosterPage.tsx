import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useSearchParams } from 'react-router-dom';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDownIcon, EmptyState, ErrorState, LoadingState, Panel, PlusIcon } from '@speakingwise/ui';

import { writingHome } from '../../lib/accounts';
import { useSession } from '../../lib/session';
import { ClassPanel } from './ClassPanel';
import { FormDialog } from './FormDialog';
import { RosterError, rosterApi, rosterErrorKey } from './roster-api';
import { RosterTree, teacherMatch, type RosterAction, type RosterMove, type RosterSelection } from './RosterTree';
import { SchoolPanel } from './SchoolPanel';

/** 「班級與學生」: schools, teachers and classes on the left, the selected school or class on the right. */
export function RosterPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [params] = useSearchParams();
  const identity = useSession((state) => state.identity);
  const [selection, setSelection] = useState<RosterSelection | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [move, setMove] = useState<RosterMove | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  /** A dialog the school panel should open, asked for from the tree's right-click menu. */
  const [request, setRequest] = useState<{ schoolId: string; kind: 'class' | 'teacher'; leadId?: string } | null>(null);
  const [classRequest, setClassRequest] = useState<{ classId: string; kind: 'add-student' | 'delete' } | null>(null);
  const [removal, setRemoval] = useState<Extract<RosterAction, { kind: 'removeTeacher' | 'deleteSchool' }> | null>(null);
  const [removalError, setRemovalError] = useState<string | null>(null);
  const tree = useQuery({ queryKey: ['roster', 'tree'], queryFn: rosterApi.tree, enabled: identity?.role !== 'STUDENT' });

  if (identity?.role === 'STUDENT') return <Navigate to="/" replace />;
  const admin = identity?.role === 'ADMIN';
  const schools = tree.data ?? [];
  const school = selection ? schools.find((s) => s.id === selection.schoolId) : undefined;
  const select = (next: RosterSelection) => setSelection(next);

  const createSchool = async (v: Record<string, string | boolean>) => {
    setBusy(true);
    setError(null);
    try {
      const created = await rosterApi.createSchool({
        name: String(v.name ?? '').trim(),
        code: String(v.code ?? '').trim(),
        // Platforms are set per class; a class that is not set follows these, so both start on.
        speakingDefault: true,
        writingDefault: true,
      });
      await client.invalidateQueries({ queryKey: ['roster'] });
      setCreating(false);
      setSelection({ kind: 'school', schoolId: created.id, key: `school:${created.id}` });
    } catch (failure) {
      setError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  const moveText = (m: RosterMove): string => {
    if (m.kind === 'teacher') {
      const students = m.teacher.classes.reduce((sum, c) => sum + c.studentCount, 0);
      const { same, namesakes } = teacherMatch(m.teacher, m.to);
      const values = { teacher: m.teacher.name, account: m.teacher.account, school: m.to.name, from: m.from.name, classes: m.teacher.classes.length, students, code: m.to.code };
      if (same) return t('roster.move.teacherSame', values);
      const base = t('roster.move.teacherToSchool', values);
      if (!namesakes.length) return base;
      return `${t('roster.move.teacherNamesake', { ...values, accounts: namesakes.map((x) => x.account).join(t('roster.listJoin')) })} ${base}`;
    }
    const assign = m.teacher
      ? t(m.unassigned ? 'roster.move.assignLead' : 'roster.move.assignCo', { class: m.cls.name, teacher: m.teacher.name })
      : '';
    if (m.from.id === m.to.id) return assign;
    const relocate = t('roster.move.classToSchool', { class: m.cls.name, school: m.to.name, students: m.cls.studentCount, code: m.to.code });
    return assign ? `${relocate} ${assign}` : relocate;
  };

  const runMove = async () => {
    if (!move) return;
    setBusy(true);
    setMoveError(null);
    try {
      if (move.kind === 'teacher') await rosterApi.moveTeacher(move.teacher.id, move.from.id, move.to.id);
      else {
        if (move.from.id !== move.to.id) await rosterApi.moveClass(move.cls.id, move.to.id);
        // A class without a teacher gets this one as lead; otherwise it is added as a co-teacher.
        if (move.teacher) await rosterApi.putClassTeacher(move.cls.id, move.teacher.id, move.unassigned);
      }
      await client.invalidateQueries({ queryKey: ['roster'] });
      setSelection(null);
      setMove(null);
    } catch (failure) {
      const names = failure instanceof RosterError ? failure.details.students ?? failure.details.accounts : undefined;
      // A class that already moved stays moved; reload so the tree shows where it is now.
      await client.invalidateQueries({ queryKey: ['roster'] });
      const list = Array.isArray(names) ? names.join(t('roster.listJoin')) : '';
      const key = failure instanceof RosterError && failure.code === 'ACCOUNT_TAKEN' && list ? 'roster.move.accountTaken' : rosterErrorKey(failure);
      setMoveError(t(key, { names: list }));
    } finally {
      setBusy(false);
    }
  };

  const act = (action: RosterAction) => {
    if (action.kind === 'removeTeacher' || action.kind === 'deleteSchool') {
      setRemovalError(null);
      setRemoval(action);
      return;
    }
    if ('cls' in action) {
      // The class panel owns these dialogs, so show the class and let it open one.
      setSelection({ kind: 'class', schoolId: action.school.id, classId: action.cls.id, key: action.key });
      setClassRequest({ classId: action.cls.id, kind: action.kind === 'addStudent' ? 'add-student' : 'delete' });
      return;
    }
    // Adding happens in the school panel, so show that school and let it open the dialog.
    setSelection({ kind: 'school', schoolId: action.school.id, key: `school:${action.school.id}` });
    setRequest(action.kind === 'addTeacher'
      ? { schoolId: action.school.id, kind: 'teacher' }
      : { schoolId: action.school.id, kind: 'class', leadId: action.teacher?.id });
  };

  const runRemoval = async () => {
    if (!removal) return;
    setBusy(true);
    setRemovalError(null);
    try {
      if (removal.kind === 'deleteSchool') await rosterApi.deleteSchool(removal.school.id);
      else await rosterApi.removeSchoolTeacher(removal.school.id, removal.teacher.id);
      // Leave the deleted school before reloading, so its panel does not refetch a school that is gone.
      if (removal.kind === 'deleteSchool' && selection?.schoolId === removal.school.id) setSelection(null);
      await client.invalidateQueries({ queryKey: ['roster'] });
      setRemoval(null);
    } catch (failure) {
      setRemovalError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  // Path shown above the detail: 學校 › teacher › class. The first step goes back to the school.
  let trail: ReactNode = t('roster.detail');
  if (selection && school) {
    const [, , ownerId] = selection.key.split(':');
    const owner = school.teachers.find((x) => x.id === ownerId);
    const cls = selection.kind === 'class' ? [...school.teachers.flatMap((x) => x.classes), ...(school.unassignedClasses ?? [])].find((c) => c.id === selection.classId) : undefined;
    const arrow = <ChevronDownIcon aria-hidden="true" className="h-4 w-4 shrink-0 -rotate-90 text-ink-soft" />;
    trail = selection.kind === 'school' ? t('roster.school.panel') : (
      <span data-trail className="flex flex-wrap items-center gap-1">
        <button type="button" className="rounded-sm font-semibold text-brand underline" onClick={() => setSelection({ kind: 'school', schoolId: school.id, key: `school:${school.id}` })}>
          {t('roster.school.panel')}
        </button>
        {arrow}
        <span>{owner?.name ?? t('roster.node.unassigned')}</span>
        {arrow}
        <span>{cls?.name ?? t('roster.class.panel')}</span>
      </span>
    );
  }

  let content;
  if (tree.isPending) content = <LoadingState label={t('roster.loading')} />;
  else if (tree.isError) content = <ErrorState title={t('roster.loadFailed')} description={t(rosterErrorKey(tree.error))} retryLabel={t('roster.retry')} onRetry={() => void tree.refetch()} />;
  else if (!schools.length) {
    content = <EmptyState title={t('roster.empty')} description={admin ? t('roster.emptyAdmin') : t('roster.emptyTeacher')} />;
  } else {
    content = (
      <RosterTree
        schools={schools}
        selectedKey={selection?.key ?? null}
        canManage={Boolean(admin)}
        onSelect={select}
        onAction={act}
        onMove={admin ? (next) => { setMoveError(null); setMove(next); } : undefined}
      />
    );
  }

  return (
    <div data-roster-page className="flex w-full flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-ink">{t('roster.title')}</h1>
        {params.get('from') === 'writing' && (
          <a href={writingHome('teacher')} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline">{t('roster.backToWriting')}</a>
        )}
      </header>
      <div className="grid gap-6 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
        <Panel
          title={t('roster.treeLabel')}
          headerVariant="band"
          bodyClassName="p-3"
          aside={admin && (
            <button
              type="button"
              aria-label={t('roster.addSchool')}
              title={t('roster.addSchool')}
              className="inline-flex h-11 w-11 items-center justify-center rounded-md text-brand hover:bg-brand-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              onClick={() => setCreating(true)}
            >
              <PlusIcon />
            </button>
          )}
        >
          {content}
        </Panel>
        <Panel headerVariant="band" title={trail} bodyClassName="p-4">
          {selection?.kind === 'class' ? (
            <ClassPanel key={selection.classId} classId={selection.classId} admin={Boolean(admin)} onDeleted={() => setSelection(null)}
              request={classRequest?.classId === selection.classId ? classRequest.kind : null} onRequestTaken={() => setClassRequest(null)} />
          ) : school ? (
            <SchoolPanel
              key={school.id}
              school={school}
              admin={Boolean(admin)}
              actorId={identity?.id ?? ''}
              onClassCreated={(classId, leadId) => setSelection({ kind: 'class', schoolId: school.id, classId, key: `class:${school.id}:${leadId || 'unassigned'}:${classId}` })}
              request={request?.schoolId === school.id ? request : null}
              onRequestTaken={() => setRequest(null)}
            />
          ) : (
            <EmptyState title={t('roster.selectPrompt')} />
          )}
        </Panel>
      </div>
      <FormDialog
        open={creating}
        title={t('roster.addSchool')}
        fields={[
          { name: 'name', label: t('roster.school.name'), type: 'text' },
          { name: 'code', label: t('roster.school.codeLabel'), type: 'text', hint: t('roster.school.codeHint') },
        ]}
        submitLabel={t('roster.addSchool')}
        busy={busy}
        error={error}
        onCancel={() => { setCreating(false); setError(null); }}
        onSubmit={(v) => void createSchool(v)}
      />
      <FormDialog
        open={move !== null}
        title={t('roster.move.title')}
        description={move ? moveText(move) : undefined}
        fields={[]}
        submitLabel={t('roster.move.confirm')}
        busy={busy}
        error={moveError}
        onCancel={() => { setMove(null); setMoveError(null); }}
        onSubmit={() => void runMove()}
      />
      <FormDialog
        open={removal !== null}
        title={removal ? t(removal.kind === 'deleteSchool' ? 'roster.confirm.deleteSchoolTitle' : 'roster.confirm.removeTeacherTitle', { school: removal.school.name, teacher: removal.kind === 'removeTeacher' ? removal.teacher.name : '' }) : ''}
        description={removal ? t(removal.kind === 'deleteSchool' ? 'roster.confirm.deleteSchoolBody' : 'roster.confirm.removeTeacherBody') : undefined}
        fields={[]}
        submitLabel={removal?.kind === 'deleteSchool' ? t('roster.menu.deleteSchool') : t('roster.menu.removeTeacher')}
        busy={busy}
        error={removalError}
        onCancel={() => { setRemoval(null); setRemovalError(null); }}
        onSubmit={() => void runRemoval()}
      />
    </div>
  );
}
