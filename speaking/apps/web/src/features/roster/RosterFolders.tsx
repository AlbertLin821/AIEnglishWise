import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';

import { Button, StaffEmpty } from '@speakingwise/ui';

import { FolderCard, useItemMenu } from './FolderCard';
import { classMenu, rosterHref, schoolMenu, teacherLabels, teacherMenu, visitState, type FolderAction, type FolderClass } from './folders';
import type { TreeSchool, TreeTeacher } from './roster-api';
import type { TreeMenuItem } from './TreeBox';

const LABELS: Record<FolderAction['kind'], string> = {
  addClass: 'roster.school.addClass',
  addTeacher: 'roster.school.addTeacher',
  deleteSchool: 'roster.menu.deleteSchool',
  addStudent: 'roster.student.add',
  assignTeacher: 'roster.menu.assignTeacher',
  moveClass: 'roster.menu.moveToSchool',
  deleteClass: 'roster.class.delete',
  moveTeacher: 'roster.menu.moveToSchool',
  removeTeacher: 'roster.menu.removeTeacher',
};
const DANGER: FolderAction['kind'][] = ['deleteSchool', 'deleteClass', 'removeTeacher'];

/** Menu rows for a list of actions; choosing one hands the action to the page. */
function useMenuItems(onAction: (action: FolderAction) => void) {
  const { t } = useTranslation();
  return (actions: FolderAction[]): TreeMenuItem[] =>
    actions.map((action) => ({
      key: action.kind,
      // On a teacher, adding a class means a class this teacher leads; the wording says so.
      label: t(action.kind === 'addClass' && action.teacher ? 'roster.menu.addClassFor' : LABELS[action.kind]),
      danger: DANGER.includes(action.kind),
      onSelect: () => onAction(action),
    }));
}

/** As many folders as fit without hiding their menu controls. */
function Grid({ label, children }: { label: string; children: ReactNode }) {
  return <ul aria-label={label} className="roster-grid">{children}</ul>;
}

interface HeaderProps {
  /** The breadcrumb of a drill-in page; left out on the first page. */
  crumbs?: ReactNode;
  title: string;
  /** One muted line under the title. */
  description?: ReactNode;
  /** Buttons at the right, the main one last. */
  actions?: ReactNode;
}

/** The page header of every roster page: breadcrumb, title, one line about it, actions at the right. */
export function RosterHeader({ crumbs, title, description, actions }: HeaderProps) {
  return (
    <div className="staff-heading">
      <div className="staff-heading__text">
        {crumbs}
        <h1>{title}</h1>
        {description && <p className="staff-heading__desc">{description}</p>}
      </div>
      {actions && <div className="staff-heading__actions">{actions}</div>}
    </div>
  );
}

interface SchoolGridProps {
  schools: TreeSchool[];
  /** Admins also add teachers and delete schools. */
  canManage: boolean;
  hrefFor: (schoolId: string) => string;
  onAction: (action: FolderAction) => void;
}

export function SchoolGrid({ schools, canManage, hrefFor, onAction }: SchoolGridProps) {
  const { t } = useTranslation();
  const items = useMenuItems(onAction);
  return (
    <Grid label={t('roster.folder.schools')}>
      {schools.map((school) => (
        <FolderCard
          key={school.id}
          id={`school:${school.id}`}
          to={hrefFor(school.id)}
          title={school.name}
          subtitle={t('roster.school.code', { code: school.code })}
          meta={t('roster.node.school', { classes: school.classCount, students: school.studentCount })}
          menu={items(schoolMenu(school, canManage))}
        />
      ))}
    </Grid>
  );
}

interface ClassGridProps {
  /** Each class with the school it is in, so one grid can also hold search results from several schools. */
  items: { school: TreeSchool; cls: FolderClass }[];
  canManage: boolean;
  hrefFor: (schoolId: string, classId: string) => string;
  onAction: (action: FolderAction) => void;
  /** Search results: say which school each class is in. */
  showSchool?: boolean;
  /** This grid is on the school's own page, so a class opened from it has that page one step back. */
  fromSchool?: boolean;
}

export function ClassGrid({ items, canManage, hrefFor, onAction, showSchool = false, fromSchool = false }: ClassGridProps) {
  const { t } = useTranslation();
  const menuItems = useMenuItems(onAction);
  const teachers = (cls: FolderClass) => {
    const names = cls.teachers.slice(0, 2).map((x) => x.name).join(t('roster.listJoin'));
    return cls.teachers.length > 2 ? t('roster.folder.teachersMore', { names, count: cls.teachers.length }) : names;
  };
  return (
    <Grid label={t('roster.folder.classes')}>
      {items.map(({ school, cls }) => {
        const students = t('roster.node.class', { students: cls.studentCount });
        return (
          <FolderCard
            key={`${school.id}:${cls.id}`}
            id={`class:${cls.id}`}
            to={hrefFor(school.id, cls.id)}
            state={visitState(undefined, fromSchool)}
            title={cls.name}
            subtitle={cls.teachers.length ? teachers(cls) : undefined}
            badge={cls.teachers.length ? undefined : t('roster.node.unassigned')}
            meta={showSchool ? `${school.name} · ${students}` : students}
            menu={menuItems(classMenu(school, cls, canManage))}
          />
        );
      })}
    </Grid>
  );
}

/** 班級與學生 › 校名 › 班名, above the page title. Every step but the last is a link back up. */
export function RosterCrumbs({ steps }: { steps: { label: string; to: string }[] }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('roster.crumbs')}>
      <ol className="staff-crumbs roster-crumbs">
        {steps.map((step, index) => (
          <li key={step.to}>
            {index > 0 && <span aria-hidden="true">›</span>}
            {index === steps.length - 1 ? <span aria-current="page">{step.label}</span> : <Link to={step.to}>{step.label}</Link>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function TeacherChip({ school, teacher, label, menu }: { school: TreeSchool; teacher: TreeTeacher; label: string; menu: TreeMenuItem[] }) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const more = useItemMenu(`teacher:${teacher.id}`, label, menu);
  const name = <span className="roster-chip__name">{label}</span>;
  const count = <span className="roster-chip__meta">{t('roster.node.teacher', { classes: teacher.classes.length })}</span>;
  return (
    <li data-teacher={teacher.id} className={menu.length ? 'roster-chip' : 'roster-chip roster-chip--plain'} onContextMenu={more.onContextMenu}>
      {menu.length ? (
        <Link title={label} className="roster-chip__text roster-chip__link" to={rosterHref(params, school.id, undefined, teacher.id)}>
          {name}{count}
          <span className="roster-chip__detail">{t('roster.staff.manage')}</span>
        </Link>
      ) : <span title={label} className="roster-chip__text">{name}{count}</span>}
      {more.button}
      {more.menu}
    </li>
  );
}

interface TeacherStripProps {
  school: TreeSchool;
  teachers?: TreeTeacher[];
  canManage: boolean;
  onAction: (action: FolderAction) => void;
}

/** The school's teachers, under its classes. Admins get a menu on each. */
export function TeacherStrip({ school, teachers = school.teachers, canManage, onAction }: TeacherStripProps) {
  const { t } = useTranslation();
  const items = useMenuItems(onAction);
  const label = teacherLabels(school.teachers, (name, account) => t('roster.node.namesake', { name, account }));
  return (
    <section aria-labelledby="school-teachers" className="roster-section">
      <h2 id="school-teachers" className="staff-section-title">{t('roster.school.teachers', { count: teachers.length })}</h2>
      {teachers.length === 0 ? (
        <StaffEmpty
          title={t('roster.school.noTeachers')}
          description={t('roster.school.noTeachersHint')}
          action={canManage ? <Button variant="outline" onClick={() => onAction({ kind: 'addTeacher', school })}>{t('roster.school.addTeacher')}</Button> : undefined}
        />
      ) : (
        <ul className="roster-chips">
          {teachers.map((teacher) => (
            <TeacherChip key={teacher.id} school={school} teacher={teacher} label={label(teacher)} menu={items(teacherMenu(school, teacher, canManage))} />
          ))}
        </ul>
      )}
    </section>
  );
}
