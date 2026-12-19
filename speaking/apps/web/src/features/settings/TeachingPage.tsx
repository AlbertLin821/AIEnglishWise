import { SpeakingOutcomes } from '../outcomes/SpeakingOutcomes';
import { ClassCredits } from './ClassCredits';
import { useEffect, useMemo, useRef, useState } from 'react';
import { managementNav, managementSection } from '../../app/managementNav';
import { Link, useLocation, useHref, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  StaffPoints, ClassTools, ClassViews, type ClassLayout,
  AdaptivePractice,
  StaffOverview,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Panel,
  StaffBadge,
  StaffDialog,
  StaffEmpty,
  StaffField,
  StaffPageHeader,
  StaffPager,
  usePagination,
} from '@speakingwise/ui';
import {
  AUTHORING_TASK_TYPES,
  TASK_TYPE_EXAM,
  TASK_TYPES,
  speakingExamName,
  speakingTaskTitle,
  DEFAULT_TIMING,
} from '@speakingwise/shared';
import { api } from '../../lib/api';
import { reconcileTaskLines } from '../../lib/task-editing';
import { useLocale } from '../../lib/locale';
import { useSession } from '../../lib/session';
import { BankActions, type BankAction, type ManagedBank } from './BankActions';
import { TeachingMenu } from './TeachingMenu';
import { staffDateTime } from './resultsKit';
import { LearningMaterialsEditor, type MaterialHandle } from '../speaking/LearningMaterials';
import { ClassPublications } from './ClassPublications';
import { ClassAttemptDetail } from './ClassAttemptDetail';
import { ClassResultRow, type ClassRun } from './ClassResultRow';
import { ClassResultFilters, resultSearch, clearResultParams } from './ClassResultFilters';
import { TaskMediaEditor, TeacherReferenceEditor, type TeacherReference } from './TaskMediaEditor';
import { SpeakingTaskGenerator, type SpeakingTaskDraft } from './SpeakingTaskGenerator';
import { SpeakingCredits } from './SpeakingCredits';
import { StaffDirectory, Announcements } from './StaffDirectory';
import { StaffMonitor } from './StaffMonitor';
import './teaching-actions.css';
import { RecordingReviewPanel } from './RecordingReviewPanel';

interface Classroom {
  assistants?: { teacher: { email: string } }[];
  id: string;
  name: string;
  deletedAt: string | null;
  teacher: { name: string; email: string };
  members: Array<{
    removedAt: string | null;
    user: { id: string; name: string; email: string; schoolName?: string; deletedAt?: string | null };
  }>;
}
interface Task {
  aiSettings?: {
    adviceLimit: number;
    scoreLimit: number;
    advicePrompt: string;
    scorePrompt: string;
    advicePlan: string[];
    levelBand?: string;
  };
  id: string;
  examId: string;
  title: string;
  taskType: (typeof TASK_TYPES)[number];
  prompt: string;
  teacherReference?: TeacherReference | null;
  content: {
    text?: string;
    chunks?: string[];
    topic?: string;
    imageUrl?: string;
    imageAlt?: string;
    totalSentences?: number;
    questions?: Array<{ no: string | number; text: string; answerSec?: number }>;
    sentences?: Array<{ index: number; text: string; answerSec?: number }>;
    material?: { type: string; title?: string; columns: string[]; rows: string[][] };
    card?: { title: string; bullets: string[] };
    question?: string;
    followUp?: string;
  };
  timing: {
    prepareSec?: number;
    answerSec?: number;
    materialReadSec?: number;
    bufferSec?: number;
    questionPlayCount?: number;
  };
  hints: Array<{ locale: 'ZH_TW' | 'EN' | 'VI'; level: number; text: string }>;
}
export function TeachingPage() {
  const { t } = useTranslation();
  const user = useSession((state) => state.user);
  const [params, setParams] = useSearchParams();
  const { hash } = useLocation();
  const locale = useLocale((state) => state.locale);
  const items = managementNav(locale, user?.role === 'ADMIN');
  const route = managementSection(params, hash);
  const [grantBusy,setGrantBusy]=useState(false);
  const [points,setPoints]=useState<string|null>(()=>params.get('section')==='credits'?params.get('teacher'):null);
  useEffect(()=>{
    if(params.get('section')==='credits'){
      const next=new URLSearchParams(params);
      next.set('section',params.get('tab')==='staff'||params.has('teacher')?'roles':'classes');
      setParams(next,{replace:true});
    }else if(route!=='roles')setPoints(null);
  },[params,setParams,route]);
  const requested = params.get('section') === 'accounts' && user?.role === 'TEACHER' ? 'students' : route;
  const section = items.some(([key]) => key === requested) ? requested : 'overview';
  const allowed = user?.role === 'TEACHER' || user?.role === 'ADMIN';
  const overview = section === 'overview';
  const summaryKey = ['staff-overview', user?.id, user?.role];
  const query = useQuery({
    queryKey: ['classes', user?.id, user?.role, overview ? 'active' : 'all'],
    queryFn: () => api.get<Classroom[]>(overview ? '/teaching/classes' : '/teaching/classes?includeDeleted=true'),
    enabled: allowed && ['overview', 'classes', 'students', 'results', 'publications'].includes(section),
  });
  const client = useQueryClient();
  const [layout, setLayout] = useState<ClassLayout>(() => {
    const saved = localStorage.getItem('speakingClassLayout');
    return saved === 'columns' || saved === 'cards' ? saved : 'list';
  });
  const [previewId, setPreviewId] = useState<string>();
  const [editing, setEditing] = useState<string | undefined>();
  const [name, setName] = useState('');
  const [assistantEmails, setAssistantEmails] = useState('');
  const [teacherEmail, setTeacherEmail] = useState('');
  const [deleteStep, setDeleteStep] = useState(0);
  const deleteName = query.data?.find((item) => item.id === editing)?.name ?? name;
  const selected = params.get('class') ?? '';
  const setSelected = (value: string) =>
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      ['reset', 'focus', 'classTab', 'attempt', 'q'].forEach((k) => next.delete(k));
      value ? next.set('class', value) : next.delete('class');
      clearResultParams(next);
      return next;
    });
  const [message, setMessage] = useState('');
  const [messageTarget, setMessageTarget] = useState('classes');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('TEACHER');
  const [priorRole, setPriorRole] = useState('');

  const [addStaff, setAddStaff] = useState(false);
  const [editingRole, setEditingRole] = useState(false);
  const admin = user?.role === 'ADMIN';
  const label = (zh: string, en: string, vi: string) => (locale === 'en' ? en : locale === 'vi' ? vi : zh);
  const roleLabel = (value: string) =>
    value === 'ADMIN' ? label('管理員', 'Administrator', 'Quản trị viên')
      : value === 'TEACHER' ? t('security.teacher') : t('security.student');
  const staffTabs = [
    label('教職員名單', 'Directory', 'Danh sách'),
    label('新增老師', 'Add teacher', 'Thêm giáo viên'),
    label('調整帳號角色', 'Change role', 'Đổi vai trò'),
  ];
  const staffTab = addStaff ? 1 : editingRole ? 2 : 0;
  function chooseStaffTab(next: number) {
    if (next === staffTab) return;
    setAddStaff(next === 1);
    setEditingRole(next === 2);
    setEmail('');
    setRole('TEACHER');
    setPriorRole('');
    setMessage('');
  }
  const room = query.data?.find((row) => row.id === selected);
  // Results also cover classes that were deleted; a test can only be published to an active class.
  const picking = section === 'results' || section === 'publications';
  const classRows = !picking ? undefined : section === 'results' ? query.data : query.data?.filter((row) => !row.deletedAt);
  const picked = classRows?.find((row) => row.id === selected);
  const onlyClass = classRows?.length === 1 ? classRows[0]!.id : '';
  useEffect(() => {
    // One class to choose from: open it, there is nothing to pick.
    if (!onlyClass || selected === onlyClass) return;
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.set('class', onlyClass);
        return next;
      },
      { replace: true },
    );
  }, [onlyClass, selected, setParams]);
  const fromExamId = section === 'publications' ? (params.get('examId') ?? '') : '';
  const fromExams = useQuery({
    queryKey: ['manage-exams', user?.id, user?.role],
    queryFn: () => api.get<Array<{ id: string; name: string }>>('/teaching/exams'),
    enabled: allowed && !!fromExamId,
  });
  const fromExam = fromExams.data?.find((exam) => exam.id === fromExamId);
  useEffect(() => {
    setEditing(undefined);
    
    setAddStaff(false);
    setEditingRole(false);
    setMessage('');
    setDeleteStep(0);
    window.scrollTo(0, 0);
  }, [section, selected]);
  const closeForm = () => {
    
    setEditing(undefined);
    setName('');
    setTeacherEmail('');
    setAssistantEmails('');
    setMessage('');
  };
  const editClass = (item: Classroom) => {
    setEditing(item.id);
    setName(item.name);
    setTeacherEmail(item.teacher.email);
    setAssistantEmails(item.assistants?.map((a) => a.teacher.email).join('\n') ?? '');
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#speaking-main form input')?.focus());
  };
  const showClassForm = ['classes','students'].includes(section) && (!!editing);
  const chooseClass = (
    <div className="staff-toolbar teaching-class">
      <label className="staff-toolbar__field">
        {t('manage.classes')}
        <select
          className="staff-input"
          disabled={!query.data || query.isError}
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          {!picking && (
            <option value="">
              {section === 'students' ? label('全部班級', 'All classes', 'Tất cả lớp') : t('security.chooseClass')}
            </option>
          )}
          {(section === 'results' ? query.data : query.data?.filter((row) => !row.deletedAt))?.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}{item.deletedAt ? `（${t('security.deleted')}）` : ''} · {item.teacher.name}
            </option>
          ))}
        </select>
      </label>
      {picking && (
        <Link className="staff-btn staff-btn--quiet" to={'?' + new URLSearchParams({ section, ...(fromExamId ? { examId: fromExamId } : {}) })}>
          {label('班級列表', 'Class list', 'Danh sách lớp')}
        </Link>
      )}
    </div>
  );
  const fromExamName = fromExam ? speakingExamName(fromExam.name, locale) : '';
  // The line under the title: what to do on the pick-a-class screen, and which test is being published.
  const pickHint = !picking || !query.isSuccess || picked || !classRows?.length
    ? ''
    : section === 'results'
      ? label('選擇班級查看成績。', 'Choose a class to see its results.', 'Chọn lớp để xem kết quả.')
      : fromExamName
        ? label(`選擇要發布「${fromExamName}」的班級。`, `Choose the class to publish "${fromExamName}" to.`, `Chọn lớp để công bố "${fromExamName}".`)
        : label('選擇班級查看發布紀錄。', 'Choose a class to see what is published.', 'Chọn lớp để xem lịch sử công bố.');
  async function mutate(action: () => Promise<unknown>, target = 'classes') {
    setBusy(true);
    setMessage('');
    setFailed(false);
    setMessageTarget(target);
    try {
      await action();
      void client.invalidateQueries({ queryKey: ['classes', user?.id, user?.role, 'active'] });
      void client.invalidateQueries({ queryKey: summaryKey });
      setMessage(t('manage.saved'));
      await query.refetch();
    } catch (caught) {
      setFailed(true);
      setMessage(caught instanceof Error ? caught.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  }
  if (!allowed) return <EmptyState title={t('manage.denied')} />;
  const classStatus = (
    <>
      {query.isPending && !overview && <LoadingState label={t('common.loading')} />}
      {query.isError && (
        <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />
      )}
    </>
  );
  const roomActions = room && (
    <div className="staff-actions">
      <Link to="?section=classes">{label('班級列表', 'All classes', 'Danh sách lớp')}</Link>
      <Link to={'?section=results&class=' + encodeURIComponent(room.id)}>
        {label('學生成績', 'Results', 'Kết quả')}
      </Link>
      {!room.deletedAt && (
        <Link to={'?section=publications&class=' + encodeURIComponent(room.id)}>
          {label('發布測驗', 'Publications', 'Công bố')}
        </Link>
      )}
      {admin&&!room.deletedAt&&<ClassTools speaking locale={locale} rooms={query.data?.filter(r=>!r.deletedAt)??[]} credits={r=><ClassCredits key={r.id} id={String(r.id)} name={r.name} locale={locale}/>} current={room}/>}
      {!room.deletedAt&&<Button variant="outline" onClick={()=>editClass(room)}>
        {label('班級設定','Class settings','Cài đặt lớp')}
      </Button>}
    </div>
  );
  const preview = query.data?.find(row => row.id === previewId) ?? query.data?.[0];
  const roster = preview?.members.filter(m => !m.removedAt && !m.user.deletedAt) ?? [];
  return (
    <div
      data-teaching-section={section}
      className={
        ['students', 'password-requests'].includes(section) ? 'student-workspace' : 'flex min-w-0 flex-col gap-4'
      }
    >
      {!['exams', 'tasks'].includes(section) && (
        <div className="staff-heading">
          <div className="staff-heading__text">
            <h1>
              {room && ['students', 'classes'].includes(section)
                ? room.name
                : section === 'classes'
                  ? label('班級管理', 'Classes', 'Lớp học')
                  : items.find(([key]) => key === section)?.[1]}
            </h1>
            {pickHint && <p className="staff-heading__desc">{pickHint}</p>}
          </div>
          {section==='roles'&&user?.role==='ADMIN'&&(
            <StaffPoints busy={grantBusy} locale={locale} open={points!==null} show={()=>setPoints('')} close={()=>setPoints(null)}>
              <SpeakingCredits onBusy={setGrantBusy} target={points??''} userId={user.id} admin />
            </StaffPoints>
          )}
          {['classes', 'students'].includes(section) && !showClassForm && roomActions}
          {section === 'students' && !selected && (
            <div className="staff-actions">
              <Link to="?section=classes">{label('班級列表', 'All classes', 'Danh sách lớp')}</Link>
            </div>
          )}
          {section === 'classes' && query.isSuccess && !showClassForm && !selected && (
            <div className="staff-actions">
              <ClassViews locale={locale} value={layout} change={mode=>{
                setLayout(mode);
                localStorage.setItem('speakingClassLayout', mode);
              }}/>
              {admin && <>
              <ClassTools speaking locale={locale} rooms={query.data?.filter(r=>!r.deletedAt)??[]} credits={r=><ClassCredits key={r.id} id={String(r.id)} name={r.name} locale={locale}/>} create={async ({students,...body})=>{
                const saved=await api.post<{id:string}>('/teaching/classes',{...body,emails:students});
                setSelected(saved.id);
                void client.invalidateQueries({queryKey:['account-classes']});
                void client.invalidateQueries({queryKey:['classes']});
                void client.invalidateQueries({queryKey:summaryKey});
                await query.refetch();
              }}/>
              </>}
            </div>
          )}
        </div>
      )}
      {section === 'adaptive' && (
        <AdaptivePractice
          staff
          speaking
          locale={locale}
          load={() => api.get('/adaptive')}
          send={(body) => (body instanceof FormData ? api.form('/adaptive', body) : api.post('/adaptive', body))}
        />
      )}
      {user?.role === 'ADMIN' && (section === 'ai-queue' || section === 'cheat') && (
        <StaffMonitor key={section} incidents={section === 'cheat'} locale={locale} />
      )}
      {section === 'review' && <RecordingReviewPanel />}
      {section === 'outcomes' && <SpeakingOutcomes />}
      {section === 'system' && user?.role === 'ADMIN' && <Announcements manage />}
      {section === 'roles' && user?.role === 'ADMIN' && (
        <>
          <div role="tablist" aria-label={label('帳號管理', 'Account management', 'Quản lý tài khoản')}
            className="flex flex-wrap gap-1 border-b border-line">
            {staffTabs.map((title, i) => (
              <button key={i} id={'staff-tab-' + i} type="button" role="tab"
                aria-selected={staffTab === i} tabIndex={staffTab === i ? 0 : -1}
                aria-controls={staffTab === i ? 'staff-panel' : undefined}
                className={'min-h-11 border-b-2 px-3 text-sm font-semibold ' +
                  (staffTab === i ? 'border-brand bg-brand-light text-brand' : 'border-transparent text-ink-soft hover:bg-slate-050')}
                onClick={() => chooseStaffTab(i)}
                onKeyDown={(event) => {
                  if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
                  event.preventDefault();
                  const next = event.key === 'Home' ? 0 : event.key === 'End' ? staffTabs.length - 1
                    : (i + (event.key === 'ArrowRight' ? 1 : -1) + staffTabs.length) % staffTabs.length;
                  chooseStaffTab(next);
                  document.getElementById('staff-tab-' + next)?.focus();
                }}>
                {title}
              </button>
            ))}
          </div>
          {!editingRole && <div role="tabpanel" id="staff-panel" aria-labelledby={'staff-tab-' + staffTab}>
          {!addStaff && !editingRole && (
            <StaffDirectory
              onEdit={(mail, old) => {
                setEmail(mail);
                setRole(old);
                setPriorRole(old);
                setEditingRole(true);
                setMessage('');
                window.scrollTo(0, 0);
              }}
            />
          )}
          </div>}
          {!editingRole && messageTarget === 'roles' && message && <p role="status">{message}</p>}
        </>
      )}
      {['overview', 'publications', 'results'].includes(section) && (
        <>
          {overview && (
            <StaffOverview
              key={user?.id}
              locale={locale}
              initialData={client.getQueryData(summaryKey)}
              load={() =>
                client.fetchQuery({
                  queryKey: summaryKey,
                  queryFn: () => api.get('/adaptive/overview'),
                  staleTime: 30_000,
                })
              }
              refresh={() => {
                void client.invalidateQueries({ queryKey: summaryKey });
                void query.refetch();
              }}
              go={(section) => setParams({ section })}
            />
          )}
          {classStatus}
          {overview && query.isPending && (
            <div className="ops ops-placeholder" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
          )}
          {/* The class switcher shows once a class is open and there is another one to switch to. */}
          {picked && classRows!.length > 1 && !(section === 'results' && params.get('attempt')) && chooseClass}
          {picked && section === 'results' && (
            <ClassResults key={picked.id} id={picked.id} classroom={picked} resultsOnly />
          )}
          {picked && section === 'publications' && (
            <ClassPublications
              key={picked.id + '-' + params.get('examId')}
              className={picked.name}
              initialExamId={params.get('examId') ?? ''}
              classId={picked.id}
              disabled={false}
            />
          )}
          {classRows && !picked && classRows.length === 0 && (
            <StaffEmpty
              title={label('還沒有班級', 'No classes yet', 'Chưa có lớp')}
              description={label(
                '請先建立班級，或聯絡管理員指派班級。',
                'Create a class or ask an administrator for access.',
                'Tạo lớp hoặc liên hệ quản trị viên để được phân lớp.',
              )}
              action={
                <Link className="staff-btn" to="/roster">
                  {label('前往班級與學生', 'Go to classes and students', 'Đến lớp và học sinh')}
                </Link>
              }
            />
          )}
          {classRows && !picked && classRows.length > 1 && (
            <div className="staff-table-wrap">
              <table className="staff-table teaching-classes" data-narrow="rows">
                <thead>
                  <tr>
                    <th>{t('manage.classes')}</th>
                    {classRows.some((row) => row.deletedAt) && <th>{label('狀態', 'Status', 'Trạng thái')}</th>}
                    <th>{t('security.teacher')}</th>
                    <th className="staff-table__num">{label('學生數', 'Students', 'Số học sinh')}</th>
                    <th><span className="staff-sr">{label('操作', 'Actions', 'Thao tác')}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {classRows.map((row) => {
                    const to = '?' + new URLSearchParams({ section, class: row.id, ...(fromExamId ? { examId: fromExamId } : {}) });
                    return (
                      <tr key={row.id}>
                        <td data-cell="name">
                          <Link to={to}>{row.name}</Link>
                        </td>
                        {classRows.some((item) => item.deletedAt) && (
                          <td data-cell="status">
                            {row.deletedAt && <StaffBadge tone="neutral">{t('security.deleted')}</StaffBadge>}
                          </td>
                        )}
                        <td data-cell="fact" data-label={t('security.teacher')}>{row.teacher.name}</td>
                        <td data-cell="fact" data-label={label('學生', 'Students', 'Học sinh')} className="staff-table__num">
                          {row.members.filter((member) => !member.removedAt && !member.user.deletedAt).length}
                        </td>
                        <td className="teaching-classes__go">
                          <Link className="staff-btn staff-btn--quiet staff-btn--compact" to={to}>
                            {section === 'results'
                              ? label('查看成績', 'View results', 'Xem kết quả')
                              : fromExamId
                                ? label('發布到這個班級', 'Publish to this class', 'Công bố cho lớp này')
                                : label('查看發布紀錄', 'View publications', 'Xem lịch sử công bố')}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      {overview && user?.role === 'TEACHER' && <SpeakingCredits userId={user.id} admin={false} />}
      {(section === 'classes'||(section==='students'&&showClassForm)) && (
        <div>
          <div className="flex flex-col gap-6">
            {classStatus}
            {query.isSuccess && !showClassForm && !selected && (
              <>
                {query.data.length === 0 && <EmptyState title={t('common.empty')} />}
                {layout === 'columns' && preview ? (
                  <div className="room-split">
                    <div className="room-picker" role="group" aria-label={label('班級列表','Classes','Lớp học')}>
                      {query.data.map(row => (
                        <button type="button" key={row.id} aria-pressed={preview.id===row.id} onClick={()=>setPreviewId(row.id)}>
                          <strong>{row.name} {row.deletedAt && t('security.deleted')}</strong>
                          <small>{row.members.filter(m=>!m.removedAt && !m.user.deletedAt).length} {label('人','students','học sinh')}</small>
                        </button>
                      ))}
                    </div>
                    <section className="room-preview" aria-label={preview.name}>
                      <div className="staff-heading">
                        <div><h2>{preview.name}</h2><small>{preview.teacher.name} · {roster.length} {label('人','students','học sinh')}</small></div>
                        <div className="staff-actions">
                          <Button variant="outline" onClick={()=>setSelected(preview.id)}>{label('學生名單','Students','Học sinh')}</Button>
                          {!preview.deletedAt && <Button variant="outline" onClick={()=>editClass(preview)}>{t('manage.edit')}</Button>}
                        </div>
                      </div>
                      {roster.length ? <table aria-label={preview.name}>
                        <thead><tr>
                          <th>{label('姓名','Name','Họ tên')}</th>
                          <th>{label('帳號','Account','Tài khoản')}</th>
                          <th>{label('學校','School','Trường')}</th>
                        </tr></thead>
                        <tbody>{roster.map(({user:student})=><tr key={student.id}>
                          <td>{student.name}</td><td>{student.email}</td><td>{student.schoolName || label('未填', 'Not provided', 'Chưa điền')}</td>
                        </tr>)}</tbody>
                      </table> : <EmptyState title={t('common.empty')} />}
                    </section>
                  </div>
                ) : <ul className={layout==='cards' ? 'staff-list room-cards' : 'staff-list'}>
                  {query.data.map((item) => (
                    <li key={item.id}>
                      <div>
                        <Link
                          className="staff-class-name"
                          to={'?section=classes&class=' + encodeURIComponent(item.id)}
                        >
                          {item.name}
                          {item.deletedAt ? ' (' + t('security.deleted') + ')' : ''}
                        </Link>
                        <small>
                          {item.members.filter((m) => !m.removedAt && !m.user.deletedAt).length} {label('人', 'students', 'học sinh')} ·{' '}
                          {item.teacher.name}
                        </small>
                      </div>
                      <div className="staff-actions">
                        <Button variant="outline" onClick={() => setSelected(item.id)}>
                          {label('學生名單', 'Students', 'Học sinh')}
                        </Button>
                        {!item.deletedAt && (
                          <Button variant="outline" onClick={() => editClass(item)}>
                            {t('manage.edit')}
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>}
              </>
            )}
            {query.isSuccess && !showClassForm && selected && chooseClass}
            {query.isSuccess && showClassForm && (
              <Panel title={t(editing ? 'manage.edit' : 'manage.create')} headerVariant="band">
                <form
                  className="flex flex-col gap-4"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void mutate(async () => {
                      const body = {
                        name,
                        ...(user?.role === 'ADMIN'
                          ? {
                              teacherEmail: teacherEmail || undefined,
                              assistantEmails: assistantEmails
                                .split(/[\n,;]+/)
                                .map((v) => v.trim())
                                .filter(Boolean),
                            }
                          : {}),
                      };
                      if (editing) await api.patch(`/teaching/classes/${editing}`, body);
                      setEditing(undefined);
                      setName('');
                      setTeacherEmail('');
                      setAssistantEmails('');
                      await client.invalidateQueries({ queryKey: ['account-classes'] });
                    });
                  }}
                >
                  <Field
                    label={t('manage.name')}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    required
                    maxLength={120}
                  />
                  {user?.role === 'ADMIN' && (
                    <Field
                      id="class-teacher-email"
                      label={t('security.classTeacherEmail')}
                      type="email"
                      value={teacherEmail}
                      onChange={(event) => setTeacherEmail(event.target.value)}
                      maxLength={254}
                    />
                  )}
                  {user?.role === 'ADMIN' && (
                    <label className="flex min-w-0 flex-col gap-2 text-sm">
                      {locale === 'en'
                        ? 'Additional teacher emails, one per line'
                        : locale === 'vi'
                          ? 'Email giáo viên khác, mỗi dòng một địa chỉ'
                          : '共同授課老師 Email，每行一位'}
                      <textarea
                        className="rounded-md border border-line p-3"
                        value={assistantEmails}
                        onChange={(e) => setAssistantEmails(e.target.value)}
                      />
                    </label>
                  )}
                  <p className="text-sm text-ink-soft">
                    {label(
                      '儲存班級後，可在學生名單新增或管理學生。',
                      'Manage students in the roster after saving the class.',
                      'Quản lý học sinh trong danh sách sau khi lưu lớp.',
                    )}
                  </p>
                  {message && messageTarget === 'classes' && (
                    <p role={failed ? 'alert' : 'status'} className="text-sm">
                      {message}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-3">
                    <Button type="submit" disabled={busy}>
                      {t('manage.save')}
                    </Button>
                    <Button variant="outline" disabled={busy} onClick={closeForm}>
                      {t('common.cancel')}
                    </Button>
                  </div>
                  {editing && (
                    <div className="mt-6 border-t border-line pt-4">
                      <Button
                        variant="danger"
                        disabled={busy}
                        onClick={() => {
                          setMessage('');
                          setFailed(false);
                          setDeleteStep(1);
                        }}
                      >
                        {t('manage.remove')}
                      </Button>
                    </div>
                  )}
                </form>
              </Panel>
            )}
          </div>
          <ConfirmDialog
            open={deleteStep > 0}
            title={t('manage.remove')}
            confirmLabel={t('manage.remove')}
            cancelLabel={t('common.cancel')}
            confirmFirst={deleteStep === 2}
            busy={busy}
            onCancel={() => setDeleteStep(0)}
            onConfirm={() => {
              if (deleteStep === 1) {
                setDeleteStep(2);
                return;
              }
              void mutate(async () => {
                await api.delete(`/teaching/classes/${editing}`);
                setDeleteStep(0);
                setEditing(undefined);
                setName('');
                setTeacherEmail('');
                setAssistantEmails('');
                setSelected('');
                await client.invalidateQueries({ queryKey: ['account-classes'] });
              });
            }}
          >
            <p>{t(deleteStep === 1 ? 'security.deleteCheck' : 'security.deleteFinal', { name: deleteName })}</p>
            {failed && messageTarget === 'classes' && (
              <p role="alert" className="mt-3 text-danger">
                {message}
              </p>
            )}
          </ConfirmDialog>
          {query.isSuccess &&
            selected &&
            !showClassForm &&
            (room ? (
              <>
                <ClassResults key={selected} id={selected} classroom={room} />

              </>
            ) : (
              <EmptyState title={t('common.empty')} />
            ))}
          {!showClassForm && messageTarget === 'classes' && message && (
            <p role={failed ? 'alert' : 'status'}>{message}</p>
          )}
        </div>
      )}
      {(section === 'tasks' || section === 'exams') && (
        <TaskManager key={section + '-' + (params.get('examId') ?? '')} examsOnly={section === 'exams'} />
      )}
      {user?.role === 'ADMIN' && section === 'roles' && editingRole && (
        <>
          <div role="tabpanel" id="staff-panel" aria-labelledby="staff-tab-2">
          <Panel title={staffTabs[2]!} headerVariant="band">
              <form
                className="flex flex-wrap items-end gap-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!window.confirm([email, priorRole && roleLabel(priorRole), roleLabel(role)].filter(Boolean).join(' → '))) return;
                  void mutate(async () => {
                    await api.patch('/teaching/roles', { email, role });
                    setEditingRole(false);
                    void client.invalidateQueries({ queryKey: ['directory'] });
                    void client.invalidateQueries({ queryKey: ['classes'] });
                  }, 'roles');
                }}
              >
                <Field
                  type="email"
                  required
                  label={t('manage.email')}
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    setPriorRole('');
                  }}
                />
                <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold text-ink-soft">
                  {label('帳號角色', 'Account role', 'Vai trò tài khoản')}
                    <select
                    className="h-11 rounded-md border border-line bg-white px-3 font-normal text-ink"
                    value={role}
                    onChange={(event) => setRole(event.target.value)}
                  >
                    {['STUDENT', 'TEACHER', 'ADMIN'].map((item) => (
                      <option key={item} value={item}>
                        {roleLabel(item)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="staff-actions">
                  <Button type="submit" disabled={busy}>
                    {t('manage.save')}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setEditingRole(false)}>
                    {t('common.cancel')}
                  </Button>
                </div>
                {message && messageTarget === 'roles' && (
                  <p role={failed ? 'alert' : 'status'} className="w-full text-sm">
                    {message}
                  </p>
                )}
              </form>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

function ClassResults({
  id,
  classroom,
  resultsOnly = false,
}: {
  id: string;
  classroom?: Classroom;
  resultsOnly?: boolean;
}) {
  const { t } = useTranslation();
  const locale = useLocale((state) => state.locale);
  const statusText = (status: string) => {
    const messages: Record<string, [string, string, string]> = {
      IN_PROGRESS: ['作答中', 'In progress', 'Đang làm bài'],
      SUBMITTED: ['待評分', 'Awaiting score', 'Chờ chấm'],
      SCORING: ['評分中', 'Scoring', 'Đang chấm'],
      SCORED: ['已評分', 'Scored', 'Đã chấm'],
      FAILED: ['評分未完成', 'Scoring incomplete', 'Chưa chấm xong'],
    };
    return (messages[status] ?? ['狀態待確認', 'Status unavailable', 'Chưa rõ trạng thái'])[locale === 'en' ? 1 : locale === 'vi' ? 2 : 0];
  };
  const labels =
    locale === 'en'
      ? {
          students: 'Students',
          publications: 'Published assessments',
          results: 'Results',
          runs: 'Assessment summary',
          questions: 'Question details',
        }
      : locale === 'vi'
        ? {
            students: 'Học sinh',
            publications: 'Bài thi đã công bố',
            results: 'Kết quả',
            runs: 'Tổng hợp bài thi',
            questions: 'Chi tiết từng câu',
          }
        : { students: '學生', publications: '發布測驗', results: '成績', runs: '整卷摘要', questions: '逐題明細' };
  const label = (zh: string, en: string, vi: string) => (locale === 'en' ? en : locale === 'vi' ? vi : zh);
  const user = useSession((state) => state.user);
  const [params, setParams] = useSearchParams();
  const page = Math.min(100000, Math.max(0, Math.floor(Number(params.get('classPage')) || 0)));
  const filters = resultSearch(params);
  const tab = resultsOnly
    ? 'results'
    : (params.get('classTab') ?? (params.has('attempt') || filters ? 'results' : 'publications'));
  const setTab = (value: string) =>
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('classTab', value);
      return next;
    });
  const setPage = (value: number) =>
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      next.set('classPage', String(value));
      return next;
    });
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const attemptId = params.get('attempt');
  const setAttempt = (value: string | null) =>
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      value ? next.set('attempt', value) : next.delete('attempt');
      return next;
    });
  const query = useQuery({
    enabled: tab === 'results',
    queryKey: ['class-results', user?.id, user?.role, id, page, filters, 'runs'],
    queryFn: () =>
      api.get<{ items: ClassRun[]; total: number }>(`/teaching/classes/${id}/results?page=${page}&view=runs&${filters}`),
  });
  const previous = useRef(attemptId);
  useEffect(() => {
    if (attemptId) {
      previous.current = attemptId;
      document.getElementById('staff-attempt-detail')?.focus();
      return;
    }
    if (previous.current && query.data) {
      const row = document.getElementById('attempt-' + previous.current);
      row?.focus();
      row?.scrollIntoView({ block: 'center' });
      previous.current = null;
    }
  }, [attemptId, query.data]);
  async function download(view: 'runs' | 'questions', format: 'CSV' | 'Excel') {
    setError('');
    setExporting(true);
    try {
      const search = new URLSearchParams(filters);
      if (view === 'runs') search.set('view', 'runs');
      const file = await api.blob(`/teaching/classes/${id}/export?${search}`);
      const name = view === 'runs' ? 'speaking-class-assessments' : 'speaking-class-scores';
      if (format === 'Excel') {
        const x = await import('xlsx');
        x.writeFile(x.read(await file.text(), { type: 'string', raw: true }), name + '.xlsx');
        return;
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = name + '.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('common.error'));
    } finally {
      setExporting(false);
    }
  }
  return (
    <section aria-label={classroom?.name} className="flex min-w-0 flex-col gap-4">
      {attemptId && tab === 'results' && (
        <section tabIndex={-1} id="staff-attempt-detail">
          <ClassAttemptDetail key={attemptId} classId={id} attemptId={attemptId} onClose={() => setAttempt(null)} />
        </section>
      )}
      {!resultsOnly && !(attemptId && tab === 'results') && (
        <nav className="flex flex-wrap gap-2" aria-label={classroom?.name}>
          {(['publications', 'results'] as const).map((value) => (
            <Button
              key={value}
              variant={tab === value ? 'primary' : 'outline'}
              aria-pressed={tab === value}
              onClick={() => setTab(value)}
            >
              {labels[value]}
            </Button>
          ))}
        </nav>
      )}
      <div hidden={tab !== 'publications'}>
        {tab === 'publications' && (
          <ClassPublications
            className={classroom?.name}
            classId={id}
            disabled={!classroom || !!classroom.deletedAt}
          />
        )}
      </div>
      <div hidden={tab !== 'results' || !!attemptId} className="teaching-results">
        {tab === 'results' && <ClassResultFilters classId={id} />}
        <div className="teaching-results__bar" aria-busy={exporting}>
          <p role="status" className="teaching-results__count">
            {query.data ? t('manage.resultCount', { count: query.data.total }) : ''}
          </p>
          <TeachingMenu
            text={exporting ? label('匯出中', 'Exporting', 'Đang xuất') : label('匯出', 'Export', 'Xuất')}
            label={label('匯出成績', 'Export results', 'Xuất kết quả')}
            disabled={exporting}
          >
            {(['runs', 'questions'] as const).map((view) =>
              (['CSV', 'Excel'] as const).map((format) => (
                <button
                  key={view + format}
                  type="button"
                  role="menuitem"
                  className="staff-menu__item"
                  onClick={() => void download(view, format)}
                >
                  {labels[view]} {format}
                </button>
              )),
            )}
          </TeachingMenu>
        </div>
        {error && <p role="alert" className="staff-field__error">{error}</p>}
        {query.isPending && <LoadingState label={t('common.loading')} />}
        {query.isError && (
          <ErrorState
            title={t('common.error')}
            retryLabel={t('common.retry')}
            onRetry={() => void query.refetch()}
          />
        )}
        {query.data?.items.length === 0 && (
          <StaffEmpty
            title={filters
              ? label('沒有符合篩選條件的成績', 'No results match these filters', 'Không có kết quả khớp bộ lọc')
              : label('這個班級還沒有成績', 'No results for this class yet', 'Lớp này chưa có kết quả')}
            description={filters
              ? label('調整或清除篩選條件後再試一次。', 'Change or clear the filters and try again.', 'Hãy đổi hoặc xóa bộ lọc rồi thử lại.')
              : label('學生完成練習或測驗後，成績會列在這裡。', 'Results appear here after students finish a practice or a test.', 'Kết quả hiện ở đây sau khi học sinh hoàn thành bài luyện tập hoặc bài thi.')}
            action={filters ? (
              <button
                type="button"
                className="staff-btn"
                onClick={() =>
                  setParams((previous) => {
                    const next = new URLSearchParams(previous);
                    clearResultParams(next);
                    return next;
                  })
                }
              >
                {label('清除篩選', 'Clear filters', 'Xóa bộ lọc')}
              </button>
            ) : undefined}
          />
        )}
        {!!query.data?.items.length && (
          <ul aria-label={t('manage.results')} className="divide-y divide-line">
            {query.data.items.map((run) => (
              <ClassResultRow
                key={run.id}
                run={run}
                locale={locale}
                attemptId={attemptId}
                onView={setAttempt}
                statusText={statusText}
              />
            ))}
          </ul>
        )}
        {query.data && (
          <StaffPager
            page={page + 1}
            pageSize={50}
            total={query.data.total}
            onPage={(next) => setPage(next - 1)}
            locale={locale}
          />
        )}
      </div>
    </section>
  );
}

/** A new question starts with the first question type of the assessment's exam. */
const firstType = (examType?: string): Task['taskType'] =>
  AUTHORING_TASK_TYPES.find(type => TASK_TYPE_EXAM[type] === examType) ?? 'READ_ALOUD';
const blankTask = (examId: string, examType?: string): Task => ({
  id: '',
  examId,
  title: '',
  prompt: '',
  taskType: firstType(examType),
  content: {},
  timing: { ...DEFAULT_TIMING[firstType(examType)], materialReadSec: 0, bufferSec: 0, questionPlayCount: 1 },
  hints: [],
});
function TaskManager({ examsOnly }: { examsOnly: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const routerRoot = useHref('/');
  const leavingConfirmed = useRef(false);
  const locale = useLocale((state) => state.locale);
  const copy =
    locale === 'en'
      ? {
          discard: 'Discard unsaved changes?',
          detail:
            'Switching questions will discard changes to this question, including drafts for other question types.',
          confirm: 'Discard and switch',
          keep: 'Keep editing',
          empty: 'No questions yet',
          create: 'Create an assessment above, then add its first question.',
          classes: 'Create a class in Classes first, or ask an administrator to assign you to a class.',
          types:
            'Switching question types keeps each type’s content and timing in this editor until you switch questions.',
        }
      : locale === 'vi'
        ? {
            discard: 'Bỏ thay đổi chưa lưu?',
            detail: 'Chuyển câu hỏi sẽ bỏ các thay đổi, gồm bản nháp của các dạng câu hỏi khác.',
            confirm: 'Bỏ và chuyển',
            keep: 'Tiếp tục sửa',
            empty: 'Chưa có câu hỏi',
            create: 'Tạo bài thi ở trên, rồi thêm câu hỏi đầu tiên.',
            classes: 'Tạo lớp trong mục Lớp trước, hoặc nhờ quản trị viên phân công lớp.',
            types: 'Nội dung và thời gian của từng dạng được giữ trong trình sửa cho đến khi chuyển câu hỏi.',
          }
        : {
            discard: '捨棄尚未儲存的修改？',
            detail: '切換題目會捨棄目前題目的修改，包括其他題型的暫存內容。',
            confirm: '捨棄並切換',
            keep: '繼續編輯',
            empty: '尚無題目',
            create: '請先至考卷管理建立考卷，再新增第一道題目。',
            classes: '請先至「班級」建立班級，或請管理員指派授權班級。',
            types: '切換題型會暫存各題型的內容與時間，直到切換至其他題目。',
          };
  const client = useQueryClient();
  const actor = useSession((state) => state.user);
  const classes = useQuery({
    queryKey: ['bank-classes', actor?.id],
    queryFn: () => api.get<Classroom[]>('/teaching/classes'),
  });
  const [bankClass, setBankClass] = useState('');
  const [schoolName, setSchoolName] = useState(''),
    [folderName, setFolderName] = useState('');
  const tasks = useQuery({
    queryKey: ['manage-tasks', actor?.id, actor?.role],
    queryFn: () => api.get<Task[]>('/teaching/tasks'),
  });
  const exams = useQuery({
    queryKey: ['manage-exams', actor?.id, actor?.role],
    queryFn: () =>
      api.get<Array<ManagedBank & { createdAt?: string }>>('/teaching/exams'),
  });
  const [task, setTask] = useState<Task | null>(null);
  const [routeParams, setRouteParams] = useSearchParams();
  const targetId = routeParams.get('examId') ?? '';
  const [questionTerm, setQuestionTerm] = useState('');
  const [bankId, setBankId] = useState(targetId);
  // The dialog opened from the "⋯" menu of an assessment row: edit its details, copy it, archive it.
  const [bankAction, setBankAction] = useState<{ bank: ManagedBank; action: BankAction } | null>(null);
  // 新增題目 without an assessment chosen asks which assessment the question goes into.
  const [choosingExam, setChoosingExam] = useState(false);
  const [newTaskExam, setNewTaskExam] = useState('');
  const [creatingExam, setCreatingExam] = useState(false);
  const chosen = exams.data?.find((e) => e.id === bankId);
  const label = (zh: string, en: string, vi: string) => (locale === 'vi' ? vi : locale === 'en' ? en : zh);
  const term = routeParams.get('q') ?? '';
  const roomFilter = routeParams.get('room') ?? '';
  const updateScope = (key: string, value: string) =>
    setRouteParams(
      () => {
        // A previous selection may already be in browser history while React renders the route.
        const next = new URLSearchParams(window.location.search);
        next.delete('focus');
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const clearScope = () =>
    setRouteParams(
      () => {
        const next = new URLSearchParams(window.location.search);
        ['focus', 'q', 'room'].forEach((key) => next.delete(key));
        return next;
      },
      { replace: true },
    );
  const bankQuery = (id: string, add = false) => {
    const params = new URLSearchParams(routeParams);
    params.set('section', 'tasks');
    params.set('examId', id);
    params.set('focus', id);
    if (add) params.set('add', '1');
    return '?' + params.toString();
  };
  const backQuery = new URLSearchParams(routeParams);
  backQuery.set('section', 'exams');
  backQuery.delete('examId');
  backQuery.delete('add');
  const initialized = useRef(false);
  useEffect(() => {
    if (initialized.current || !exams.data || exams.isError) return;
    initialized.current = true;
    if (examsOnly) {
      const focus = routeParams.get('focus');
      if (focus) {
        // The row may be on a later page of the list: show that page first.
        const at = examList.findIndex((e) => e.id === focus);
        if (at >= 0 && examList.length > 30) examPages.setPage(Math.floor(at / 25) + 1);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const el = document.getElementById('exam-row-' + focus);
            el?.focus({ preventScroll: true });
            el?.scrollIntoView({ block: 'center' });
          }),
        );
      }
    } else if (routeParams.get('add') === '1' && chosen) openTask(blankTask(chosen.id, chosen.type));
  }, [chosen, exams.data, exams.isError, examsOnly, routeParams]);
  const assessment = exams.data?.find((e) => e.id === task?.examId);
  const questionRows =
    tasks.data?.filter(
      (q) =>
        (!bankId || q.examId === bankId) &&
        [speakingTaskTitle(q.title, locale), t('task.' + q.taskType), q.prompt]
          .join(' ').toLowerCase().includes(questionTerm.trim().toLowerCase()),
    ) ?? [];
  const filtered = exams.data?.filter(
    (e) =>
      (!roomFilter || roomFilter === e.classId) &&
      [speakingExamName(e.name, locale), e.schoolName, e.folderName, e.scopeClass?.name]
        .join(' ')
        .toLowerCase()
        .includes(term.toLowerCase().trim()),
  );
  const questionCount = useMemo(() => {
    const count = new Map<string, number>();
    for (const item of tasks.data ?? []) count.set(item.examId, (count.get(item.examId) ?? 0) + 1);
    return count;
  }, [tasks.data]);
  // Lists longer than about 30 rows are shown 25 at a time.
  const examList = filtered ?? [];
  const examPages = usePagination(examList, examList.length > 30 ? 25 : Math.max(1, examList.length));
  const questionPages = usePagination(questionRows, questionRows.length > 30 ? 25 : Math.max(1, questionRows.length));
  const [uploading, setUploading] = useState(false);
  const materialRef = useRef<MaterialHandle>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [materialDirty, setMaterialDirty] = useState(false);
  const baseline = useRef('null');
  const typeDrafts = useRef<Partial<Record<Task['taskType'], Pick<Task, 'content' | 'timing'>>>>({});
  const savedDrafts = useRef('{}');
  const [pendingSwitch, setPendingSwitch] = useState<{ task: Task | null } | null>(null);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const dirty =
    materialDirty || JSON.stringify(task) !== baseline.current || JSON.stringify(typeDrafts.current) !== savedDrafts.current;
  function selectTask(next: Task | null) {
    if (busy) return;
    if (dirty) {
      setPendingSwitch({ task: next });
      return;
    }
    openTask(next);
  }
  function openTask(next: Task | null) {
    setEditorKey(key => key + 1);
    setMaterialDirty(false);
    baseline.current = JSON.stringify(next);
    typeDrafts.current = {};
    savedDrafts.current = '{}';
    setTask(next);
    if (next) {
      setBankId(next.examId);
      requestAnimationFrame(() => document.getElementById('question-name')?.focus());
    }
    setMessage('');
  }
  function selectType(type: Task['taskType']) {
    if (!task || busy || type === task.taskType) return;
    typeDrafts.current[task.taskType] = { content: task.content, timing: task.timing };
    setTask({
      ...task,
      taskType: type,
      ...(typeDrafts.current[type] ?? { content: {}, timing: { ...DEFAULT_TIMING[type] } }),
    });
  }
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!leavingConfirmed.current) event.preventDefault();
    };
    const interceptLink = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.download || (anchor.target && anchor.target !== '_self'))
        return;
      const next = new URL(anchor.href, window.location.href);
      if (
        next.origin !== window.location.origin ||
        (next.pathname === window.location.pathname && next.search === window.location.search)
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      setPendingSwitch(null);
      setPendingHref(next.pathname + next.search + next.hash);
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', interceptLink, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', interceptLink, true);
    };
  }, [dirty]);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  // The last message that reports a finished action (a copy, an archive), so it is shown as a status.
  const [doneMessage, setDoneMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (message) notice.current?.focus();
  }, [message]);
  async function save() {
    if (!task || uploading || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const body = { ...task, hints: task.hints.filter(h => h.text.trim()), content: { ...task.content, completeness: 'complete' } };
      const saved = task.id
        ? await api.patch<Task>(`/teaching/tasks/${task.id}`, body)
        : await api.post<Task>('/teaching/tasks', body);
      const next = { ...saved, hints: body.hints };
      baseline.current = JSON.stringify(next);
      savedDrafts.current = JSON.stringify(typeDrafts.current);
      setTask(next);
      try {
        await materialRef.current?.save(saved.id!);
        void client.invalidateQueries({ queryKey: ['learning-material'] });
        setMessage(t('manage.saved'));
      } catch (error) {
        setMessage(label('題目已儲存，示範解答未完整儲存。請檢查後再按儲存題目。', 'Question saved. Check the model answer and save again.', 'Đã lưu câu hỏi. Kiểm tra bài mẫu và lưu lại.') +
          (error instanceof Error ? ' ' + error.message : ''));
      }
      await tasks.refetch();
      void client.invalidateQueries({ queryKey: ['exams'] });
      void client.invalidateQueries({ queryKey: ['task'] });
      void client.invalidateQueries({ queryKey: ['materials'] });
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : t('common.error'));
    } finally {
      setBusy(false);
    }
  }
  const content = <K extends keyof Task['content']>(key: K, value: Task['content'][K]) =>
    task && setTask({ ...task, content: { ...task.content, [key]: value } });
  // Only offer the question types of the chosen assessment's exam, so TOEFL and IELTS questions stay apart.
  const examType = assessment?.type;
  const typeOptions = task ? [...new Set([
    ...AUTHORING_TASK_TYPES.filter(type => !examType || TASK_TYPE_EXAM[type] === examType),
    task.taskType,
  ])] : [];
  const [generating, setGenerating] = useState(false);
  function applyDraft(draft: SpeakingTaskDraft) {
    if (!task) return;
    const answerSec = task.timing.answerSec ?? DEFAULT_TIMING[task.taskType].answerSec;
    const next = draft.content as Task['content'];
    setTask({
      ...task,
      title: draft.title,
      prompt: draft.prompt,
      content: {
        // Keep uploaded media; replace the written question content.
        ...Object.fromEntries(Object.entries(task.content).filter(([key]) => key === 'imageUrl' || key === 'audio')),
        ...next,
        ...(next.questions ? { questions: next.questions.map(question => ({ ...question, answerSec })) } : {}),
        ...(next.sentences ? { sentences: next.sentences.map(sentence => ({ ...sentence, answerSec: task.timing.answerSec ?? 12 })) } : {}),
      },
    });
    materialRef.current?.fillSentences(draft.modelAnswer);
  }
  // Teachers cannot type a Tab into a text box, so table cells may also be separated with |.
  const cells = (line: string) => line.split(/\t|\|/);
  const textarea = (id: string, field: string, value: string, onChange: (value: string) => void, required = false, hint?: string) => {
    return (
      <StaffField label={field} htmlFor={id} required={required} help={hint} locale={locale}>
        <textarea
          id={id}
          aria-label={field}
          aria-describedby={hint ? id + '-help' : undefined}
          required={required}
          placeholder={required ? 'Read the instructions and answer in English.'
            : field === t('manage.columns') ? 'Time | Activity | Location'
            : field === t('manage.rows') ? '09:30 | Welcome talk | Room A'
            : field === t('manage.sentences') ? 'Welcome to our campus.\nThe library is on your right.'
            : undefined}
          className="staff-input teaching-textarea"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </StaffField>
    );
  };
  const admin = actor?.role === 'ADMIN';
  const okMessage = message === t('manage.saved') || (!!doneMessage && message === doneMessage);
  const pageTitle = managementNav(locale, admin).find(([key]) => key === 'tasks')?.[1] ?? label('題庫', 'Question bank', 'Ngân hàng câu hỏi');
  const examsTitle = label('考卷管理', 'Assessments', 'Quản lý bài thi');
  // Name first, so the closed select shows which assessment it is.
  const examOption = (e: ManagedBank) =>
    [speakingExamName(e.name, locale), e.scopeClass?.name, e.schoolName, e.folderName].filter(Boolean).join(' · ');
  const publishQuery = (e: ManagedBank) =>
    '?section=publications&examId=' + encodeURIComponent(e.id) + (e.classId ? '&class=' + encodeURIComponent(e.classId) : '');
  const seconds = (value: number) => label(`${value} 秒`, `${value} s`, `${value} giây`);
  function closeExamForm() {
    setCreatingExam(false);
    setMessage('');
  }
  function startTask() {
    const only = chosen ?? (exams.data?.length === 1 ? exams.data[0] : undefined);
    if (only) {
      selectTask(blankTask(only.id, only.type));
      return;
    }
    setNewTaskExam('');
    setChoosingExam(true);
  }
  const taskListQuery = () => {
    const next = new URLSearchParams(routeParams);
    next.set('section', 'tasks');
    next.delete('add');
    return '?' + next.toString();
  };
  const filtering = !!(bankId || questionTerm.trim());
  const notes = message && !task && !(examsOnly && creatingExam) && (
    <p
      ref={notice}
      tabIndex={-1}
      role={okMessage ? 'status' : 'alert'}
      className={okMessage ? 'teaching-notice' : 'staff-error teaching-flat'}
    >
      {message}
    </p>
  );
  return (
    <section>
      <div className="flex flex-col gap-4">
        {examsOnly && (
          <StaffPageHeader
            locale={locale}
            title={creatingExam ? t('manage.createExam') : examsTitle}
            breadcrumb={creatingExam ? [{ label: examsTitle, href: '?section=exams' }, { label: t('manage.createExam') }] : undefined}
            link={(href, text) => (
              <a
                href={href}
                onClick={(event) => {
                  event.preventDefault();
                  closeExamForm();
                }}
              >
                {text}
              </a>
            )}
            actions={!creatingExam && (
              <Button
                disabled={!exams.isSuccess || !classes.isSuccess || busy}
                onClick={() => {
                  setCreatingExam(true);
                  setMessage('');
                  requestAnimationFrame(() => document.getElementById('exam-name')?.focus());
                }}
              >
                {t('manage.createExam')}
              </Button>
            )}
          />
        )}
        {!examsOnly && !task && (
          <StaffPageHeader
            locale={locale}
            title={pageTitle}
            actions={
              <Button
                disabled={busy || !exams.isSuccess || !tasks.isSuccess || !exams.data.length}
                onClick={startTask}
              >
                {t('manage.createTask')}
              </Button>
            }
          />
        )}
        {!examsOnly && task && (
          <StaffPageHeader
            locale={locale}
            title={task.id ? label('編輯題目', 'Edit question', 'Sửa câu hỏi') : t('manage.createTask')}
            breadcrumb={[
              { label: pageTitle, href: taskListQuery() },
              { label: task.id ? label('編輯題目', 'Edit question', 'Sửa câu hỏi') : t('manage.createTask') },
            ]}
            link={(href, text) => (
              <a
                href={href}
                onClick={(event) => {
                  event.preventDefault();
                  selectTask(null);
                }}
              >
                {text}
              </a>
            )}
          />
        )}
        {notes}
        {examsOnly && exams.isSuccess && classes.isSuccess && (
          <>
            {creatingExam ? (
              <form
                className="staff-form teaching-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  setBusy(true);
                  void api
                    .post<{ id: string }>('/teaching/exams', {
                      name,
                      classId: bankClass || null,
                      schoolName,
                      folderName,
                    })
                    .then(async (saved) => {
                      await exams.refetch();
                      await client.invalidateQueries({ queryKey: ['exams'] });
                      navigate(bankQuery(saved.id, true));
                    })
                    .catch((caught: Error) => setMessage(caught.message))
                    .finally(() => setBusy(false));
                }}
              >
                <Field
                  id="exam-name"
                  label={t('manage.name')}
                  value={name}
                  required
                  maxLength={120}
                  onChange={(event) => setName(event.target.value)}
                />
                <StaffField
                  label={t('bank.class')}
                  htmlFor="exam-class"
                  required={!admin}
                  locale={locale}
                  help={!admin && !classes.data.length ? copy.classes : undefined}
                >
                  <select
                    id="exam-class"
                    className="staff-input"
                    aria-describedby={!admin && !classes.data.length ? 'exam-class-help' : undefined}
                    value={bankClass}
                    required={!admin}
                    onChange={(event) => setBankClass(event.target.value)}
                  >
                    <option value="">{admin ? t('bank.shared') : t('bank.chooseClass')}</option>
                    {classes.data?.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </StaffField>
                <Field
                  label={t('bank.school')}
                  value={schoolName}
                  maxLength={120}
                  onChange={(event) => setSchoolName(event.target.value)}
                />
                <Field
                  label={t('bank.folder')}
                  value={folderName}
                  maxLength={120}
                  hint={t('bank.aclHelp')}
                  onChange={(event) => setFolderName(event.target.value)}
                />
                {message && (
                  <p ref={notice} tabIndex={-1} role="alert" className="staff-error teaching-flat">
                    {message}
                  </p>
                )}
                <div className="staff-formbar">
                  <Button variant="outline" disabled={busy} onClick={closeExamForm}>
                    {t('common.cancel')}
                  </Button>
                  <Button
                    type="submit"
                    disabled={
                      busy ||
                      classes.isPending ||
                      classes.isError ||
                      (!admin && !classes.data?.length)
                    }
                  >
                    {label('儲存並新增題目', 'Save and add question', 'Lưu và thêm câu hỏi')}
                  </Button>
                </div>
              </form>
            ) : (
              <>
                {exams.data.length > 0 && (
                  <div className="staff-toolbar">
                    <label className="staff-toolbar__field staff-toolbar__field--search">
                      {label('搜尋考卷', 'Find an assessment', 'Tìm bài thi')}
                      <input
                        type="search"
                        className="staff-input"
                        value={term}
                        placeholder={label('考卷名稱、校名或資料夾', 'Assessment, school or folder', 'Tên bài thi, trường hoặc thư mục')}
                        onChange={(e) => {
                          examPages.setPage(1);
                          updateScope('q', e.target.value);
                        }}
                      />
                    </label>
                    <label className="staff-toolbar__field">
                      {t('manage.classes')}
                      <select
                        className="staff-input"
                        value={roomFilter}
                        onChange={(e) => {
                          examPages.setPage(1);
                          updateScope('room', e.target.value);
                        }}
                      >
                        <option value="">{label('全部班級', 'All classes', 'Tất cả lớp')}</option>
                        {classes.data.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {(term || roomFilter) && (
                      <button type="button" className="staff-btn staff-btn--quiet" onClick={clearScope}>
                        {label('清除篩選', 'Clear filters', 'Xóa bộ lọc')}
                      </button>
                    )}
                  </div>
                )}
                {exams.data.length === 0 ? (
                  <StaffEmpty
                    title={label('還沒有考卷', 'No assessments yet', 'Chưa có bài thi')}
                    description={!admin && !classes.data.length
                      ? copy.classes
                      : label(
                          '按右上角的「新增考卷」建立第一份考卷，再加入題目。',
                          'Use "New assessment" at the top right to create the first one, then add questions.',
                          'Bấm "Tạo bài thi" ở góc trên bên phải để tạo bài thi đầu tiên, rồi thêm câu hỏi.',
                        )}
                  />
                ) : examList.length === 0 ? (
                  <StaffEmpty
                    title={label('沒有符合的考卷', 'No assessment matches', 'Không có bài thi phù hợp')}
                    description={label('換個關鍵字或班級再試一次。', 'Try another keyword or class.', 'Hãy thử từ khóa hoặc lớp khác.')}
                    action={
                      <button type="button" className="staff-btn" onClick={clearScope}>
                        {label('清除篩選', 'Clear filters', 'Xóa bộ lọc')}
                      </button>
                    }
                  />
                ) : (
                  <>
                    <div className="staff-table-wrap">
                      <table className="staff-table teaching-exams" data-narrow="rows">
                        <thead>
                          <tr>
                            <th>{label('考卷', 'Assessment', 'Bài thi')}</th>
                            <th>{t('manage.classes')}</th>
                            <th className="staff-table__num">{label('題數', 'Questions', 'Số câu')}</th>
                            <th>{label('建立時間', 'Created', 'Ngày tạo')}</th>
                            <th>{label('狀態', 'Status', 'Trạng thái')}</th>
                            <th data-cell="actions">
                              <span className="staff-sr">{label('操作', 'Actions', 'Thao tác')}</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {examPages.pageItems.map((e) => {
                            const examName = speakingExamName(e.name, locale);
                            const count = questionCount.get(e.id) ?? 0;
                            const manage = label('管理題目', 'Questions', 'Câu hỏi');
                            const publish = label('發布測驗', 'Publish', 'Công bố');
                            return (
                              <tr key={e.id} tabIndex={-1} id={'exam-row-' + e.id}>
                                <td data-cell="name">
                                  <Link to={bankQuery(e.id)}>{examName}</Link>
                                  {(e.schoolName || e.folderName) && (
                                    <span className="staff-table__sub">
                                      {[e.schoolName, e.folderName].filter(Boolean).join(' / ')}
                                    </span>
                                  )}
                                </td>
                                <td data-cell="fact" data-label={t('manage.classes')}>
                                  {e.scopeClass?.name ?? label('共用題庫', 'Shared bank', 'Ngân hàng chung')}
                                </td>
                                <td data-cell="fact" data-label={label('題數', 'Questions', 'Số câu')} className="staff-table__num">
                                  {tasks.isSuccess ? count : ''}
                                </td>
                                <td>{staffDateTime(e.createdAt)}</td>
                                <td data-cell="status">
                                  {tasks.isSuccess && (count > 0 ? (
                                    <StaffBadge tone="success">{label('可發布', 'Ready', 'Sẵn sàng')}</StaffBadge>
                                  ) : (
                                    <StaffBadge tone="warn">{label('尚無題目', 'No questions', 'Chưa có câu hỏi')}</StaffBadge>
                                  ))}
                                </td>
                                <td data-cell="actions">
                                  <Link className="staff-btn staff-btn--quiet staff-btn--compact staff-only-wide" to={bankQuery(e.id)}>
                                    {manage}
                                  </Link>
                                  <Link className="staff-btn staff-btn--quiet staff-btn--compact staff-only-wide" to={publishQuery(e)}>
                                    {publish}
                                  </Link>
                                  <TeachingMenu label={label(`${examName} 的更多操作`, `More actions for ${examName}`, `Thao tác khác cho ${examName}`)}>
                                    <Link role="menuitem" className="staff-menu__item teaching-menu__narrow" to={bankQuery(e.id)}>
                                      {manage}
                                    </Link>
                                    <Link role="menuitem" className="staff-menu__item teaching-menu__narrow" to={publishQuery(e)}>
                                      {publish}
                                    </Link>
                                    <Link role="menuitem" className="staff-menu__item" to={bankQuery(e.id, true)}>
                                      {t('manage.createTask')}
                                    </Link>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="staff-menu__item"
                                      onClick={() => setBankAction({ bank: e, action: 'edit' })}
                                    >
                                      {label('編輯考卷資訊', 'Edit details', 'Sửa thông tin')}
                                    </button>
                                    {admin && (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="staff-menu__item"
                                        onClick={() => setBankAction({ bank: e, action: 'copy' })}
                                      >
                                        {label('複製考卷', 'Copy assessment', 'Sao chép bài thi')}
                                      </button>
                                    )}
                                    <div className="staff-menu__sep" role="separator" />
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="staff-menu__item staff-menu__item--danger text-danger"
                                      onClick={() => setBankAction({ bank: e, action: 'archive' })}
                                    >
                                      {t('bank.archive')}
                                    </button>
                                  </TeachingMenu>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <StaffPager {...examPages.pager} locale={locale} />
                  </>
                )}
              </>
            )}
          </>
        )}
        {bankAction && (
          <BankActions
            key={bankAction.bank.id + ':' + bankAction.action}
            bank={bankAction.bank}
            action={bankAction.action}
            onClose={() => setBankAction(null)}
            onDone={(text) => {
              setDoneMessage(text);
              setMessage(text);
            }}
          />
        )}
        {(tasks.isPending || exams.isPending || classes.isPending) && <LoadingState label={t('common.loading')} />}
        {(tasks.isError || exams.isError || classes.isError) && (
          <ErrorState
            title={t('common.error')}
            retryLabel={t('common.retry')}
            onRetry={() => {
              void tasks.refetch();
              void exams.refetch();
              void classes.refetch();
            }}
          />
        )}
        {!examsOnly && (
          <>
            {exams.isSuccess && targetId && !exams.data.some((e) => e.id === targetId) && (
              <p role="alert" className="staff-error teaching-flat">
                {label(
                  '找不到可編輯的考卷，請重新選擇。',
                  'Assessment unavailable. Choose another.',
                  'Không tìm thấy bài thi. Vui lòng chọn lại.',
                )}
              </p>
            )}
            {!task && exams.isSuccess && exams.data.length > 0 && (
              <div className="staff-toolbar">
                <label className="staff-toolbar__field teaching-toolbar__wide">
                  {label('選擇考卷', 'Assessment', 'Bài thi')}
                  <select
                    className="staff-input"
                    aria-label={label('選擇考卷', 'Assessment', 'Bài thi')}
                    disabled={busy}
                    value={chosen?.id ?? ''}
                    onChange={(e) => {
                      if (dirty && !window.confirm(copy.discard)) return;
                      openTask(null);
                      questionPages.setPage(1);
                      setBankId(e.target.value);
                    }}
                  >
                    <option value="">{label('全部考卷', 'All assessments', 'Tất cả bài thi')}</option>
                    {exams.data.map((e) => (
                      <option key={e.id} value={e.id}>
                        {examOption(e)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="staff-toolbar__field staff-toolbar__field--search">
                  {label('搜尋題目', 'Search questions', 'Tìm câu hỏi')}
                  <input
                    type="search"
                    className="staff-input"
                    value={questionTerm}
                    placeholder={label('題名、題型或英文題目', 'Title, type or prompt', 'Tên, dạng hoặc nội dung câu hỏi')}
                    onChange={(e) => {
                      questionPages.setPage(1);
                      setQuestionTerm(e.target.value);
                    }}
                  />
                </label>
                {filtering && (
                  <button
                    type="button"
                    className="staff-btn staff-btn--quiet"
                    onClick={() => {
                      questionPages.setPage(1);
                      setQuestionTerm('');
                      setBankId('');
                    }}
                  >
                    {label('清除篩選', 'Clear filters', 'Xóa bộ lọc')}
                  </button>
                )}
                {(targetId || chosen) && (
                  <div className="staff-toolbar__end">
                    {targetId && (
                      <Link className="staff-btn staff-btn--quiet" to={'?' + backQuery.toString()}>
                        {label('返回考卷列表', 'Back to assessments', 'Quay lại danh sách')}
                      </Link>
                    )}
                    {chosen && (
                      <Link className="staff-btn staff-btn--quiet" to={publishQuery(chosen)}>
                        {label('發布測驗', 'Publish', 'Công bố')}
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )}
            {!task && exams.isSuccess && classes.isSuccess && tasks.isSuccess && (
              exams.data.length === 0 ? (
                <StaffEmpty
                  title={label('還沒有考卷', 'No assessments yet', 'Chưa có bài thi')}
                  description={!classes.data.length && !admin
                    ? copy.classes
                    : label('需先建立考卷，才能新增題目。', 'Create an assessment before adding questions.', 'Hãy tạo bài thi trước khi thêm câu hỏi.')}
                  action={(classes.data.length > 0 || admin) && (
                    <Link className="staff-btn" to="?section=exams">
                      {label('前往建立考卷', 'Create an assessment', 'Tạo bài thi')}
                    </Link>
                  )}
                />
              ) : questionRows.length === 0 ? (
                questionTerm.trim() ? (
                  <StaffEmpty
                    title={label('沒有符合的題目', 'No question matches', 'Không có câu hỏi phù hợp')}
                    description={label('換個關鍵字或考卷再試一次。', 'Try another keyword or assessment.', 'Hãy thử từ khóa hoặc bài thi khác.')}
                    action={
                      <button
                        type="button"
                        className="staff-btn"
                        onClick={() => {
                          setQuestionTerm('');
                          setBankId('');
                        }}
                      >
                        {label('清除篩選', 'Clear filters', 'Xóa bộ lọc')}
                      </button>
                    }
                  />
                ) : (
                  <StaffEmpty
                    title={chosen
                      ? label('這份考卷還沒有題目', 'This assessment has no questions yet', 'Bài thi này chưa có câu hỏi')
                      : copy.empty}
                    description={label(
                      '按右上角的「新增題目」加入第一題。',
                      'Use "New question" at the top right to add the first one.',
                      'Bấm "Thêm câu hỏi" ở góc trên bên phải để thêm câu đầu tiên.',
                    )}
                  />
                )
              ) : (
                <>
                  <ul className="staff-list teaching-questions">
                    {questionPages.pageItems.map((q) => {
                      const title = speakingTaskTitle(q.title, locale);
                      const exam = exams.data.find((e) => e.id === q.examId);
                      return (
                        <li key={q.id}>
                          <div className="teaching-questions__text">
                            <strong>{title}</strong>
                            <small>
                              {[!chosen && speakingExamName(exam?.name ?? '', locale),
                                t('task.' + q.taskType) !== title && t('task.' + q.taskType),
                                q.timing?.prepareSec != null && label('準備', 'Prepare', 'Chuẩn bị') + ' ' + seconds(q.timing.prepareSec),
                                q.timing?.answerSec != null && label('作答', 'Answer', 'Trả lời') + ' ' + seconds(q.timing.answerSec)]
                                .filter(Boolean).join(' · ')}
                            </small>
                          </div>
                          <div className="staff-list__actions">
                            <button
                              type="button"
                              className="staff-btn staff-btn--quiet staff-btn--compact"
                              disabled={busy || !exam}
                              onClick={() => selectTask(q)}
                            >
                              {t('manage.edit')}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                  <StaffPager {...questionPages.pager} locale={locale} />
                </>
              )
            )}
            <StaffDialog
              open={choosingExam}
              locale={locale}
              title={t('manage.createTask')}
              onClose={() => setChoosingExam(false)}
              onSubmit={(event) => {
                event.preventDefault();
                const exam = exams.data?.find((e) => e.id === newTaskExam);
                if (!exam) return;
                setChoosingExam(false);
                selectTask(blankTask(exam.id, exam.type));
              }}
              footer={
                <>
                  <Button variant="outline" onClick={() => setChoosingExam(false)}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" disabled={!newTaskExam}>
                    {label('繼續', 'Continue', 'Tiếp tục')}
                  </Button>
                </>
              }
            >
              <div className="staff-form">
                <StaffField
                  label={label('加入哪一份考卷', 'Add it to which assessment', 'Thêm vào bài thi nào')}
                  htmlFor="new-task-exam"
                  locale={locale}
                  help={label(
                    '題目會加入這份考卷，之後仍可在編輯畫面更換。',
                    'The question goes into this assessment. You can still change it in the editor.',
                    'Câu hỏi sẽ được thêm vào bài thi này. Bạn vẫn có thể đổi trong trình sửa.',
                  )}
                >
                  <select
                    id="new-task-exam"
                    className="staff-input"
                    aria-describedby="new-task-exam-help"
                    required
                    value={newTaskExam}
                    onChange={(event) => setNewTaskExam(event.target.value)}
                  >
                    <option value="">{label('請選擇考卷', 'Choose an assessment', 'Chọn bài thi')}</option>
                    {exams.data?.map((e) => (
                      <option key={e.id} value={e.id}>
                        {examOption(e)}
                      </option>
                    ))}
                  </select>
                </StaffField>
              </div>
            </StaffDialog>
            <ConfirmDialog
              open={!!pendingSwitch || !!pendingHref}
              busy={busy}
              title={copy.discard}
              confirmLabel={copy.confirm}
              cancelLabel={copy.keep}
              onCancel={() => {
                setPendingSwitch(null);
                setPendingHref(null);
              }}
              onConfirm={() => {
                if (pendingHref) {
                  const href = pendingHref;
                  openTask(null);
                  setPendingHref(null);
                  if (href.startsWith(routerRoot)) void navigate('/' + href.slice(routerRoot.length));
                  else {
                    leavingConfirmed.current = true;
                    window.location.assign(href);
                  }
                } else if (pendingSwitch) openTask(pendingSwitch.task);
                setPendingSwitch(null);
              }}
            >
              <p>
                {pendingHref
                  ? locale === 'en'
                    ? 'Leaving this page will discard unsaved changes and question type drafts.'
                    : locale === 'vi'
                      ? 'Rời trang sẽ bỏ thay đổi chưa lưu và bản nháp các dạng câu hỏi.'
                      : '離開此頁會捨棄尚未儲存的修改與各題型暫存。'
                  : copy.detail}
              </p>
            </ConfirmDialog>
            {task && (
              <form
                className="teaching-editor"
                onSubmit={(event) => {
                  event.preventDefault();
                  void save();
                }}
              >
                <fieldset disabled={busy} className="staff-form teaching-form">
                  <section className="staff-form__section">
                    <h2 className="staff-form__title">{label('基本設定', 'Basics', 'Thiết lập cơ bản')}</h2>
                    <div className="staff-form__row">
                      <StaffField label={label('目標考卷', 'Target assessment', 'Bài thi đích')} htmlFor="task-exam" locale={locale}>
                        <select
                          id="task-exam"
                          className="staff-input"
                          value={task.examId}
                          onChange={(event) => {
                            setBankId(event.target.value);
                            setTask({ ...task, examId: event.target.value });
                          }}
                        >
                          {exams.data?.map((exam) => (
                            <option key={exam.id} value={exam.id}>
                              {examOption(exam)}
                            </option>
                          ))}
                        </select>
                      </StaffField>
                      <StaffField label={label('題型', 'Question type', 'Dạng câu hỏi')} htmlFor="task-type" locale={locale}>
                        <select
                          id="task-type"
                          disabled={busy}
                          aria-describedby="task-type-drafts"
                          className="staff-input"
                          value={task.taskType}
                          onChange={(event) => selectType(event.target.value as Task['taskType'])}
                        >
                          {typeOptions.map((type) => (
                            <option key={type} value={type}>
                              {t(`task.${type}`)}
                            </option>
                          ))}
                        </select>
                      </StaffField>
                    </div>
                    <p id="task-type-drafts" className="staff-field__help">
                      {examType
                        ? label(`只列出 ${examType} 的題型。`, `Only ${examType} question types are listed.`, `Chỉ liệt kê các dạng câu hỏi ${examType}.`)
                        : copy.types}
                    </p>
                    <SpeakingTaskGenerator
                      key={task.examId + ':' + task.id + ':' + task.taskType}
                      examId={task.examId}
                      taskType={task.taskType}
                      locale={locale}
                      hasDraft={Boolean(task.title.trim() || task.prompt.trim())}
                      onBusyChange={setGenerating}
                      onDraft={applyDraft}
                    />
                  </section>
                  <section className="staff-form__section">
                    <h2 className="staff-form__title">{label('題目內容', 'Question', 'Nội dung câu hỏi')}</h2>
                    <Field
                      id="question-name"
                      required
                      label={t('manage.name')}
                      hint={label('老師在題庫裡辨認用，學生也會看到。', 'Shown in the question bank and to students.', 'Hiển thị trong ngân hàng câu hỏi và cho học sinh.')}
                      value={task.id && task.title === tasks.data?.find(q => q.id === task.id)?.title
                        ? speakingTaskTitle(task.title, locale) : task.title}
                      onChange={(event) => setTask({ ...task, title: event.target.value })}
                    />
                    {textarea('task-prompt', t('manage.prompt'), task.prompt, (value) => setTask({ ...task, prompt: value }), true,
                      label('學生作答前看到的英文指示，例如要他們做什麼、說多久。', 'The English instruction students read first: what to do and for how long.', 'Hướng dẫn tiếng Anh học sinh đọc trước: làm gì và nói bao lâu.'))}
                    {task.taskType === 'READ_ALOUD' &&
                      textarea('task-read-aloud', t('manage.readAloudText'), task.content.text ?? task.prompt, (text) =>
                        setTask({ ...task, content: { ...task.content, text, chunks: [] } }), false,
                        label('學生要念出來的整段英文。', 'The English passage students read aloud.', 'Đoạn tiếng Anh học sinh đọc to.'),
                      )}
                    {['DESCRIBE_PICTURE', 'RESPOND_USING_INFORMATION'].includes(task.taskType) && (
                      <Field
                        label={t('manage.imageAlt')}
                        hint={label('用一句話描述圖片內容，給看不到圖片的學生（例如使用螢幕閱讀器）。圖片請在下方上傳。', 'One sentence describing the picture for students who cannot see it. Upload the picture below.', 'Một câu mô tả ảnh cho học sinh không xem được ảnh. Tải ảnh lên ở bên dưới.')}
                        value={task.content.imageAlt ?? ''}
                        onChange={(event) => content('imageAlt', event.target.value)}
                      />
                    )}
                    {['RESPOND_QUESTIONS', 'RESPOND_USING_INFORMATION', 'TAKE_INTERVIEW', 'IELTS_PART_1'].includes(
                      task.taskType,
                    ) &&
                      textarea(
                        'task-questions',
                        t('manage.questions'),
                        task.content.questions?.map((item) => item.text).join('\n') ?? '',
                        (value) =>
                          content(
                            'questions',
                            reconcileTaskLines(
                              task.content.questions ?? [],
                              value,
                              (text, position) => ({
                                no: position + 1,
                                text,
                                answerSec: task.timing.answerSec ?? DEFAULT_TIMING[task.taskType].answerSec,
                              }),
                              (item, position) => ({ ...item, no: position + 1 }),
                            ),
                          ),
                        false,
                        label('每一行是一題，學生會一題一題回答。', 'Each line is one question. Students answer them one at a time.', 'Mỗi dòng là một câu hỏi. Học sinh trả lời lần lượt.'),
                      )}
                    {task.taskType === 'TAKE_INTERVIEW' && (
                      <p className="staff-field__help">
                        {t('manage.interviewCount', {
                          count: task.content.questions?.filter((question) => question.text.trim()).length ?? 0,
                        })}
                      </p>
                    )}
                    {task.taskType === 'LISTEN_AND_REPEAT' &&
                      textarea(
                        'task-sentences',
                        t('manage.sentences'),
                        task.content.sentences?.map((item) => item.text).join('\n') ?? '',
                        (value) =>
                          setTask({
                            ...task,
                            content: {
                              ...task.content,
                              sentences: reconcileTaskLines(
                                task.content.sentences ?? [],
                                value,
                                (text, position) => ({
                                  index: position + 1,
                                  text,
                                  answerSec: task.timing.answerSec ?? 12,
                                }),
                                (item, position) => ({ ...item, index: position + 1 }),
                              ),
                              totalSentences: value.split('\n').length,
                            },
                          }),
                        false,
                        label('每一行是一句，學生聽完後要照著說一次。', 'Each line is one sentence. Students hear it, then repeat it.', 'Mỗi dòng là một câu. Học sinh nghe rồi nói lại.'),
                      )}
                    {task.taskType === 'RESPOND_USING_INFORMATION' && (
                      <>
                        {textarea('task-columns', t('manage.columns'), task.content.material?.columns.join('|') ?? '', (value) =>
                          content('material', {
                            type: 'table',
                            columns: cells(value),
                            rows: task.content.material?.rows ?? [],
                          }), false,
                          label('表格的標題列，欄位之間用 | 隔開；從 Excel 貼上也可以。', 'The table header. Separate columns with |, or paste from Excel.', 'Hàng tiêu đề của bảng. Ngăn cột bằng |, hoặc dán từ Excel.'),
                        )}
                        {textarea(
                          'task-rows',
                          t('manage.rows'),
                          task.content.material?.rows.map((row) => row.join('|')).join('\n') ?? '',
                          (value) =>
                            content('material', {
                              type: 'table',
                              columns: task.content.material?.columns ?? [],
                              rows: value
                                .split('\n')
                                .filter(Boolean)
                                .map(cells),
                            }), false,
                          label('一行是一列，欄位之間用 | 隔開。', 'One line per row. Separate cells with |.', 'Mỗi dòng một hàng. Ngăn ô bằng |.'),
                        )}
                      </>
                    )}
                    {task.taskType === 'IELTS_PART_2' && (
                      <>
                        <Field
                          label={t('speak.cueCard')}
                          value={task.content.card?.title ?? ''}
                          onChange={(event) =>
                            content('card', { title: event.target.value, bullets: task.content.card?.bullets ?? [] })
                          }
                        />
                        {textarea('task-bullets', t('manage.bullets'), task.content.card?.bullets.join('\n') ?? '', (value) =>
                          content('card', {
                            title: task.content.card?.title ?? '',
                            bullets: value.split('\n').filter(Boolean),
                          }),
                        )}
                      </>
                    )}
                    {task.taskType === 'IELTS_PART_3' && (
                      <>
                        <Field
                          label={t('speak.question')}
                          placeholder="How could local parks improve daily life?"
                          value={task.content.question ?? task.prompt}
                          onChange={(event) => content('question', event.target.value)}
                        />
                        <Field
                          label={t('speak.followUp')}
                          placeholder="Can you give a specific example?"
                          value={task.content.followUp ?? ''}
                          onChange={(event) => content('followUp', event.target.value)}
                        />
                      </>
                    )}
                  </section>
                  <TaskMediaEditor
                    key={task.examId + ':' + task.id}
                    examId={task.examId}
                    allowImage
                    onUploading={setUploading}
                    content={task.content}
                    onChange={value => setTask(current => current && current.examId === task.examId && current.id === task.id && current.taskType === task.taskType ? { ...current, content: { ...current.content, ...value } } : current)}
                    questionCount={task.content.sentences?.length ?? task.content.questions?.length ?? 1}
                  />
                  <section className="staff-form__section">
                    <h2 className="staff-form__title">{t('sw.guide')}</h2>
                    {task.taskType === 'READ_ALOUD' || task.taskType === 'LISTEN_AND_REPEAT' ? (
                      <p className="teaching-form__text">{t('sw.matchPolicy')}</p>
                    ) : <>
                      <p className="teaching-form__text">{t('sw.policy')}</p>
                      <StaffField
                        className="teaching-form__short"
                        label={t('sw.band')}
                        htmlFor="task-band"
                        locale={locale}
                        help={<>{t('sw.scoreInfo')} {t('sw.taskPolicy')}</>}
                      >
                        <select
                          id="task-band"
                          className="staff-input"
                          aria-describedby="task-band-help"
                          value={task.aiSettings?.levelBand ?? 'A2'}
                          onChange={event => setTask({ ...task, aiSettings: {
                            adviceLimit: 3, scoreLimit: 1, advicePrompt: '', scorePrompt: '', advicePlan: [],
                            ...task.aiSettings, levelBand: event.target.value,
                          } })}>
                          {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map(band => <option key={band}>{band}</option>)}
                        </select>
                      </StaffField>
                    </>}
                    <p className="staff-field__help">
                      {t('sw.examPolicy')}{' '}
                      <a className="staff-link" target="_blank" rel="noopener noreferrer" href="/speaking/efl-toolkit/index.html">{t('sw.preview')}</a>
                    </p>
                  </section>
                  <section className="staff-form__section">
                    <h2 className="staff-form__title">{label('示範解答', 'Model answer', 'Bài mẫu')}</h2>
                    <LearningMaterialsEditor ref={materialRef} key={editorKey} taskId={task.id} onDirty={setMaterialDirty} />
                  </section>
                  <details className="staff-collapse teaching-advanced">
                    <summary>{label('進階設定（選填）', 'Advanced settings (optional)', 'Cài đặt nâng cao (tùy chọn)')}</summary>
                    <div className="staff-collapse__body teaching-advanced__body">
                      <div className="teaching-timing">
                        {(['prepareSec', 'answerSec', 'materialReadSec', 'bufferSec'] as const).map((key) => (
                          <Field
                            key={key}
                            type="number"
                            min={key === 'answerSec' ? 1 : 0}
                            max={key === 'bufferSec' ? 60 : 600}
                            label={t(`manage.${key}`)}
                            value={task.timing[key] ?? 0}
                            onChange={(event) =>
                              setTask({ ...task, timing: { ...task.timing, [key]: Number(event.target.value) } })
                            }
                          />
                        ))}
                      </div>
                      <StaffField label={t('aiSettings.scorePrompt')} htmlFor="task-score-prompt" locale={locale}>
                        <textarea
                          id="task-score-prompt"
                          maxLength={4000}
                          className="staff-input teaching-textarea"
                          value={task.aiSettings?.scorePrompt ?? ''}
                          onChange={event => setTask({ ...task, aiSettings: {
                            adviceLimit: 3, scoreLimit: 1, advicePrompt: '', advicePlan: [],
                            ...task.aiSettings, scorePrompt: event.target.value,
                          } })} />
                      </StaffField>
                      <TeacherReferenceEditor
                        value={task.teacherReference}
                        onChange={(value) => setTask({ ...task, teacherReference: value })}
                      />
                    </div>
                  </details>
                  <div className="staff-formbar">
                    {message && (!okMessage || !dirty) ? (
                      <p
                        ref={notice}
                        tabIndex={-1}
                        role={okMessage ? 'status' : 'alert'}
                        className={okMessage ? 'teaching-saved' : 'teaching-failed'}
                      >
                        {message}
                      </p>
                    ) : (
                      <p role="status" className={dirty ? 'teaching-unsaved' : undefined}>
                        {dirty ? label('變更尚未儲存', 'Unsaved changes', 'Chưa lưu thay đổi') : speakingExamName(assessment?.name ?? '', locale)}
                      </p>
                    )}
                    <Button variant="outline" disabled={busy} onClick={() => selectTask(null)}>
                      {t('common.cancel')}
                    </Button>
                    <Button type="submit" disabled={busy || uploading || generating || !assessment || !exams.isSuccess}>
                      {label('儲存題目', 'Save question', 'Lưu câu hỏi')}
                    </Button>
                  </div>
                </fieldset>
              </form>
            )}
          </>
        )}
      </div>
    </section>
  );
}
