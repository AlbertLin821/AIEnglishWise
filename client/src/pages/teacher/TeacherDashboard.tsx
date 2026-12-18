import React from 'react';
import { Routes, Route, Navigate, Link, useNavigate, useLocation } from 'react-router-dom';
import Layout from '../../components/Layout';
import PasswordInput from '../../components/PasswordInput';
import { X } from 'lucide-react';


import { useDrawerAlignment } from '../../../../speaking/packages/ui/src/components/useDrawerAlignment';
import { dashboardApi, reviewApi, scoringApi, teachersApi } from '../../api';
import { changeAccountPassword, clearWritingSession, fetchLoginName, LOGIN_URL, saveLoginName } from '../../accountsSession';
import { StaffWorkspace } from '../../../../speaking/packages/ui/src/components/StaffWorkspace';
import '../../../../speaking/packages/ui/src/staff-workspace.css';
import { getTeacherRole } from '../../utils/teacherRole';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import { useSidebar } from '../../components/SidebarContext';
import { externalLink, ROSTER_URL, STAFF_URL } from './rosterLinks';

import { StaffOverview, OverviewSkeleton } from '../../../../speaking/packages/ui/src/components/StaffOverview';
import '../../../../speaking/packages/ui/src/staff-overview.css';
import '../../../../speaking/packages/ui/src/student-manager.css';
const ExamManagement = React.lazy(() => import('./ExamManagement'));
const QuestionManagement = React.lazy(() => import('./QuestionManagement'));
const ResultsView = React.lazy(() => import('./ResultsView'));
const TeacherOutcomes = React.lazy(() => import('./TeacherOutcomes'));
const TeacherClassReport = React.lazy(() => import('./TeacherOutcomes').then((m) => ({ default: m.TeacherClassReport })));
const AntiCheatMonitor = React.lazy(() => import('./AntiCheatMonitor'));
const StudentResultDetail = React.lazy(() => import('./StudentResultDetail'));
const SystemManagement = React.lazy(() => import('./SystemManagement'));
const AiQueueMonitor = React.lazy(() => import('./AiQueueMonitor'));
const CorpusManagement = React.lazy(() => import('./CorpusManagement'));

function ExternalRedirect({ to }: { to: string }) {
  React.useEffect(() => { window.location.replace(to); }, [to]);
  return <div className="spinner" role="status" aria-label="Loading" />;
}
const DashboardOverview = () => {
  const navigate = useNavigate();
  const role = getTeacherRole();
  const { t, locale, interfaceLocale } = useTeacherLocale();
  const { notify } = useToast();
  const confirm = useConfirm();
  const [credits, setCredits] = React.useState<number | null>(null);
  const [stats, setStats] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  const [resolvingReviewId, setResolvingReviewId] = React.useState<number | null>(null);
  const [regradingReviewId, setRegradingReviewId] = React.useState<number | null>(null);

  const [statsFailed, setStatsFailed] = React.useState(false);
  const fetchStats = React.useCallback(() => {
    if (role === 'teacher') teachersApi.getProfile().then(res => setCredits(res.data.aiCredits)).catch(() => setCredits(null));
    dashboardApi.getStats().then(res => {
      setStatsFailed(false);
      setStats(res.data);
      setLoading(false);
    }).catch(err => {
        setStatsFailed(true);
        console.error(err);
        setLoading(false);
    });
  }, [role]);

  React.useEffect(() => {
    fetchStats();
    void dashboardApi.getOverview().catch(() => {});
    const interval = setInterval(() => { if (!document.hidden) fetchStats(); }, 30000);
    return () => clearInterval(interval);
  }, [fetchStats]);

  if (loading) return <div className="flex flex-col gap-lg">
    <h1>{interfaceLocale==='vi'?'Tổng quan':locale==='en'?'Dashboard':'工作台'}</h1>
    <OverviewSkeleton locale={locale} />
  </div>;

  const handleResolveReviewLog = async (log: any) => {
    if (
      resolvingReviewId ||
      typeof log.studentId !== 'number' ||
      typeof log.examId !== 'number'
    ) {
      return;
    }
    if (!(await confirm('確認此學生回報的批改疑慮已處理完成？'))) {
      return;
    }
    setResolvingReviewId(log.id);
    try {
      await reviewApi.resolveExamReview(log.studentId, log.examId);
      await dashboardApi.getStats().then((res) => setStats(res.data));
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || '標記失敗，請稍後再試。', 'error');
    } finally {
      setResolvingReviewId(null);
    }
  };

  const handleRegradeReviewLog = async (log: any) => {
    if (regradingReviewId || typeof log.sessionId !== 'number') {
      return;
    }
    if (!(await confirm({
      message: '確定要重新送出此學生考卷給 AI 批改？原有 AI 分數與評語可能會被更新。',
      confirmLabel: '重新批改',
    }))) {
      return;
    }
    setRegradingReviewId(log.id);
    try {
      await scoringApi.scoreSession(log.sessionId);
      await dashboardApi.getStats().then((res) => setStats(res.data));
      notify('已重新送入 AI 批改佇列。', 'success');
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || '重新批改失敗，請稍後再試。', 'error');
    } finally {
      setRegradingReviewId(null);
    }
  };

  if (statsFailed) return <section className="card"><h1>{interfaceLocale==='vi'?'Tổng quan':locale==='en'?'Dashboard':'工作台'}</h1>
    <p role="alert">{locale === 'en' ? 'Could not load dashboard statistics.' : '無法載入儀表板統計。'}</p>
    <button className="btn btn-secondary" onClick={fetchStats}>{locale === 'en' ? 'Retry' : '重試'}</button></section>;
  return (
  <div className="flex flex-col gap-lg">
    <h1>{interfaceLocale==='vi'?'Tổng quan':locale==='en'?'Dashboard':'工作台'}</h1>
    {role === 'teacher' && credits != null && (
      <div className="dash-bar">
        <p className="credit-chip"><span>{interfaceLocale === 'vi' ? 'Lượt AI còn lại' : locale === 'en' ? 'Remaining AI credits' : 'AI 批改與建議剩餘次數'}</span><strong>{credits}</strong></p>
      </div>
    )}
    <StaffOverview locale={interfaceLocale} writing={stats} initialData={dashboardApi.cachedOverview()}
      refresh={() => { dashboardApi.refresh(); fetchStats(); }}
      load={() => dashboardApi.getOverview().then(res => res.data)}
      go={target => target === 'logs'
        ? document.getElementById('writing-reviews')?.scrollIntoView({block:'center'})
        : navigate('/teacher/' + target)} />
      <div className="card" id="writing-reviews">
        <h2 className="mb-md">{t('dashboard.logs')}</h2>
        {Array.isArray(stats?.recentLogs) && stats.recentLogs.length > 0 ? (
          <div className="flex flex-col gap-sm">
            {stats.recentLogs.map((log: any) => (
              <div
                key={`${log.type}-${log.id}`}
                className="flex flex-wrap justify-between items-center gap-sm p-sm rounded-md"
                style={{ background: 'var(--color-bg-alt)' }}
              >
                <div className="text-sm">
                  <span className={`badge ${log.type === 'review_request' ? 'badge-warning' : 'badge-secondary'} mr-sm`}>
                    {log.type === 'review_request' ? '批改疑慮' : '系統'}
                  </span>
                  {log.message}
                  {log.time ? (
                    <time className="text-sm text-secondary" style={{ display: 'block', marginTop: '0.3rem' }}>
                      {new Date(log.time).toLocaleString(locale === 'en' ? 'en-US' : 'zh-TW')}
                    </time>
                  ) : null}
                </div>
                {log.type === 'review_request' && typeof log.studentId === 'number' ? (
                  <div className="table-actions">
                    <button
                      type="button"
                      className="btn btn-xs btn-secondary"
                      onClick={() => navigate(`/teacher/result/${log.studentId}`)}
                    >
                      查看
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs btn-secondary"
                      disabled={regradingReviewId === log.id}
                      onClick={() => void handleRegradeReviewLog(log)}
                    >
                      {regradingReviewId === log.id ? '送出中…' : '重新AI批改'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs btn-secondary"
                      disabled={resolvingReviewId === log.id}
                      onClick={() => void handleResolveReviewLog(log)}
                    >
                      {resolvingReviewId === log.id ? '處理中…' : '標記已完成'}
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-secondary">{t('dashboard.logsEmpty')}</p>
        )}
      </div>

    </div>
  );
};

/** Staff may sign in with a name of their own besides the email. */
const StaffLoginName = () => {
  const { interfaceLocale: locale } = useTeacherLocale();
  const { notify } = useToast();
  const say = (zh: string, en: string, vi: string) => (locale === 'en' ? en : locale === 'vi' ? vi : zh);
  const [email, setEmail] = React.useState('');
  const [saved, setSaved] = React.useState('');
  const [value, setValue] = React.useState('');
  const [state, setState] = React.useState<'loading' | 'ready' | 'failed' | 'saving'>('loading');
  const load = React.useCallback(() => {
    setState('loading');
    fetchLoginName(localStorage.getItem('token') ?? '').then(
      (me) => { setEmail(me.account); setSaved(me.loginName ?? ''); setValue(me.loginName ?? ''); setState('ready'); },
      () => setState('failed'),
    );
  }, []);
  React.useEffect(load, [load]);
  const name = value.trim().toLowerCase();
  const invalid = say(
    '登入名稱要 3 到 30 個字元，只能用英文字母、數字、句點和底線，而且開頭要是字母或數字。',
    'A login name has 3 to 30 letters, digits, dots or underscores, and starts with a letter or a digit.',
    'Tên đăng nhập gồm 3 đến 30 chữ cái, chữ số, dấu chấm hoặc gạch dưới và bắt đầu bằng chữ cái hoặc chữ số.',
  );
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (state !== 'ready') return;
    if (name && !/^[a-z0-9][a-z0-9._]{2,29}$/.test(name)) {
      notify(invalid, 'error');
      return;
    }
    setState('saving');
    try {
      const result = (await saveLoginName(localStorage.getItem('token') ?? '', name || null)) ?? '';
      setSaved(result);
      setValue(result);
      notify(result
        ? say(`已儲存。現在可以用 ${result} 登入。`, `Saved. You can now sign in with ${result}.`, `Đã lưu. Giờ bạn có thể đăng nhập bằng ${result}.`)
        : say('已取消登入名稱，之後請用電子郵件登入。', 'Login name removed. Sign in with your email.', 'Đã bỏ tên đăng nhập. Hãy đăng nhập bằng email.'), 'success');
    } catch (err: any) {
      notify(err.code === 'LOGIN_NAME_TAKEN'
        ? say('這個名稱已經有人使用，請換一個。', 'That name is already in use. Try another.', 'Tên này đã có người dùng. Hãy chọn tên khác.')
        : err.code === 'INVALID_LOGIN_NAME' ? invalid
        : say('登入名稱沒有儲存，請再試一次。', 'The login name was not saved. Try again.', 'Chưa lưu được tên đăng nhập. Hãy thử lại.'), 'error');
    } finally {
      setState('ready');
    }
  };
  return (
    <div className="card mb-lg">
      <h2 className="mb-md">{say('登入名稱', 'Login name', 'Tên đăng nhập')}</h2>
      {state === 'loading' ? <p role="status">{say('載入中…', 'Loading…', 'Đang tải…')}</p> : state === 'failed' ? (
        <div className="flex flex-col gap-md max-w-md">
          <p role="alert">{say('無法載入登入名稱。', 'The login name could not be loaded.', 'Không tải được tên đăng nhập.')}</p>
          <div className="action-group"><button type="button" className="btn btn-secondary" onClick={load}>{say('重試', 'Retry', 'Thử lại')}</button></div>
        </div>
      ) : (
        <form className="flex flex-col gap-md max-w-md" onSubmit={submit}>
          <p>{say(
            `除了電子郵件 ${email}，也可以用這個名稱登入。3 到 30 個字元，只能用英文字母、數字、句點和底線。留空就是不使用。`,
            `You can sign in with this name as well as your email ${email}. Use 3 to 30 letters, digits, dots or underscores. Leave it empty to turn it off.`,
            `Ngoài email ${email}, bạn có thể đăng nhập bằng tên này. Dùng 3 đến 30 chữ cái, chữ số, dấu chấm hoặc gạch dưới. Để trống nếu không dùng.`,
          )}</p>
          <div>
            <label className="form-label" htmlFor="security-loginName">{say('登入名稱', 'Login name', 'Tên đăng nhập')}</label>
            <input id="security-loginName" className="form-input" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30}
              value={value} onChange={(e) => setValue(e.target.value)} />
          </div>
          <div className="action-group">
            <button type="submit" className="btn btn-primary" disabled={state === 'saving' || name === saved}>
              {say('儲存登入名稱', 'Save login name', 'Lưu tên đăng nhập')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

const StaffAccountSecurity = () => {
  const { t, locale } = useTeacherLocale();
  const { notify } = useToast();
  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [savingPassword, setSavingPassword] = React.useState(false);
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.trim().length < 8) {
      notify(t('dashboard.passwordTooShort'), 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      notify(t('dashboard.passwordMismatch'), 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await changeAccountPassword(localStorage.getItem('token') ?? '', currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify(t('dashboard.passwordUpdated'), 'success');
      clearWritingSession();
      window.location.replace(LOGIN_URL);
    } catch (err: any) {
      notify(err.status === 403 ? (t('dashboard.passwordUpdateFailed')) : err.message || t('dashboard.passwordUpdateFailed'), 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  return <section ><h1>{locale === "en" ? "Account security" : "帳號安全"}</h1>      <StaffLoginName />
      <div className="card">
        <h2 className="mb-md">{t('dashboard.changePassword')}</h2>
        <form className="flex flex-col gap-md max-w-md" onSubmit={handleChangePassword}>
          <p>{locale==='en'?'Use at least 8 characters.':'新密碼至少 8 個字元。'}</p>
          <div>
            <label className="form-label" htmlFor="security-currentPassword">{t('dashboard.currentPassword')}</label>
            <PasswordInput id="security-currentPassword" autoComplete="current-password" className="form-input" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
          </div>
          <div>
            <label className="form-label" htmlFor="security-newPassword">{t('dashboard.newPassword')}</label>
            <PasswordInput id="security-newPassword" autoComplete="new-password" className="form-input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
          </div>
          <div>
            <label className="form-label" htmlFor="security-confirmPassword">{t('dashboard.confirmPassword')}</label>
            <PasswordInput id="security-confirmPassword" autoComplete="new-password" className="form-input" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
          </div>
          <div className="action-group">
            <button type="submit" className="btn btn-primary" disabled={savingPassword}>
              {savingPassword
                ? (t('dashboard.savingPassword'))
                : (t('dashboard.savePassword'))}
            </button>
          </div>
        </form>
      </div>
</section>;
};

function LegacyCredits(){
  const params=new URLSearchParams(useLocation().search);
  const staff=params.get('tab')==='staff'||params.has('teacher');
  return <Navigate replace to={'/teacher/'+(staff?'teachers':'classes')+'?'+params.toString()} />;
}

const TeacherDashboard: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const token = localStorage.getItem('token');
  const { open, setOpen: setTeacherMenuOpen, setAvailable: setSidebarAvailable } = useSidebar();
  const [desktop] = React.useState(() => window.matchMedia('(min-width: 1024px)'));
  const [pinned, setPinned] = React.useState(desktop.matches);
  const teacherMenuOpen = !pinned && open;
  const layoutRef = React.useRef<HTMLDivElement>(null);

  React.useLayoutEffect(() => {
    const sync = () => setPinned(desktop.matches);
    desktop.addEventListener('change', sync);
    return () => desktop.removeEventListener('change', sync);
  }, [desktop]);

  React.useLayoutEffect(() => {
    const layout = layoutRef.current;
    const header = layout?.closest('.admin-workspace')?.querySelector('.header');
    if (!pinned || !layout || !header) return;
    const measure = () => layout.style.setProperty('--header-height', `${header.clientHeight + 1}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, [pinned]);
  const role = getTeacherRole();

  const { locale, t, interfaceLocale } = useTeacherLocale();

  React.useEffect(() => {
    if (!token) navigate('/teacher/login');
  }, [token, navigate]);

  React.useEffect(() => {
    setSidebarAvailable(!pinned);
    return () => {
      setSidebarAvailable(false);
      setTeacherMenuOpen(false);
    };
  }, [pinned, setSidebarAvailable, setTeacherMenuOpen]);

  React.useEffect(() => {
    setTeacherMenuOpen(false);
  }, [location.pathname, setTeacherMenuOpen]);


  useDrawerAlignment(teacherMenuOpen, '.header-hamburger', '.teacher-sidebar');
  React.useEffect(() => {
    if (!teacherMenuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const previousFocus = document.activeElement as HTMLElement | null;
    document.querySelector<HTMLButtonElement>('.teacher-sidebar__close')?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTeacherMenuOpen(false);
      if (event.key === 'Tab') {
        const controls = document.querySelectorAll<HTMLElement>('.teacher-sidebar button, .teacher-sidebar a');
        const first = controls[0], last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, [teacherMenuOpen, setTeacherMenuOpen]);

  if (!token) {
    return (
      <Layout>
        <div className="flex justify-center items-center" style={{ minHeight: '400px' }}>
          <div className="spinner" role="status" aria-label={role === 'teacher' && locale === 'en' ? 'Loading' : '載入中'} />
        </div>
      </Layout>
    );
  }

  const route = location.pathname.split('/')[2] || 'overview';
  const current = route==='result' ? 'results' : route==='dashboard'?'overview':route;
  const navigation = (tabs=false) => <StaffWorkspace tabs={tabs} locale={interfaceLocale} role={role} platform="writing" current={current}
    link={(key,label,active)=>externalLink(key)
      ? <a key={key} href={externalLink(key)!} aria-current={active?'page':undefined}>{label}</a>
      : <Link key={key} to={'/teacher/'+key} aria-current={active?'page':undefined} onClick={()=>setTeacherMenuOpen(false)}>{label}</Link>} />;
  const menuTitle = t('nav.menu');

  return (
    <Layout fluid>
      <div ref={layoutRef} className={`teacher-layout${pinned ? ' teacher-layout--pinned' : ''}`}>
        {teacherMenuOpen ? (
          <button
            type="button"
            className="teacher-sidebar-overlay"
            aria-label={locale === 'en' ? 'Close menu' : '關閉選單'}
            onClick={() => setTeacherMenuOpen(false)}
          />
        ) : null}

        <aside
          className={`teacher-sidebar ${teacherMenuOpen ? 'teacher-sidebar--open' : ''}`}
          inert={!pinned && !teacherMenuOpen}
          aria-hidden={!pinned && !teacherMenuOpen}
        >
          {!pinned && <div className="teacher-sidebar__header">
            <span className="teacher-sidebar__title">{menuTitle}</span>
            <button
              type="button"
              className="teacher-sidebar__close"
              onClick={() => setTeacherMenuOpen(false)}
              aria-label={locale === 'en' ? 'Close menu' : '關閉選單'}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>}
          <nav aria-label={menuTitle} id="teacher-dashboard-menu" className="teacher-menu">
            {navigation()}
          </nav>
        </aside>

        <div className="teacher-layout__main" id="teacher-main" tabIndex={-1}>
          {navigation(true)}
          <React.Suspense fallback={<div className="spinner" role="status" aria-label={t('nav.menu')} />}>
          <Routes>
            <Route path="credits" element={role === 'admin' ? <LegacyCredits /> : <DashboardOverview />} />
            <Route path="security" element={<StaffAccountSecurity />} />
            <Route path="overview" element={<DashboardOverview />} />
            <Route path="dashboard" element={<DashboardOverview />} />
            <Route path="password-requests" element={<ExternalRedirect to={ROSTER_URL} />} />
            <Route path="classes" element={role === 'admin' || role === 'teacher' ? <ExternalRedirect to={ROSTER_URL} /> : <DashboardOverview />} />
            <Route path="students" element={role === 'admin' || role === 'teacher' ? <ExternalRedirect to={ROSTER_URL} /> : <DashboardOverview />} />
            <Route path="teachers" element={role === 'admin' ? <ExternalRedirect to={STAFF_URL} /> : <DashboardOverview />} />
            <Route path="adaptive" element={role==='admin'||role==='teacher'?<ExamManagement adaptive/>:<DashboardOverview/>}/>
            <Route path="exams" element={role === 'admin' || role === 'teacher' ? <ExamManagement /> : <DashboardOverview />} />
            <Route path="questions" element={role === 'admin' || role === 'teacher' ? <QuestionManagement /> : <DashboardOverview />} />
            <Route path="publications" element={<ExamManagement key="publications" publishing />} />
            <Route path="corpus" element={role === 'admin' || role === 'teacher' ? <CorpusManagement /> : <DashboardOverview />} />
            <Route path="results" element={<ResultsView />} />
            <Route path="outcomes" element={role === 'admin' || role === 'teacher' ? <TeacherOutcomes /> : <DashboardOverview />} />
            <Route path="outcomes/report/:classId/:examId" element={role === 'admin' || role === 'teacher' ? <TeacherClassReport /> : <DashboardOverview />} />
            <Route path="result/:studentId" element={<StudentResultDetail />} />
            <Route path="cheat" element={role === 'teacher' ? <DashboardOverview /> : <AntiCheatMonitor />} />
            <Route path="ai-queue" element={role==='admin'?<AiQueueMonitor />:<DashboardOverview />} />
            <Route path="system" element={role === 'admin' ? <SystemManagement /> : <DashboardOverview />} />
            <Route path="/" element={<DashboardOverview />} />
            <Route path="*" element={<section className="card" role="status"><h3>{locale === 'en' ? 'Page not found' : '找不到管理頁面'}</h3><p className="my-lg">{locale === 'en' ? 'This address is unavailable. Return to your dashboard to continue.' : '這個管理網址不存在。請返回儀表板繼續操作。'}</p><Link className="btn btn-primary" to="/teacher/overview">{locale === 'en' ? 'Return to dashboard' : '返回儀表板'}</Link></section>} />
          </Routes>
          </React.Suspense>
        </div>
      </div>
    </Layout>
  );
};

export default TeacherDashboard;
