import WritingExamCopyDialog from '../../components/WritingExamCopyDialog';
import WritingAiSettingsFields from '../../components/WritingAiSettingsFields';
import { defaultWritingAiSettings, withAdviceRounds } from '../../utils/writingAiSettings';
import React, { useMemo, useRef, useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AdaptivePractice } from '../../../../speaking/packages/ui/src/components/AdaptivePractice';
import type { GeneratePrompt, GeneratedPrompt } from '../../../../speaking/packages/ui/src/components/adaptiveWriting';
import {
  StaffBadge,
  StaffDialog,
  StaffEmpty,
  StaffPager,
  usePagination,
  type StaffTone,
} from '../../../../speaking/packages/ui/src/components/StaffPatterns';
import { readPracticeSource } from '../../utils/practiceQuestionSource';
import api, { examsApi, classesApi } from '../../api';
import ActionMenu from '../../components/ActionMenu';
import { getTeacherRole } from '../../utils/teacherRole';
import { sortClassesByName, type ClassSortMode } from '../../utils/classSort';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import './ExamManagement.css';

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

// Every date on these pages reads YYYY/MM/DD HH:mm, Taipei time, whatever the interface language.
const stampParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function formatStamp(value: unknown): string {
  const parsed = new Date(value as string);
  if (!value || Number.isNaN(parsed.getTime())) return '';
  const part = Object.fromEntries(stampParts.formatToParts(parsed).map((item) => [item.type, item.value]));
  return `${part.year}/${part.month}/${part.day} ${part.hour}:${part.minute}`;
}

const PAGE_SIZE = 25;

// Which field a validation message belongs to, in the order the form shows them.
const fieldIds: Array<[string, string]> = [
  ['title', '#setup-title'],
  ['classes', '.exam-setup-modal .exam-class-options input'],
  ['timeLimit', '#setup-duration'],
  ['maxRuns', '#setup-max-runs'],
  ['startTime', '#setup-opens'],
  ['endTime', '#setup-closes'],
];

const ExamManagement: React.FC<{ publishing?: boolean; adaptive?: boolean }> = ({ publishing, adaptive }) => {
  const { t, locale, interfaceLocale } = useTeacherLocale();
  const label = (zh: string, en: string, vi: string) => (interfaceLocale === 'vi' ? vi : locale === 'en' ? en : zh);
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
  const clearScope = () =>
    setParams(
      () => {
        const next = new URLSearchParams(window.location.search);
        for (const key of ['q', 'classId', 'school', 'teacher', 'focus']) next.delete(key);
        return next;
      },
      { replace: true },
    );
  const questionsUrl = (id: number, add = false) => {
    const back = new URLSearchParams(window.location.search);
    back.set('focus', String(id));
    const query = new URLSearchParams({ examId: String(id), back: back.toString() });
    if (add) query.set('add', '1');
    return '/teacher/questions?' + query.toString();
  };
  const questions = (id: number, add = false) => navigate(questionsUrl(id, add));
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
  const paging = usePagination(visibleExams, PAGE_SIZE);
  const setPage = paging.setPage;
  // A filter change starts from the first page again.
  useEffect(() => setPage(1), [search, room, school, teacher, setPage]);
  // Coming back from the questions page: show the page that holds the exam, then put focus on its row.
  const focusedRow = useRef<string | null>(null);
  const focusIndex = visibleExams.findIndex((e) => String(e.id) === params.get('focus'));
  useEffect(() => {
    const focus = params.get('focus');
    if (loading || !focus || focusedRow.current === focus || focusIndex < 0) return;
    const page = Math.floor(focusIndex / PAGE_SIZE) + 1;
    if (page !== paging.page) {
      setPage(page);
      return;
    }
    focusedRow.current = focus;
    const el = document.getElementById('exam-row-' + focus);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'center' });
  }, [loading, params, focusIndex, paging.page, setPage]);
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
  // What the form held when it opened, to tell whether anything is waiting to be saved.
  const [savedForm, setSavedForm] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [, setTick] = useState(0);
  const [saveSubmitting, setSaveSubmitting] = useState(false);
  const [examActionId, setExamActionId] = useState<number | null>(null);
  // 發布紀錄: the exam picked in the publish dialog; null while the dialog is closed.
  const [publishPick, setPublishPick] = useState<string | null>(null);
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

  // Changing a field clears the message under it.
  const updateExam = (patch: Record<string, unknown>) => {
    setNewExam((prev: any) => ({ ...prev, ...patch }));
    setFormErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(patch)) delete next[key === 'classIds' ? 'classes' : key];
      if ('startTime' in patch || 'timeLimit' in patch) delete next.endTime;
      return next;
    });
  };

  const toggleClassId = (id: number) => {
    const ids = [...((newExam.classIds ?? []) as number[])];
    const i = ids.indexOf(id);
    if (i >= 0) ids.splice(i, 1);
    else ids.push(id);
    updateExam({ classIds: ids });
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

  const openSetup = (form: Record<string, unknown>, id: number | null) => {
    setEditingExamId(id);
    setNewExam(form);
    setSavedForm(JSON.stringify(form));
    setFormErrors({});
    setClassQuery('');
    setShowModal(true);
  };

  const openCreateModal = (kind: 'assessment' | 'practice') =>
    openSetup(
      {
        title: '',
        schoolName: schools.includes(school) ? JSON.parse(school) : '',
        classIds: [],
        kind,
        timeLimit: 30,
        maxRuns: 1,
        aiSettings: defaultWritingAiSettings,
        startTime: '',
        endTime: '',
      },
      null,
    );

  const openEditModal = (exam: any) =>
    openSetup(
      {
        title: exam.title,
        schoolName: exam.schoolName ?? '',
        folderName: exam.folderName ?? '',
        aiSettings: exam.aiSettings ?? defaultWritingAiSettings,
        classIds: exam.examClasses?.map((ec: { classId: number }) => ec.classId) ?? [],
        kind: exam.kind || 'assessment',
        timeLimit: exam.timeLimit,
        maxRuns: exam.maxRuns ?? 1,
        startTime: toDatetimeLocalInput(exam.startTime),
        endTime: toDatetimeLocalInput(exam.endTime),
      },
      exam.id,
    );

  const closeSetup = () => {
    setShowModal(false);
    setFormErrors({});
  };

  useEffect(() => {
    if (adaptive) return;
    void fetchExams();
    classesApi
      .getAll()
      .then((res) => setClasses(res.data))
      .catch(() => notify(label('班級載入失敗', 'Could not load classes', 'Không thể tải lớp'), 'error'));
  }, [adaptive]);

  // Messages go under the field they are about, in the interface language.
  const validateExam = () => {
    const found: Record<string, string> = {};
    if (!String(newExam.title ?? '').trim())
      found.title = label('請輸入名稱。', 'Enter a title.', 'Hãy nhập tên.');
    if (!newExam.classIds?.length) found.classes = t('exams.errorNoClass');
    const runs = Number(newExam.maxRuns);
    if (!Number.isInteger(runs) || runs < 1 || runs > 100)
      found.maxRuns = label('請輸入 1 到 100 的整數。', 'Enter a whole number from 1 to 100.', 'Nhập số nguyên từ 1 đến 100.');
    if (newExam.kind !== 'practice') {
      // Logic: Deadline - Release Time >= Duration
      const start = new Date(newExam.startTime).getTime();
      const end = new Date(newExam.endTime).getTime();
      const limit = Number(newExam.timeLimit) * 60000;
      if (!Number.isFinite(limit) || limit < 60000)
        found.timeLimit = label('請輸入至少 1 分鐘。', 'Enter at least 1 minute.', 'Nhập ít nhất 1 phút.');
      if (!Number.isFinite(start))
        found.startTime = label('請選擇開放時間。', 'Choose when it opens.', 'Chọn thời gian mở.');
      if (!Number.isFinite(end))
        found.endTime = label('請選擇截止時間。', 'Choose when it closes.', 'Chọn thời gian đóng.');
      else if (Number.isFinite(start) && !found.timeLimit && end - start < limit)
        found.endTime = t('exams.errorTimeRange');
    }
    return found;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    const found = validateExam();
    setFormErrors(found);
    const first = fieldIds.find(([key]) => found[key]);
    if (first) {
      const field = document.querySelector<HTMLElement>(first[1]);
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: 'center' });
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
        closeSetup();
        questions(response.data.id, true);
        return;
      }
      closeSetup();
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
    if (!showModal) return;
    // After the dialog helper has placed its own focus: start in the name field, at the top.
    const timer = window.setTimeout(() => {
      document.querySelector<HTMLElement>('#setup-title')?.focus({ preventScroll: true });
      document.querySelector('.exam-setup-modal .staff-dialog__body')?.scrollTo(0, 0);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [showModal]);
  const handleCopy = (id: number) => setCopySource(id);
  const setupTitle = newExam.kind === 'practice'
    ? editingExamId
      ? label('編輯練習', 'Edit practice', 'Sửa bài luyện tập')
      : label('新增練習', 'New practice', 'Tạo bài luyện tập')
    : t(editingExamId ? 'exams.editExamTitle' : 'exams.newExamTitle');

  // What a row shows about its classes, its time window and its state.
  const classList = (e: any): string[] =>
    sortClassesByName((e.examClasses ?? []).map((r: any) => r.class).filter(Boolean))
      .map((c) => String(c.name ?? ''))
      .filter(Boolean);
  const classNames = (e: any) => classList(e).join('、');
  // A row names two classes and counts the rest; the full list is in the tooltip and in 設定.
  const classBrief = (e: any) => {
    const names = classList(e);
    if (names.length <= 2) return names.join('、');
    const shown = names.slice(0, 2).join('、');
    return label(
      `${shown} 等 ${names.length} 班`,
      `${shown} and ${names.length - 2} more`,
      `${shown} và ${names.length - 2} lớp khác`,
    );
  };
  const practiceTime = label('不限時', 'Untimed', 'Không tính giờ');
  const windowText = (e: any) =>
    e.kind === 'practice'
      ? label('自主練習，不限時', 'Practice, untimed', 'Luyện tập, không tính giờ')
      : [formatStamp(e.startTime), formatStamp(e.endTime)].filter(Boolean).join(' – ');
  const examSummary = (e: any) =>
    [
      e.title,
      classNames(e),
      windowText(e),
      e._count?.questions != null && label('題數 ', 'Questions ', 'Số câu ') + e._count.questions,
      e.maxRuns && label('可作答次數 ', 'Attempts ', 'Số lượt ') + e.maxRuns,
    ]
      .filter(Boolean)
      .join(' · ');
  const examState = (e: any): { tone: StaffTone; text: string } => {
    if (e.status !== 'published') return { tone: 'neutral', text: label('草稿', 'Draft', 'Bản nháp') };
    if (e.kind !== 'practice') {
      const now = Date.now();
      if (now > new Date(e.endTime).getTime()) return { tone: 'neutral', text: t('exams.closed') };
      if (now < new Date(e.startTime).getTime()) return { tone: 'warn', text: t('exams.notStarted') };
    }
    return { tone: 'success', text: t('exams.published') };
  };

  const sendPublish = async (e: any) => {
    if (examActionId !== null) return false;
    setExamActionId(e.id);
    try {
      await examsApi.publish(e.id);
      await fetchExams();
      return true;
    } catch (error: any) {
      notify(error?.response?.data?.message || t('exams.errorPublish'), 'error');
      return false;
    } finally {
      setExamActionId(null);
    }
  };
  const publishExam = async (e: any) => {
    // A draft without questions cannot be published: the dialog says so and links to the questions page.
    if (e._count && !e._count.questions) {
      setPublishPick(String(e.id));
      return;
    }
    if (
      examActionId !== null ||
      !(await confirm({
        title: label('確認發布', 'Confirm publication', 'Xác nhận công bố'),
        message: examSummary(e),
        confirmLabel: label('發布考卷', 'Publish', 'Công bố'),
      }))
    )
      return;
    await sendPublish(e);
  };
  const unpublishExam = async (e: any) => {
    if (
      !(await confirm({
        message: t('exams.unpublishMessage') + ' ' + examSummary(e),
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
  };

  if (adaptive)
    return (
      <section className="writing-adaptive exam-page">
        <div className="staff-heading">
          <div className="staff-heading__text">
            <h1>{label('適性練習', 'Adaptive practice', 'Luyện tập thích ứng')}</h1>
            <p className="staff-heading__desc">
              {label(
                '這裡保留舊版的適性活動與紀錄。新的適性練習請到考卷管理建立。',
                'Earlier adaptive activities and their records stay here. Create new adaptive practice in Assessments.',
                'Hoạt động thích ứng cũ và hồ sơ được giữ ở đây. Hãy tạo bài luyện tập thích ứng mới trong mục Bài thi.',
              )}
            </p>
          </div>
          <div className="staff-heading__actions">
            <button className="btn btn-secondary" type="button" onClick={() => navigate('/teacher/exams')}>
              {label('前往考卷管理', 'Go to assessments', 'Mở mục bài thi')}
            </button>
          </div>
        </div>
        <AdaptivePractice
          staff
          generatePrompt={generateAdaptivePrompt}
          locale={interfaceLocale}
          load={() => api.get('/adaptive').then((v) => v.data)}
          send={(body) => api.post('/adaptive', body, { timeout: 185000 }).then((v) => v.data)}
        />
      </section>
    );

  const filtered = Boolean(search || room || school || teacher);
  // A filter with a single choice says nothing, so it is left out (unless it is set in the address).
  const showClassFilter = sortedClasses.length > 1 || Boolean(room);
  const showSchoolFilter = schools.length > 1 || Boolean(school);
  const showTeacherFilter = teachers.length > 1 || Boolean(teacher);
  const showOwner = teachers.length > 1;
  const drafts = exams.filter((e) => e.status === 'draft' && e.canManage !== false);
  const picked = drafts.find((e) => String(e.id) === publishPick);
  const closePublish = () => setPublishPick(null);
  const schoolNames = [...new Set(exams.map((e) => String(e.schoolName ?? '').trim()).filter(Boolean))];
  const folderNames = [...new Set(exams.map((e) => String(e.folderName ?? '').trim()).filter(Boolean))];
  const errorCount = Object.keys(formErrors).length;
  const unsaved = showModal && JSON.stringify(newExam) !== savedForm;
  const required = <span className="staff-field__required">{label('必填', 'Required', 'Bắt buộc')}</span>;
  const optional = <span className="staff-field__required">{label('選填', 'Optional', 'Không bắt buộc')}</span>;
  const fieldError = (key: string, id: string) =>
    formErrors[key] ? (
      <p className="staff-field__error" role="alert" id={id + '-error'}>
        {formErrors[key]}
      </p>
    ) : null;
  const shownClasses = sortedClasses.filter((c) => c.name.toLowerCase().includes(classQuery.trim().toLowerCase()));

  return (
    <div className="exam-page">
      <div className="staff-heading">
        <h1>
          {publishing
            ? label('發布紀錄', 'Publications', 'Lịch sử công bố')
            : label('考卷管理', 'Assessments', 'Quản lý bài thi')}
        </h1>
        {canManageExams && (
          <div className="staff-heading__actions">
            {publishing ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setPublishPick(drafts.length === 1 ? String(drafts[0].id) : '')}
              >
                {label('發布考卷', 'Publish an assessment', 'Công bố bài thi')}
              </button>
            ) : (
              <>
                <button type="button" className="btn btn-secondary" onClick={() => openCreateModal('practice')}>
                  {label('新增適性練習', 'New adaptive practice', 'Tạo bài luyện tập thích ứng')}
                </button>
                <button type="button" className="btn btn-primary" onClick={() => openCreateModal('assessment')}>
                  {label('新增考卷', 'New assessment', 'Tạo bài thi')}
                </button>
              </>
            )}
          </div>
        )}
      </div>
      <div className="staff-toolbar exam-toolbar">
        <label className="staff-toolbar__field staff-toolbar__field--search">
          {label('搜尋考卷', 'Find an assessment', 'Tìm bài thi')}
          <input
            className="staff-input"
            type="search"
            placeholder={label('考卷、班級或老師', 'Title, class or author', 'Tên bài, lớp hoặc giáo viên')}
            value={search}
            onChange={(e) => setScope('q', e.target.value)}
          />
        </label>
        {showClassFilter && (
          <label className="staff-toolbar__field">
            {label('班級', 'Class', 'Lớp học')}
            <select className="staff-input" value={room} onChange={(e) => setScope('classId', e.target.value)}>
              <option value="">{label('全部班級', 'All classes', 'Tất cả lớp')}</option>
              {sortedClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {showSchoolFilter && (
          <label className="staff-toolbar__field">
            {label('學校', 'School', 'Trường')}
            <select
              className="staff-input"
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
        )}
        {showTeacherFilter && (
          <label className="staff-toolbar__field">
            {label('出題老師', 'Author', 'Người ra đề')}
            <select
              id="exam-teacher-filter"
              className="staff-input"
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
        )}
        {filtered && (
          <button type="button" className="staff-btn staff-btn--quiet" onClick={clearScope}>
            {label('清除篩選', 'Clear filters', 'Xóa bộ lọc')}
          </button>
        )}
      </div>
      {loading ? (
        <div className="staff-loading" role="status" aria-busy="true">
          <span className="staff-spinner" aria-hidden="true" />
          {label('載入中', 'Loading', 'Đang tải')}
        </div>
      ) : loadError ? (
        <div className="staff-error" role="alert">
          <p className="staff-error__title">{label('考卷載入失敗', 'Could not load assessments', 'Không tải được bài thi')}</p>
          <p className="staff-error__text">
            {label('請檢查網路後再試一次。', 'Check the connection and try again.', 'Hãy kiểm tra kết nối rồi thử lại.')}
          </p>
          <button type="button" className="staff-btn" onClick={fetchExams}>
            {label('重新載入', 'Reload', 'Tải lại')}
          </button>
        </div>
      ) : !visibleExams.length ? (
        <div role="status">
          {filtered ? (
            <StaffEmpty
              title={label('沒有符合條件的考卷', 'No matching assessments', 'Không có bài thi phù hợp')}
              description={label('換個關鍵字，或清除篩選。', 'Try another keyword, or clear the filters.', 'Thử từ khóa khác hoặc xóa bộ lọc.')}
              action={
                <button type="button" className="staff-btn" onClick={clearScope}>
                  {label('清除篩選', 'Clear filters', 'Xóa bộ lọc')}
                </button>
              }
            />
          ) : publishing ? (
            <StaffEmpty
              title={label('還沒有已發布的考卷', 'Nothing is published yet', 'Chưa có bài thi nào được công bố')}
              description={
                drafts.length
                  ? label('按「發布考卷」，選一份草稿開放給班級。', 'Choose “Publish an assessment” and pick a draft to open it to its classes.', 'Chọn “Công bố bài thi” rồi chọn một bản nháp để mở cho lớp.')
                  : label('先到考卷管理建立考卷並新增題目，再回來發布。', 'Create an assessment and add questions in Assessments first, then publish it here.', 'Hãy tạo bài thi và thêm câu hỏi trong mục Bài thi trước, rồi công bố tại đây.')
              }
              action={
                <button type="button" className="staff-btn" onClick={() => navigate('/teacher/exams?' + params.toString())}>
                  {label('前往考卷管理', 'Go to assessments', 'Mở mục bài thi')}
                </button>
              }
            />
          ) : (
            <StaffEmpty
              title={label('還沒有考卷', 'No assessments yet', 'Chưa có bài thi')}
              description={label('建立第一份考卷後會列在這裡。', 'Your first assessment will be listed here.', 'Bài thi đầu tiên sẽ hiện ở đây.')}
              action={
                canManageExams && (
                  <button type="button" className="staff-btn" onClick={() => openCreateModal('assessment')}>
                    {label('新增考卷', 'New assessment', 'Tạo bài thi')}
                  </button>
                )
              }
            />
          )}
        </div>
      ) : (
        <>
          <div className="staff-table-wrap">
            <table className="staff-table exam-table" data-narrow="rows">
              <thead>
                <tr>
                  <th>{label('考卷', 'Assessment', 'Bài thi')}</th>
                  <th>{label('班級', 'Classes', 'Lớp học')}</th>
                  {showOwner && <th className="exam-table__owner">{label('出題老師', 'Author', 'Người ra đề')}</th>}
                  <th>{label('開放時間', 'Open', 'Thời gian mở')}</th>
                  <th>{t('exams.status')}</th>
                  <th data-cell="actions">
                    <span className="staff-sr">{t('exams.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {paging.pageItems.map((e) => {
                  const rooms = classNames(e);
                  const state = examState(e);
                  const manage = canManageExams && e.canManage !== false;
                  const busy = examActionId !== null;
                  const kind =
                    e.kind === 'practice'
                      ? label('自主練習', 'Practice', 'Luyện tập')
                      : label('正式測驗', 'Assessment', 'Bài kiểm tra');
                  const facts = [
                    kind,
                    e.kind !== 'practice' && e.timeLimit
                      ? label('限時 ', 'Limit ', 'Giới hạn ') + t('exams.minutes', { count: e.timeLimit })
                      : '',
                    e._count?.questions != null &&
                      label(
                        `${e._count.questions} 題`,
                        `${e._count.questions} ${e._count.questions === 1 ? 'question' : 'questions'}`,
                        `${e._count.questions} câu`,
                      ),
                    e.schoolName,
                    e.folderName,
                  ].filter(Boolean);
                  return (
                    <tr key={e.id} tabIndex={-1} id={'exam-row-' + e.id}>
                      <td data-cell="name">
                        <a
                          href={questionsUrl(e.id)}
                          onClick={(event) => {
                            if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                            event.preventDefault();
                            questions(e.id);
                          }}
                        >
                          {e.title}
                        </a>
                        <span className="staff-table__sub">{facts.join(' · ')}</span>
                      </td>
                      <td data-cell="fact" className="exam-table__class" title={rooms || undefined}>
                        {classBrief(e) || <span className="staff-muted">{label('未指定班級', 'No class', 'Chưa chọn lớp')}</span>}
                      </td>
                      {showOwner && (
                        <td className="exam-table__owner" title={e.creator?.name || undefined}>
                          {e.creator?.name}
                        </td>
                      )}
                      <td data-cell="fact" className="exam-table__time">
                        {e.kind === 'practice' ? (
                          practiceTime
                        ) : (
                          <>
                            <span className="staff-only-wide">
                              <span className="exam-stamp">{formatStamp(e.startTime)} –</span>{' '}
                              <span className="exam-stamp">{formatStamp(e.endTime)}</span>
                            </span>
                            <span className="staff-only-narrow">
                              {label('截止 ', 'Closes ', 'Đóng ')}
                              {formatStamp(e.endTime)}
                            </span>
                          </>
                        )}
                      </td>
                      <td data-cell="status">
                        <StaffBadge tone={state.tone}>{state.text}</StaffBadge>
                      </td>
                      <td data-cell="actions">
                        {!publishing && manage && e.status === 'draft' && (
                          <button
                            type="button"
                            className="staff-btn staff-btn--quiet staff-btn--compact staff-only-wide"
                            disabled={busy}
                            onClick={() => void publishExam(e)}
                          >
                            {examActionId === e.id ? t('exams.publishing') : label('發布', 'Publish', 'Công bố')}
                          </button>
                        )}
                        {manage && (
                          <button
                            type="button"
                            className="staff-btn staff-btn--quiet staff-btn--compact staff-only-wide exam-row-settings"
                            onClick={() => openEditModal(e)}
                          >
                            {t('exams.edit')}
                          </button>
                        )}
                        <ActionMenu context={e.title}>
                          <button type="button" className="action-menu__item" onClick={() => questions(e.id)}>
                            {label('管理題目', 'Questions', 'Câu hỏi')}
                          </button>
                          {manage && (
                            <button type="button" className="action-menu__item" onClick={() => openEditModal(e)}>
                              {t('exams.edit')}
                            </button>
                          )}
                          <button
                            type="button"
                            className="action-menu__item"
                            onClick={() => navigate('/teacher/results?examId=' + e.id)}
                          >
                            {label('查看成績', 'Results', 'Xem điểm')}
                          </button>
                          {!publishing && role === 'admin' && (
                            <button type="button" className="action-menu__item" onClick={() => handleCopy(e.id)}>
                              {t('exams.copy')}
                            </button>
                          )}
                          {!publishing && manage && e.status === 'draft' && (
                            <button
                              type="button"
                              className="action-menu__item"
                              disabled={busy}
                              onClick={() => void publishExam(e)}
                            >
                              {examActionId === e.id ? t('exams.publishing') : label('發布考卷', 'Publish', 'Công bố')}
                            </button>
                          )}
                          {manage && <hr className="staff-menu__sep" />}
                          {manage && e.status === 'published' && (
                            <button
                              type="button"
                              className="action-menu__item action-menu__item--danger"
                              disabled={busy}
                              onClick={() => void unpublishExam(e)}
                            >
                              {examActionId === e.id ? t('exams.processing') : t('exams.unpublish')}
                            </button>
                          )}
                          {!publishing && e.canManage !== false && (
                            <button
                              type="button"
                              className="action-menu__item action-menu__item--danger"
                              disabled={busy}
                              onClick={() => handleDelete(e.id)}
                            >
                              {t('exams.remove')}
                            </button>
                          )}
                        </ActionMenu>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <StaffPager {...paging.pager} locale={interfaceLocale} />
        </>
      )}
      {canManageExams && showModal && (
        <div
          className="modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exam-setup-title"
        >
          <div className="card modal-card exam-setup-modal">
            <div className="staff-dialog__header">
              <h3 className="staff-dialog__title" id="exam-setup-title">{setupTitle}</h3>
              <button
                type="button"
                className="staff-dialog__close"
                aria-label={label('關閉', 'Close', 'Đóng')}
                disabled={saveSubmitting}
                onClick={closeSetup}
              >
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true">
                  <path d="m3.5 3.5 9 9m0-9-9 9" />
                </svg>
              </button>
            </div>
            <form noValidate onSubmit={(e) => void handleSave(e)}>
              <div className="staff-dialog__body">
                <fieldset className="exam-setup-section" aria-labelledby="exam-setup-basic">
                  <h2 id="exam-setup-basic" className="exam-setup-section__title">
                    <span>1</span>
                    {t('exams.sectionBasic')}
                  </h2>
                  <div className="exam-setup__fields">
                    <div className="staff-field">
                      <label className="staff-field__label" htmlFor="setup-title">
                        {newExam.kind === 'practice' ? label('練習名稱', 'Practice title', 'Tên bài luyện tập') : t('exams.examTitleLabel')}
                        {required}
                      </label>
                      <input
                        id="setup-title"
                        className="staff-input"
                        value={newExam.title}
                        onChange={(e) => updateExam({ title: e.target.value })}
                        required
                        aria-invalid={formErrors.title ? true : undefined}
                        aria-describedby={formErrors.title ? 'setup-title-error' : undefined}
                      />
                      {fieldError('title', 'setup-title')}
                    </div>
                    <div className="staff-field">
                      <label className="staff-field__label" htmlFor="setup-kind">
                        {t('exams.kindLabel')}
                      </label>
                      <select
                        id="setup-kind"
                        className="staff-input exam-zone-select"
                        value={newExam.kind || 'assessment'}
                        onChange={(e) => updateExam({ kind: e.target.value })}
                      >
                        <option value="assessment">{t('exams.zoneAssessment')}</option>
                        <option value="practice">{t('exams.zonePractice')}</option>
                      </select>
                    </div>
                    <div className="staff-field">
                      <span className="staff-field__label" id="setup-classes-label">
                        {t('exams.classLabel')}
                        {required}
                      </span>
                      {sortedClasses.length > 6 && (
                        <input
                          className="staff-input"
                          type="search"
                          aria-label={label('搜尋班級', 'Find class', 'Tìm lớp')}
                          placeholder={label('搜尋班級', 'Find class', 'Tìm lớp')}
                          value={classQuery}
                          onChange={(e) => setClassQuery(e.target.value)}
                        />
                      )}
                      {sortedClasses.length ? (
                        <div
                          className="exam-class-options"
                          role="group"
                          aria-labelledby="setup-classes-label"
                          aria-invalid={formErrors.classes ? true : undefined}
                          aria-describedby={formErrors.classes ? 'setup-classes-error' : 'setup-classes-help'}
                        >
                          {shownClasses.map((c) => (
                            <label key={c.id}>
                              <input
                                type="checkbox"
                                checked={Boolean(newExam.classIds?.includes(c.id))}
                                onChange={() => toggleClassId(c.id)}
                              />
                              <span>{c.name}</span>
                            </label>
                          ))}
                          {!shownClasses.length && (
                            <p className="exam-setup__empty">
                              {label('沒有符合的班級。', 'No class matches.', 'Không có lớp phù hợp.')}
                            </p>
                          )}
                        </div>
                      ) : (
                        <p className="exam-setup__empty">
                          {label('還沒有班級，請先到「班級與學生」建立班級。', 'There is no class yet. Create one in Classes first.', 'Chưa có lớp. Hãy tạo lớp trong mục Lớp học trước.')}
                        </p>
                      )}
                      {fieldError('classes', 'setup-classes') ?? (
                        <p className="staff-field__help" id="setup-classes-help">
                          {t('exams.selectedClasses', { count: newExam.classIds?.length ?? 0 })}
                        </p>
                      )}
                    </div>
                    <div className="staff-form__row">
                      <div className="staff-field">
                        <label className="staff-field__label" htmlFor="setup-school">
                          {label('學校分類', 'School category', 'Trường')}
                          {optional}
                        </label>
                        <input
                          className="staff-input"
                          id="setup-school"
                          list="setup-school-list"
                          value={newExam.schoolName ?? ''}
                          maxLength={120}
                          onChange={(event) => updateExam({ schoolName: event.target.value })}
                        />
                        <datalist id="setup-school-list">
                          {schoolNames.map((name) => (
                            <option key={name} value={name} />
                          ))}
                        </datalist>
                      </div>
                      <div className="staff-field">
                        <label className="staff-field__label" htmlFor="setup-folder">
                          {label('資料夾', 'Folder', 'Thư mục')}
                          {optional}
                        </label>
                        <input
                          className="staff-input"
                          id="setup-folder"
                          list="setup-folder-list"
                          value={newExam.folderName ?? ''}
                          maxLength={120}
                          onChange={(event) => updateExam({ folderName: event.target.value })}
                        />
                        <datalist id="setup-folder-list">
                          {folderNames.map((name) => (
                            <option key={name} value={name} />
                          ))}
                        </datalist>
                      </div>
                    </div>
                  </div>
                </fieldset>
                <fieldset className="exam-setup-section" aria-labelledby="exam-setup-time">
                  <h2 id="exam-setup-time" className="exam-setup-section__title">
                    <span>2</span>
                    {newExam.kind === 'practice' ? label('練習設定', 'Practice settings', 'Cài đặt luyện tập') : t('exams.sectionTime')}
                  </h2>
                  <div className="exam-setup__fields">
                    {newExam.kind !== 'practice' && (
                      <div className="staff-form__row">
                        <div className="staff-field">
                          <label className="staff-field__label" htmlFor="setup-opens">
                            {t('exams.openTimeLabel')}
                            {required}
                          </label>
                          <input
                            id="setup-opens"
                            type="datetime-local"
                            className="staff-input"
                            value={newExam.startTime}
                            onChange={(e) => updateExam({ startTime: e.target.value })}
                            required
                            aria-invalid={formErrors.startTime ? true : undefined}
                            aria-describedby={formErrors.startTime ? 'setup-opens-error' : undefined}
                          />
                          {fieldError('startTime', 'setup-opens')}
                        </div>
                        <div className="staff-field">
                          <label className="staff-field__label" htmlFor="setup-closes">
                            {t('exams.closeTimeLabel')}
                            {required}
                          </label>
                          <input
                            id="setup-closes"
                            type="datetime-local"
                            className="staff-input"
                            value={newExam.endTime}
                            onChange={(e) => updateExam({ endTime: e.target.value })}
                            required
                            aria-invalid={formErrors.endTime ? true : undefined}
                            aria-describedby={formErrors.endTime ? 'setup-closes-error' : undefined}
                          />
                          {fieldError('endTime', 'setup-closes')}
                        </div>
                      </div>
                    )}
                    <div className="staff-form__row">
                      {newExam.kind !== 'practice' && (
                        <div className="staff-field">
                          <label className="staff-field__label" htmlFor="setup-duration">
                            {t('exams.timeLimitLabel')}
                            {required}
                          </label>
                          <input
                            id="setup-duration"
                            required
                            type="number"
                            min={1}
                            className="staff-input"
                            value={newExam.timeLimit}
                            onChange={(e) => updateExam({ timeLimit: Number(e.target.value) })}
                            aria-invalid={formErrors.timeLimit ? true : undefined}
                            aria-describedby={formErrors.timeLimit ? 'setup-duration-error' : 'setup-duration-help'}
                          />
                          {fieldError('timeLimit', 'setup-duration') ?? (
                            <p className="staff-field__help" id="setup-duration-help">
                              {label('開放到截止的時間不能比作答時間短。', 'The open window cannot be shorter than the time limit.', 'Khoảng thời gian mở không được ngắn hơn thời gian làm bài.')}
                            </p>
                          )}
                        </div>
                      )}
                      <div className="staff-field">
                        <label className="staff-field__label" htmlFor="setup-max-runs">
                          {t('exams.maxRuns')}
                          {required}
                        </label>
                        <input
                          id="setup-max-runs"
                          aria-describedby={formErrors.maxRuns ? 'setup-max-runs-error' : 'setup-runs-help'}
                          aria-invalid={formErrors.maxRuns ? true : undefined}
                          type="number"
                          min={1}
                          max={100}
                          required
                          className="staff-input"
                          value={newExam.maxRuns ?? 1}
                          onChange={(event) => updateExam({ maxRuns: Number(event.target.value) })}
                        />
                        {fieldError('maxRuns', 'setup-max-runs') ?? (
                          <p className="staff-field__help" id="setup-runs-help">
                            {label('每位學生可作答 1 至 100 次。', 'Allow 1 to 100 attempts per student.', 'Cho phép mỗi học sinh làm từ 1 đến 100 lần.')}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </fieldset>
                <fieldset className="exam-setup-section" aria-labelledby="exam-setup-ai">
                  <h2 id="exam-setup-ai" className="exam-setup-section__title">
                    <span>3</span>
                    {t('exams.sectionAi')}
                  </h2>
                  <WritingAiSettingsFields
                    value={newExam.aiSettings ?? defaultWritingAiSettings}
                    practice={newExam.kind === 'practice'}
                    hideHeading
                    onChange={(aiSettings) => updateExam({ aiSettings })}
                  />
                </fieldset>
              </div>
              <div className="staff-dialog__footer modal-actions exam-setup__footer">
                {errorCount > 0 ? (
                  <small className="exam-setup__status" data-tone="danger" role="status">
                    {label(`有 ${errorCount} 個欄位需要修正`, `${errorCount} fields need attention`, `Cần sửa ${errorCount} trường`)}
                  </small>
                ) : unsaved ? (
                  <small className="exam-setup__status" role="status">
                    {label('尚未儲存', 'Not saved', 'Chưa lưu')}
                  </small>
                ) : null}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={closeSetup}
                  disabled={saveSubmitting}
                >
                  {t('exams.cancel')}
                </button>
                <button type="submit" className="btn btn-primary" disabled={saveSubmitting}>
                  {saveSubmitting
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
      <StaffDialog
        open={publishPick !== null}
        title={label('發布考卷', 'Publish an assessment', 'Công bố bài thi')}
        onClose={closePublish}
        busy={examActionId !== null}
        locale={interfaceLocale}
        className="exam-publish"
        onSubmit={(event) => {
          event.preventDefault();
          if (!picked || !picked._count?.questions) return;
          void sendPublish(picked).then((done) => {
            if (done) closePublish();
          });
        }}
        footer={
          drafts.length ? (
            <>
              <button type="button" className="staff-btn" disabled={examActionId !== null} onClick={closePublish}>
                {t('exams.cancel')}
              </button>
              <button
                type="submit"
                className="staff-btn staff-btn--primary"
                disabled={!picked || !picked._count?.questions || examActionId !== null}
              >
                {examActionId !== null ? t('exams.publishing') : label('發布考卷', 'Publish', 'Công bố')}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="staff-btn" onClick={closePublish}>
                {label('關閉', 'Close', 'Đóng')}
              </button>
              <button type="button" className="staff-btn staff-btn--primary" onClick={() => navigate('/teacher/exams')}>
                {label('前往考卷管理', 'Go to assessments', 'Mở mục bài thi')}
              </button>
            </>
          )
        }
      >
        {drafts.length ? (
          <div className="staff-form">
            <div className="staff-field">
              <label className="staff-field__label" htmlFor="publish-exam">
                {label('考卷', 'Assessment', 'Bài thi')}
              </label>
              <select
                id="publish-exam"
                className="staff-input"
                value={publishPick ?? ''}
                onChange={(event) => setPublishPick(event.target.value)}
                aria-describedby="publish-exam-help"
              >
                {drafts.length > 1 && <option value="">{label('請選擇草稿', 'Choose a draft', 'Chọn bản nháp')}</option>}
                {drafts.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title}
                  </option>
                ))}
              </select>
              <p className="staff-field__help" id="publish-exam-help">
                {label('發布後，班級裡的學生在開放時間內就能作答。', 'Once published, students in its classes can answer during the open window.', 'Sau khi công bố, học sinh trong lớp có thể làm bài trong thời gian mở.')}
              </p>
            </div>
            {picked && (
              <>
                <dl className="staff-facts">
                  <div>
                    <dt>{label('班級', 'Classes', 'Lớp học')}</dt>
                    <dd>{classNames(picked) || label('未指定班級', 'No class', 'Chưa chọn lớp')}</dd>
                  </div>
                  <div>
                    <dt>{label('開放時間', 'Open', 'Thời gian mở')}</dt>
                    <dd>{windowText(picked)}</dd>
                  </div>
                  <div>
                    <dt>{label('題數', 'Questions', 'Số câu')}</dt>
                    <dd>{picked._count?.questions ?? 0}</dd>
                  </div>
                  <div>
                    <dt>{t('exams.maxRuns')}</dt>
                    <dd>{picked.maxRuns ?? 1}</dd>
                  </div>
                </dl>
                {picked.kind !== 'practice' && new Date(picked.endTime).getTime() < Date.now() && (
                  <p className="exam-publish__warn" role="status">
                    {label(
                      '截止時間已經過了，發布後學生無法作答。請先到考卷的「設定」修改時間。',
                      'The closing time has passed, so students could not answer. Change the times in the assessment settings first.',
                      'Đã quá thời gian đóng nên học sinh không thể làm bài. Hãy sửa thời gian trong phần cài đặt bài thi trước.',
                    )}
                  </p>
                )}
                {!picked._count?.questions && (
                  <div className="staff-row">
                    <p className="exam-publish__warn" role="status">
                      {label('這份考卷還沒有題目，請先新增題目。', 'This assessment has no questions yet. Add questions first.', 'Bài thi này chưa có câu hỏi. Hãy thêm câu hỏi trước.')}
                    </p>
                    <button
                      type="button"
                      className="staff-btn staff-btn--quiet staff-btn--compact"
                      onClick={() => questions(picked.id, true)}
                    >
                      {label('新增題目', 'Add questions', 'Thêm câu hỏi')}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <StaffEmpty
            plain
            title={label('沒有可發布的草稿', 'There is no draft to publish', 'Không có bản nháp để công bố')}
            description={label('先到考卷管理建立考卷並新增題目。', 'Create an assessment and add questions in Assessments first.', 'Hãy tạo bài thi và thêm câu hỏi trong mục Bài thi trước.')}
          />
        )}
      </StaffDialog>
      {copySource !== null && (
        <WritingExamCopyDialog
          sourceId={copySource}
          classes={classes}
          locale={interfaceLocale}
          onClose={() => setCopySource(null)}
          onCopied={() => void fetchExams()}
        />
      )}
    </div>
  );
};

export default ExamManagement;
