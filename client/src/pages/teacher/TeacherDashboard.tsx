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
  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [savingPassword, setSavingPassword] = React.useState(false);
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
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || t('dashboard.passwordUpdateFailed'), 'error');
    } finally {
      setSavingPassword(false);
    }
  };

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
  <div className="flex flex-col gap-lg">
    <div className="dashboard-grid">
      <div className="card" style={{ background: 'var(--color-primary)', color: 'white' }}>
        <h4 style={{ opacity: 0.8 }}>{role === 'teacher' ? t('dashboard.activeSessions') : '目前作答人數'}</h4>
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
          <div className="numeric-display text-danger">{stats?.pendingAlerts || 0}</div>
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
        <div className="numeric-display text-danger">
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
        <h4 className="text-secondary">AI序列</h4>
        <div className="numeric-display text-warning">{stats?.sessionsAwaitingScore || 0}</div>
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
      <div className="card">
        <h3 className="mb-md">{role === 'teacher' ? t('dashboard.changePassword') : '修改我的密碼'}</h3>
        <form className="flex flex-col gap-md max-w-md" onSubmit={handleChangePassword}>
          <div>
            <label className="form-label">{role === 'teacher' ? t('dashboard.currentPassword') : '目前密碼'}</label>
            <PasswordInput className="form-input" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
          </div>
          <div>
            <label className="form-label">{role === 'teacher' ? t('dashboard.newPassword') : '新密碼'}</label>
            <PasswordInput className="form-input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
          </div>
          <div>
            <label className="form-label">{role === 'teacher' ? t('dashboard.confirmPassword') : '確認新密碼'}</label>
            <PasswordInput className="form-input" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
          </div>
          <div className="action-group">
            <button type="submit" className="btn btn-primary" disabled={savingPassword}>
              {savingPassword
                ? (role === 'teacher' ? t('dashboard.savingPassword') : '更新中…')
                : (role === 'teacher' ? t('dashboard.savePassword') : '更新密碼')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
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
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTeacherMenuOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', handleKeyDown);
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
    { path: '/teacher/overview', label: role === 'teacher' ? t('nav.overview') : '儀表板', icon: <LayoutDashboard size={18} />, show: true },
    { path: '/teacher/classes', label: '班級管理', icon: <Users size={18} />, show: role === 'admin' },
    { path: '/teacher/teachers', label: '帳號管理', icon: <UserCog size={18} />, show: role === 'admin' },
    { path: '/teacher/exams', label: '考卷管理', icon: <ClipboardList size={18} />, show: role === 'admin' },
    { path: '/teacher/results', label: role === 'teacher' ? '學生成績' : '成績管理', icon: <Trophy size={18} />, show: role === 'admin' || role === 'viewer' || role === 'teacher' },
    { path: '/teacher/cheat', label: '作弊監控', icon: <ShieldAlert size={18} />, show: role === 'admin' || role === 'viewer' },
    { path: '/teacher/ai-queue', label: 'AI序列', icon: <Bot size={18} />, show: showAiQueue },
    { path: '/teacher/system', label: '系統檢視', icon: <Settings size={18} />, show: role === 'admin' },
  ].filter((i) => i.show);
  const menuTitle = role === 'teacher' ? t('nav.menu') : '功能選單';

  return (
    <Layout fluid>
      <div className="teacher-layout">
        {teacherMenuOpen ? (
          <button
            type="button"
            className="teacher-sidebar-overlay"
            aria-label="關閉選單"
            onClick={() => setTeacherMenuOpen(false)}
          />
        ) : null}

        <aside
          className={`teacher-sidebar ${teacherMenuOpen ? 'teacher-sidebar--open' : ''}`}
          inert={!teacherMenuOpen}
        >
          <div className="teacher-sidebar__header">
            <span className="teacher-sidebar__title">{menuTitle}</span>
            <button
              type="button"
              className="teacher-sidebar__close"
              onClick={() => setTeacherMenuOpen(false)}
              aria-label="關閉選單"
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
            <Route path="overview" element={<DashboardOverview />} />
            <Route path="dashboard" element={<DashboardOverview />} />
            <Route path="classes" element={role === 'admin' ? <ClassManagement /> : <DashboardOverview />} />
            <Route path="students" element={role === 'admin' ? <ClassManagement /> : <DashboardOverview />} />
            <Route path="teachers" element={<TeacherAccounts />} />
            <Route path="exams" element={role === 'admin' ? <ExamManagement /> : <DashboardOverview />} />
            <Route path="questions" element={role === 'admin' ? <QuestionManagement /> : <DashboardOverview />} />
            <Route path="results" element={<ResultsView />} />
            <Route path="result/:studentId" element={<StudentResultDetail />} />
            <Route path="cheat" element={role === 'teacher' ? <DashboardOverview /> : <AntiCheatMonitor />} />
            <Route path="ai-queue" element={<AiQueueMonitor />} />
            <Route path="system" element={<SystemManagement />} />
            <Route path="/" element={<DashboardOverview />} />
          </Routes>
        </div>
      </div>
    </Layout>
  );
};

export default TeacherDashboard;
