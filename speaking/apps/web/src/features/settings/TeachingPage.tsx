import { StudentRequestList, CreateAccountForm } from './AccountSecurityPage';
import { ClassCredits } from './ClassCredits';
import { useEffect, useRef, useState } from 'react';
import { managementNav, managementSection } from '../../app/managementNav';
import { Link, useLocation, useHref, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, ConfirmDialog, EmptyState, ErrorState, Field, LoadingState, Panel } from '@speakingwise/ui';
import { AUTHORING_TASK_TYPES, TASK_TYPES, TASK_TYPE_LABEL, DEFAULT_TIMING, scoreLabel } from '@speakingwise/shared';
import { api } from '../../lib/api';
import { reconcileTaskLines } from '../../lib/task-editing';
import { useLocale } from '../../lib/locale';
import { useSession } from '../../lib/session';
import { BankActions } from './BankActions';
import { LearningMaterialsEditor } from '../speaking/LearningMaterials';
import { StudentRoster } from './StudentRoster';
import { ClassPublications } from './ClassPublications';
import { ClassAttemptDetail } from './ClassAttemptDetail';
import { ClassResultFilters, resultSearch, clearResultParams } from './ClassResultFilters';
import { TaskMediaEditor, TeacherReferenceEditor, type TeacherReference } from './TaskMediaEditor';
import { SpeakingCredits } from './SpeakingCredits';
import { RecordingReviewPanel } from './RecordingReviewPanel';

interface Classroom { id: string; name: string; deletedAt: string | null; teacher: { name: string; email: string }; members: Array<{ removedAt: string | null; user: { id: string; name: string; email: string } }> }
interface Task {
  aiSettings?: { adviceLimit: number; scoreLimit: number; advicePrompt: string; scorePrompt: string; advicePlan: string[] };
  id: string; examId: string; title: string; taskType: typeof TASK_TYPES[number]; prompt: string;
  teacherReference?: TeacherReference | null;
  content: { text?: string; chunks?: string[]; topic?: string; imageUrl?: string; imageAlt?: string; totalSentences?: number; questions?: Array<{ no: string | number; text: string; answerSec?: number }>; sentences?: Array<{ index: number; text: string; answerSec?: number }>; material?: { type: string; title?: string; columns: string[]; rows: string[][] }; card?: { title: string; bullets: string[] }; question?: string; followUp?: string };
  timing: { prepareSec?: number; answerSec?: number; materialReadSec?: number; bufferSec?: number; questionPlayCount?: number };
  hints: Array<{ locale: 'ZH_TW' | 'EN' | 'VI'; level: number; text: string }>;
}
interface Result { id: string; questionIndex: number; startedAt: string; user: { name: string; email: string }; task: { title: string }; score: { overall: number; details?: unknown } | null; status: string }
export function TeachingPage() {
  const { t } = useTranslation();
  const user = useSession((state) => state.user);
  const [params, setParams] = useSearchParams();
  const { hash } = useLocation();
  const locale = useLocale(state => state.locale);
  const items = managementNav(locale, user?.role === 'ADMIN');
  const requested = managementSection(params, hash);
  const section = items.some(([key]) => key === requested) ? requested : 'overview';
  const allowed = user?.role === 'TEACHER' || user?.role === 'ADMIN';
  const query = useQuery({ queryKey: ['classes', user?.id, user?.role], queryFn: () => api.get<Classroom[]>('/teaching/classes?includeDeleted=true'), enabled: allowed });
  const client = useQueryClient();
  const [editing, setEditing] = useState<string | undefined>();
  const [name, setName] = useState('');
  const [emails, setEmails] = useState('');
  const [teacherEmail, setTeacherEmail] = useState('');
  const [deleteStep, setDeleteStep] = useState(0);
  const deleteName = query.data?.find(item => item.id === editing)?.name ?? name;
  const selected = params.get('class') ?? '';
  const setSelected = (value: string) => setParams(previous => { const next = new URLSearchParams(previous); value ? next.set('class', value) : next.delete('class'); clearResultParams(next); return next; });
  const [message, setMessage] = useState('');
  const [messageTarget, setMessageTarget] = useState('classes');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('TEACHER');
  async function mutate(action: () => Promise<unknown>, target = 'classes') {
    setBusy(true); setMessage(''); setFailed(false); setMessageTarget(target);
    try { await action(); setMessage(t('manage.saved')); await query.refetch(); }
    catch (caught) { setFailed(true); setMessage(caught instanceof Error ? caught.message : t('common.error')); }
    finally { setBusy(false); }
  }
  if (!allowed) return <EmptyState title={t('manage.denied')} />;
  const classStatus = <>
      {query.isPending && <LoadingState label={t('common.loading')} />}
      {query.isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />}
    </>;
  const activeClasses = query.data?.filter(row => !row.deletedAt);
  return <div className="flex flex-col gap-6"><h1 className="text-2xl font-semibold">{items.find(([key]) => key === section)?.[1]}</h1>
    {section === 'review' && <RecordingReviewPanel />}
    {section === 'password-requests' && <StudentRequestList />}
    {['roles', 'accounts'].includes(section) && <CreateAccountForm />}
    {['overview', 'publications', 'results'].includes(section) && <>
      {classStatus}
      {activeClasses && section === 'overview' && <dl className="grid gap-4 sm:grid-cols-2">
        {[[t('manage.classes'), activeClasses.length], [t('manage.student'), new Set(activeClasses.flatMap(row => row.members.filter(m => !m.removedAt).map(m => m.user.id))).size]].map(([label, count]) =>
          <div key={label} className="rounded-lg border border-line bg-white p-4"><dt className="text-sm text-ink-soft">{label}</dt><dd className="mt-2 text-3xl font-semibold">{count}</dd></div>)}
      </dl>}
      {selected && section === 'results' && query.data?.some(row => row.id === selected) && <ClassResults key={selected} id={selected} classroom={query.data.find(row => row.id === selected)} resultsOnly />}
      {selected && section === 'publications' && activeClasses?.some(row => row.id === selected) && <ClassPublications classId={selected} disabled={false} />}
      {activeClasses && <Panel title={t('manage.classes')} headerVariant="band">
        {activeClasses.length === 0 && <EmptyState title={t('common.empty')} />}
        <ul className="divide-y divide-line">{activeClasses.map(row => <li key={row.id}><Link className="flex min-h-11 items-center justify-between gap-3 py-2 text-brand underline" to={`?section=${section === 'overview' ? 'classes' : section}&class=${encodeURIComponent(row.id)}&classTab=${section === 'overview' ? 'students' : section}`}>{row.name}<span className="text-sm text-ink-soft">{row.teacher.name}</span></Link></li>)}</ul>
      </Panel>}
    </>}
    {section === 'credits' && user && <>
      {user.role === 'ADMIN' && <section className="flex flex-col gap-3">{classStatus}
        <label className="flex flex-col gap-2">{t('manage.classes')}
          <select className="min-h-11 rounded-md border border-line px-3" disabled={!query.data || query.isError} value={selected} onChange={event => setSelected(event.target.value)}>
            <option value="">{t('manage.classes')}</option>
            {query.data?.filter(row => !row.deletedAt).map(row => <option key={row.id} value={row.id}>{row.name} · {row.teacher.name}</option>)}
          </select>
        </label>
        {query.data?.filter(row => row.id === selected && !row.deletedAt).map(row => <ClassCredits key={row.id} id={row.id} name={row.name} locale={useLocale.getState().locale} />)}
      </section>}
      <SpeakingCredits userId={user.id} admin={user.role === 'ADMIN'} />
    </>}
    <div hidden={section !== 'classes'}><div className="flex flex-col gap-6"><Panel title={t('manage.classes')} headerVariant="band">
      {classStatus}
      {query.data?.length === 0 && <EmptyState title={t('common.empty')} />}
      <ul className="divide-y divide-line">{query.data?.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p>{item.name}{item.deletedAt ? ` (${t('security.deleted')})` : ''}</p><small className="text-ink-soft">{item.members.filter(member => !member.removedAt).length}, {item.teacher.name}</small></div><div className="flex min-w-0 max-w-full flex-wrap gap-2"><Button variant="outline" onClick={() => setSelected(item.id)}>{t('manage.members')}</Button>{!item.deletedAt && <Button variant="outline" onClick={() => { setEditing(item.id); setName(item.name); setTeacherEmail(item.teacher.email); setEmails(item.members.filter(member => !member.removedAt).map((member) => member.user.email).join('\n')); }}>{t('manage.edit')}</Button>}</div></li>)}</ul>
    </Panel>{(editing || user?.role === 'ADMIN') && <Panel title={t(editing ? 'manage.edit' : 'manage.create')} headerVariant="band"><form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); void mutate(async () => { const body = { name, emails: emails.split(/[\n,;]+/).map((value) => value.trim()).filter(Boolean), ...(user?.role === 'ADMIN' && teacherEmail ? { teacherEmail } : {}) }; if (editing) await api.patch(`/teaching/classes/${editing}`, body); else await api.post('/teaching/classes', body); setEditing(undefined); setName(''); setEmails(''); setTeacherEmail(''); await client.invalidateQueries({ queryKey: ['account-classes'] }); }); }}>
      <Field label={t('manage.name')} value={name} onChange={(event) => setName(event.target.value)} required maxLength={120} />
      {user?.role === 'ADMIN' && <Field id="class-teacher-email" label={t('security.classTeacherEmail')} type="email" value={teacherEmail} onChange={event => setTeacherEmail(event.target.value)} maxLength={254} />}
      <label className="flex min-w-0 flex-col gap-2 text-sm">{t('manage.students')}<textarea className="min-h-36 rounded-md border border-line bg-white p-3 text-ink" value={emails} onChange={(event) => setEmails(event.target.value)} /></label>
      {message && messageTarget === 'classes' && <p role={failed ? 'alert' : 'status'} className="text-sm">{message}</p>}
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={busy}>{t('manage.save')}</Button>{editing && <><Button variant="outline" disabled={busy} onClick={() => { setEditing(undefined); setName(''); setEmails(''); setTeacherEmail(''); }}>{t('common.cancel')}</Button></>}</div>
      {editing && <div className="mt-6 border-t border-line pt-4"><Button variant="danger" disabled={busy} onClick={() => { setMessage(''); setFailed(false); setDeleteStep(1); }}>{t('manage.remove')}</Button></div>}
    </form></Panel>}</div>
    <ConfirmDialog open={deleteStep > 0} title={t('manage.remove')} confirmLabel={t('manage.remove')} cancelLabel={t('common.cancel')} confirmFirst={deleteStep === 2} busy={busy} onCancel={() => setDeleteStep(0)} onConfirm={() => {
      if (deleteStep === 1) { setDeleteStep(2); return; }
      void mutate(async () => { await api.delete(`/teaching/classes/${editing}`); setDeleteStep(0); setEditing(undefined); setName(''); setEmails(''); setTeacherEmail(''); setSelected(''); await client.invalidateQueries({ queryKey: ['account-classes'] }); });
    }}><p>{t(deleteStep === 1 ? 'security.deleteCheck' : 'security.deleteFinal', { name: deleteName })}</p>{failed && messageTarget === 'classes' && <p role="alert" className="mt-3 text-danger">{message}</p>}</ConfirmDialog>
    {section === 'classes' && selected && user?.role === 'ADMIN' && query.data?.some(row => row.id === selected && !row.deletedAt) && <ClassCredits key={selected} id={selected} name={query.data.find(row => row.id === selected)!.name} locale={useLocale.getState().locale} />}
    {section === 'classes' && selected && <ClassResults key={selected} id={selected} classroom={query.data?.find((item) => item.id === selected)} />}</div>
    <div hidden={section !== 'students'}><Panel title={useLocale.getState().locale === 'en' ? 'Student accounts' : useLocale.getState().locale === 'vi' ? 'Tài khoản học sinh' : '學生帳號'} headerVariant="band"><p className="mb-4 text-sm text-ink-soft">{useLocale.getState().locale === 'en' ? 'Only students in your authorized classes are listed. Deleting an account disables access across classes; learning history is retained.' : useLocale.getState().locale === 'vi' ? 'Chỉ liệt kê học sinh trong lớp được phép. Xóa tài khoản chặn truy cập mọi lớp; lịch sử học tập được giữ lại.' : '僅列出授權班級的學生。永久刪除會停用該學生整個帳號與所有班級登入權限，學習歷程仍保留。'}</p>{classStatus}<label className="flex flex-col gap-2">{t('manage.classes')}<select className="min-h-11 rounded-md border border-line px-3" disabled={!query.data || query.isError} value={selected} onChange={event => setSelected(event.target.value)}><option value="">{t('manage.classes')}</option>{query.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>{selected && !query.isError && query.data && <StudentRoster accountManagement classId={selected} members={query.data?.find(item => item.id === selected)?.members ?? []} disabled={!query.data?.some(item => item.id === selected && !item.deletedAt)} />}</Panel></div><div hidden={section !== 'tasks'}><TaskManager /></div>{user?.role === 'ADMIN' && <><div hidden={section !== 'roles'}><Panel title={t('manage.role')} headerVariant="band"><form className="flex flex-wrap items-end gap-4" onSubmit={(event) => { event.preventDefault(); void mutate(async () => { await api.patch('/teaching/roles', { email, role }); void client.invalidateQueries({ queryKey: ['classes'] }); }, 'roles'); }}><Field type="email" required label={t('manage.email')} value={email} onChange={(event) => setEmail(event.target.value)} /><label className="flex min-w-0 flex-col gap-2 text-sm">{t('manage.role')}<select className="h-11 rounded-md border border-line bg-white px-3" value={role} onChange={(event) => setRole(event.target.value)}>{['STUDENT', 'TEACHER', 'ADMIN'].map((item) => <option key={item}>{item}</option>)}</select></label><Button type="submit" disabled={busy}>{t('manage.save')}</Button>{message && messageTarget === 'roles' && <p role={failed ? 'alert' : 'status'} className="w-full text-sm">{message}</p>}</form></Panel></div></>}
  </div>;
}

function ClassResults({ id, classroom, resultsOnly = false }: { id: string; classroom?: Classroom; resultsOnly?: boolean }) {
  const { t } = useTranslation();
  const locale = useLocale(state => state.locale);
  const statusText = (status: string) => {
    const messages: Record<string, string[]> = {
      IN_PROGRESS: ['作答中，等待學生交卷。', 'In progress. Wait for the student to submit.', 'Đang làm bài. Chờ học sinh nộp bài.'],
      SUBMITTED: ['已交卷，等待評分。可查看作答。', 'Submitted, awaiting scoring. View the response.', 'Đã nộp, đang chờ chấm. Xem bài làm.'],
      SCORING: ['評分中，稍後重新整理查看結果。', 'Scoring. Refresh later for results.', 'Đang chấm. Tải lại sau để xem kết quả.'],
      SCORED: ['評分已完成，查看作答與回饋。', 'Scoring complete. View the response and feedback.', 'Đã chấm xong. Xem bài làm và phản hồi.'],
      FAILED: ['評分未完成，查看作答與錯誤資訊。', 'Scoring incomplete. View the response and error details.', 'Chưa chấm xong. Xem bài làm và thông tin lỗi.'],
    };
    return (messages[status] ?? ['狀態待確認，查看作答詳情。', 'Status unavailable. View response details.', 'Chưa rõ trạng thái. Xem chi tiết bài làm.'])[locale === 'en' ? 1 : locale === 'vi' ? 2 : 0];
  };
  const labels = locale === 'en' ? { students: 'Students', publications: 'Published assessments', results: 'Results', export: 'Export filtered results CSV' } : locale === 'vi' ? { students: 'Học sinh', publications: 'Bài thi đã công bố', results: 'Kết quả', export: 'Xuất kết quả đã lọc CSV' } : { students: '學生', publications: '發布測驗', results: '成績', export: '匯出篩選結果 CSV' };
  const user = useSession(state => state.user);
  const [params, setParams] = useSearchParams();
  const page = Math.min(100000, Math.max(0, Math.floor(Number(params.get('classPage')) || 0)));
  const filters = resultSearch(params);
  const tab = resultsOnly ? 'results' : params.get('classTab') ?? (params.has('attempt') || filters ? 'results' : 'students');
  const setTab = (value: string) => setParams(previous => { const next = new URLSearchParams(previous); next.set('classTab', value); return next; });
  const setPage = (value: number) => setParams(previous => { const next = new URLSearchParams(previous); next.set('classPage', String(value)); return next; });
  const [error, setError] = useState('');
  const attemptId = params.get('attempt');
  const setAttempt = (value: string | null) => setParams(previous => { const next = new URLSearchParams(previous); value ? next.set('attempt', value) : next.delete('attempt'); return next; });
  const query = useQuery({ queryKey: ['class-results', user?.id, user?.role, id, page, filters], queryFn: () => api.get<{ items: Result[]; total: number }>(`/teaching/classes/${id}/results?page=${page}&${filters}`) });
  async function download() {
    try { const url = URL.createObjectURL(await api.blob(`/teaching/classes/${id}/export?${filters}`)); const link = document.createElement('a'); link.href = url; link.download = 'speaking-class-scores.csv'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    catch (caught) { setError(caught instanceof Error ? caught.message : t('common.error')); }
  }
  return <Panel title={`${classroom?.name ?? ''}, ${t(resultsOnly ? 'manage.results' : 'manage.members')}`} headerVariant="band"><div className="flex flex-col gap-4">
    {!resultsOnly && <nav className="flex flex-wrap gap-2" aria-label={classroom?.name}>{(['students', 'publications', 'results'] as const).map(value => <Button key={value} variant={tab === value ? 'primary' : 'outline'} aria-pressed={tab === value} onClick={() => setTab(value)}>{labels[value]}</Button>)}</nav>}
    <div hidden={tab !== 'students'}><StudentRoster classId={id} members={classroom?.members ?? []} disabled={!classroom || !!classroom.deletedAt} />
    </div><div hidden={tab !== 'publications'}><ClassPublications classId={id} disabled={!classroom || !!classroom.deletedAt} /></div><div hidden={tab !== 'results'}>
    <ClassResultFilters classId={id} />
    <div><Button variant="outline" onClick={() => void download()}>{labels.export}</Button></div>{error && <p role="alert">{error}</p>}
    {query.isPending && <LoadingState label={t('common.loading')} />}
    {query.isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />}
    {query.data?.items.length === 0 && <EmptyState title={t('common.empty')} />}
    {query.data && <p role="status" className="text-sm text-ink-soft">{t('manage.resultCount', { count: query.data.total })}</p>}
    <ul aria-label={t('manage.results')} className="divide-y divide-line">{query.data?.items.map((row) => <li key={row.id} className="flex flex-wrap justify-between gap-3 py-3"><div className="min-w-0 break-words"><p>{row.user.name}, {row.task.title}, {row.questionIndex + 1}</p><p className="text-sm text-ink-soft">{new Date(row.startedAt).toLocaleString(undefined, { timeZone: 'Asia/Taipei' })}, {row.user.email}</p></div><div className="flex flex-wrap items-center gap-3"><span>{row.score ? scoreLabel(row.score) : statusText(row.status)}</span><Button variant="outline" onClick={() => setAttempt(row.id)}>{t('progress.view')}</Button></div></li>)}</ul>
    {query.data && query.data.total > 50 && <div className="flex justify-between"><Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>{t('progress.previous')}</Button><Button variant="outline" disabled={(page + 1) * 50 >= query.data.total} onClick={() => setPage(page + 1)}>{t('progress.next')}</Button></div>}
    {attemptId && <ClassAttemptDetail key={attemptId} classId={id} attemptId={attemptId} onClose={() => setAttempt(null)} />}
  </div></div></Panel>;
}

const blankTask = (examId: string): Task => ({ id: '', examId, title: '', prompt: '', taskType: 'READ_ALOUD', content: {}, timing: { ...DEFAULT_TIMING.READ_ALOUD, materialReadSec: 0, bufferSec: 0, questionPlayCount: 1 }, hints: [] });
function TaskManager() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const routerRoot = useHref('/');
  const leavingConfirmed = useRef(false);
  const locale = useLocale(state => state.locale);
  const copy = locale === 'en' ? { discard: 'Discard unsaved changes?', detail: 'Switching questions will discard changes to this question, including drafts for other question types.', confirm: 'Discard and switch', keep: 'Keep editing', empty: 'No questions yet', create: 'Create an assessment above, then add its first question.', classes: 'Create a class in Classes first, or ask an administrator to assign you to a class.', types: 'Switching question types keeps each type’s content and timing in this editor until you switch questions.' } : locale === 'vi' ? { discard: 'Bỏ thay đổi chưa lưu?', detail: 'Chuyển câu hỏi sẽ bỏ các thay đổi, gồm bản nháp của các dạng câu hỏi khác.', confirm: 'Bỏ và chuyển', keep: 'Tiếp tục sửa', empty: 'Chưa có câu hỏi', create: 'Tạo bài thi ở trên, rồi thêm câu hỏi đầu tiên.', classes: 'Tạo lớp trong mục Lớp trước, hoặc nhờ quản trị viên phân công lớp.', types: 'Nội dung và thời gian của từng dạng được giữ trong trình sửa cho đến khi chuyển câu hỏi.' } : { discard: '捨棄尚未儲存的修改？', detail: '切換題目會捨棄目前題目的修改，包括其他題型的暫存內容。', confirm: '捨棄並切換', keep: '繼續編輯', empty: '尚無題目', create: '請先在上方建立考卷，再新增第一道題目。', classes: '請先至「班級」建立班級，或請管理員指派授權班級。', types: '切換題型會暫存各題型的內容與時間，直到切換至其他題目。' };
  const client = useQueryClient();
  const actor = useSession(state => state.user);
  const classes = useQuery({ queryKey: ['bank-classes', actor?.id], queryFn: () => api.get<Classroom[]>('/teaching/classes') });
  const [bankClass, setBankClass] = useState('');
  const [examType, setExamType] = useState<'TOEIC' | 'TOEFL' | 'IELTS'>('TOEIC');
  const [schoolName, setSchoolName] = useState(''), [folderName, setFolderName] = useState('');
  const tasks = useQuery({ queryKey: ['manage-tasks', actor?.id, actor?.role], queryFn: () => api.get<Task[]>('/teaching/tasks') });
  const exams = useQuery({ queryKey: ['manage-exams', actor?.id, actor?.role], queryFn: () => api.get<Array<{ id: string; name: string; type: string; classId: string | null; schoolName: string; folderName: string; scopeClass?: { name: string } | null }>>('/teaching/exams') });
  const [task, setTask] = useState<Task | null>(null);
  const baseline = useRef('null');
  const typeDrafts = useRef<Partial<Record<Task['taskType'], Pick<Task, 'content' | 'timing'>>>>({});
  const savedDrafts = useRef('{}');
  const [pendingSwitch, setPendingSwitch] = useState<{ task: Task | null } | null>(null);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const dirty = JSON.stringify(task) !== baseline.current || JSON.stringify(typeDrafts.current) !== savedDrafts.current;
  function selectTask(next: Task | null) {
    if (busy) return;
    if (dirty) { setPendingSwitch({ task: next }); return; }
    openTask(next);
  }
  function openTask(next: Task | null) {
    baseline.current = JSON.stringify(next);
    typeDrafts.current = {};
    savedDrafts.current = '{}';
    setTask(next);
    setMessage('');
  }
  function selectType(type: Task['taskType']) {
    if (!task || busy || type === task.taskType) return;
    typeDrafts.current[task.taskType] = { content: task.content, timing: task.timing };
    setTask({ ...task, taskType: type, ...(typeDrafts.current[type] ?? { content: {}, timing: { ...DEFAULT_TIMING[type] } }) });
  }
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { if (!leavingConfirmed.current) event.preventDefault(); };
    const interceptLink = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.download || (anchor.target && anchor.target !== '_self')) return;
      const next = new URL(anchor.href, window.location.href);
      if (next.origin !== window.location.origin || (next.pathname === window.location.pathname && next.search === window.location.search)) return;
      event.preventDefault();
      event.stopPropagation();
      setPendingSwitch(null);
      setPendingHref(next.pathname + next.search + next.hash);
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', interceptLink, true);
    return () => { window.removeEventListener('beforeunload', beforeUnload); document.removeEventListener('click', interceptLink, true); };
  }, [dirty]);
  const [name, setName] = useState('');
  const [message, setMessage] = useState(''); const [busy, setBusy] = useState(false);
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (message) notice.current?.focus(); }, [message]);
  async function save() {
    if (!task) return;
    setBusy(true); setMessage('');
    try {
      const body = { ...task, content: { ...task.content, completeness: 'complete' } };
      const saved = task.id ? await api.patch<Task>(`/teaching/tasks/${task.id}`, body) : await api.post<Task>('/teaching/tasks', body);
      const next = { ...saved, hints: task.hints };
      baseline.current = JSON.stringify(next);
      savedDrafts.current = JSON.stringify(typeDrafts.current);
      setTask(next);
      setMessage(t('manage.saved')); await tasks.refetch(); void client.invalidateQueries({ queryKey: ['exams'] }); void client.invalidateQueries({ queryKey: ['task'] }); void client.invalidateQueries({ queryKey: ['materials'] });
    } catch (caught) { setMessage(caught instanceof Error ? caught.message : t('common.error')); }
    finally { setBusy(false); }
  }
  const content = <K extends keyof Task['content']>(key: K, value: Task['content'][K]) => task && setTask({ ...task, content: { ...task.content, [key]: value } });
  const textarea = (label: string, value: string, onChange: (value: string) => void) => <label className="flex min-w-0 flex-col gap-2 text-sm">{label}<textarea className="min-h-28 rounded-md border border-line bg-white p-3 text-ink" value={value} onChange={(event) => onChange(event.target.value)} /></label>;
  return <Panel title={t('manage.tasks')} headerVariant="band"><div className="flex flex-col gap-5">
    {message && <p ref={notice} tabIndex={-1} role={message === t('manage.saved') ? 'status' : 'alert'} className="text-sm">{message}</p>}
    <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); setBusy(true); void api.post('/teaching/exams', { name, type: examType, classId: bankClass || null, schoolName, folderName }).then(async () => { setName(''); await exams.refetch(); setMessage(t('manage.saved')); }).catch((caught: Error) => setMessage(caught.message)).finally(() => setBusy(false)); }}><Field label={t('manage.name')} value={name} required onChange={(event) => setName(event.target.value)} />
      <label className="flex min-w-0 flex-col gap-2 text-sm">{t('practice.examType')}<select className="h-11 rounded-md border border-line bg-white px-3" value={examType} disabled={busy} onChange={event => setExamType(event.target.value as typeof examType)}>{(['TOEIC', 'TOEFL', 'IELTS'] as const).map(type => <option key={type} value={type}>{type}</option>)}</select></label>
      <label className="flex min-w-0 flex-col gap-2 text-sm">{t('bank.class')}<select className="h-11 rounded-md border border-line bg-white px-3" value={bankClass} required={actor?.role !== 'ADMIN'} onChange={event => setBankClass(event.target.value)}><option value="">{actor?.role === 'ADMIN' ? t('bank.shared') : t('bank.chooseClass')}</option>{classes.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <Field label={t('bank.school')} value={schoolName} maxLength={120} onChange={event => setSchoolName(event.target.value)} /><Field label={t('bank.folder')} value={folderName} maxLength={120} onChange={event => setFolderName(event.target.value)} />
      <Button type="submit" disabled={busy || classes.isPending || classes.isError || (actor?.role !== 'ADMIN' && !classes.data?.length)}>{t('manage.createExam')}</Button></form>
    {exams.data && <BankActions banks={exams.data} />}
    {(tasks.isPending || exams.isPending || classes.isPending) && <LoadingState label={t('common.loading')} />}
    {(tasks.isError || exams.isError || classes.isError) && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => { void tasks.refetch(); void exams.refetch(); void classes.refetch(); }} />}
    {tasks.isSuccess && exams.isSuccess && classes.isSuccess && tasks.data.length === 0 && <EmptyState title={copy.empty} description={!classes.data.length && actor?.role !== 'ADMIN' ? copy.classes : !exams.data.length ? copy.create : locale === 'en' ? 'Choose Create to add a question to your assessment.' : locale === 'vi' ? 'Chọn Tạo để thêm câu hỏi vào bài thi.' : '點選「新增」，為考卷加入題目。'} />}
    <div className="flex flex-wrap gap-3"><select aria-label={t('manage.tasks')} disabled={busy || !tasks.isSuccess} className="h-11 min-w-0 flex-1 rounded-md border border-line bg-white px-3" value={task?.id ?? ''} onChange={(event) => selectTask(tasks.data?.find((item) => item.id === event.target.value) ?? null)}><option value="">{t('manage.tasks')}</option>{tasks.data?.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select><Button variant="outline" disabled={busy || !exams.isSuccess || !exams.data.length} onClick={() => selectTask(blankTask(exams.data![0]!.id))}>{t('manage.createTask')}</Button></div>
    <ConfirmDialog open={!!pendingSwitch || !!pendingHref} busy={busy} title={copy.discard} confirmLabel={copy.confirm} cancelLabel={copy.keep} onCancel={() => { setPendingSwitch(null); setPendingHref(null); }} onConfirm={() => { if (pendingHref) { const href = pendingHref; openTask(null); setPendingHref(null); if (href.startsWith(routerRoot)) void navigate('/' + href.slice(routerRoot.length)); else { leavingConfirmed.current = true; window.location.assign(href); } } else if (pendingSwitch) openTask(pendingSwitch.task); setPendingSwitch(null); }}><p>{pendingHref ? locale === 'en' ? 'Leaving this page will discard unsaved changes and question type drafts.' : locale === 'vi' ? 'Rời trang sẽ bỏ thay đổi chưa lưu và bản nháp các dạng câu hỏi.' : '離開此頁會捨棄尚未儲存的修改與各題型暫存。' : copy.detail}</p></ConfirmDialog>
    {task && <form onSubmit={(event) => { event.preventDefault(); void save(); }}><fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2"><label className="flex min-w-0 flex-col gap-2 text-sm">{t('practice.examType')}<select className="h-11 w-full min-w-0 rounded-md border border-line bg-white px-3" value={task.examId} onChange={(event) => setTask({ ...task, examId: event.target.value })}>{exams.data?.map((exam) => <option key={exam.id} value={exam.id}>{[exam.schoolName, exam.folderName, exam.scopeClass?.name, exam.name].filter(Boolean).join(' / ')}</option>)}</select></label><label className="flex min-w-0 flex-col gap-2 text-sm">{t('speak.question')}<select disabled={busy} aria-describedby="task-type-drafts" className="h-11 w-full min-w-0 rounded-md border border-line bg-white px-3" value={task.taskType} onChange={(event) => selectType(event.target.value as Task['taskType'])}>{(['IELTS_PART_1', 'IELTS_PART_2'].includes(task.taskType) ? [...AUTHORING_TASK_TYPES, task.taskType] : AUTHORING_TASK_TYPES).map((type) => <option key={type} value={type}>{TASK_TYPE_LABEL[type]} · {t(`task.${type}`)}</option>)}</select></label></div>
      <p id="task-type-drafts" className="text-sm text-ink-soft">{copy.types}</p>
      <p className="text-sm text-ink-soft">{locale === 'en' ? 'Save stores the currently selected type. Other types remain unsaved drafts in this editor.' : locale === 'vi' ? 'Lưu chỉ lưu dạng đang chọn. Các dạng khác vẫn là bản nháp chưa lưu trong trình sửa.' : '儲存僅保存目前選取的題型，其他題型仍是編輯器內尚未儲存的暫存。'}</p>
      <Field required label={t('manage.name')} value={task.title} onChange={(event) => setTask({ ...task, title: event.target.value })} />
      {textarea(t('manage.prompt'), task.prompt, (value) => setTask({ ...task, prompt: value }))}
      <TaskMediaEditor key={task.examId + ':' + task.id} examId={task.examId} allowImage={['DESCRIBE_PICTURE', 'RESPOND_USING_INFORMATION'].includes(task.taskType)} content={task.content} onChange={value => setTask({ ...task, content: { ...task.content, ...value } })} questionCount={task.content.sentences?.length ?? task.content.questions?.length ?? 1} />
      <TeacherReferenceEditor value={task.teacherReference} onChange={value => setTask({ ...task, teacherReference: value })} />
      <fieldset className="flex flex-col gap-4 border-t border-line pt-4"><legend className="py-2 font-medium">{t('aiSettings.title')}</legend><p className="text-sm text-ink-soft">{t('aiSettings.scope')}</p>
        <Field type="number" min={1} max={3} label={t('aiSettings.adviceLimit')} value={String(Math.min(3,task.aiSettings?.adviceLimit ?? 3))} onChange={event => setTask({ ...task, aiSettings: { advicePrompt: '', scorePrompt: '', advicePlan: [], ...task.aiSettings, scoreLimit: 1, adviceLimit: Number(event.target.value) } })} />
        {(['advicePrompt', 'scorePrompt'] as const).map(key => <label key={key} className="flex min-w-0 flex-col gap-2 text-sm">{t(`aiSettings.${key}`)}<textarea maxLength={4000} className="min-h-28 rounded-md border border-line bg-white p-3" value={task.aiSettings?.[key] ?? ''} onChange={event => setTask({ ...task, aiSettings: { adviceLimit: 3, scoreLimit: 1, advicePrompt: '', scorePrompt: '', advicePlan: [], ...task.aiSettings, [key]: event.target.value } })} /></label>)}
        <label className="flex min-w-0 flex-col gap-2 text-sm">{t('aiSettings.plan')}<textarea maxLength={20000} className="min-h-28 rounded-md border border-line bg-white p-3" value={task.aiSettings?.advicePlan?.join('\n') ?? ''} onChange={event => setTask({ ...task, aiSettings: { adviceLimit: 3, scoreLimit: 1, advicePrompt: '', scorePrompt: '', ...task.aiSettings, ...{ advicePlan: event.target.value.split('\n') } } })} /></label>
      </fieldset>
      {task.taskType === 'READ_ALOUD' && textarea(t('manage.readAloudText'), task.content.text ?? task.prompt, (text) => setTask({ ...task, content: { ...task.content, text, chunks: [] } }))}
      {['DESCRIBE_PICTURE', 'RESPOND_USING_INFORMATION'].includes(task.taskType) && <><Field label={t('manage.imageAlt')} value={task.content.imageAlt ?? ''} onChange={(event) => content('imageAlt', event.target.value)} /></>}
      {['RESPOND_QUESTIONS', 'RESPOND_USING_INFORMATION', 'TAKE_INTERVIEW', 'IELTS_PART_1'].includes(task.taskType) && textarea(t('manage.questions'), task.content.questions?.map((item) => item.text).join('\n') ?? '', (value) => content('questions', reconcileTaskLines(task.content.questions ?? [], value, (text, position) => ({ no: position + 1, text, answerSec: task.timing.answerSec ?? DEFAULT_TIMING[task.taskType].answerSec }), (item, position) => ({ ...item, no: position + 1 }))))}
      {task.taskType === 'TAKE_INTERVIEW' && <p className="text-sm text-ink-soft">{t('manage.interviewCount', { count: task.content.questions?.filter(question => question.text.trim()).length ?? 0 })}</p>}
      {task.taskType === 'LISTEN_AND_REPEAT' && textarea(t('manage.sentences'), task.content.sentences?.map((item) => item.text).join('\n') ?? '', (value) => setTask({ ...task, content: { ...task.content, sentences: reconcileTaskLines(task.content.sentences ?? [], value, (text, position) => ({ index: position + 1, text, answerSec: task.timing.answerSec ?? 12 }), (item, position) => ({ ...item, index: position + 1 })), totalSentences: value.split('\n').length } }))}
      {task.taskType === 'RESPOND_USING_INFORMATION' && <>{textarea(t('manage.columns'), task.content.material?.columns.join('\t') ?? '', (value) => content('material', { type: 'table', columns: value.split('\t'), rows: task.content.material?.rows ?? [] }))}{textarea(t('manage.rows'), task.content.material?.rows.map((row) => row.join('\t')).join('\n') ?? '', (value) => content('material', { type: 'table', columns: task.content.material?.columns ?? [], rows: value.split('\n').filter(Boolean).map((row) => row.split('\t')) }))}</>}
      {task.taskType === 'IELTS_PART_2' && <><Field label={t('speak.cueCard')} value={task.content.card?.title ?? ''} onChange={(event) => content('card', { title: event.target.value, bullets: task.content.card?.bullets ?? [] })} />{textarea(t('manage.bullets'), task.content.card?.bullets.join('\n') ?? '', (value) => content('card', { title: task.content.card?.title ?? '', bullets: value.split('\n').filter(Boolean) }))}</>}
      {task.taskType === 'IELTS_PART_3' && <><Field label={t('speak.question')} value={task.content.question ?? task.prompt} onChange={(event) => content('question', event.target.value)} /><Field label={t('speak.followUp')} value={task.content.followUp ?? ''} onChange={(event) => content('followUp', event.target.value)} /></>}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{(['prepareSec', 'answerSec', 'materialReadSec', 'bufferSec'] as const).map((key) => <Field key={key} type="number" min={key === 'answerSec' ? 1 : 0} max={key === 'bufferSec' ? 60 : 600} label={t(`manage.${key}`)} value={task.timing[key] ?? 0} onChange={(event) => setTask({ ...task, timing: { ...task.timing, [key]: Number(event.target.value) } })} />)}</div>
      <details><summary className="cursor-pointer py-3 font-medium">{t('manage.hints')}</summary><div className="grid gap-4 md:grid-cols-3">{(['ZH_TW', 'EN', 'VI'] as const).map((locale) => <div key={locale} className="flex flex-col gap-3"><h3>{locale}</h3>{[1, 2, 3].map((level) => <Field key={level} label={t('task.hintLevel', { level })} value={task.hints.find((hint) => hint.locale === locale && hint.level === level)?.text ?? ''} onChange={(event) => setTask({ ...task, hints: [...task.hints.filter((hint) => !(hint.locale === locale && hint.level === level)), ...(event.target.value ? [{ locale, level, text: event.target.value }] : [])] })} />)}</div>)}</div></details>
      <Button type="submit" disabled={busy}>{t('manage.save')}</Button>
    </fieldset></form>}
    {task?.id && <LearningMaterialsEditor key={task.id} taskId={task.id} />}
  </div></Panel>;
}
