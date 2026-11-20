import React from 'react';
import { Routes, Route, Link, useNavigate, useLocation } from 'react-router-dom';
import Layout from '../../components/Layout';
import PasswordInput from '../../components/PasswordInput';
import ClassManagement from './ClassManagement';
import ExamManagement from './ExamManagement';
import QuestionManagement from './QuestionManagement';
import ResultsView from './ResultsView';
import AntiCheatMonitor from './AntiCheatMonitor';
import StudentResultDetail from './StudentResultDetail';
import SystemManagement from './SystemManagement';
import TeacherAccounts from './TeacherAccounts';
import AiQueueMonitor from './AiQueueMonitor';
import StudentPasswordRequests from './StudentPasswordRequests';
import {
  LayoutDashboard,
  Users,
  UserCog,
  ClipboardList,
  Trophy,
  ShieldAlert,
  Settings,
  Bot,
  X,
} from 'lucide-react';
import { dashboardApi, reviewApi, scoringApi, teachersApi, warmTeacherData } from '../../api';
import { canViewAiQueue, getTeacherRole } from '../../utils/teacherRole';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import { useSidebar } from '../../components/SidebarContext';

function activateOnKey(event: React.KeyboardEvent, action: () => void) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    action();
  }
}

const DashboardOverview = () => {
  const navigate = useNavigate();
  const role = getTeacherRole();
  const showAiQueue = canViewAiQueue();
  const { t, locale } = useTeacherLocale();
  const { notify } = useToast();
  const confirm = useConfirm();
  const [stats, setStats] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  const [resolvingReviewId, setResolvingReviewId] = React.useState<number | null>(null);
  const [regradingReviewId, setRegradingReviewId] = React.useState<number | null>(null);

  const fetchStats = React.useCallback(() => {
    dashboardApi.getStats().then(res => {
      setStats(res.data);
      setLoading(false);
    }).catch(err => {
        console.error(err);
        setLoading(false);
    });
  }, []);

  React.useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 30000);
    return () => clearInterval(interval);
  }, [fetchStats]);

  if (loading) return <div className="spinner"></div>;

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

  return (
  <div className="flex flex-col gap-lg" style={{ maxWidth: 1120, marginInline: "auto" }}>
    <h1>{locale === "en" ? "Dashboard" : "儀表板"}</h1>
    <div className="dashboard-grid">
      <div className="card">
        <h4>{role === 'teacher' ? t('dashboard.activeSessions') : '目前作答人數'}</h4>
        <div className="numeric-display">{stats?.activeSessions || 0}</div>
      </div>
      {role !== 'teacher' ? (
        <div
          className="card card-clickable"
          role="button"
          tabIndex={0}
          aria-label="待處理異常，前往監控面板"
          onClick={() => navigate('/teacher/cheat')}
          onKeyDown={(e) => activateOnKey(e, () => navigate('/teacher/cheat'))}
        >
          <h4 className="text-secondary">待處理異常</h4>
          <div className={`numeric-display ${(stats?.pendingAlerts || 0) > 0 ? "text-danger" : ""}`}>{stats?.pendingAlerts || 0}</div>
        </div>
      ) : null}
      <div className="card">
        <h4 className="text-secondary">{role === 'teacher' ? t('dashboard.submissions') : '今日交卷數量'}</h4>
        <div className="numeric-display">{stats?.totalSubmissions || 0}</div>
      </div>
      <div
        className="card"
        style={{
          border: (stats?.sessionsAwaitingScore || 0) + (stats?.sessionsPendingReview || 0) > 0
            ? '2px solid var(--color-danger)'
            : undefined,
        }}
      >
        <h4 className="text-secondary">{role === 'teacher' ? t('dashboard.incompleteScores') : '成績未完成'}</h4>
        <div className={`numeric-display ${(stats?.sessionsAwaitingScore || 0) + (stats?.sessionsPendingReview || 0) > 0 ? 'text-danger' : ''}`}>
          {(stats?.sessionsAwaitingScore || 0) + (stats?.sessionsPendingReview || 0)}
        </div>
        <p className="text-xs text-secondary">
          {role === 'teacher'
            ? t('dashboard.incompleteScoresHint', {
                awaiting: stats?.sessionsAwaitingScore ?? 0,
                review: stats?.sessionsPendingReview ?? 0,
              })
            : `待評分 ${stats?.sessionsAwaitingScore ?? 0}／待複閱 ${stats?.sessionsPendingReview ?? 0}`}
        </p>
      </div>
    </div>
    {showAiQueue ? (
      <div
        className="card card-clickable"
        role="button"
        tabIndex={0}
        aria-label="AI 序列，查看排隊與批改狀況"
        onClick={() => navigate('/teacher/ai-queue')}
        onKeyDown={(e) => activateOnKey(e, () => navigate('/teacher/ai-queue'))}
      >
        <h4 className="text-secondary">{locale === 'en' ? 'AI grading progress' : 'AI 批改進度'}</h4>
        <div className={`numeric-display ${(stats?.sessionsAwaitingScore || 0) > 0 ? 'text-warning' : ''}`}>{stats?.sessionsAwaitingScore || 0}</div>
      </div>
    ) : null}
      <div className="card">
        <h3 className="mb-md">{role === 'teacher' ? t('dashboard.logs') : '系統日誌'}</h3>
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
                    <span className="text-xs text-secondary ml-sm">
                      {new Date(log.time).toLocaleString(locale === 'en' ? 'en-US' : 'zh-TW')}
                    </span>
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
          <p className="text-sm text-secondary">{role === 'teacher' ? t('dashboard.logsEmpty') : '暫無最新日誌'}</p>
        )}
      </div>

    </div>
  );
};

const StaffAccountSecurity = () => {
  const navigate = useNavigate();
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
      await teachersApi.updateOwnPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify(t('dashboard.passwordUpdated'), 'success');
      localStorage.removeItem('token');
      localStorage.removeItem('teacher');
      navigate('/teacher/login', { replace: true });
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || t('dashboard.passwordUpdateFailed'), 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  return <section style={{ maxWidth: 640 }}><h1>{locale === "en" ? "Account security" : "帳號安全"}</h1>      <div className="card">
        <h3 className="mb-md">{t('dashboard.changePassword')}</h3>
        <form className="flex flex-col gap-md max-w-md" onSubmit={handleChangePassword}>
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

const TeacherDashboard: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const token = localStorage.getItem('token');
  const { open: teacherMenuOpen, setOpen: setTeacherMenuOpen, setAvailable: setSidebarAvailable } = useSidebar();
  const role = getTeacherRole();
  const showAiQueue = canViewAiQueue();
  const { locale, t } = useTeacherLocale();

  React.useEffect(() => {
    if (!token) navigate('/teacher/login');
  }, [token, navigate]);

  React.useEffect(() => {
    setSidebarAvailable(true);
    return () => {
      setSidebarAvailable(false);
      setTeacherMenuOpen(false);
    };
  }, [setSidebarAvailable, setTeacherMenuOpen]);

  React.useEffect(() => {
    setTeacherMenuOpen(false);
  }, [location.pathname, setTeacherMenuOpen]);

  React.useEffect(() => {
    if (token) warmTeacherData(role);
  }, [token, role]);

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

  const isMenuItemActive = (path: string) =>
    location.pathname.startsWith(path) ||
    (path === '/teacher/overview' && location.pathname === '/teacher/dashboard');

  const menuItems = [
    { path: '/teacher/overview', label: t('nav.overview'), icon: <LayoutDashboard size={18} />, show: true },
    { path: '/teacher/classes', label: locale === 'en' ? 'Classes' : '班級管理', icon: <Users size={18} />, show: role === 'admin' || role === 'teacher' },
    { path: '/teacher/security', label: locale === 'en' ? 'Account security' : '帳號安全', icon: <UserCog size={18} />, show: true },
    { path: '/teacher/password-requests', label: locale === 'en' ? 'Password reset requests' : '密碼重設申請', icon: <UserCog size={18} />, show: role === 'admin' || role === 'teacher' },
    { path: '/teacher/teachers', label: locale === 'en' ? 'Accounts' : '帳號管理', icon: <UserCog size={18} />, show: role === 'admin' },
    { path: '/teacher/exams', label: locale === 'en' ? 'Assessments' : '考卷管理', icon: <ClipboardList size={18} />, show: role === 'admin' || role === 'teacher' },
    { path: '/teacher/results', label: locale === 'en' ? 'Student results' : '學生成績', icon: <Trophy size={18} />, show: role === 'admin' || role === 'teacher' },
    { path: '/teacher/cheat', label: locale === 'en' ? 'Exam incidents' : '考場異常監控', icon: <ShieldAlert size={18} />, show: role === 'admin' },
    { path: '/teacher/ai-queue', label: locale === 'en' ? 'AI grading progress' : 'AI 批改進度', icon: <Bot size={18} />, show: showAiQueue },
    { path: '/teacher/system', label: locale === 'en' ? 'System settings' : '系統設定', icon: <Settings size={18} />, show: role === 'admin' },
  ].filter((i) => i.show);
  const menuTitle = t('nav.menu');

  return (
    <Layout fluid>
      <div className="teacher-layout">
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
          inert={!teacherMenuOpen}
          aria-hidden={!teacherMenuOpen}
        >
          <div className="teacher-sidebar__header">
            <span className="teacher-sidebar__title">{menuTitle}</span>
            <button
              type="button"
              className="teacher-sidebar__close"
              onClick={() => setTeacherMenuOpen(false)}
              aria-label={locale === 'en' ? 'Close menu' : '關閉選單'}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <nav id="teacher-dashboard-menu" className="teacher-menu">
            {menuItems.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className={`teacher-menu__link ${isMenuItemActive(item.path) ? 'teacher-menu__link--active' : ''}`}
              >
                {item.icon}
                {item.label}
              </Link>
            ))}
          </nav>
        </aside>

        <div className="teacher-layout__main">
          <Routes>
            <Route path="security" element={<StaffAccountSecurity />} />
            <Route path="overview" element={<DashboardOverview />} />
            <Route path="dashboard" element={<DashboardOverview />} />
            <Route path="password-requests" element={<StudentPasswordRequests />} />
            <Route path="classes" element={role === 'admin' || role === 'teacher' ? <ClassManagement /> : <DashboardOverview />} />
            <Route path="students" element={role === 'admin' || role === 'teacher' ? <ClassManagement /> : <DashboardOverview />} />
            <Route path="teachers" element={role === 'admin' ? <TeacherAccounts /> : <DashboardOverview />} />
            <Route path="exams" element={role === 'admin' || role === 'teacher' ? <ExamManagement /> : <DashboardOverview />} />
            <Route path="questions" element={role === 'admin' || role === 'teacher' ? <QuestionManagement /> : <DashboardOverview />} />
            <Route path="results" element={<ResultsView />} />
            <Route path="result/:studentId" element={<StudentResultDetail />} />
            <Route path="cheat" element={role === 'teacher' ? <DashboardOverview /> : <AntiCheatMonitor />} />
            <Route path="ai-queue" element={<AiQueueMonitor />} />
            <Route path="system" element={role === 'admin' ? <SystemManagement /> : <DashboardOverview />} />
            <Route path="/" element={<DashboardOverview />} />
            <Route path="*" element={<section className="card" role="status"><h3>{locale === 'en' ? 'Page not found' : '找不到管理頁面'}</h3><p className="my-lg">{locale === 'en' ? 'This address is unavailable. Return to your dashboard to continue.' : '這個管理網址不存在。請返回儀表板繼續操作。'}</p><Link className="btn btn-primary" to="/teacher/overview">{locale === 'en' ? 'Return to dashboard' : '返回儀表板'}</Link></section>} />
          </Routes>
        </div>
      </div>
    </Layout>
  );
};

export default TeacherDashboard;
