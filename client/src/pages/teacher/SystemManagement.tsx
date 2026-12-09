import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { announcementsApi, studentsApi } from '../../api';
import { getTeacherRole } from '../../utils/teacherRole';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import ResizableTableContainer from '../../components/ResizableTableContainer';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';

const SystemManagement: React.FC = () => {
  const { t } = useTeacherLocale();
  const { notify } = useToast();
  const confirm = useConfirm();
  const [students, setStudents] = useState<any[]>([]);
  const [studentPage, setStudentPage] = useState(1);
  const [studentTotalPages, setStudentTotalPages] = useState(1);
  const [loadingS, setLoadingS] = useState(true);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [announcementLoading, setAnnouncementLoading] = useState(true);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementContent, setAnnouncementContent] = useState('');
  const [announcementActive, setAnnouncementActive] = useState(true);
  const [editingAnnouncementId, setEditingAnnouncementId] = useState<number | null>(null);
  const [announcementSaving, setAnnouncementSaving] = useState(false);

  const loadStudents = (page: number) => {
    setLoadingS(true);
    studentsApi
      .getAll(page, 20)
      .then((res) => {
        const d = res.data;
        if (d.items) {
          setStudents(d.items);
          setStudentTotalPages(d.totalPages || 1);
        } else {
          setStudents(Array.isArray(d) ? d : []);
        }
        setLoadingS(false);
      })
      .catch(() => setLoadingS(false));
  };

  useEffect(() => {
    loadStudents(studentPage);
  }, [studentPage]);

  const loadAnnouncements = () => {
    setAnnouncementLoading(true);
    announcementsApi
      .getAll()
      .then((res) => setAnnouncements(Array.isArray(res.data) ? res.data : []))
      .catch(() => setAnnouncements([]))
      .finally(() => setAnnouncementLoading(false));
  };

  useEffect(() => {
    loadAnnouncements();
  }, []);

  if (getTeacherRole() !== 'admin') {
    return <Navigate to="/teacher/overview" replace />;
  }

  const classNames = (student: any) =>
    student.classes?.map((row: any) => row.class?.name).filter(Boolean).join('、') || '—';

  const resetAnnouncementForm = () => {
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
    setEditingAnnouncementId(announcement.id);
    setAnnouncementTitle(announcement.title || '');
    setAnnouncementContent(announcement.content || '');
    setAnnouncementActive(announcement.isActive !== false);
  };

  const deleteAnnouncement = async (id: number) => {
    if (!(await confirm({
      message: t('system.deleteMessage'),
      title: t('system.deleteTitle'),
      confirmLabel: t('system.deleteConfirm'),
      tone: 'danger',
    }))) return;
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
      <div className="mb-lg">
        <h1 className="mb-xs">{t('system.title')}</h1>
      </div>

      <div className="card mb-lg">
        <h2 className="mb-md">{t('system.announcements')}</h2>
        <form onSubmit={saveAnnouncement} className="mb-lg">
          <div className="form-grid">
            <div className="form-group">
              <label className="form-label" htmlFor="announcement-title">{t('system.announcementTitle')}</label>
              <input
                id="announcement-title"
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
            <label className="form-label" htmlFor="announcement-content">{t('system.announcementContent')}</label>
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
              {announcementSaving ? t('system.saving') : editingAnnouncementId ? t('system.update') : t('system.create')}
            </button>
            {editingAnnouncementId && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={resetAnnouncementForm}>
                {t('system.cancelEdit')}
              </button>
            )}
          </div>
        </form>

        {announcementLoading ? (
          <div className="spinner" />
        ) : announcements.length === 0 ? (
          <p className="text-sm text-secondary">{t('system.empty')}</p>
        ) : (
          <div className="flex flex-col gap-sm">
            {announcements.map((announcement) => (
              <div key={announcement.id} className="announcement-admin-row">
                <div className="min-w-0">
                  <div className="flex items-center gap-sm mb-xs">
                    <strong>{announcement.title}</strong>
                    <span className={`badge ${announcement.isActive ? 'badge-success' : 'badge-secondary'}`}>
                      {announcement.isActive ? t('system.active') : t('system.inactive')}
                    </span>
                  </div>
                  <p className="text-sm text-secondary text-pre-wrap">{announcement.content}</p>
                </div>
                <div className="action-group shrink-0">
                  <button type="button" className="btn btn-xs btn-secondary" onClick={() => editAnnouncement(announcement)}>
                    {t('system.edit')}
                  </button>
                  <button type="button" className="btn btn-xs btn-danger" onClick={() => deleteAnnouncement(announcement.id)}>
                    {t('system.delete')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h2 className="mb-md">{t('system.allStudents')}</h2>
        {loadingS ? (
          <div className="spinner" />
        ) : (
          <>
            <ResizableTableContainer className="scroll-region-y" storageKey="system-management-students">
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('system.studentId')}</th>
                    <th>{t('system.name')}</th>
                    <th>{t('system.school')}</th>
                    <th>{t('system.class')}</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s) => (
                    <tr key={s.id}>
                      <td className="cell-student-id">{s.studentId}</td>
                      <td className="cell-nowrap">{s.name}</td>
                      <td className="cell-nowrap">{s.schoolName}</td>
                      <td>{classNames(s)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ResizableTableContainer>
            <div className="action-group mt-md">
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                disabled={studentPage <= 1}
                onClick={() => setStudentPage((p) => Math.max(1, p - 1))}
              >
                {t('system.prevPage')}
              </button>
              <span className="text-sm text-secondary">
                {t('system.pageInfo', { page: studentPage, total: studentTotalPages })}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                disabled={studentPage >= studentTotalPages}
                onClick={() => setStudentPage((p) => p + 1)}
              >
                {t('system.nextPage')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default SystemManagement;
