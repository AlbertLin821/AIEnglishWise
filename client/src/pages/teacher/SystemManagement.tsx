import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { announcementsApi } from '../../api';
import { getTeacherRole } from '../../utils/teacherRole';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import ActionMenu from '../../components/ActionMenu';
import {
  StaffBadge,
  StaffDialog,
  StaffEmpty,
  StaffField,
  StaffPageHeader,
  StaffPager,
  usePagination,
} from '../../../../speaking/packages/ui/src/components/StaffPatterns';
import { staffLabel } from '../../../../speaking/packages/ui/src/components/StaffWorkspace';
import { staffNavigation } from '../../../../speaking/packages/ui/src/staff-navigation';
import { formatStaffDateTime } from './monitorFormat';
import './StaffAdminPages.css';

type Announcement = {
  id: number;
  title: string;
  content: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
};

const SystemManagement: React.FC = () => {
  const { t, interfaceLocale } = useTeacherLocale();
  const { notify } = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcementLoading, setAnnouncementLoading] = useState(true);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementContent, setAnnouncementContent] = useState('');
  const [announcementActive, setAnnouncementActive] = useState(true);
  const [editingAnnouncementId, setEditingAnnouncementId] = useState<number | null>(null);
  const [announcementSaving, setAnnouncementSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const paging = usePagination(announcements, 25);

  const loadAnnouncements = () => {
    setFailed(false);
    setAnnouncementLoading(true);
    announcementsApi
      .getAll()
      .then((res) => setAnnouncements(Array.isArray(res.data) ? res.data : []))
      .catch(() => setFailed(true))
      .finally(() => setAnnouncementLoading(false));
  };

  useEffect(() => {
    loadAnnouncements();
  }, []);

  if (getTeacherRole() !== 'admin') {
    return <Navigate to="/teacher/overview" replace />;
  }

  const resetAnnouncementForm = () => {
    setEditing(false);
    setAnnouncementTitle('');
    setAnnouncementContent('');
    setAnnouncementActive(true);
    setEditingAnnouncementId(null);
    setSaveError('');
  };

  const closeForm = () => {
    if (!announcementSaving) resetAnnouncementForm();
  };

  const createAnnouncement = () => {
    resetAnnouncementForm();
    setEditing(true);
  };

  const saveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (announcementSaving) return;
    setAnnouncementSaving(true);
    setSaveError('');
    try {
      const payload = {
        title: announcementTitle,
        content: announcementContent,
        isActive: announcementActive,
      };
      if (editingAnnouncementId) {
        await announcementsApi.update(editingAnnouncementId, payload);
      } else {
        await announcementsApi.create(payload);
      }
      resetAnnouncementForm();
      loadAnnouncements();
      notify(t('system.saved'), 'success');
    } catch (err: any) {
      const msg = err.response?.data?.message;
      // The error stays inside the dialog, next to the buttons: a toast would sit behind it.
      setSaveError(Array.isArray(msg) ? msg.join('；') : msg || t('system.errorSave'));
    } finally {
      setAnnouncementSaving(false);
    }
  };

  const editAnnouncement = (announcement: Announcement) => {
    setSaveError('');
    setEditingAnnouncementId(announcement.id);
    setAnnouncementTitle(announcement.title || '');
    setAnnouncementContent(announcement.content || '');
    setAnnouncementActive(announcement.isActive !== false);
    setEditing(true);
  };

  const deleteAnnouncement = async (id: number) => {
    const target = announcements.find((n) => n.id === id);
    if (
      !(await confirm({
        message: t('system.deleteQuestion', { title: target?.title ?? '' }),
        title: t('system.deleteTitle'),
        confirmLabel: t('system.deleteTitle'),
        tone: 'danger',
      }))
    )
      return;
    try {
      await announcementsApi.delete(id);
      if (editingAnnouncementId === id) resetAnnouncementForm();
      loadAnnouncements();
      notify(t('system.deleted'), 'success');
    } catch {
      notify(t('system.errorDelete'), 'error');
    }
  };

  // The h1 is the sidebar label of this page, so the title, the menu and the browser tab agree.
  const title = staffLabel(staffNavigation(interfaceLocale, 'admin', 'writing'), 'system') ?? t('system.announcements');
  const submitLabel = announcementSaving
    ? t('system.saving')
    : editingAnnouncementId
      ? t('system.saveChanges')
      : t('system.create');

  return (
    <div className="wadmin-page fade-in">
      <StaffPageHeader
        title={title}
        description={t('system.description')}
        actions={
          <button type="button" className="btn btn-primary" onClick={createAnnouncement}>
            {t('system.create')}
          </button>
        }
      />

      {failed ? (
        <div className="staff-error" role="alert">
          <p className="staff-error__title">{t('system.loadFailedTitle')}</p>
          <p className="staff-error__text">{t('system.loadFailedText')}</p>
          <button type="button" className="staff-btn" onClick={loadAnnouncements}>
            {t('system.reload')}
          </button>
        </div>
      ) : announcementLoading ? (
        <div className="staff-loading" role="status">
          <span className="staff-spinner" aria-hidden="true" />
          {t('system.loading')}
        </div>
      ) : announcements.length === 0 ? (
        <StaffEmpty
          title={t('system.emptyTitle')}
          description={t('system.emptyText')}
          action={
            <button type="button" className="staff-btn" onClick={createAnnouncement}>
              {t('system.create')}
            </button>
          }
        />
      ) : (
        <>
          <div className="staff-table-wrap">
            <table className="staff-table wadmin-table wadmin-notices" data-narrow="rows">
              <thead>
                <tr>
                  <th>{t('system.announcementTitle')}</th>
                  <th className="wadmin-col-status">{t('system.status')}</th>
                  <th className="wadmin-col-time">{t('system.updatedAt')}</th>
                  <th className="wadmin-col-end">
                    <span className="staff-sr">{t('system.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {paging.pageItems.map((row) => (
                  <tr key={row.id}>
                    <td data-cell="name">
                      <button
                        type="button"
                        className="wadmin-notice-title"
                        disabled={announcementSaving}
                        onClick={() => editAnnouncement(row)}
                      >
                        {row.title}
                      </button>
                      <span className="staff-table__sub wadmin-notice-text">{row.content}</span>
                    </td>
                    <td data-cell="status" className="wadmin-col-status">
                      <StaffBadge tone={row.isActive ? 'success' : 'neutral'}>
                        {row.isActive ? t('system.active') : t('system.inactive')}
                      </StaffBadge>
                    </td>
                    <td data-cell="fact" data-label={t('system.updatedAt')} className="wadmin-col-time staff-num">
                      {formatStaffDateTime(row.updatedAt ?? row.createdAt)}
                    </td>
                    <td data-cell="actions">
                      <button
                        type="button"
                        className="staff-btn staff-btn--quiet staff-btn--compact staff-only-wide"
                        disabled={announcementSaving}
                        onClick={() => editAnnouncement(row)}
                      >
                        {t('system.edit')}
                      </button>
                      <ActionMenu label={t('system.rowMenu', { title: row.title })}>
                        <button
                          type="button"
                          className="action-menu__item"
                          disabled={announcementSaving}
                          onClick={() => editAnnouncement(row)}
                        >
                          {t('system.edit')}
                        </button>
                        <button
                          type="button"
                          className="action-menu__item action-menu__item--danger"
                          disabled={announcementSaving}
                          onClick={() => void deleteAnnouncement(row.id)}
                        >
                          {t('system.deleteTitle')}
                        </button>
                      </ActionMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <StaffPager {...paging.pager} locale={interfaceLocale} />
        </>
      )}

      <StaffDialog
        open={editing}
        title={editingAnnouncementId ? t('system.editTitle') : t('system.create')}
        onClose={closeForm}
        busy={announcementSaving}
        onSubmit={saveAnnouncement}
        locale={interfaceLocale}
        footer={
          <>
            <button type="button" className="staff-btn" disabled={announcementSaving} onClick={closeForm}>
              {t('system.cancel')}
            </button>
            <button type="submit" className="staff-btn staff-btn--primary" disabled={announcementSaving}>
              {submitLabel}
            </button>
          </>
        }
      >
        <div className="staff-form">
          <StaffField
            label={t('system.announcementTitle')}
            htmlFor="announcement-title"
            required
            locale={interfaceLocale}
          >
            <input
              id="announcement-title"
              className="staff-input"
              value={announcementTitle}
              onChange={(e) => setAnnouncementTitle(e.target.value)}
              placeholder={t('system.announcementPlaceholder')}
              required
            />
          </StaffField>
          <StaffField
            label={t('system.announcementContent')}
            htmlFor="announcement-content"
            required
            help={t('system.announcementContentPlaceholder')}
            locale={interfaceLocale}
          >
            <textarea
              id="announcement-content"
              className="staff-input"
              rows={5}
              value={announcementContent}
              onChange={(e) => setAnnouncementContent(e.target.value)}
              aria-describedby="announcement-content-help"
              required
            />
          </StaffField>
          <div className="staff-field wadmin-check">
            <label className="staff-field--inline">
              <input
                type="checkbox"
                className="staff-check"
                checked={announcementActive}
                onChange={(e) => setAnnouncementActive(e.target.checked)}
                aria-describedby="announcement-active-help"
              />
              {t('system.enableAnnouncement')}
            </label>
            <p className="staff-field__help" id="announcement-active-help">
              {t('system.enableHelp')}
            </p>
          </div>
          {saveError && (
            <p className="staff-field__error" role="alert">
              {saveError}
            </p>
          )}
        </div>
      </StaffDialog>
    </div>
  );
};

export default SystemManagement;
