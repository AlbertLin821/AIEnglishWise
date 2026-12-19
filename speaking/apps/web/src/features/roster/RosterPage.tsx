import { useEffect, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, ConfirmDialog, EmptyState, ErrorState, LoadingState } from '@speakingwise/ui';

import { useSession } from '../../lib/session';
import { ClassPanel } from './ClassPanel';
import {
  askAt, cameFromSchool, classesOf, filterClasses, locate, matchesStaff, rosterHref, searchRoster, settledHref, staffAt, teacherMatch, visitState, withoutAsk,
  type FolderAction, type RosterAsk, type RosterMove,
} from './folders';
import { FormDialog } from './FormDialog';
import { RosterError, rosterApi, rosterErrorKey } from './roster-api';
import { ClassGrid, RosterCrumbs, RosterHeader, SchoolGrid, TeacherStrip } from './RosterFolders';
import { SchoolPanel } from './SchoolPanel';
import { StaffPanel } from './StaffPanel';
import { CreateStaffButton, staffResults, StaffTreeView } from './StaffTreePage';

import './roster.css';

type MoveAction = Extract<FolderAction, { kind: 'moveClass' | 'moveTeacher' }>;
type Removal = Extract<FolderAction, { kind: 'removeTeacher' | 'deleteSchool' }>;

/** The toolbar of a folder page: one search field with its label above it. */
function SearchBar({ label, value, onChange }: { label: string; value: string; onChange: (text: string) => void }) {
  return (
    <div className="staff-toolbar">
      <label className="staff-toolbar__field staff-toolbar__field--search">
        {label}
        <input type="search" className="staff-input" value={value} autoComplete="off" onChange={(event) => onChange(event.target.value)} />
      </label>
    </div>
  );
}

/**
 * 「班級與學生」 as folders: the schools, then a school's classes, then one class with its
 * teachers and students. The place is kept in `?school=…&class=…`, so the back button goes up
 * one folder and a reload stays put.
 */
export function RosterPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const arrival = useNavigationType();
  const [params] = useSearchParams();
  const identity = useSession((state) => state.identity);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Back restores each visit's search without putting names or accounts in the URL. */
  const [searches, setSearches] = useState<Record<string, string>>({});
  /** A class or teacher waiting for the admin to choose the school it moves to. */
  const [pick, setPick] = useState<MoveAction | null>(null);
  const [move, setMove] = useState<RosterMove | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [removalError, setRemovalError] = useState<string | null>(null);
  const tree = useQuery({ queryKey: ['roster', 'tree', identity?.id, identity?.role], queryFn: rosterApi.tree, enabled: identity?.role === 'TEACHER' || identity?.role === 'ADMIN' });

  const admin = identity?.role === 'ADMIN';
  const schools = tree.data ?? [];
  const where = locate(params, schools, admin);
  const school = where.school;
  const classes = school ? classesOf(school) : [];
  const cls = classes.find((c) => c.id === where.classId);
  const staffId = admin && !cls ? params.get('staff') : null;
  const staff = useQuery({
    queryKey: ['roster', 'staff-tree', identity?.id], queryFn: rosterApi.staffTree, enabled: admin && (!school || !!staffId),
  });
  const account = staffId && staff.data ? staffAt(staff.data, staffId, school ?? undefined) : undefined;
  const place = `${school?.id ?? ''}:${cls?.id ?? ''}:${staffId ?? ''}`;
  const visit = `${identity?.id}:${location.key}:${place}`;
  const text = searches[visit] ?? '';
  const setText = (next: string) => setSearches((previous) => ({ ...previous, [visit]: next }));
  const others = pick ? schools.filter((s) => s.id !== pick.school.id) : [];

  // Every folder lives at /roster, so the app's scroll reset (which waits for a new path) never runs
  // here. Opening a folder starts at its top; back and forward keep the position the browser restores.
  useLayoutEffect(() => {
    if (arrival !== 'POP') window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    // Only a change of folder, not the kind of navigation on its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place]);

  // An address that names a school or class that is gone is corrected once the list is settled, so a
  // copied or reloaded address is one that still means something. Never while the list is loading or
  // reloading: a class that was just created is not in it yet.
  const missingAccount = staff.data && !staff.isFetching && !account;
  const settled = tree.data && !tree.isFetching ? settledHref(params, where, missingAccount ? null : staffId || null) : null;
  useEffect(() => {
    if (settled) navigate(settled, { replace: true, state: location.state });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled]);

  if (identity?.role === 'STUDENT') return <Navigate to="/" replace />;

  /**
   * Opens a folder, unless that is where the viewer already is. An ask (a dialog for that page to
   * open) travels in the history entry, so it belongs to this one visit.
   */
  const go = (schoolId?: string, classId?: string, ask?: RosterAsk) => {
    const here = (school?.id ?? null) === (schoolId ?? null) && (cls?.id ?? null) === (classId ?? null);
    if (here && !ask) return;
    // A class opened from its own school's page has that page one step back.
    const fromSchool = here ? cameFromSchool(location.state) : Boolean(classId) && !cls && school?.id === schoolId;
    navigate(rosterHref(params, schoolId, classId), { replace: here, state: visitState(ask, fromSchool) });
  };
  /** The page opened what was asked for; forget it, so a reload or a return does not open it again. */
  const askTaken = () => navigate({ pathname: location.pathname, search: location.search }, { replace: true, state: withoutAsk(location.state) });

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
      navigate(rosterHref(params, created.id));
    } catch (failure) {
      setError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  const moveText = (m: RosterMove): string => {
    if (m.kind === 'class') return t('roster.move.classToSchool', { class: m.cls.name, school: m.to.name, students: m.cls.studentCount, code: m.to.code });
    const students = m.teacher.classes.reduce((sum, c) => sum + c.studentCount, 0);
    const { same, namesakes } = teacherMatch(m.teacher, m.to);
    const values = { teacher: m.teacher.name, account: m.teacher.account, school: m.to.name, from: m.from.name, classes: m.teacher.classes.length, students, code: m.to.code };
    if (same) return t('roster.move.teacherSame', values);
    const base = t('roster.move.teacherToSchool', values);
    if (!namesakes.length) return base;
    return `${t('roster.move.teacherNamesake', { ...values, accounts: namesakes.map((x) => x.account).join(t('roster.listJoin')) })} ${base}`;
  };

  /** The school is chosen; what is left is the confirmation that says what moves along. */
  const confirmPick = (schoolId: string) => {
    const to = schools.find((s) => s.id === schoolId);
    if (!pick || !to) return;
    setMoveError(null);
    setMove(pick.kind === 'moveClass' ? { kind: 'class', cls: pick.cls, from: pick.school, to } : { kind: 'teacher', teacher: pick.teacher, from: pick.school, to });
    setPick(null);
  };

  const runMove = async () => {
    if (!move) return;
    setBusy(true);
    setMoveError(null);
    try {
      if (move.kind === 'teacher') await rosterApi.moveTeacher(move.teacher.id, move.from.id, move.to.id);
      else await rosterApi.moveClass(move.cls.id, move.to.id);
      await client.invalidateQueries({ queryKey: ['roster'] });
      // The viewer stays where the move was started: the school it left, or the search that found it.
      setMove(null);
    } catch (failure) {
      const names = failure instanceof RosterError ? failure.details.students ?? failure.details.accounts : undefined;
      // Reload so the folders show where things are now.
      await client.invalidateQueries({ queryKey: ['roster'] });
      const list = Array.isArray(names) ? names.join(t('roster.listJoin')) : '';
      const key = failure instanceof RosterError && failure.code === 'ACCOUNT_TAKEN' && list ? 'roster.move.accountTaken' : rosterErrorKey(failure);
      setMoveError(t(key, { names: list }));
    } finally {
      setBusy(false);
    }
  };

  const act = (action: FolderAction) => {
    switch (action.kind) {
      case 'removeTeacher':
      case 'deleteSchool':
        setRemovalError(null);
        setRemoval(action);
        return;
      case 'moveClass':
      case 'moveTeacher':
        setPick(action);
        return;
      case 'addStudent':
      case 'deleteClass':
      case 'assignTeacher':
        // The class panel owns these dialogs, so open the class and let it open one.
        go(action.school.id, action.cls.id, { level: 'class', kind: action.kind === 'addStudent' ? 'add-student' : action.kind === 'deleteClass' ? 'delete' : 'add-teacher' });
        return;
      case 'addClass':
      case 'addTeacher':
        // Adding happens in the school panel, so open that school and let it open the dialog.
        go(action.school.id, undefined, action.kind === 'addTeacher' ? { level: 'school', kind: 'teacher' } : { level: 'school', kind: 'class', leadId: action.teacher?.id });
    }
  };

  const runRemoval = async () => {
    if (!removal) return;
    setBusy(true);
    setRemovalError(null);
    try {
      if (removal.kind === 'deleteSchool') await rosterApi.deleteSchool(removal.school.id);
      else await rosterApi.removeSchoolTeacher(removal.school.id, removal.teacher.id);
      await client.invalidateQueries({ queryKey: ['roster'] });
      setRemoval(null);
    } catch (failure) {
      setRemovalError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  // The first step is the page the menu opens: the schools, or the one school of a teacher who has no list to choose from.
  const steps = [
    { label: t('roster.title'), to: rosterHref(params) },
    ...(school && where.showRoot ? [{ label: school.name, to: rosterHref(params, school.id) }] : []),
    ...(school && cls ? [{ label: cls.name, to: rosterHref(params, school.id, cls.id) }] : []),
    ...(staffId ? [{ label: account?.name ?? t('roster.staff.title'), to: rosterHref(params, school?.id, undefined, staffId) }] : []),
  ];
  // A single step is the page itself, which its title already says.
  const crumbs = steps.length > 1 ? <RosterCrumbs steps={steps} /> : undefined;
  const classHref = (schoolId: string, classId: string) => rosterHref(params, schoolId, classId);
  const noMatch = (title: string) => (
    <EmptyState title={title} description={t('roster.searchEmptyHint')} action={<Button variant="outline" onClick={() => setText('')}>{t('roster.searchClear')}</Button>} />
  );
  const actions = admin ? <>
    {staff.data && <CreateStaffButton schools={staff.data.schools} />}
    <Button onClick={() => setCreating(true)}>{t('roster.addSchool')}</Button>
  </> : undefined;
  const staffStatus = admin && !staff.data && (
    staff.isError
      ? <ErrorState title={t('roster.loadFailed')} description={t(rosterErrorKey(staff.error))} retryLabel={t('roster.retry')} onRetry={() => void staff.refetch()} />
      : <LoadingState label={t('roster.loading')} />
  );

  let body;
  if (tree.isPending) body = <><RosterHeader title={t('roster.title')} /><LoadingState label={t('roster.loading')} /></>;
  // A reload in the background that fails keeps what is on screen; only a first load with nothing to show is an error page.
  else if (tree.isError && !tree.data) {
    body = (
      <>
        <RosterHeader title={t('roster.title')} />
        <ErrorState title={t('roster.loadFailed')} description={t(rosterErrorKey(tree.error))} retryLabel={t('roster.retry')} onRetry={() => void tree.refetch()} />
      </>
    );
  } else if (staffId) {
    body = (
      <>
        <RosterHeader title={t(account?.role === 'TEACHER' ? 'roster.staff.manage' : 'roster.staff.title')} crumbs={crumbs} />
        {staffStatus}
        {staff.data && (account ? (
          <section aria-label={t('roster.detail')} className="staff-panel staff-panel--flush roster-staff__detail">
            <StaffPanel key={account.id} staff={account} schools={staff.data.schools} selfId={identity?.id ?? ''} />
          </section>
        ) : <EmptyState title={t('roster.staff.searchEmpty')} />)}
      </>
    );
  } else if (school && cls) {
    body = (
      <ClassPanel
        key={cls.id}
        classId={cls.id}
        name={cls.name}
        crumbs={crumbs}
        admin={admin}
        // Back to the school. When that page is one step back, go back to it instead of adding it again,
        // so the next Back leaves the school.
        onDeleted={() => (cameFromSchool(location.state) ? navigate(-1) : navigate(rosterHref(params, school.id), { replace: true }))}
        request={askAt(location.state, 'class')?.kind ?? null}
        onRequestTaken={askTaken}
      />
    );
  } else if (school) {
    const teachers = school.teachers.filter((person) => matchesStaff(person, text));
    const shown = filterClasses(classes, text, teachers);
    const teacherList = (!text.trim() || teachers.length > 0) && (
      <TeacherStrip school={school} teachers={teachers} canManage={admin} onAction={act} />
    );
    body = (
      <SchoolPanel
        key={school.id}
        school={school}
        admin={admin}
        actorId={identity?.id ?? ''}
        onClassCreated={(classId) => go(school.id, classId)}
        request={askAt(location.state, 'school')}
        onRequestTaken={askTaken}
        crumbs={crumbs}
      >
        {(classes.length > 0 || school.teachers.length > 0) && <SearchBar label={t('roster.searchClasses')} value={text} onChange={setText} />}
        {admin && teacherList}
        {(!text.trim() || shown.length > 0) && <section aria-labelledby="school-classes" className="roster-section">
          <h2 id="school-classes" className="staff-section-title">{t('roster.school.classes', { count: shown.length })}</h2>
          {classes.length === 0 ? (
            <EmptyState
              title={t('roster.school.noClasses')}
              description={t('roster.school.noClassesHint')}
              action={<Button variant="outline" onClick={() => go(school.id, undefined, { level: 'school', kind: 'class' })}>{t('roster.school.addClass')}</Button>}
            />
          ) : (
            <ClassGrid items={shown.map((item) => ({ school, cls: item }))} canManage={admin} hrefFor={classHref} onAction={act} fromSchool />
          )}
        </section>}
        {!admin && teacherList}
        {text.trim() && !teachers.length && !shown.length && noMatch(t('roster.searchClassesEmpty'))}
      </SchoolPanel>
    );
  } else {
    const found = searchRoster(schools, text);
    const people = admin && staff.data ? staffResults(staff.data, text) : null;
    body = (
      <>
        <RosterHeader title={t('roster.title')} actions={actions} />
        {(schools.length > 0 || admin) && <SearchBar label={t(admin ? 'roster.searchAll' : 'roster.search')} value={text} onChange={setText} />}
        {!schools.length && !text.trim() && <EmptyState title={t('roster.empty')} description={t(admin ? 'roster.emptyAdmin' : 'roster.emptyTeacher')} />}
        {found.schools.length > 0 && (
          <div className="roster-section">
            <SchoolGrid schools={found.schools} canManage={admin} hrefFor={(schoolId) => rosterHref(params, schoolId)} onAction={act} />
          </div>
        )}
        {found.classes.length > 0 && (
          <section aria-labelledby="matched-classes" className="roster-section">
            <h2 id="matched-classes" className="staff-section-title">{t('roster.folder.matchedClasses')}</h2>
            <ClassGrid items={found.classes} canManage={admin} hrefFor={classHref} onAction={act} showSchool />
          </section>
        )}
        {staffStatus}
        {people && (
          <section className="roster-section" aria-labelledby="roster-staff">
            <h2 id="roster-staff" className="staff-section-title">{t('roster.staff.treeLabel')}</h2>
            <div className="staff-panel roster-staff__list">
              {/* A collapsed school from the last search must not hide matches for a new query. */}
              <StaffTreeView key={text.trim().toLowerCase()} tree={people} selectedKey={null} onSelect={(schoolId, person) => navigate(rosterHref(params, schoolId, undefined, person.id))} />
            </div>
          </section>
        )}
        {text.trim() && !found.schools.length && !found.classes.length && !people && !staffStatus && noMatch(t('roster.searchEmpty'))}
      </>
    );
  }

  return (
    <div data-roster-page className="roster-page">
      {body}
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
        open={pick !== null}
        title={t('roster.move.pickTitle')}
        // With nowhere to move to, the dialog only says so and closes.
        description={others.length ? undefined : t('roster.move.noOtherSchool')}
        fields={others.length ? [{ name: 'schoolId', label: t('roster.move.pickLabel'), type: 'select', options: others.map((s) => ({ value: s.id, label: s.name })) }] : []}
        submitLabel={others.length ? t('roster.move.next') : t('roster.close')}
        onCancel={() => setPick(null)}
        onSubmit={(v) => (others.length ? confirmPick(String(v.schoolId || others[0]!.id)) : setPick(null))}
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
      {/* Deleting a school and taking a teacher out of it: the one filled red button, and 取消 has the focus. */}
      <ConfirmDialog
        open={removal !== null}
        title={removal ? t(removal.kind === 'deleteSchool' ? 'roster.confirm.deleteSchoolTitle' : 'roster.confirm.removeTeacherTitle', { school: removal.school.name, teacher: removal.kind === 'removeTeacher' ? removal.teacher.name : '' }) : ''}
        confirmLabel={removal?.kind === 'deleteSchool' ? t('roster.menu.deleteSchool') : t('roster.menu.removeTeacher')}
        cancelLabel={t('roster.cancel')}
        busy={busy}
        onCancel={() => { setRemoval(null); setRemovalError(null); }}
        onConfirm={() => void runRemoval()}
      >
        {removal ? t(removal.kind === 'deleteSchool' ? 'roster.confirm.deleteSchoolBody' : 'roster.confirm.removeTeacherBody') : ''}
        {removalError && <p role="alert" className="staff-field__error">{removalError}</p>}
      </ConfirmDialog>
    </div>
  );
}
