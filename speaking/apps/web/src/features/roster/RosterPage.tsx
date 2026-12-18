import { useEffect, useLayoutEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, EmptyState, ErrorState, LoadingState, Panel } from '@speakingwise/ui';

import { writingHome } from '../../lib/accounts';
import { useSession } from '../../lib/session';
import { ClassPanel } from './ClassPanel';
import {
  askAt, cameFromSchool, classesOf, filterClasses, locate, rosterHref, searchRoster, settledHref, teacherMatch, visitState, withoutAsk,
  type FolderAction, type RosterAsk, type RosterMove,
} from './folders';
import { FormDialog } from './FormDialog';
import { RosterError, rosterApi, rosterErrorKey } from './roster-api';
import { ClassGrid, RosterCrumbs, SchoolGrid } from './RosterFolders';
import { SchoolPanel } from './SchoolPanel';

type MoveAction = Extract<FolderAction, { kind: 'moveClass' | 'moveTeacher' }>;
type Removal = Extract<FolderAction, { kind: 'removeTeacher' | 'deleteSchool' }>;

function SearchBox({ label, value, onChange }: { label: string; value: string; onChange: (text: string) => void }) {
  return (
    <label className="flex min-w-0 grow sm:grow-0">
      <span className="sr-only">{label}</span>
      <input
        type="search"
        value={value}
        placeholder={label}
        autoComplete="off"
        className="h-11 w-full min-w-0 rounded-md border border-line-strong bg-white px-3 text-base text-ink placeholder:text-ink-soft sm:w-64"
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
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
  /** Search text belongs to one folder; opening another starts with an empty box. */
  const [search, setSearch] = useState({ place: '', text: '' });
  /** A class or teacher waiting for the admin to choose the school it moves to. */
  const [pick, setPick] = useState<MoveAction | null>(null);
  const [move, setMove] = useState<RosterMove | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const [removalError, setRemovalError] = useState<string | null>(null);
  const tree = useQuery({ queryKey: ['roster', 'tree'], queryFn: rosterApi.tree, enabled: identity?.role !== 'STUDENT' });

  const admin = identity?.role === 'ADMIN';
  const schools = tree.data ?? [];
  const where = locate(params, schools, admin);
  const school = where.school;
  const classes = school ? classesOf(school) : [];
  const cls = classes.find((c) => c.id === where.classId);
  const place = `${school?.id ?? ''}:${cls?.id ?? ''}`;
  const text = search.place === place ? search.text : '';
  const setText = (next: string) => setSearch({ place, text: next });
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
  const settled = tree.data && !tree.isFetching ? settledHref(params, where) : null;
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

  const steps = [
    ...(where.showRoot ? [{ label: t('roster.school.panel'), to: rosterHref(params) }] : []),
    ...(school ? [{ label: school.name, to: rosterHref(params, school.id) }] : []),
    ...(school && cls ? [{ label: cls.name, to: rosterHref(params, school.id, cls.id) }] : []),
  ];
  const classHref = (schoolId: string, classId: string) => rosterHref(params, schoolId, classId);
  const noMatch = (title: string) => (
    <EmptyState title={title} action={<Button variant="outline" size="sm" onClick={() => setText('')}>{t('roster.searchClear')}</Button>} />
  );

  let body;
  if (tree.isPending) body = <LoadingState label={t('roster.loading')} />;
  // A reload in the background that fails keeps what is on screen; only a first load with nothing to show is an error page.
  else if (tree.isError && !tree.data) body = <ErrorState title={t('roster.loadFailed')} description={t(rosterErrorKey(tree.error))} retryLabel={t('roster.retry')} onRetry={() => void tree.refetch()} />;
  else if (!schools.length) {
    body = (
      <EmptyState
        title={t('roster.empty')}
        description={admin ? t('roster.emptyAdmin') : t('roster.emptyTeacher')}
        action={admin ? <Button size="sm" onClick={() => setCreating(true)}>{t('roster.addSchool')}</Button> : undefined}
      />
    );
  } else if (school && cls) {
    body = (
      <ClassPanel
        key={cls.id}
        classId={cls.id}
        admin={admin}
        // Back to the school. When that page is one step back, go back to it instead of adding it again,
        // so the next Back leaves the school.
        onDeleted={() => (cameFromSchool(location.state) ? navigate(-1) : navigate(rosterHref(params, school.id), { replace: true }))}
        request={askAt(location.state, 'class')?.kind ?? null}
        onRequestTaken={askTaken}
      />
    );
  } else if (school) {
    const shown = filterClasses(classes, text);
    body = (
      <SchoolPanel
        key={school.id}
        school={school}
        admin={admin}
        actorId={identity?.id ?? ''}
        onClassCreated={(classId) => go(school.id, classId)}
        request={askAt(location.state, 'school')}
        onRequestTaken={askTaken}
        onAction={act}
      >
        <section aria-labelledby="school-classes" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 id="school-classes" className="text-sm font-semibold text-ink">{t('roster.school.classes', { count: classes.length })}</h3>
            {classes.length > 0 && <SearchBox label={t('roster.searchClasses')} value={text} onChange={setText} />}
          </div>
          {classes.length === 0 ? (
            <EmptyState
              title={t('roster.school.noClasses')}
              action={<Button size="sm" onClick={() => go(school.id, undefined, { level: 'school', kind: 'class' })}>{t('roster.school.addClass')}</Button>}
            />
          ) : shown.length === 0 ? (
            noMatch(t('roster.searchClassesEmpty'))
          ) : (
            <ClassGrid items={shown.map((item) => ({ school, cls: item }))} canManage={admin} hrefFor={classHref} onAction={act} fromSchool />
          )}
        </section>
      </SchoolPanel>
    );
  } else {
    const found = searchRoster(schools, text);
    body = (
      <>
        {found.schools.length > 0 && <SchoolGrid schools={found.schools} canManage={admin} hrefFor={(schoolId) => rosterHref(params, schoolId)} onAction={act} />}
        {found.classes.length > 0 && (
          <section aria-labelledby="matched-classes" className="flex flex-col gap-3">
            <h2 id="matched-classes" className="text-sm font-semibold text-ink">{t('roster.folder.matchedClasses')}</h2>
            <ClassGrid items={found.classes} canManage={admin} hrefFor={classHref} onAction={act} showSchool />
          </section>
        )}
        {!found.schools.length && !found.classes.length && noMatch(t('roster.searchEmpty'))}
      </>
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
      <Panel bodyClassName="flex flex-col gap-5 p-4">
        {/* A teacher with one school has a single step, the school's own name, which its heading already says. */}
        {schools.length > 0 && (!school || steps.length > 1) && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line pb-3">
            <RosterCrumbs steps={steps} />
            {!school && (
              <div className="flex min-w-0 grow flex-wrap items-center justify-end gap-3">
                <SearchBox label={t('roster.search')} value={text} onChange={setText} />
                {admin && <Button size="sm" onClick={() => setCreating(true)}>{t('roster.addSchool')}</Button>}
              </div>
            )}
          </div>
        )}
        {body}
      </Panel>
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
