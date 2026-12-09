import WritingExamCopyDialog from '../../components/WritingExamCopyDialog';
import WritingAiSettingsFields from '../../components/WritingAiSettingsFields';
import { defaultWritingAiSettings } from '../../utils/writingAiSettings';
import React, { useMemo, useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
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
  const { t, locale } = useTeacherLocale();
  const { notify } = useToast();
  const confirm = useConfirm();
  const role = getTeacherRole();
  const canManageExams = role === 'admin' || role === 'teacher';
  const [copySource, setCopySource] = useState<number | null>(null);
  const [exams, setExams] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [params, setParams] = useSearchParams();
  const school = params.get('school') ?? '';
  const teacher = params.get('teacher') ?? '';
  const [loadError, setLoadError] = useState(false);
  const schoolKey = (exam: any) => JSON.stringify(String(exam.schoolName ?? '').trim());
  const teacherKey = (exam: any) => String(exam.creator?.id ?? exam.createdBy ?? 'unassigned');
  const schools = useMemo(() => [...new Set(exams.map(schoolKey))].sort((a, b) => a.localeCompare(b, locale)), [exams, locale]);
  const schoolExams = useMemo(() => school ? exams.filter(exam => schoolKey(exam) === school) : [], [exams, school]);
  const teachers = useMemo(() => [...new Map(schoolExams.map(exam => [teacherKey(exam), { id: teacherKey(exam), name: exam.creator?.name || (locale === 'en' ? 'Unassigned author' : '未指定出題老師') }])).values()].sort((a, b) => a.name.localeCompare(b.name, locale)), [schoolExams, locale]);
  const selectedTeacher = teachers.find(item => item.id === teacher);
  useEffect(() => {
    if (loading || loadError) return;
    const nextSchool = schools.includes(school) ? school : schools.length === 1 ? schools[0] : '';
    const scopedExams = exams.filter(exam => schoolKey(exam) === nextSchool);
    const authorIds = [...new Set(scopedExams.map(teacherKey))];
    const nextTeacher = nextSchool === school && authorIds.includes(teacher)
      ? teacher
      : authorIds.length === 1 ? authorIds[0] : '';
    if (nextSchool === school && nextTeacher === teacher) return;
    setParams(previous => {
      const next = new URLSearchParams(previous);
      nextSchool ? next.set('school', nextSchool) : next.delete('school');
      nextTeacher ? next.set('teacher', nextTeacher) : next.delete('teacher');
      return next;
    }, { replace: true });
  }, [exams, schools, school, teacher, loading, loadError, setParams]);
  const visibleExams = selectedTeacher ? schoolExams.filter(exam => teacherKey(exam) === teacher && [exam.title, exam.folderName, ...(exam.examClasses ?? []).map((row: { class: { name: string } }) => row.class.name)].filter(Boolean).join(' ').toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())) : [];
  const selectScope = (key: 'school' | 'teacher', value: string) => {
    setParams(previous => { const next = new URLSearchParams(previous); value ? next.set(key, value) : next.delete(key); if (key === 'school') next.delete('teacher'); return next; });
    setSearch('');
  };
  const [showModal, setShowModal] = useState(false);
  const [newExam, setNewExam] = useState<any>({
    title: '', classIds: [] as number[], kind: 'assessment', timeLimit: 30, maxRuns: 1,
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
    setLoading(true);
    setLoadError(false);
    try {
      const res = await examsApi.getAll();
      setExams(res.data);
    } catch (err) { setLoadError(true); console.error(err); }
    finally { setLoading(false); }
  };

  const openCreateModal = () => {
    setEditingExamId(null);
    setNewExam({
      title: '', schoolName: schools.includes(school) ? JSON.parse(school) : '', classIds: [], kind: 'assessment', timeLimit: 30, maxRuns: 1,
      aiSettings: defaultWritingAiSettings, startTime: '', endTime: '',
    });
    setShowModal(true);
  };

  const openEditModal = (exam: any) => {
    setEditingExamId(exam.id);
    const ids = exam.examClasses?.map((ec: { classId: number }) => ec.classId) ?? [];
    setNewExam({
      title: exam.title,
      schoolName: exam.schoolName ?? '', folderName: exam.folderName ?? '',
      aiSettings: exam.aiSettings ?? defaultWritingAiSettings,
      classIds: ids,
      kind: exam.kind || 'assessment',
      timeLimit: exam.timeLimit,
      maxRuns: exam.maxRuns ?? 1,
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
      schoolName: newExam.schoolName ?? '', folderName: newExam.folderName ?? '',
      aiSettings: newExam.aiSettings ?? defaultWritingAiSettings,
      classIds: newExam.classIds as number[],
      kind: newExam.kind,
      timeLimit: newExam.timeLimit,
      maxRuns: newExam.maxRuns ?? 1,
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

  const handleCopy = (id: number) => setCopySource(id);

  return (
    <div>
      <div className="page-header">
        <h1>{t('exams.title')}</h1>
        <div className="toolbar">
        <input className="form-input" type="search" aria-label={locale === 'en' ? 'Search selected teacher’s assessments' : '搜尋所選老師的考卷'} placeholder={locale === 'en' ? 'Search this teacher’s assessments' : '搜尋所選老師的考卷'} disabled={!selectedTeacher} value={search} onChange={e => setSearch(e.target.value)} />
        {canManageExams && (
          <button className="btn btn-primary" onClick={openCreateModal}>{t('exams.create')}</button>
        )}
        </div>
      </div>

      <section className="card mb-md" aria-label={locale === 'en' ? 'Assessment school and teacher' : '考卷學校與老師'}>
        <div className="form-grid">
          <div className="form-group"><label className="form-label" htmlFor="exam-school-filter">{locale === 'en' ? 'School' : '學校'}</label><select id="exam-school-filter" className="form-input" value={school} disabled={loading || loadError} onChange={event => selectScope('school', event.target.value)}><option value="">{locale === 'en' ? 'Choose a school' : '請選擇學校'}</option>{schools.map(value => <option key={value} value={value}>{JSON.parse(value) || (locale === 'en' ? 'Uncategorized school' : '未分類學校')}</option>)}</select></div>
          <div className="form-group"><label className="form-label" htmlFor="exam-teacher-filter">{locale === 'en' ? 'Assessment author' : '出題老師'}</label><select id="exam-teacher-filter" className="form-input" value={selectedTeacher ? teacher : ''} disabled={!school || loading || loadError} onChange={event => selectScope('teacher', event.target.value)}><option value="">{locale === 'en' ? 'Choose a teacher' : '請選擇老師'}</option>{teachers.map(item => <option key={item.id} value={item.id}>{item.name}{teachers.filter(other => other.name === item.name).length > 1 ? ` (${item.id})` : ''}</option>)}</select></div>
        </div>
        <p className="text-sm text-secondary" role="status">{selectedTeacher ? `${JSON.parse(school) || (locale === 'en' ? 'Uncategorized school' : '未分類學校')} / ${selectedTeacher.name}，${visibleExams.length} ${locale === 'en' ? 'assessments' : '份考卷'}` : (locale === 'en' ? 'Choose a school and teacher to view their assessments.' : '請先選擇學校與出題老師，再查看該老師的考卷。')}</p>
      </section>

      <div className="card table-card">
        {loading ? <div className="spinner" role="status" aria-label={locale === 'en' ? 'Loading assessments' : '載入考卷'}></div> : loadError ? <div className="p-md" role="alert"><p>{locale === 'en' ? 'Assessments could not be loaded.' : '考卷載入失敗，請重試。'}</p><button className="btn btn-secondary" onClick={fetchExams}>{locale === 'en' ? 'Retry' : '重新載入'}</button></div> : !selectedTeacher ? <p className="p-md text-secondary">{!schools.length ? (locale === 'en' ? 'No assessments are available in your authorized classes.' : '授權班級尚無考卷，可新增考卷並填寫學校分類。') : (locale === 'en' ? 'No teacher selected. Assessments are not shown yet.' : '尚未選擇老師，目前不顯示考卷清單。')}</p> : !visibleExams.length ? <p className="p-md text-secondary" role="status">{locale === 'en' ? 'No assessments match this teacher and search.' : '此老師目前沒有符合搜尋條件的考卷。'}</p> : (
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
                {visibleExams.map(e => (
                  <tr key={e.id}>
                    <td>
                      <div className="exam-name-with-zone">
                        <b>{e.title}</b><p className="text-sm text-secondary">{[e.schoolName, e.folderName, e.creator?.name].filter(Boolean).join(' / ')}</p>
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
                        {canManageExams && e.canManage !== false && <button type="button" className="action-menu__item" onClick={() => openEditModal(e)}>{t('exams.edit')}</button>}
                        {role === 'admin' && (
                          <button type="button" className="action-menu__item" disabled={examActionId !== null} onClick={() => handleCopy(e.id)}>
                            {examActionId === e.id ? t('exams.copying') : t('exams.copy')}
                          </button>
                        )}
                        {canManageExams && e.canManage !== false && e.status === 'draft' && (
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
                        {canManageExams && e.canManage !== false && e.status === 'published' && (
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
                        {canManageExams && e.canManage !== false && <button type="button" className="action-menu__item action-menu__item--danger" onClick={() => handleDelete(e.id)}>{t('exams.delete')}</button>}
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
                <h2 id="exam-setup-basic" className="exam-setup-section__title"><span>1</span>{t('exams.sectionBasic')}</h2>
              <div className="form-group">
                <label className="form-label" htmlFor="setup-title">{t('exams.examTitleLabel')}</label>
                <input id="setup-title" className="form-input" value={newExam.title} onChange={e => setNewExam({ ...newExam, title: e.target.value })} required />
              </div>
              <div className="form-grid mb-md"><div className="form-group"><label className="form-label" htmlFor="setup-school">{locale === 'en' ? 'School category (optional)' : '學校分類（選填）'}</label><input className="form-input" id="setup-school" value={newExam.schoolName ?? ''} maxLength={120} onChange={event => setNewExam({ ...newExam, schoolName: event.target.value })} /></div><div className="form-group"><label className="form-label" htmlFor="setup-folder">{locale === 'en' ? 'Folder (optional)' : '資料夾（選填）'}</label><input className="form-input" id="setup-folder" value={newExam.folderName ?? ''} maxLength={120} onChange={event => setNewExam({ ...newExam, folderName: event.target.value })} /></div></div>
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
                <h2 id="exam-setup-time" className="exam-setup-section__title"><span>2</span>{t('exams.sectionTime')}</h2>
              <div className="form-group">
                <label className="form-label" htmlFor="setup-duration">{t('exams.timeLimitLabel')}</label>
                <input id="setup-duration" type="number" min={1} className="form-input" value={newExam.timeLimit}
                  onChange={(e) => setNewExam({ ...newExam, timeLimit: Number(e.target.value) })} />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="setup-max-runs">{t('exams.maxRuns')}</label>
                <input id="setup-max-runs" type="number" min={1} max={100} required className="form-input" value={newExam.maxRuns ?? 1} onChange={event => setNewExam({ ...newExam, maxRuns: Number(event.target.value) })} />
                <p className="text-xs text-secondary mt-xs">{t('exams.maxRunsHelp')}</p>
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
                <h2 id="exam-setup-ai" className="exam-setup-section__title"><span>3</span>{t('exams.sectionAi')}</h2>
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
      {copySource !== null && <WritingExamCopyDialog sourceId={copySource} classes={classes} locale={locale} onClose={() => setCopySource(null)} onCopied={() => void fetchExams()} />}
    </div>
  );
};

export default ExamManagement;
