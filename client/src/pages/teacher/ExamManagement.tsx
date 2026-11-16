import WritingAiSettingsFields from '../../components/WritingAiSettingsFields';
import { defaultWritingAiSettings } from '../../utils/writingAiSettings';
import React, { useMemo, useState, useEffect } from 'react';
import { examsApi, classesApi } from '../../api';
import ResizableTableContainer from '../../components/ResizableTableContainer';
import ActionMenu from '../../components/ActionMenu';
import { getTeacherRole } from '../../utils/teacherRole';
import { sortClassesByName, type ClassSortMode } from '../../utils/classSort';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';

function toDatetimeLocalValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toDatetimeLocalInput(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : toDatetimeLocalValue(parsed);
}

function toApiDatetime(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
}

const ExamManagement: React.FC = () => {
  const { t } = useTeacherLocale();
  const { notify } = useToast();
  const confirm = useConfirm();
  const role = getTeacherRole();
  const canManageExams = role === 'admin';
  const [exams, setExams] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [newExam, setNewExam] = useState<any>({
    title: '', classIds: [] as number[], kind: 'assessment', timeLimit: 30,
    aiSettings: defaultWritingAiSettings, startTime: '', endTime: '',
  });
  const [editingExamId, setEditingExamId] = useState<number | null>(null);
  const [, setTick] = useState(0);
  const [saveSubmitting, setSaveSubmitting] = useState(false);
  const [examActionId, setExamActionId] = useState<number | null>(null);
  const [classSortMode] = useState<ClassSortMode>(() => {
    const saved = localStorage.getItem('examClassSortMode');
    return saved === 'nameDesc' || saved === 'createdDesc' || saved === 'createdAsc' ? saved : 'nameAsc';
  });
  const sortedClasses = useMemo(() => sortClassesByName(classes, classSortMode), [classes, classSortMode]);

  useEffect(() => {
    const interval = setInterval(() => setTick(t => t + 1), 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    localStorage.setItem('examClassSortMode', classSortMode);
  }, [classSortMode]);

  const toggleClassId = (id: number) => {
    setNewExam((prev: any) => {
      const ids = [...(prev.classIds as number[])];
      const i = ids.indexOf(id);
      if (i >= 0) ids.splice(i, 1);
      else ids.push(id);
      return { ...prev, classIds: ids };
    });
  };

  const fetchExams = async () => {
    try {
      const res = await examsApi.getAll();
      setExams(res.data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const openCreateModal = () => {
    setEditingExamId(null);
    setNewExam({
      title: '', classIds: [], kind: 'assessment', timeLimit: 30,
      aiSettings: defaultWritingAiSettings, startTime: '', endTime: '',
    });
    setShowModal(true);
  };

  const openEditModal = (exam: any) => {
    setEditingExamId(exam.id);
    const ids = exam.examClasses?.map((ec: { classId: number }) => ec.classId) ?? [];
    setNewExam({
      title: exam.title,
      aiSettings: exam.aiSettings ?? defaultWritingAiSettings,
      classIds: ids,
      kind: exam.kind || 'assessment',
      timeLimit: exam.timeLimit,
      startTime: toDatetimeLocalInput(exam.startTime),
      endTime: toDatetimeLocalInput(exam.endTime),
    });
    setShowModal(true);
  };

  useEffect(() => {
    fetchExams();
    classesApi.getAll().then(res => {
      setClasses(res.data);
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Logic: Deadline - Release Time >= Duration
    const start = new Date(newExam.startTime).getTime();
    const end = new Date(newExam.endTime).getTime();
    const limit = newExam.timeLimit * 60000;
    
    if (end - start < limit) {
      notify(t('exams.errorTimeRange'), 'error');
      return;
    }

    if (!newExam.classIds?.length) {
      notify(t('exams.errorNoClass'), 'error');
      return;
    }

    const payload = {
      title: newExam.title,
      aiSettings: newExam.aiSettings ?? defaultWritingAiSettings,
      classIds: newExam.classIds as number[],
      kind: newExam.kind,
      timeLimit: newExam.timeLimit,
      startTime: toApiDatetime(newExam.startTime),
      endTime: toApiDatetime(newExam.endTime),
    };

    setSaveSubmitting(true);
    try {
      if (editingExamId) {
        await examsApi.update(editingExamId, payload);
      } else {
        const response = await examsApi.create(payload);
        setShowModal(false);
        window.location.href = `/teacher/questions?examId=${response.data.id}`;
        return;
      }
      setShowModal(false);
      fetchExams();
    } catch { notify(editingExamId ? t('exams.errorUpdate') : t('exams.errorCreate'), 'error'); }
    finally { setSaveSubmitting(false); }
  };

  const handleDelete = async (id: number) => {
    if (!(await confirm({
      message: t('exams.removeMessage'),
      title: t('exams.removeTitle'),
      confirmLabel: t('exams.removeConfirm'),
      tone: 'danger',
    }))) return;
    try {
      await examsApi.delete(id);
      fetchExams();
    } catch { notify(t('exams.errorDelete'), 'error'); }
  };

  const handleCopy = async (id: number) => {
    if (!(await confirm({
      message: t('exams.copyMessage'),
      confirmLabel: t('exams.copyConfirm'),
    }))) return;
    try {
      setExamActionId(id);
      await examsApi.copy(id);
      await fetchExams();
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || t('exams.errorCopy'), 'error');
    } finally {
      setExamActionId(null);
    }
  };

  return (
    <div>
      <div className="page-header">
        <h3>{t('exams.title')}</h3>
        {canManageExams && (
          <button className="btn btn-primary" onClick={openCreateModal}>{t('exams.create')}</button>
        )}
      </div>

      <div className="card table-card">
        {loading ? <div className="spinner"></div> : (
          <ResizableTableContainer storageKey="exam-management-list">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('exams.name')}</th>
                  <th>{t('exams.classes')}</th>
                  <th>{t('exams.status')}</th>
                  <th>{t('exams.timeLimit')}</th>
                  <th>{t('exams.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {exams.map(e => (
                  <tr key={e.id}>
                    <td>
                      <div className="exam-name-with-zone">
                        <b>{e.title}</b>
                        {e.kind === 'practice'
                          ? <span className="badge badge-primary">{t('exams.zonePractice')}</span>
                          : <span className="badge badge-secondary">{t('exams.zoneAssessment')}</span>}
                      </div>
                    </td>
                    <td className="cell-wrap-sm">
                      {sortClassesByName(
                        (e.examClasses ?? [])
                          .map((ec: { class?: { id?: number; name?: string } }) => ec.class)
                          .filter(Boolean),
                      )
                        .map((c) => c.name)
                        .filter(Boolean)
                        .join('、') || '—'}
                    </td>
                    <td>
                      {(() => {
                        if (e.status !== 'published') return <span className="badge badge-warning">{t('exams.draft')}</span>;
                        const now = new Date().getTime();
                        const start = new Date(e.startTime).getTime();
                        const end = new Date(e.endTime).getTime();
                        if (now > end) return <span className="badge badge-danger">{t('exams.closed')}</span>;
                        if (now < start) return <span className="badge badge-secondary">{t('exams.notStarted')}</span>;
                        return <span className="badge badge-success">{t('exams.published')}</span>;
                      })()}
                    </td>
                    <td>{t('exams.minutes', { count: e.timeLimit })}</td>
                    <td className="action-cell">
                      <ActionMenu>
                        <button type="button" className="action-menu__item" onClick={() => window.location.href = `/teacher/questions?examId=${e.id}`}>{t('exams.manageQuestions')}</button>
                        {canManageExams && <button type="button" className="action-menu__item" onClick={() => openEditModal(e)}>{t('exams.edit')}</button>}
                        {canManageExams && (
                          <button type="button" className="action-menu__item" disabled={examActionId !== null} onClick={() => handleCopy(e.id)}>
                            {examActionId === e.id ? t('exams.copying') : t('exams.copy')}
                          </button>
                        )}
                        {canManageExams && e.status === 'draft' && (
                          <button
                            type="button"
                            className="action-menu__item"
                            disabled={examActionId !== null}
                            onClick={async () => {
                              if (examActionId !== null) return;
                              setExamActionId(e.id);
                              try {
                                await examsApi.publish(e.id);
                                await fetchExams();
                              } catch (error: any) {
                                notify(error?.response?.data?.message || t('exams.errorPublish'), 'error');
                              } finally {
                                setExamActionId(null);
                              }
                            }}
                          >
                            {examActionId === e.id ? t('exams.publishing') : t('exams.publish')}
                          </button>
                        )}
                        {canManageExams && e.status === 'published' && (
                          <button
                            type="button"
                            className="action-menu__item"
                            disabled={examActionId !== null}
                            onClick={async () => {
                              if (
                                !(await confirm({
                                  message: t('exams.unpublishMessage'),
                                  confirmLabel: t('exams.unpublishConfirm'),
                                  tone: 'danger',
                                }))
                              ) {
                                return;
                              }
                              if (examActionId !== null) return;
                              setExamActionId(e.id);
                              try {
                                await examsApi.unpublish(e.id);
                                await fetchExams();
                              } catch (err: unknown) {
                                const ax = err as { response?: { data?: { message?: unknown } } };
                                const m = ax.response?.data?.message;
                                notify(typeof m === 'string' ? m : t('exams.errorUnpublish'), 'error');
                              } finally {
                                setExamActionId(null);
                              }
                            }}
                          >
                            {examActionId === e.id ? t('exams.processing') : t('exams.unpublish')}
                          </button>
                        )}
                        {canManageExams && <button type="button" className="action-menu__item action-menu__item--danger" onClick={() => handleDelete(e.id)}>{t('exams.delete')}</button>}
                      </ActionMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ResizableTableContainer>
        )}
      </div>

      {canManageExams && showModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={editingExamId ? t('exams.editExamTitle')! : t('exams.newExamTitle')!}>
          <div className="card modal-card modal-card--lg exam-setup-modal">
            <h3 className="mb-lg">{editingExamId ? t('exams.editExamTitle') : t('exams.newExamTitle')}</h3>
            <form onSubmit={handleSave}>
              <section className="exam-setup-section" aria-labelledby="exam-setup-basic">
                <h4 id="exam-setup-basic" className="exam-setup-section__title"><span>1</span>{t('exams.sectionBasic')}</h4>
              <div className="form-group">
                <label className="form-label" htmlFor="setup-title">{t('exams.examTitleLabel')}</label>
                <input id="setup-title" className="form-input" value={newExam.title} onChange={e => setNewExam({ ...newExam, title: e.target.value })} required />
              </div>
              <div className="form-grid mb-md">
                <div className="form-group w-full" style={{ position: 'relative' }}>
                  <label className="form-label">{t('exams.classLabel')}</label>
                  <div className="exam-class-options" role="group" aria-label={t('exams.classLabel')}>
                    {sortedClasses.map(c => (
                      <label key={c.id} className="flex items-center gap-sm">
                        <input type="checkbox" checked={newExam.classIds?.includes(c.id)} onChange={() => toggleClassId(c.id)} />
                        <span>{c.name}</span>
                      </label>
                    ))}
                  </div>
                  <p className="text-sm text-secondary mt-xs">{t('exams.selectedClasses', { count: newExam.classIds?.length ?? 0 })}</p>
                </div>
                <div className="form-group w-full">
                  <label className="form-label" htmlFor="setup-kind">{t('exams.kindLabel')}</label>
                  <select id="setup-kind" className="form-input exam-zone-select" value={newExam.kind || 'assessment'} onChange={e => setNewExam({ ...newExam, kind: e.target.value })}>
                    <option value="assessment">{t('exams.zoneAssessment')}</option>
                    <option value="practice">{t('exams.zonePractice')}</option>
                  </select>
                </div>
              </div>
              </section>
              <section className="exam-setup-section" aria-labelledby="exam-setup-time">
                <h4 id="exam-setup-time" className="exam-setup-section__title"><span>2</span>{t('exams.sectionTime')}</h4>
              <div className="form-group">
                <label className="form-label" htmlFor="setup-duration">{t('exams.timeLimitLabel')}</label>
                <input id="setup-duration" type="number" min={1} className="form-input" value={newExam.timeLimit}
                  onChange={(e) => setNewExam({ ...newExam, timeLimit: Number(e.target.value) })} />
              </div>
              <div className="flex flex-col gap-md">
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" htmlFor="setup-opens">{t('exams.openTimeLabel')}</label>
                  <input id="setup-opens" type="datetime-local" className="form-input" value={newExam.startTime}
                    onChange={(e) => setNewExam({ ...newExam, startTime: e.target.value })} required />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" htmlFor="setup-closes">{t('exams.closeTimeLabel')}</label>
                  <input id="setup-closes" type="datetime-local" className="form-input" value={newExam.endTime}
                    onChange={(e) => setNewExam({ ...newExam, endTime: e.target.value })} required />
                </div>
              </div>
              </section>
              <section className="exam-setup-section" aria-labelledby="exam-setup-ai">
                <h4 id="exam-setup-ai" className="exam-setup-section__title"><span>3</span>{t('exams.sectionAi')}</h4>
              <div className="form-group">
                <WritingAiSettingsFields value={newExam.aiSettings ?? defaultWritingAiSettings}
                  practice={newExam.kind === 'practice'}
                  hideHeading
                  onChange={(aiSettings) => setNewExam({ ...newExam, aiSettings })} />
              </div>
              </section>
              <div className="modal-actions mt-lg">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)} disabled={saveSubmitting}>{t('exams.cancel')}</button>
                <button type="submit" className="btn btn-primary" disabled={saveSubmitting}>
                  {saveSubmitting ? t('exams.saving') : editingExamId ? t('exams.saveChanges') : t('exams.saveAndAdd')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExamManagement;
