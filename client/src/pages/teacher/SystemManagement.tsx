import { StaffNotices } from '../../../../speaking/packages/ui/src/components/StaffNotices';
import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { announcementsApi } from '../../api';
import { getTeacherRole } from '../../utils/teacherRole';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';

const SystemManagement: React.FC = () => {
  const { t, interfaceLocale } = useTeacherLocale();
  const { notify } = useToast();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [announcementLoading, setAnnouncementLoading] = useState(true);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementContent, setAnnouncementContent] = useState('');
  const [announcementActive, setAnnouncementActive] = useState(true);
  const [editingAnnouncementId, setEditingAnnouncementId] = useState<number | null>(null);
  const [announcementSaving, setAnnouncementSaving] = useState(false);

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
  };

  const saveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (announcementSaving) return;
    setAnnouncementSaving(true);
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
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || t('system.errorSave'), 'error');
    } finally {
      setAnnouncementSaving(false);
    }
  };

  const editAnnouncement = (announcement: any) => {
    setEditing(true);
    setEditingAnnouncementId(announcement.id);
    requestAnimationFrame(() => document.getElementById('announcement-title')?.focus());
    setAnnouncementTitle(announcement.title || '');
    setAnnouncementContent(announcement.content || '');
    setAnnouncementActive(announcement.isActive !== false);
  };

  const deleteAnnouncement = async (id: number) => {
    if (
      !(await confirm({
        message: t('system.deleteMessage') + ' ' + announcements.find((n) => n.id === id)?.title,
        title: t('system.deleteTitle'),
        confirmLabel: t('system.deleteConfirm'),
        tone: 'danger',
      }))
    )
      return;
    try {
      await announcementsApi.delete(id);
      if (editingAnnouncementId === id) resetAnnouncementForm();
      loadAnnouncements();
    } catch {
      notify(t('system.errorDelete'), 'error');
    }
  };

  return (
    <div className="fade-in">
      <div className="staff-heading">
        <h1>{t('system.announcements')}</h1>
        {!editing && (
          <button className="btn btn-primary" onClick={() => setEditing(true)}>
            {t('system.create')}
          </button>
        )}
      </div>
      <div className="card mb-lg">
        {editing && (
          <form onSubmit={saveAnnouncement} className="mb-lg">
            <div className="form-grid">
              <div className="form-group">
                <label className="form-label" htmlFor="announcement-title">
                  {t('system.announcementTitle')}
                </label>
                <input
                  id="announcement-title"
                  autoFocus
                  className="form-input"
                  value={announcementTitle}
                  onChange={(e) => setAnnouncementTitle(e.target.value)}
                  placeholder={t('system.announcementPlaceholder')}
                  required
                />
              </div>
              <label className="form-group flex items-center gap-sm" style={{ alignSelf: 'end' }}>
                <input
                  type="checkbox"
                  checked={announcementActive}
                  onChange={(e) => setAnnouncementActive(e.target.checked)}
                />
                {t('system.enableAnnouncement')}
              </label>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="announcement-content">
                {t('system.announcementContent')}
              </label>
              <textarea
                id="announcement-content"
                className="form-input"
                rows={4}
                value={announcementContent}
                onChange={(e) => setAnnouncementContent(e.target.value)}
                placeholder={t('system.announcementContentPlaceholder')}
                required
              />
            </div>
            <div className="action-group">
              <button type="submit" className="btn btn-primary btn-sm" disabled={announcementSaving}>
                {announcementSaving
                  ? t('system.saving')
                  : editingAnnouncementId
                    ? t('system.update')
                    : t('system.create')}
              </button>
              {editing && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={resetAnnouncementForm}>
                  {t('system.cancelEdit')}
                </button>
              )}
            </div>
          </form>
        )}
        {editing ? null : failed ? (
          <div role="alert">
            <button className="btn btn-secondary" onClick={loadAnnouncements}>
              {t('system.announcements')} ·{' '}
              {interfaceLocale === 'en' ? 'Retry' : interfaceLocale === 'vi' ? 'Thử lại' : '載入失敗，重試'}
            </button>
          </div>
        ) : announcementLoading ? (
          <div className="spinner" />
        ) : announcements.length === 0 ? (
          <p className="text-sm text-secondary">{t('system.empty')}</p>
        ) : (
          <StaffNotices
            items={announcements}
            locale={interfaceLocale}
            busy={announcementSaving}
            edit={editAnnouncement}
            remove={(item) => void deleteAnnouncement(item.id)}
          />
        )}
      </div>
    </div>
  );
};

export default SystemManagement;
