import { useTranslation } from 'react-i18next';

import { Button, EmptyState } from '@speakingwise/ui';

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
}

const PLATFORMS: Platform[] = ['speaking', 'writing'];
/** Green is on, red is off. */
const PLATFORM_TONE = {
  on: 'border-success bg-success/15 text-ink',
  off: 'border-danger bg-danger-light text-danger',
} as const;
const chip ='inline-flex min-h-7 items-center rounded-md bg-brand-light px-2 text-xs font-semibold text-brand';
const link = 'inline-flex min-h-11 items-center px-2 text-sm font-semibold text-brand underline disabled:opacity-50';

export function ClassDetailView({ detail, admin, viewerId, requests, busy = false, actions = {} }: Props) {
  const { t } = useTranslation();
  // Deleting the class, lead changes and removing another teacher are for an admin or a lead.
  const canLead = admin || detail.teachers.some((teacher) => teacher.id === viewerId && teacher.lead);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold text-ink">{detail.name}</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={busy} onClick={actions.rename}>{t('roster.class.rename')}</Button>
          {canLead && <Button variant="danger" size="sm" disabled={busy} onClick={actions.remove}>{t('roster.class.delete')}</Button>}
        </div>
      </header>

      <section aria-labelledby="class-platforms" className="flex flex-col gap-2">
        <h3 id="class-platforms" className="text-sm font-semibold text-ink">{t('roster.class.platforms')}</h3>
        {admin ? (
          <div className="flex flex-wrap gap-2">
            {PLATFORMS.map((platform) => {
              // A class that was never set follows its school; the button shows what is in effect, and a press sets the opposite.
              const on = detail.platforms.includes(platform);
              return (
                <button
                  key={platform}
                  type="button"
                  aria-pressed={on}
                  data-platform={platform}
                  data-state={on ? 'on' : 'off'}
                  disabled={busy}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-md border px-4 text-sm font-semibold disabled:opacity-50 ${PLATFORM_TONE[on ? 'on' : 'off']}`}
                  onClick={() => actions.setPlatform?.(platform, !on)}
                >
                  <span>{t(`platform.${platform}`)}</span>
                  <span className="font-normal">{t(on ? 'roster.platform.on' : 'roster.platform.closed')}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {detail.platforms.length ? detail.platforms.map((platform) => (
              <span key={platform} data-chip={platform} className={chip}>{t(`platform.${platform}`)}</span>
            )) : <span className="text-sm text-ink-soft">{t('roster.platform.none')}</span>}
          </div>
        )}
      </section>

      <section aria-labelledby="class-teachers" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="class-teachers" className="text-sm font-semibold text-ink">{t('roster.class.teachers')}</h3>
          {actions.addTeacher && <Button variant="outline" size="sm" disabled={busy} onClick={actions.addTeacher}>{t('roster.class.addCoTeacher')}</Button>}
        </div>
        <ul className="m-0 divide-y divide-line rounded-md border border-line p-0">
          {detail.teachers.map((teacher) => (
            <li key={teacher.id} className="flex min-h-11 flex-wrap items-center gap-2 px-3 text-sm text-ink">
              <span className="font-medium">{teacher.name}</span>
              {teacher.lead && <span className={chip}>{t('roster.class.lead')}</span>}
              <span className="ms-auto flex gap-1">
                {canLead && (
                  <button type="button" className={link} disabled={busy} onClick={() => actions.toggleLead?.(teacher)}>
                    {teacher.lead ? t('roster.class.unsetLead') : t('roster.class.setLead')}
                  </button>
                )}
                {(canLead || teacher.id === viewerId) && (
                  <button type="button" className={link} data-remove-teacher={teacher.id} disabled={busy} onClick={() => actions.removeTeacher?.(teacher.id)}>{teacher.id === viewerId ? t('roster.class.leave') : t('roster.remove')}</button>
                )}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {requests.length > 0 && (
        <section aria-labelledby="class-requests" className="flex flex-col gap-2">
          <h3 id="class-requests" className="text-sm font-semibold text-ink">{t('roster.class.requests', { count: requests.length })}</h3>
          <ul className="m-0 divide-y divide-line rounded-md border border-line bg-brand-lighter p-0">
            {requests.map((request) => (
              <li key={request.id} className="flex min-h-11 flex-wrap items-center gap-2 px-3 text-sm text-ink">
                <span>{request.account}</span>
                <span className="text-ink-soft">{request.name}</span>
                <button type="button" className={`${link} ms-auto`} disabled={busy} onClick={() => actions.resetPassword?.({ id: request.studentId, account: request.account, name: request.name })}>
                  {t('roster.student.resetPassword')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="class-students" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="class-students" className="text-sm font-semibold text-ink">{t('roster.class.students', { count: detail.students.length })}</h3>
          <span className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={actions.importStudents}>{t('roster.import.open')}</Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={actions.addStudent}>{t('roster.student.add')}</Button>
          </span>
        </div>
        {detail.students.length === 0 ? (
          <EmptyState title={t('roster.class.noStudents')} description={t('roster.class.noStudentsHint')} />
        ) : (
          <div data-student-scroll tabIndex={0} role="region" aria-labelledby="class-students" className="max-h-[min(26rem,55vh)] overflow-auto rounded-md border border-line">
            {/* A long class scrolls inside this box, so the page keeps its height; the header row stays in view. */}
            <table className="w-full min-w-[32rem] border-collapse text-start text-sm">
              <caption className="sr-only">{t('roster.class.students', { count: detail.students.length })}</caption>
              <thead className="sticky top-0 z-10 bg-slate-050 text-ink-soft">
                <tr>
                  <th scope="col" className="px-3 py-2 text-start">{t('roster.student.account')}</th>
                  <th scope="col" className="px-3 py-2 text-start">{t('roster.student.name')}</th>
                  <th scope="col" className="px-3 py-2 text-start">{t('platform.speaking')}</th>
                  <th scope="col" className="px-3 py-2 text-start">{t('platform.writing')}</th>
                  <th scope="col" className="px-3 py-2 text-start"><span className="sr-only">{t('roster.student.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {detail.students.map((student) => (
                  <tr key={student.id} className="border-t border-line text-ink">
                    <td className="px-3 py-1 font-mono">{student.account}</td>
                    <td className="px-3 py-1">{student.name}</td>
                    {PLATFORMS.map((platform) => (
                      <td key={platform} className="px-3 py-1 text-ink-soft">
                        {student.platforms.includes(platform) ? t('roster.platform.on') : t('roster.platform.off')}
                      </td>
                    ))}
                    <td className="px-3 py-1 text-end">
                      <button type="button" className={link} disabled={busy} onClick={() => actions.renameStudent?.(student)}>{t('roster.student.rename')}</button>
                      <button type="button" className={link} disabled={busy} onClick={() => actions.resetPassword?.(student)}>{t('roster.student.resetPassword')}</button>
                      <button type="button" className={link} disabled={busy} onClick={() => actions.removeStudent?.(student)}>{t('roster.remove')}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
