import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, StaffBadge, StaffEmpty, StaffPager, usePagination } from '@speakingwise/ui';

import { useItemMenu } from './FolderCard';
import { RosterHeader } from './RosterFolders';
import type { ClassDetail, PasswordRequest, Platform } from './roster-api';

export interface StudentRef {
  id: string;
  account: string;
  name: string;
}

export interface ClassActions {
  rename: () => void;
  remove: () => void;
  setPlatform: (platform: Platform, value: boolean | null) => void;
  addTeacher: () => void;
  toggleLead: (teacher: { id: string; lead: boolean }) => void;
  removeTeacher: (teacherId: string) => void;
  importStudents: () => void;
  addStudent: () => void;
  renameStudent: (student: StudentRef) => void;
  removeStudent: (student: StudentRef) => void;
  resetPassword: (student: StudentRef) => void;
}

interface Props {
  detail: ClassDetail;
  admin: boolean;
  /** The signed-in identity: a co-teacher (non-lead) only gets the controls a co-teacher may use. */
  viewerId?: string;
  requests: PasswordRequest[];
  busy?: boolean;
  actions?: Partial<ClassActions>;
  /** The breadcrumb above the class name. */
  crumbs?: ReactNode;
  /** A message under the header, such as an action that failed. */
  notice?: ReactNode;
  /** The class's points, as one more settings row (admins only). */
  points?: ReactNode;
}

const PLATFORMS: Platform[] = ['speaking', 'writing'];
/** Students per page; a class longer than this gets the pager. */
const PAGE_SIZE = 25;
const quiet = 'staff-btn staff-btn--quiet staff-btn--compact';

type Student = ClassDetail['students'][number];

/** One student: name, account, platforms, the most used action and a menu with the rest. */
function StudentRow({ student, busy, actions }: { student: Student; busy: boolean; actions: Partial<ClassActions> }) {
  const { t } = useTranslation();
  const ref: StudentRef = { id: student.id, account: student.account, name: student.name };
  const more = useItemMenu(`student:${student.id}`, student.name, [
    { key: 'rename', label: t('roster.student.rename'), onSelect: () => actions.renameStudent?.(ref) },
    // Also in the menu, because the row's own button is hidden on a phone.
    { key: 'reset', label: t('roster.student.resetPassword'), onSelect: () => actions.resetPassword?.(ref) },
    { key: 'remove', label: t('roster.student.remove'), danger: true, onSelect: () => actions.removeStudent?.(ref) },
  ]);
  return (
    <tr data-student={student.id} onContextMenu={more.onContextMenu}>
      <td data-cell="name">
        {student.name}
        {/* The menu is fixed to the viewport, so it must not sit in the actions cell, which a phone moves with a transform. */}
        {more.menu}
      </td>
      <td data-cell="fact">{student.account}</td>
      <td data-cell="fact">
        <span className="roster-platforms">
          {PLATFORMS.map((platform) => (student.platforms.includes(platform)
            ? <StaffBadge key={platform} tone="success">{t(`platform.${platform}`)}</StaffBadge>
            : <StaffBadge key={platform} tone="neutral">{t('roster.student.platformOff', { platform: t(`platform.${platform}`) })}</StaffBadge>))}
        </span>
      </td>
      <td data-cell="actions">
        <button type="button" className={`${quiet} staff-only-wide`} disabled={busy} onClick={() => actions.resetPassword?.(ref)}>{t('roster.student.resetPassword')}</button>
        {more.button}
      </td>
    </tr>
  );
}

export function ClassDetailView({ detail, admin, viewerId, requests, busy = false, actions = {}, crumbs, notice, points }: Props) {
  const { t, i18n } = useTranslation();
  // Deleting the class, lead changes and removing another teacher are for an admin or a lead.
  const canLead = admin || detail.teachers.some((teacher) => teacher.id === viewerId && teacher.lead);

  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const shown = useMemo(
    () => (needle ? detail.students.filter((s) => s.name.toLowerCase().includes(needle) || s.account.toLowerCase().includes(needle)) : detail.students),
    [detail.students, needle],
  );
  const paging = usePagination(shown, PAGE_SIZE);
  const { setPage } = paging;
  // A new search starts from its first page.
  useEffect(() => setPage(1), [needle, setPage]);

  return (
    <>
      <RosterHeader
        crumbs={crumbs}
        title={detail.name}
        description={t('roster.class.summary', { students: detail.students.length, teachers: detail.teachers.length })}
        actions={<>
          <Button variant="ghost" disabled={busy} onClick={actions.rename}>{t('roster.class.rename')}</Button>
          <Button variant="outline" disabled={busy} onClick={actions.addStudent}>{t('roster.student.add')}</Button>
          <Button disabled={busy} onClick={actions.importStudents}>{t('roster.import.open')}</Button>
        </>}
      />
      {notice}

      <div role="group" aria-label={t('roster.class.settings')} className="staff-panel roster-rows roster-section">
        <section aria-labelledby="class-platforms" className="roster-row">
          <h2 id="class-platforms" className="roster-row__label">{t('roster.class.platforms')}</h2>
          <div className="roster-row__body">
            {admin ? PLATFORMS.map((platform) => {
              // A class that was never set follows its school; the switch shows what is in effect, and a press sets the opposite.
              const on = detail.platforms.includes(platform);
              return (
                <button
                  key={platform}
                  type="button"
                  aria-pressed={on}
                  data-platform={platform}
                  data-state={on ? 'on' : 'off'}
                  disabled={busy}
                  className="roster-switch"
                  onClick={() => actions.setPlatform?.(platform, !on)}
                >
                  <span>{t(`platform.${platform}`)}</span>
                  <span className="roster-switch__state">{t(on ? 'roster.platform.on' : 'roster.platform.closed')}</span>
                </button>
              );
            }) : detail.platforms.length ? detail.platforms.map((platform) => (
              <span key={platform} data-chip={platform} className="staff-badge" data-tone="success">{t(`platform.${platform}`)}</span>
            )) : <span className="staff-muted">{t('roster.platform.none')}</span>}
          </div>
        </section>

        <section aria-labelledby="class-teachers" className="roster-row">
          <h2 id="class-teachers" className="roster-row__label">{t('roster.class.teachers')}</h2>
          <div className="roster-row__body">
            <ul className="roster-people roster-row__main">
              {detail.teachers.map((teacher) => (
                <li key={teacher.id} className="roster-person">
                  <span className="roster-person__who">
                    <span className="roster-person__name">{teacher.name}</span>
                    {teacher.lead && <StaffBadge tone="info">{t('roster.class.lead')}</StaffBadge>}
                  </span>
                  <span className="roster-person__actions">
                    {canLead && (
                      <button type="button" className={quiet} disabled={busy} onClick={() => actions.toggleLead?.(teacher)}>
                        {teacher.lead ? t('roster.class.unsetLead') : t('roster.class.setLead')}
                      </button>
                    )}
                    {(canLead || teacher.id === viewerId) && (
                      <button type="button" className="staff-btn staff-btn--danger staff-btn--compact" data-remove-teacher={teacher.id} disabled={busy} onClick={() => actions.removeTeacher?.(teacher.id)}>{teacher.id === viewerId ? t('roster.class.leave') : t('roster.remove')}</button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {actions.addTeacher && (
              <button type="button" className="staff-btn staff-btn--compact roster-row__end" disabled={busy} onClick={actions.addTeacher}>{t('roster.class.addCoTeacher')}</button>
            )}
          </div>
        </section>

        {requests.length > 0 && (
          <section aria-labelledby="class-requests" className="roster-row">
            <h2 id="class-requests" className="roster-row__label" aria-label={t('roster.class.requests', { count: requests.length })}>
              {t('roster.class.requestsLabel')}
              <StaffBadge tone="warn">{requests.length}</StaffBadge>
            </h2>
            <div className="roster-row__body">
              <ul className="roster-people roster-row__main">
                {requests.map((request) => (
                  <li key={request.id} className="roster-person">
                    <span className="roster-person__who">
                      <span className="roster-person__name">{request.name}</span>
                      <span className="roster-person__sub">{request.account}</span>
                    </span>
                    <span className="roster-person__actions">
                      <button type="button" className={quiet} disabled={busy} onClick={() => actions.resetPassword?.({ id: request.studentId, account: request.account, name: request.name })}>
                        {t('roster.student.resetPassword')}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {points}
      </div>

      <section aria-labelledby="class-students" className="roster-section">
        <h2 id="class-students" className="staff-section-title">{t('roster.class.students', { count: detail.students.length })}</h2>
        {detail.students.length === 0 ? (
          <StaffEmpty
            title={t('roster.class.noStudents')}
            description={t('roster.class.noStudentsHint')}
            action={<Button variant="outline" disabled={busy} onClick={actions.importStudents}>{t('roster.import.open')}</Button>}
          />
        ) : (
          <>
            <div className="staff-toolbar">
              <label className="staff-toolbar__field staff-toolbar__field--search">
                {t('roster.student.search')}
                <input type="search" className="staff-input" value={query} placeholder={t('roster.student.searchHint')} autoComplete="off" onChange={(event) => setQuery(event.target.value)} />
              </label>
            </div>
            <div className="staff-table-wrap" data-student-table>
              <table className="staff-table roster-students" data-narrow="rows">
                <caption className="staff-sr">{t('roster.class.students', { count: detail.students.length })}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('roster.student.name')}</th>
                    <th scope="col">{t('roster.student.account')}</th>
                    <th scope="col">{t('roster.class.platforms')}</th>
                    <th scope="col" data-cell="actions"><span className="staff-sr">{t('roster.student.actions')}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {paging.pageItems.map((student) => <StudentRow key={student.id} student={student} busy={busy} actions={actions} />)}
                  {shown.length === 0 && (
                    <tr className="staff-table__empty">
                      <td colSpan={4}>
                        <StaffEmpty
                          plain
                          title={t('roster.student.searchEmpty')}
                          description={t('roster.searchEmptyHint')}
                          action={<button type="button" className="staff-btn" onClick={() => setQuery('')}>{t('roster.searchClear')}</button>}
                        />
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <StaffPager {...paging.pager} locale={i18n.language} />
          </>
        )}
      </section>

      {canLead && (
        <div className="roster-danger">
          <p>{t('roster.class.deleteBody')}</p>
          <Button variant="danger" disabled={busy} onClick={actions.remove}>{t('roster.class.delete')}</Button>
        </div>
      )}
    </>
  );
}
