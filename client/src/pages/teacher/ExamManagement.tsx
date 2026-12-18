import WritingExamCopyDialog from '../../components/WritingExamCopyDialog';
import WritingAiSettingsFields from '../../components/WritingAiSettingsFields';
import { defaultWritingAiSettings, withAdviceRounds } from '../../utils/writingAiSettings';
import React, { useMemo, useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AdaptivePractice } from '../../../../speaking/packages/ui/src/components/AdaptivePractice';
import type { GeneratePrompt, GeneratedPrompt } from '../../../../speaking/packages/ui/src/components/adaptiveWriting';
import { readPracticeSource } from '../../utils/practiceQuestionSource';
import api, { examsApi, classesApi } from '../../api';
import ActionMenu from '../../components/ActionMenu';
import { getTeacherRole } from '../../utils/teacherRole';
import { sortClassesByName, type ClassSortMode } from '../../utils/classSort';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';

const generateAdaptivePrompt: GeneratePrompt = async ({ file, signal, type, ...settings }) => {
  const { documentText, images } = file ? await readPracticeSource(file) : {};
  signal.throwIfAborted();
  const { data } = await api.post<{
    draft: Pick<GeneratedPrompt, 'content' | 'hints'>;
    model: string;
    promptVersion: string;
  }>('/adaptive/generate', { ...settings, type: type || undefined, documentText, images }, {
    signal,
    timeout: 120_000,
  });
  return { ...data.draft, model: data.model, promptVersion: data.promptVersion };
};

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

const ExamManagement: React.FC<{ publishing?: boolean; adaptive?: boolean }> = ({ publishing, adaptive }) => {
  const { t, locale, interfaceLocale } = useTeacherLocale();
  const label = (zh: string, en: string, vi: string) => (interfaceLocale === 'vi' ? vi : locale === 'en' ? en : zh);
  const [step, setStep] = useState(1);
  const { notify } = useToast();
  const confirm = useConfirm();
  const role = getTeacherRole();
  const canManageExams = role === 'admin' || role === 'teacher';
  const [copySource, setCopySource] = useState<number | null>(null);
  const [exams, setExams] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '';
  const room = params.get('classId') ?? '';
  const setScope = (key: string, value: string) =>
    setParams(
      () => {
        // A previous selection may already be in browser history while React renders the route.
        const next = new URLSearchParams(window.location.search);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key === 'school') next.delete('teacher');
        next.delete('focus');
        return next;
      },
      { replace: true },
    );
  const questions = (id: number, add = false) => {
    const back = new URLSearchParams(window.location.search);
    back.set('focus', String(id));
    const query = new URLSearchParams({ examId: String(id), back: back.toString() });
    if (add) query.set('add', '1');
    navigate('/teacher/questions?' + query.toString());
  };
  const school = params.get('school') ?? '';
  const teacher = params.get('teacher') ?? '';
  const [loadError, setLoadError] = useState(false);
  const schoolKey = (exam: any) => JSON.stringify(String(exam.schoolName ?? '').trim());
  const teacherKey = (exam: any) => String(exam.creator?.id ?? exam.createdBy ?? 'unassigned');
  const schools = useMemo(
    () => [...new Set(exams.map(schoolKey))].sort((a, b) => a.localeCompare(b, locale)),
    [exams, locale],
  );
  const schoolExams = useMemo(
    () => (school ? exams.filter((exam) => schoolKey(exam) === school) : exams),
    [exams, school],
  );
  const teachers = useMemo(
    () =>
      [
        ...new Map(
          schoolExams.map((exam) => [
            teacherKey(exam),
            {
              id: teacherKey(exam),
              name: exam.creator?.name || (locale === 'en' ? 'Unassigned author' : '未指定出題老師'),
            },
          ]),
        ).values(),
      ].sort((a, b) => a.name.localeCompare(b.name, locale)),
    [schoolExams, locale],
  );
  const visibleExams = schoolExams.filter(
    (e) =>
      (!publishing || e.status === 'published') &&
      (!teacher || teacherKey(e) === teacher) &&
      (!room || e.examClasses?.some((r: any) => String(r.class?.id ?? r.classId) === room)) &&
      [
        e.title,
        e.schoolName,
        e.folderName,
        e.creator?.name,
        ...(e.examClasses ?? []).map((r: any) => r.class?.name),
      ]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  useEffect(() => {
    const focus = params.get('focus');
    if (!loading && focus) {
      const el = document.getElementById('exam-row-' + focus);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: 'center' });
    }
  }, [loading, params]);
  const [showModal, setShowModal] = useState(false);
  const [classQuery, setClassQuery] = useState('');
  const [newExam, setNewExam] = useState<any>({
    title: '',
    classIds: [] as number[],
    kind: 'assessment',
    timeLimit: 30,
    maxRuns: 1,
    aiSettings: defaultWritingAiSettings,
    startTime: '',
    endTime: '',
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
    const interval = setInterval(() => setTick((t) => t + 1), 60000);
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
    } catch (err) {
      setLoadError(true);
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const openCreateModal = (kind: 'assessment' | 'practice') => {
    setEditingExamId(null);
    setNewExam({
      title: '',
      schoolName: schools.includes(school) ? JSON.parse(school) : '',
      classIds: [],
      kind,
      timeLimit: 30,
      maxRuns: 1,
      aiSettings: defaultWritingAiSettings,
      startTime: '',
      endTime: '',
    });
    setClassQuery('');
    setStep(1);
    setShowModal(true);
  };

  const openEditModal = (exam: any) => {
    setEditingExamId(exam.id);
    const ids = exam.examClasses?.map((ec: { classId: number }) => ec.classId) ?? [];
    setNewExam({
      title: exam.title,
      schoolName: exam.schoolName ?? '',
      folderName: exam.folderName ?? '',
      aiSettings: exam.aiSettings ?? defaultWritingAiSettings,
      classIds: ids,
      kind: exam.kind || 'assessment',
      timeLimit: exam.timeLimit,
      maxRuns: exam.maxRuns ?? 1,
      startTime: toDatetimeLocalInput(exam.startTime),
      endTime: toDatetimeLocalInput(exam.endTime),
    });
    setClassQuery('');
    setStep(1);
    setShowModal(true);
  };

  useEffect(() => {
    if (adaptive) return;
    void fetchExams();
    classesApi
      .getAll()
      .then((res) => setClasses(res.data))
      .catch(() => notify(label('班級載入失敗', 'Could not load classes', 'Không thể tải lớp'), 'error'));
  }, [adaptive]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    // Logic: Deadline - Release Time >= Duration
    const start = new Date(newExam.startTime).getTime();
    const end = new Date(newExam.endTime).getTime();
    const limit = newExam.timeLimit * 60000;

    if (
      newExam.kind !== 'practice' &&
      (!Number.isFinite(start) || !Number.isFinite(end) || limit < 60000 || end - start < limit)
    ) {
      setStep(2);
      notify(t('exams.errorTimeRange'), 'error');
      return;
    }

    if (!newExam.classIds?.length) {
      notify(t('exams.errorNoClass'), 'error');
      return;
    }

    const payload = {
      title: newExam.title,
      schoolName: newExam.schoolName ?? '',
      folderName: newExam.folderName ?? '',
      aiSettings: withAdviceRounds(newExam.aiSettings ?? defaultWritingAiSettings, newExam.kind === 'practice'),
      classIds: newExam.classIds as number[],
      kind: newExam.kind,
      maxRuns: newExam.maxRuns ?? 1,
      ...(newExam.kind === 'practice'
        ? {}
        : {
            timeLimit: newExam.timeLimit,
            startTime: toApiDatetime(newExam.startTime),
            endTime: toApiDatetime(newExam.endTime),
          }),
    };

    setSaveSubmitting(true);
    try {
      if (editingExamId) {
        await examsApi.update(editingExamId, payload);
      } else {
        const response = await examsApi.create(payload);
        setShowModal(false);
        questions(response.data.id, true);
        return;
      }
      setShowModal(false);
      fetchExams();
    } catch {
      notify(editingExamId ? t('exams.errorUpdate') : t('exams.errorCreate'), 'error');
    } finally {
      setSaveSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (
      !(await confirm({
        message: (exams.find((e) => e.id === id)?.title ?? '') + ' · ' + t('exams.removeMessage'),
        title: t('exams.removeTitle'),
        confirmLabel: t('exams.removeConfirm'),
        tone: 'danger',
      }))
    )
      return;
    try {
      await examsApi.delete(id);
      fetchExams();
    } catch {
      notify(t('exams.errorDelete'), 'error');
    }
  };

  useEffect(() => {
    if (showModal) {
      const section = document.querySelector<HTMLElement>('.exam-setup-section:not([hidden])');
      section?.querySelector<HTMLElement>('input:not([disabled]),select,textarea')?.focus({ preventScroll: true });
      document.querySelector('.exam-setup-modal')?.scrollTo(0, 0);
    }
  }, [showModal, step]);
  const handleCopy = (id: number) => setCopySource(id);
  const setupTitle = newExam.kind === 'practice'
    ? editingExamId
      ? label('編輯練習', 'Edit practice', 'Sửa bài luyện tập')
      : label('新增練習', 'New practice', 'Tạo bài luyện tập')
    : t(editingExamId ? 'exams.editExamTitle' : 'exams.newExamTitle');

  if (adaptive)
    return (
      <section className="writing-adaptive">
        <h1>{label('舊版寫作適性活動', 'Legacy adaptive writing activities', 'Hoạt động luyện viết thích ứng cũ')}</h1>
        <p className="mb-md">
          {label(
            '這裡保留舊版活動與紀錄。要使用四向度評分及逐稿提示，請到考卷管理，選擇「新增適性練習」。',
            'Existing activities and records remain here. For four-criterion scoring and revision hints, choose “New adaptive practice” in Assessments.',
            'Đây là hoạt động và hồ sơ cũ. Chọn “Tạo bài luyện tập thích ứng” trong mục Bài thi để chấm theo bốn tiêu chí và nhận gợi ý cho từng bản nháp.',
          )}
        </p>
        <button className="btn btn-secondary mb-lg" type="button" onClick={() => navigate('/teacher/exams')}>
          {label('前往考卷管理', 'Go to assessments', 'Mở mục bài thi')}
        </button>
        <AdaptivePractice
          staff
          generatePrompt={generateAdaptivePrompt}
          locale={interfaceLocale}
          load={() => api.get('/adaptive').then((v) => v.data)}
          send={(body) => api.post('/adaptive', body, { timeout: 185000 }).then((v) => v.data)}
        />
      </section>
    );
  return (
    <div>
      <div className="staff-heading">
        <h1>
          {publishing
            ? label('發布紀錄', 'Publications', 'Lịch sử công bố')
            : label('考卷管理', 'Assessments', 'Quản lý bài thi')}
        </h1>
        {publishing ? (
          <button className="btn btn-secondary" onClick={() => navigate('/teacher/exams?' + params.toString())}>
            {label('選擇考卷發布', 'Select an assessment to publish', 'Chọn bài để công bố')}
          </button>
        ) : (
          canManageExams && (
            <div className="staff-actions">
              <button type="button" className="btn btn-secondary" onClick={() => openCreateModal('practice')}>
                {label('新增適性練習', 'New adaptive practice', 'Tạo bài luyện tập thích ứng')}
              </button>
              <button type="button" className="btn btn-primary" onClick={() => openCreateModal('assessment')}>
                {label('新增考卷', 'New assessment', 'Tạo bài thi')}
              </button>
            </div>
          )
        )}
      </div>
      <div className="staff-filters exam-scope-filters">
        <label>
          {label('搜尋考卷', 'Find an assessment', 'Tìm bài thi')}
          <input
            className="form-input"
            type="search"
            value={search}
            onChange={(e) => setScope('q', e.target.value)}
          />
        </label>
        <label>
          {label('班級', 'Class', 'Lớp học')}
          <select className="form-input" value={room} onChange={(e) => setScope('classId', e.target.value)}>
            <option value="">{label('全部班級', 'All classes', 'Tất cả lớp')}</option>
            {sortedClasses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {label('學校', 'School', 'Trường')}
          <select
            className="form-input"
            id="exam-school-filter"
            value={school}
            onChange={(e) => setScope('school', e.target.value)}
          >
            <option value="">{label('全部學校', 'All schools', 'Tất cả trường')}</option>
            {schools.map((v) => (
              <option key={v} value={v}>
                {JSON.parse(v) || label('未分類學校', 'Uncategorized', 'Chưa phân loại')}
              </option>
            ))}
          </select>
        </label>
        <label>
          {label('出題老師', 'Author', 'Người ra đề')}
          <select
            id="exam-teacher-filter"
            className="form-input"
            value={teacher}
            onChange={(e) => setScope('teacher', e.target.value)}
          >
            <option value="">{label('全部老師', 'All teachers', 'Tất cả giáo viên')}</option>
            {teachers.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
                {teachers.filter((o) => o.name === v.name).length > 1 ? ' (' + v.id + ')' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      {loading ? (
        <div className="spinner" role="status" />
      ) : loadError ? (
        <div role="alert">
          {label('考卷載入失敗', 'Could not load assessments', 'Không tải được bài thi')}{' '}
          <button className="btn btn-secondary" onClick={fetchExams}>
            {label('重試', 'Retry', 'Thử lại')}
          </button>
        </div>
      ) : !visibleExams.length ? (
        <p role="status">
          {label('目前沒有符合條件的考卷', 'No matching assessments', 'Không có bài thi phù hợp')}
        </p>
      ) : (
        <ul className="staff-list exam-list">
          {visibleExams.map((e) => {
            const rooms = sortClassesByName((e.examClasses ?? []).map((r: any) => r.class).filter(Boolean))
              .map((c) => c.name)
              .join('、');
            const formatTime = (options: Intl.DateTimeFormatOptions = {}) =>
              e.kind === 'practice'
                ? label('自主練習 · 不限時', 'Practice · Untimed', 'Luyện tập · Không tính giờ')
                : [e.startTime, e.endTime]
                    .filter(Boolean)
                    .map((x) => new Date(x).toLocaleString(interfaceLocale, { timeZone: 'Asia/Taipei', ...options }))
                    .join(' ~ ');
            const time = formatTime();
            const shortTime = formatTime({ dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' });
            const summary = [
              e.title,
              rooms,
              time,
              e.updatedAt &&
                label('更新時間 ', 'Updated ', 'Cập nhật ') +
                  new Date(e.updatedAt).toLocaleString(interfaceLocale, { timeZone: 'Asia/Taipei' }),
              e._count?.questions != null && label('題數 ', 'Questions ', 'Số câu ') + e._count.questions,
              e.maxRuns && label('可作答次數 ', 'Attempts ', 'Số lượt ') + e.maxRuns,
            ]
              .filter(Boolean)
              .join(' · ');
            const unpublishAction = canManageExams && e.canManage !== false && e.status === 'published' && (
              <button
                type="button"
                className={publishing ? 'btn btn-secondary' : 'action-menu__item action-menu__item--danger'}
                disabled={examActionId !== null}
                onClick={async () => {
                  if (
                    !(await confirm({
                      message: t('exams.unpublishMessage') + ' ' + summary,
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
            );
            return (
              <li key={e.id} tabIndex={-1} id={'exam-row-' + e.id}>
                <div>
                  <strong>{e.title}</strong>
                  <small>{[e.schoolName, e.folderName, e.creator?.name, rooms].filter(Boolean).join(' / ')}</small>
                  <small title={time}>
                    {shortTime}{' '}
                    {e.kind !== 'practice' && e.timeLimit ? ' · ' + t('exams.minutes', { count: e.timeLimit }) : ''}
                  </small>
                </div>
                {/* The status has a column of its own, shared by every row, so the marks line up down the list. */}
                <span className="exam-state">
                  {(() => {
                    if (e.status !== 'published')
                      return <span className="badge badge-warning">{t('exams.draft')}</span>;
                    const now = new Date().getTime();
                    const start = new Date(e.startTime).getTime();
                    const end = new Date(e.endTime).getTime();
                    if (e.kind !== 'practice' && now > end)
                      return <span className="badge badge-danger">{t('exams.closed')}</span>;
                    if (e.kind !== 'practice' && now < start)
                      return <span className="badge badge-secondary">{t('exams.notStarted')}</span>;
                    return <span className="badge badge-success">{t('exams.published')}</span>;
                  })()}
                </span>
                <div className={publishing ? 'staff-actions' : 'staff-actions assessment-actions'}>
                  {publishing && unpublishAction}

                  {!publishing && (
                    <ActionMenu context={e.title}>
                      <button className="action-menu__item" onClick={() => questions(e.id)}>
                        {label('管理題目', 'Questions', 'Câu hỏi')}
                      </button>
                      {e.canManage !== false && (
                        <button className="action-menu__item" onClick={() => openEditModal(e)}>
                          {t('exams.edit')}
                        </button>
                      )}
                      {role === 'admin' && (
                        <button className="action-menu__item" onClick={() => handleCopy(e.id)}>
                          {t('exams.copy')}
                        </button>
                      )}
                      {canManageExams && e.canManage !== false && e.status === 'draft' && (
                        <button
                          type="button"
                          className="action-menu__item"
                          disabled={examActionId !== null}
                          onClick={async () => {
                            if (
                              examActionId !== null ||
                              !(await confirm({
                                title: label('確認發布', 'Confirm publication', 'Xác nhận công bố'),
                                message: summary,
                                confirmLabel: label('發布測驗', 'Publish', 'Công bố'),
                              }))
                            )
                              return;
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
                          {examActionId === e.id ? t('exams.publishing') : label('發布測驗', 'Publish', 'Công bố')}
                        </button>
                      )}
                      {unpublishAction}
                      {e.canManage !== false && (
                        <button
                          className="action-menu__item action-menu__item--danger"
                          disabled={examActionId !== null}
                          onClick={() => handleDelete(e.id)}
                        >
                          {t('exams.delete')}
                        </button>
                      )}
                    </ActionMenu>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {canManageExams && showModal && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exam-setup-title"
        >
          <div className="card modal-card modal-card--lg exam-setup-modal">
            <h3 className="mb-lg" id="exam-setup-title">{setupTitle}</h3>
            <form
              onSubmit={(e) => {
                if (step === 3) {
                  void handleSave(e);
                  return;
                }
                e.preventDefault();
                if (step === 1 && !newExam.classIds.length) {
                  notify(label('請先選擇班級', 'Choose a class', 'Chọn lớp'), 'error');
                  return;
                }
                setStep(step + 1);
              }}
            >
              <p role="status" className="mb-md">
                {step} / 3　{newExam.title}
              </p>
              <fieldset
                disabled={step !== 1}
                hidden={step !== 1}
                className="exam-setup-section"
                aria-labelledby="exam-setup-basic"
              >
                <h2 id="exam-setup-basic" className="exam-setup-section__title">
                  <span>1</span>
                  {t('exams.sectionBasic')}
                </h2>
                <div className="form-group">
                  <label className="form-label" htmlFor="setup-title">
                    {newExam.kind === 'practice' ? label('練習名稱', 'Practice title', 'Tên bài luyện tập') : t('exams.examTitleLabel')}
                  </label>
                  <input
                    id="setup-title"
                    className="form-input"
                    value={newExam.title}
                    onChange={(e) => setNewExam({ ...newExam, title: e.target.value })}
                    required
                  />
                </div>
                <div className="form-grid mb-md">
                  <div className="form-group">
                    <label className="form-label" htmlFor="setup-school">
                      {label('學校分類（選填）', 'School category (optional)', 'Trường (không bắt buộc)')}
                    </label>
                    <input
                      className="form-input"
                      id="setup-school"
                      value={newExam.schoolName ?? ''}
                      maxLength={120}
                      onChange={(event) => setNewExam({ ...newExam, schoolName: event.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="setup-folder">
                      {label('資料夾（選填）', 'Folder (optional)', 'Thư mục (không bắt buộc)')}
                    </label>
                    <input
                      className="form-input"
                      id="setup-folder"
                      value={newExam.folderName ?? ''}
                      maxLength={120}
                      onChange={(event) => setNewExam({ ...newExam, folderName: event.target.value })}
                    />
                  </div>
                </div>
                <div className="form-grid mb-md">
                  <div className="form-group w-full" style={{ position: 'relative' }}>
                    <label className="form-label">{t('exams.classLabel')}</label>
                    {sortedClasses.length > 6 && (
                      <input
                        className="form-input mb-md"
                        type="search"
                        aria-label={label('搜尋班級', 'Find class', 'Tìm lớp')}
                        placeholder={label('搜尋班級', 'Find class', 'Tìm lớp')}
                        value={classQuery}
                        onChange={(e) => setClassQuery(e.target.value)}
                      />
                    )}
                    <div className="exam-class-options" role="group" aria-label={t('exams.classLabel')}>
                      {sortedClasses
                        .filter((c) => c.name.toLowerCase().includes(classQuery.trim().toLowerCase()))
                        .map((c) => (
                          <label key={c.id} className="flex items-center gap-sm">
                            <input
                              type="checkbox"
                              checked={newExam.classIds?.includes(c.id)}
                              onChange={() => toggleClassId(c.id)}
                            />
                            <span>{c.name}</span>
                          </label>
                        ))}
                    </div>
                    <p className="text-sm text-secondary mt-xs">
                      {t('exams.selectedClasses', { count: newExam.classIds?.length ?? 0 })}
                    </p>
                  </div>
                  <div className="form-group w-full">
                    <label className="form-label" htmlFor="setup-kind">
                      {t('exams.kindLabel')}
                    </label>
                    <select
                      id="setup-kind"
                      className="form-input exam-zone-select"
                      value={newExam.kind || 'assessment'}
                      onChange={(e) => setNewExam({ ...newExam, kind: e.target.value })}
                    >
                      <option value="assessment">{t('exams.zoneAssessment')}</option>
                      <option value="practice">{t('exams.zonePractice')}</option>
                    </select>
                  </div>
                </div>
              </fieldset>
              <fieldset
                disabled={step !== 2}
                hidden={step !== 2}
                className="exam-setup-section"
                aria-labelledby="exam-setup-time"
              >
                <h2 id="exam-setup-time" className="exam-setup-section__title">
                  <span>2</span>
                  {newExam.kind === 'practice' ? label('練習設定', 'Practice settings', 'Cài đặt luyện tập') : t('exams.sectionTime')}
                </h2>
                {newExam.kind !== 'practice' && (
                  <div className="form-group">
                    <label className="form-label" htmlFor="setup-duration">
                      {t('exams.timeLimitLabel')}
                    </label>
                    <input
                      id="setup-duration"
                      required
                      type="number"
                      min={1}
                      className="form-input"
                      value={newExam.timeLimit}
                      onChange={(e) => setNewExam({ ...newExam, timeLimit: Number(e.target.value) })}
                    />
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label" htmlFor="setup-max-runs">
                    {t('exams.maxRuns')}
                  </label>
                  <input
                    id="setup-max-runs"
                    aria-describedby="setup-runs-help"
                    type="number"
                    min={1}
                    max={100}
                    required
                    className="form-input"
                    value={newExam.maxRuns ?? 1}
                    onChange={(event) => setNewExam({ ...newExam, maxRuns: Number(event.target.value) })}
                  />
                  <p className="text-sm text-secondary mt-sm" id="setup-runs-help">
                    {label('每位學生可作答 1 至 100 次。', 'Allow 1 to 100 attempts per student.', 'Cho phép mỗi học sinh làm từ 1 đến 100 lần.')}
                  </p>
                </div>
                {newExam.kind !== 'practice' && (
                  <div className="flex flex-col gap-md">
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" htmlFor="setup-opens">
                        {t('exams.openTimeLabel')}
                      </label>
                      <input
                        id="setup-opens"
                        type="datetime-local"
                        className="form-input"
                        value={newExam.startTime}
                        onChange={(e) => setNewExam({ ...newExam, startTime: e.target.value })}
                        required
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" htmlFor="setup-closes">
                        {t('exams.closeTimeLabel')}
                      </label>
                      <input
                        id="setup-closes"
                        type="datetime-local"
                        className="form-input"
                        value={newExam.endTime}
                        onChange={(e) => setNewExam({ ...newExam, endTime: e.target.value })}
                        required
                      />
                    </div>
                  </div>
                )}
              </fieldset>
              <fieldset
                disabled={step !== 3}
                hidden={step !== 3}
                className="exam-setup-section"
                aria-labelledby="exam-setup-ai"
              >
                <h2 id="exam-setup-ai" className="exam-setup-section__title">
                  <span>3</span>
                  {t('exams.sectionAi')}
                </h2>
                <div className="form-group">
                  <WritingAiSettingsFields
                    value={newExam.aiSettings ?? defaultWritingAiSettings}
                    practice={newExam.kind === 'practice'}
                    hideHeading
                    onChange={(aiSettings) => setNewExam({ ...newExam, aiSettings })}
                  />
                </div>
              </fieldset>
              <div className="modal-actions staff-editor-actions">
                <small>{label('尚未儲存', 'Not saved', 'Chưa lưu')}</small>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowModal(false)}
                  disabled={saveSubmitting}
                >
                  {t('exams.cancel')}
                </button>
                {step > 1 && (
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={saveSubmitting}
                    onClick={() => setStep(step - 1)}
                  >
                    {label('上一步', 'Back', 'Quay lại')}
                  </button>
                )}
                <button type="submit" className="btn btn-primary" disabled={saveSubmitting}>
                  {step < 3
                    ? label('下一步', 'Next', 'Tiếp')
                    : saveSubmitting
                      ? t('exams.saving')
                      : editingExamId
                        ? t('exams.saveChanges')
                        : t('exams.saveAndAdd')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {copySource !== null && (
        <WritingExamCopyDialog
          sourceId={copySource}
          classes={classes}
          locale={locale}
          onClose={() => setCopySource(null)}
          onCopied={() => void fetchExams()}
        />
      )}
    </div>
  );
};

export default ExamManagement;
