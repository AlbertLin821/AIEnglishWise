// Keep this import first: it fixes the order of the staff stylesheets (see ../../styles/staff.ts).
import '../../styles/staff';
import React from 'react';
import { Routes, Route, Navigate, Link, useNavigate, useLocation } from 'react-router-dom';
import Layout from '../../components/Layout';
import PasswordInput from '../../components/PasswordInput';
import { X } from 'lucide-react';


import { useDrawerAlignment } from '../../../../speaking/packages/ui/src/components/useDrawerAlignment';
import { dashboardApi, reviewApi, scoringApi, teachersApi } from '../../api';
import { changeAccountPassword, clearWritingSession, fetchLoginName, LOGIN_URL, saveLoginName } from '../../accountsSession';
import { StaffWorkspace, staffLabel } from '../../../../speaking/packages/ui/src/components/StaffWorkspace';
import { staffNavigation } from '../../../../speaking/packages/ui/src/staff-navigation';
import { getTeacherRole } from '../../utils/teacherRole';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import { useSidebar } from '../../components/SidebarContext';
import { externalLink, ROSTER_URL, STAFF_URL } from './rosterLinks';

import { StaffOverview, OverviewSkeleton } from '../../../../speaking/packages/ui/src/components/StaffOverview';
import { StaffEmpty, StaffField } from '../../../../speaking/packages/ui/src/components/StaffPatterns';
import ActionMenu from '../../components/ActionMenu';
// The account pages of both apps share one sheet; the workbench sections that only Writing has follow.
import '../../../../speaking/packages/ui/src/staff-account.css';
import '../../styles/account-security.css';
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
/** 2026/12/18 18:58, in the reader's own time zone. */
function stamp(value: unknown): string {
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return '';
  const two = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}/${two(date.getMonth() + 1)}/${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** Picks the wording for the interface language; Vietnamese falls back to the page language. */
function useSay() {
  const { locale, interfaceLocale } = useTeacherLocale();
  return (zh: string, en: string, vi?: string) => (interfaceLocale === 'vi' && vi ? vi : locale === 'en' ? en : zh);
}

const DashboardOverview = () => {
  const navigate = useNavigate();
  const role = getTeacherRole();
  const { interfaceLocale } = useTeacherLocale();
  const say = useSay();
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

  const title = say('工作台', 'Dashboard', 'Tổng quan');

  if (loading) return <div className="flex flex-col gap-lg">
    <h1>{title}</h1>
    <OverviewSkeleton locale={interfaceLocale} />
  </div>;

  const handleResolveReviewLog = async (log: any) => {
    if (
      resolvingReviewId ||
      typeof log.studentId !== 'number' ||
      typeof log.examId !== 'number'
    ) {
      return;
    }
    if (!(await confirm(say('確認此學生回報的批改疑慮已處理完成？', 'Mark this appeal as handled?')))) {
      return;
    }
    setResolvingReviewId(log.id);
    try {
      await reviewApi.resolveExamReview(log.studentId, log.examId);
      await dashboardApi.getStats().then((res) => setStats(res.data));
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || say('標記失敗，請稍後再試。', 'The appeal was not marked. Try again later.'), 'error');
    } finally {
      setResolvingReviewId(null);
    }
  };

  const handleRegradeReviewLog = async (log: any) => {
    if (regradingReviewId || typeof log.sessionId !== 'number') {
      return;
    }
    if (!(await confirm({
      message: say(
        '確定要重新送出此學生考卷給 AI 批改？原有 AI 分數與評語可能會被更新。',
        'Send this paper to AI grading again? The current AI score and comments may change.',
      ),
      confirmLabel: say('重新批改', 'Grade again'),
    }))) {
      return;
    }
    setRegradingReviewId(log.id);
    try {
      await scoringApi.scoreSession(log.sessionId);
      await dashboardApi.getStats().then((res) => setStats(res.data));
      notify(say('已重新送入 AI 批改佇列。', 'Sent to AI grading again.'), 'success');
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || say('重新批改失敗，請稍後再試。', 'The paper was not sent. Try again later.'), 'error');
    } finally {
      setRegradingReviewId(null);
    }
  };

  if (statsFailed) return <div className="flex flex-col gap-lg">
    <h1>{title}</h1>
    <div className="staff-error" role="alert">
      <p className="staff-error__title">{say('無法載入工作台', 'The dashboard could not be loaded', 'Không tải được tổng quan')}</p>
      <p className="staff-error__text">{say('請檢查網路後再試一次。', 'Check your connection and try again.', 'Hãy kiểm tra kết nối rồi thử lại.')}</p>
      <button type="button" className="staff-btn" onClick={fetchStats}>{say('重新載入', 'Reload', 'Tải lại')}</button>
    </div>
  </div>;

  // Students' appeals against a grade: the only entries the server puts in recentLogs.
  const appeals: any[] = Array.isArray(stats?.recentLogs) ? stats.recentLogs : [];
  return (
  <div className="flex flex-col gap-lg">
    <h1>{title}</h1>
    <StaffOverview locale={interfaceLocale} writing={stats} initialData={dashboardApi.cachedOverview()}
      points={role === 'teacher' ? credits : undefined}
      refresh={() => { dashboardApi.refresh(); fetchStats(); }}
      load={() => dashboardApi.getOverview().then(res => res.data)}
      go={target => target === 'logs'
        ? document.getElementById('writing-reviews')?.scrollIntoView({block:'center'})
        : navigate('/teacher/' + target)} />
    {appeals.length > 0 && (
      <section className="wb-appeals" id="writing-reviews" aria-labelledby="writing-reviews-title">
        <div className="staff-section-head">
          <div className="staff-row">
            <h2 className="staff-section-title" id="writing-reviews-title">{say('學生提出的批改疑慮', 'Student appeals')}</h2>
            <span className="staff-badge" data-tone="warn">{appeals.length} {say('件', appeals.length === 1 ? 'request' : 'requests')}</span>
          </div>
        </div>
        <ul className="staff-list">
          {appeals.map((log: any) => {
            const actionable = log.type === 'review_request' && typeof log.studentId === 'number';
            return (
              <li key={`${log.type}-${log.id}`}>
                <div className="wb-appeals__text">
                  <span>{log.message}</span>
                  {log.time ? <small><time dateTime={String(log.time)}>{stamp(log.time)}</time></small> : null}
                </div>
                {log.status === 'regrading' && <span className="staff-badge" data-tone="info">{say('重新批改中', 'Regrading')}</span>}
                {actionable ? (
                  <div className="staff-list__actions staff-row wb-appeals__actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => navigate(`/teacher/result/${log.studentId}`)}
                    >
                      {say('查看', 'View')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={resolvingReviewId === log.id}
                      onClick={() => void handleResolveReviewLog(log)}
                    >
                      {resolvingReviewId === log.id ? say('處理中…', 'Working…') : say('標記已完成', 'Mark handled')}
                    </button>
                    <ActionMenu label={say('更多操作', 'More actions')} context={String(log.message ?? '')}>
                      <button
                        type="button"
                        className="action-menu__item"
                        disabled={regradingReviewId === log.id}
                        onClick={() => void handleRegradeReviewLog(log)}
                      >
                        {regradingReviewId === log.id ? say('送出中…', 'Sending…') : say('重新 AI 批改', 'Grade again with AI')}
                      </button>
                    </ActionMenu>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>
    )}
  </div>
  );
};

type FormMessage = { kind: 'status' | 'alert'; text: string } | null;

/** Staff may sign in with a name of their own besides the email. */
const StaffLoginName = () => {
  const { interfaceLocale: locale } = useTeacherLocale();
  const say = (zh: string, en: string, vi: string) => (locale === 'en' ? en : locale === 'vi' ? vi : zh);
  const [email, setEmail] = React.useState('');
  const [saved, setSaved] = React.useState('');
  const [value, setValue] = React.useState('');
  const [state, setState] = React.useState<'loading' | 'ready' | 'failed' | 'saving'>('loading');
  const [fieldError, setFieldError] = React.useState('');
  const [message, setMessage] = React.useState<FormMessage>(null);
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
    setFieldError('');
    setMessage(null);
    if (name && !/^[a-z0-9][a-z0-9._]{2,29}$/.test(name)) {
      setFieldError(invalid);
      return;
    }
    setState('saving');
    try {
      const result = (await saveLoginName(localStorage.getItem('token') ?? '', name || null)) ?? '';
      setSaved(result);
      setValue(result);
      setMessage({ kind: 'status', text: result
        ? say(`已儲存。現在可以用 ${result} 登入。`, `Saved. You can now sign in with ${result}.`, `Đã lưu. Giờ bạn có thể đăng nhập bằng ${result}.`)
        : say('已取消登入名稱，之後請用電子郵件登入。', 'Login name removed. Sign in with your email.', 'Đã bỏ tên đăng nhập. Hãy đăng nhập bằng email.') });
    } catch (err: any) {
      if (err.code === 'LOGIN_NAME_TAKEN') setFieldError(say('這個名稱已經有人使用，請換一個。', 'That name is already in use. Try another.', 'Tên này đã có người dùng. Hãy chọn tên khác.'));
      else if (err.code === 'INVALID_LOGIN_NAME') setFieldError(invalid);
      else setMessage({ kind: 'alert', text: say('登入名稱沒有儲存，請再試一次。', 'The login name was not saved. Try again.', 'Chưa lưu được tên đăng nhập. Hãy thử lại.') });
    } finally {
      setState('ready');
    }
  };
  const title = say('登入名稱', 'Login name', 'Tên đăng nhập');
  const idle = state === 'saving' || name === saved;
  return (
    <section className="staff-panel" aria-labelledby="security-loginName-title">
      <div className="staff-panel__header"><h2 className="staff-panel__title" id="security-loginName-title">{title}</h2></div>
      {state === 'loading' ? (
        <div className="staff-loading" role="status"><span className="staff-spinner" aria-hidden="true" />{say('載入中', 'Loading', 'Đang tải')}</div>
      ) : state === 'failed' ? (
        <div className="staff-error" role="alert">
          <p className="staff-error__title">{say('無法載入登入名稱', 'The login name could not be loaded', 'Không tải được tên đăng nhập')}</p>
          <p className="staff-error__text">{say('請檢查網路後再試一次。', 'Check your connection and try again.', 'Hãy kiểm tra kết nối rồi thử lại.')}</p>
          <button type="button" className="staff-btn" onClick={load}>{say('重新載入', 'Reload', 'Tải lại')}</button>
        </div>
      ) : (
        <form className="staff-form" onSubmit={submit}>
          <StaffField label={title} htmlFor="security-loginName" locale={locale} error={fieldError || undefined} help={say(
            `除了電子郵件 ${email}，也可以用這個名稱登入。3 到 30 個字元，只能用英文字母、數字、句點和底線。留空就是不使用。`,
            `You can sign in with this name as well as your email ${email}. Use 3 to 30 letters, digits, dots or underscores. Leave it empty to turn it off.`,
            `Ngoài email ${email}, bạn có thể đăng nhập bằng tên này. Dùng 3 đến 30 chữ cái, chữ số, dấu chấm hoặc gạch dưới. Để trống nếu không dùng.`,
          )}>
            <input id="security-loginName" className="form-input" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={30}
              aria-invalid={fieldError ? true : undefined} aria-describedby={fieldError ? 'security-loginName-error' : 'security-loginName-help'}
              value={value} onChange={(e) => { setValue(e.target.value); setFieldError(''); setMessage(null); }} />
          </StaffField>
          <div className="staff-formbar">
            {message && <span className="staff-acct__msg" data-kind={message.kind} role={message.kind}>{message.text}</span>}
            <button type="button" className="btn btn-secondary" disabled={idle} onClick={() => { setValue(saved); setFieldError(''); setMessage(null); }}>
              {say('取消', 'Cancel', 'Hủy')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={idle}>
              {state === 'saving' ? say('處理中', 'Working', 'Đang xử lý') : say('儲存登入名稱', 'Save login name', 'Lưu tên đăng nhập')}
            </button>
          </div>
        </form>
      )}
    </section>
  );
};

/* The same page as Speaking's AccountSecurityPage: one width, one field layout, one set of words. */
const StaffAccountSecurity = () => {
  const { interfaceLocale: locale } = useTeacherLocale();
  const say = (zh: string, en: string, vi: string) => (locale === 'en' ? en : locale === 'vi' ? vi : zh);
  const { notify } = useToast();
  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [savingPassword, setSavingPassword] = React.useState(false);
  const [errors, setErrors] = React.useState<{ current?: string; next?: string; confirm?: string }>({});
  const [message, setMessage] = React.useState<FormMessage>(null);
  const clear = () => { setErrors({}); setMessage(null); };
  const failed = say('操作失敗，請確認輸入或稍後再試。', 'The operation failed. Check your input or try again later.', 'Thao tác thất bại. Hãy kiểm tra thông tin hoặc thử lại sau.');
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPassword) return;
    clear();
    if (newPassword.trim().length < 8) {
      setErrors({ next: say('新密碼至少要八個字元。', 'Use at least eight characters.', 'Mật khẩu mới cần ít nhất tám ký tự.') });
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrors({ confirm: say('兩次輸入的新密碼不一致。', 'The new passwords do not match.', 'Hai mật khẩu mới không khớp.') });
      return;
    }
    setSavingPassword(true);
    try {
      await changeAccountPassword(localStorage.getItem('token') ?? '', currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      notify(say('密碼已更新，請使用新密碼重新登入。', 'Password updated. Sign in again with your new password.', 'Đã đổi mật khẩu. Vui lòng đăng nhập lại bằng mật khẩu mới.'), 'success');
      clearWritingSession();
      window.location.replace(LOGIN_URL);
    } catch (err: any) {
      if (err.status === 403) setErrors({ current: say('目前密碼不正確。', 'The current password is incorrect.', 'Mật khẩu hiện tại không đúng.') });
      else setMessage({ kind: 'alert', text: err.message || failed });
    } finally {
      setSavingPassword(false);
    }
  };
  const describe = (id: string, error?: string, help?: boolean) => (error ? `${id}-error` : help ? `${id}-help` : undefined);
  const empty = !currentPassword && !newPassword && !confirmPassword;

  return <section>
    <h1>{say('帳號安全', 'Account security', 'Bảo mật tài khoản')}</h1>
    <div className="staff-acct">
      <StaffLoginName />
      <section className="staff-panel" aria-labelledby="security-password-title">
        <div className="staff-panel__header"><h2 className="staff-panel__title" id="security-password-title">{say('修改密碼', 'Change password', 'Đổi mật khẩu')}</h2></div>
        <form className="staff-form" onSubmit={handleChangePassword}>
          <StaffField label={say('目前密碼', 'Current password', 'Mật khẩu hiện tại')} htmlFor="security-currentPassword" locale={locale} error={errors.current}>
            <PasswordInput id="security-currentPassword" autoComplete="current-password" className="form-input" required
              aria-invalid={errors.current ? true : undefined} aria-describedby={describe('security-currentPassword', errors.current)}
              value={currentPassword} onChange={(e) => { setCurrentPassword(e.target.value); clear(); }} />
          </StaffField>
          <StaffField label={say('新密碼', 'New password', 'Mật khẩu mới')} htmlFor="security-newPassword" locale={locale} error={errors.next}
            help={say('至少八個字元。修改成功後，所有舊登入將失效。', 'Use at least eight characters. Changing your password ends all previous sessions.', 'Dùng ít nhất tám ký tự. Sau khi đổi mật khẩu, mọi phiên đăng nhập cũ sẽ hết hiệu lực.')}>
            <PasswordInput id="security-newPassword" autoComplete="new-password" className="form-input" required
              aria-invalid={errors.next ? true : undefined} aria-describedby={describe('security-newPassword', errors.next, true)}
              value={newPassword} onChange={(e) => { setNewPassword(e.target.value); clear(); }} />
          </StaffField>
          <StaffField label={say('再次輸入新密碼', 'Confirm new password', 'Nhập lại mật khẩu mới')} htmlFor="security-confirmPassword" locale={locale} error={errors.confirm}>
            <PasswordInput id="security-confirmPassword" autoComplete="new-password" className="form-input" required
              aria-invalid={errors.confirm ? true : undefined} aria-describedby={describe('security-confirmPassword', errors.confirm)}
              value={confirmPassword} onChange={(e) => { setConfirmPassword(e.target.value); clear(); }} />
          </StaffField>
          <div className="staff-formbar">
            {message && <span className="staff-acct__msg" data-kind={message.kind} role={message.kind}>{message.text}</span>}
            <button type="button" className="btn btn-secondary" disabled={savingPassword || empty}
              onClick={() => { setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); clear(); }}>
              {say('取消', 'Cancel', 'Hủy')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={savingPassword}>
              {savingPassword ? say('處理中', 'Working', 'Đang xử lý') : say('儲存新密碼', 'Save new password', 'Lưu mật khẩu mới')}
            </button>
          </div>
        </form>
      </section>
    </div>
  </section>;
};

/** An address under /teacher that is no page: say so, and offer the way back. */
const StaffNotFound = () => {
  const say = useSay();
  return <section role="status">
    <h1>{say('找不到頁面', 'Page not found', 'Không tìm thấy trang')}</h1>
    <StaffEmpty
      title={say('這個網址沒有對應的頁面', 'This address does not lead to a page', 'Địa chỉ này không dẫn đến trang nào')}
      description={say('網址可能打錯了，或頁面已經搬移。請從選單選擇功能，或回到工作台。', 'The address may be mistyped, or the page may have moved. Pick a destination from the menu, or go back to the dashboard.', 'Địa chỉ có thể bị gõ sai hoặc trang đã được chuyển đi. Hãy chọn chức năng trong menu hoặc quay lại trang tổng quan.')}
      action={<Link className="staff-btn staff-btn--primary" to="/teacher/overview">{say('返回工作台', 'Back to the dashboard', 'Về trang tổng quan')}</Link>}
    />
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

  React.useLayoutEffect(() => {
    const sync = () => setPinned(desktop.matches);
    desktop.addEventListener('change', sync);
    return () => desktop.removeEventListener('change', sync);
  }, [desktop]);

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

  // StaffWorkspace lights up one row for every route: its own row, or the one named in staffRowFor.
  const current = location.pathname.split('/')[2] || 'overview';
  const navigation = <StaffWorkspace locale={interfaceLocale} role={role} platform="writing" current={current}
    link={(key,label,active)=>externalLink(key)
      ? <a key={key} href={externalLink(key)!} aria-current={active?'page':undefined}>{label}</a>
      : <Link key={key} to={'/teacher/'+key} aria-current={active?'page':undefined} onClick={()=>setTeacherMenuOpen(false)}>{label}</Link>} />;
  const menuTitle = t('nav.menu');
  // The same words as the Speaking shell (AppShell labels.close), in three languages.
  const closeMenuLabel = interfaceLocale === 'vi' ? 'Đóng menu' : interfaceLocale === 'en' ? 'Close menu' : '關閉選單';

  return (
    <Layout fluid>
      <div className={`teacher-layout${pinned ? ' teacher-layout--pinned' : ''}`}>
        {teacherMenuOpen ? (
          <button
            type="button"
            className="teacher-sidebar-overlay"
            aria-label={closeMenuLabel}
            onClick={() => setTeacherMenuOpen(false)}
          />
        ) : null}

        <aside
          className={`teacher-sidebar staff-sidebar${teacherMenuOpen ? ' teacher-sidebar--open' : ''}`}
          inert={!pinned && !teacherMenuOpen}
          aria-hidden={!pinned && !teacherMenuOpen}
        >
          {!pinned && <div className="teacher-sidebar__header">
            <span className="teacher-sidebar__title">{menuTitle}</span>
            <button
              type="button"
              className="teacher-sidebar__close"
              onClick={() => setTeacherMenuOpen(false)}
              aria-label={closeMenuLabel}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>}
          <nav aria-label={menuTitle} id="teacher-dashboard-menu" className="teacher-menu">
            {navigation}
          </nav>
        </aside>

        <div className="teacher-layout__main staff-main" id="teacher-main" tabIndex={-1}>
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
            {/* The outcomes dashboard is an embedded frame without a heading: the shell gives it the page title, as Speaking does. */}
            <Route path="outcomes" element={role === 'admin' || role === 'teacher'
              ? <><h1>{staffLabel(staffNavigation(interfaceLocale, role, 'writing'), 'outcomes')}</h1><TeacherOutcomes /></>
              : <DashboardOverview />} />
            <Route path="outcomes/report/:classId/:examId" element={role === 'admin' || role === 'teacher' ? <TeacherClassReport /> : <DashboardOverview />} />
            <Route path="result/:studentId" element={<StudentResultDetail />} />
            <Route path="cheat" element={role === 'teacher' ? <DashboardOverview /> : <AntiCheatMonitor />} />
            <Route path="ai-queue" element={role==='admin'?<AiQueueMonitor />:<DashboardOverview />} />
            <Route path="system" element={role === 'admin' ? <SystemManagement /> : <DashboardOverview />} />
            <Route path="/" element={<DashboardOverview />} />
            <Route path="*" element={<StaffNotFound />} />
          </Routes>
          </React.Suspense>
        </div>
      </div>
    </Layout>
  );
};

export default TeacherDashboard;
