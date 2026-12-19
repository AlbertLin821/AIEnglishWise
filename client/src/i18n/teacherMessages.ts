import { workspaceVi } from './teacher/workspaceVi';
import { classesMessages } from './teacher/classes';
import { examMessages } from './teacher/exams';
import { questionMessages } from './teacher/questions';
import { resultMessages } from './teacher/results';
import { accountMessages } from './teacher/accounts';
import { studentResultMessages } from './teacher/studentResult';
import { systemMessages } from './teacher/system';
import { aiQueueMessages } from './teacher/aiQueue';
import { corpusMessages } from './teacher/corpus';

export type TeacherLocale = 'zh-TW' | 'en';

export const TEACHER_LOCALE_STORAGE_KEY = 'writewise-teacher-locale';

const coreMessages = {
  'zh-TW': {
    header: {
      home: '首頁',
      teacherLogin: '管理登入',
      teacherPortal: '管理端',
      logout: '登出',
    },
    nav: {
      overview: '主頁',
      cheat: '考場異常監控',
      menu: '功能選單',
    },
    classSort: {
      aria: '班級排序',
      nameAsc: '筆劃/英數 A→Z',
      nameDesc: '筆劃/英數 Z→A',
      createdDesc: '最新建立',
      createdAsc: '最早建立',
    },
    login: {
      title: '管理登入',
      subtitle: '請輸入帳號與密碼',
      email: '電子郵件',
      emailPlaceholder: '請輸入帳號',
      password: '密碼',
      passwordPlaceholder: '請輸入密碼',
      submit: '登入',
      forgot: '忘記密碼？',
      error: '帳號或密碼錯誤',
      sessionExpired: '登入已過期或無效，請重新登入。',
      forbidden: '目前帳號權限不足，請使用具教師或管理員身分之帳號登入。',
    },
    forgot: {
      title: '忘記密碼',
      subtitle: '請輸入註冊信箱以接收 6 位數驗證碼。',
      submit: '發送驗證碼',
      back: '返回登入',
      remember: '想起來了？返回登入',
      error: '發生錯誤，請稍後再試',
      checkInbox: '請查看信箱並輸入 6 位數驗證碼完成重設。',
      goReset: '前往重設密碼',
    },
    reset: {
      title: '重設密碼',
      subtitle: '請輸入信箱、6 位數驗證碼與新密碼。',
      token: '6 位數驗證碼',
      tokenPlaceholder: '輸入 6 位數驗證碼',
      newPassword: '新密碼',
      newPasswordPlaceholder: '請輸入新密碼',
      confirmPassword: '確認新密碼',
      confirmPasswordPlaceholder: '再次輸入新密碼',
      submit: '更新密碼',
      successRedirect: '即將在 3 秒後跳轉至登入頁面…',
      loginNow: '立即登入',
      mismatch: '兩次輸入的密碼不一致',
      tooShort: '密碼長度至少需要 8 個字元',
      invalid: '驗證碼無效或已過期',
    },
    dashboard: {
      activeSessions: '目前作答人數',
      activeSessionsHint: '正在作答中的學生場次',
      pendingAlerts: '待處理異常',
      pendingAlertsHint: '請見監控面板',
      submissions: '今日交卷數量',
      submissionsHint: '',
      incompleteScores: '成績未完成',
      incompleteScoresHint: '待評分 {{awaiting}}／待複閱 {{review}}',
      logs: '系統日誌',
      logsEmpty: '暫無最新日誌',
      changePassword: '修改我的密碼',
      currentPassword: '目前密碼',
      newPassword: '新密碼',
      confirmPassword: '確認新密碼',
      savePassword: '更新密碼',
      savingPassword: '更新中…',
      passwordTooShort: '新密碼至少須 8 個字元',
      passwordMismatch: '兩次輸入的新密碼不一致',
      passwordUpdated: '密碼已更新',
      passwordUpdateFailed: '密碼更新失敗',
    },
    cheat: {
      title: '防弊即時監控',
      subtitle: '此處將顯示學生在考試中發生的異常操作。',
      empty: '目前無待處理的異常事件',
      unlock: '解除封鎖並恢復考試',
      terminate: '強制結束考試',
      processing: '處理中',
      showingPartial: '目前顯示前 {{shown}} / {{total}} 筆待處理警報',
      resolveFailed: '操作失敗',
      exam: '考卷',
      abnormalPrefix: '異常',
      tabSwitch: '切換分頁',
      windowBlur: '視窗失焦',
      exitFullscreen: '退出全螢幕',
      browserBack: '瀏覽器返回',
      grammarExtension: '偵測到文法外掛',
      chineseInput: '輸入中文',
      unknown: '異常操作',
      pending: '待處理',
      warningRecord: '警告紀錄',
      unlocked: '已解鎖',
      terminated: '已強制結束',
      recentTitle: '最近已處理／警告紀錄',
      recentHint: '包含警告、已解鎖、已強制結束的紀錄，避免處理後看不到原因。',
      recentEmpty: '目前沒有最近紀錄',
      handledBy: '處理者',
      wadminTabPending: '待處理',
      wadminTabHistory: '處理紀錄',
      wadminTabsLabel: '異常紀錄檢視',
      wadminStudent: '學生',
      wadminEvent: '異常類型',
      wadminStatus: '狀態',
      wadminTime: '發生時間',
      wadminActions: '操作',
      wadminRowMenu: '{{name}} 的操作',
      wadminResume: '恢復考試',
      wadminLoading: '正在載入異常紀錄',
      wadminEmptyTitle: '目前沒有待處理的異常',
      wadminEmptyText: '學生在考試中切換分頁、離開全螢幕時，會即時列在這裡等你處理。',
      wadminHistoryEmptyTitle: '還沒有處理紀錄',
      wadminHistoryEmptyText: '警告、已解鎖與已強制結束的紀錄會列在這裡。',
      wadminUnlockMessage: '{{name}}（{{studentId}}）會回到「{{exam}}」繼續作答。',
      wadminTerminateMessage: '{{name}}（{{studentId}}）的「{{exam}}」會立刻結束，成績以 0 分計算，無法復原。',
    },
  },
  en: {
    header: {
      home: 'Home',
      teacherLogin: 'Management sign in',
      teacherPortal: 'Dashboard',
      logout: 'Sign Out',
    },
    nav: {
      overview: 'Dashboard',
      cheat: 'Cheat Monitor',
      menu: 'Menu',
    },
    classSort: {
      aria: 'Class sorting',
      nameAsc: 'Name A→Z',
      nameDesc: 'Name Z→A',
      createdDesc: 'Newest first',
      createdAsc: 'Oldest first',
    },
    login: {
      title: 'Management sign in',
      subtitle: 'Enter your account and password.',
      email: 'Email',
      emailPlaceholder: 'Enter your account',
      password: 'Password',
      passwordPlaceholder: 'Enter your password',
      submit: 'Sign in',
      forgot: 'Forgot password?',
      error: 'Incorrect email or password',
      sessionExpired: 'Your session expired or is invalid. Please sign in again.',
      forbidden: 'This account does not have access. Please use a teacher or admin account.',
    },
    forgot: {
      title: 'Forgot password',
      subtitle: 'Enter your email to receive a 6-digit verification code.',
      submit: 'Send verification code',
      back: 'Back to sign in',
      remember: 'Remembered it? Back to sign in',
      error: 'Something went wrong. Please try again later.',
      checkInbox: 'Check your inbox and enter the 6-digit code to reset your password.',
      goReset: 'Go to reset password',
    },
    reset: {
      title: 'Reset password',
      subtitle: 'Enter your email, 6-digit code, and new password.',
      token: '6-digit code',
      tokenPlaceholder: 'Enter the 6-digit code',
      newPassword: 'New password',
      newPasswordPlaceholder: 'Enter a new password',
      confirmPassword: 'Confirm new password',
      confirmPasswordPlaceholder: 'Enter the new password again',
      submit: 'Update password',
      successRedirect: 'Redirecting to sign in in 3 seconds…',
      loginNow: 'Sign in now',
      mismatch: 'The passwords do not match.',
      tooShort: 'The password must be at least 8 characters long.',
      invalid: 'The verification code is invalid or expired.',
    },
    dashboard: {
      activeSessions: 'Active test takers',
      activeSessionsHint: 'Students currently working on exams',
      pendingAlerts: 'Pending alerts',
      pendingAlertsHint: 'See the monitor panel',
      submissions: 'Submissions today',
      submissionsHint: '',
      incompleteScores: 'Scoring pending',
      incompleteScoresHint: 'Awaiting {{awaiting}} / Review {{review}}',
      logs: 'System log',
      logsEmpty: 'No recent logs',
      changePassword: 'Change my password',
      currentPassword: 'Current password',
      newPassword: 'New password',
      confirmPassword: 'Confirm new password',
      savePassword: 'Update password',
      savingPassword: 'Updating…',
      passwordTooShort: 'Your new password must contain at least 8 characters.',
      passwordMismatch: 'The new passwords do not match.',
      passwordUpdated: 'Password updated.',
      passwordUpdateFailed: 'Password update failed.',
    },
    cheat: {
      title: 'Live cheat monitor',
      subtitle: 'This panel shows unusual student actions during exams.',
      empty: 'No pending alerts right now.',
      unlock: 'Resume exam',
      terminate: 'Force finish exam',
      processing: 'Processing',
      showingPartial: 'Showing the first {{shown}} / {{total}} pending alerts',
      resolveFailed: 'Action failed',
      exam: 'Exam',
      abnormalPrefix: 'Alert',
      tabSwitch: 'Tab switch',
      windowBlur: 'Window blur',
      exitFullscreen: 'Exit fullscreen',
      browserBack: 'Browser back',
      grammarExtension: 'Grammar extension detected',
      chineseInput: 'Chinese input',
      unknown: 'Unusual action',
      pending: 'Pending',
      warningRecord: 'Warning',
      unlocked: 'Resumed',
      terminated: 'Terminated',
      recentTitle: 'Recent records',
      recentHint: 'Includes warnings, resumed records, and terminated exams, so the reason stays visible after you act.',
      recentEmpty: 'No recent records',
      handledBy: 'Handled by',
      wadminTabPending: 'Pending',
      wadminTabHistory: 'History',
      wadminTabsLabel: 'Incident views',
      wadminStudent: 'Student',
      wadminEvent: 'Incident',
      wadminStatus: 'Status',
      wadminTime: 'Time',
      wadminActions: 'Actions',
      wadminRowMenu: 'Actions for {{name}}',
      wadminResume: 'Resume exam',
      wadminLoading: 'Loading incidents',
      wadminEmptyTitle: 'No incidents to handle',
      wadminEmptyText: 'When a student switches tabs or leaves full screen during an exam, it is listed here right away.',
      wadminHistoryEmptyTitle: 'No records yet',
      wadminHistoryEmptyText: 'Warnings, resumed exams and terminated exams are listed here.',
      wadminUnlockMessage: '{{name}} ({{studentId}}) goes back to "{{exam}}" and continues writing.',
      wadminTerminateMessage: '"{{exam}}" ends now for {{name}} ({{studentId}}) and is scored 0. This cannot be undone.',
    },
  },
} as const;

/**
 * 完整訊息樹 = 核心訊息（header/nav/login/dashboard/cheat…）
 * ＋ 各頁面 namespace（classes/exams/questions/results/accounts…）。
 *
 * 每個 namespace 檔案都是 `{ 'zh-TW': {...}, en: {...} }` 的形狀，
 * 合併後以 `t('classes.title')` 這類路徑取用。
 */
export const teacherMessages = {
  'zh-TW': {
    ...coreMessages['zh-TW'],
    classes: classesMessages['zh-TW'],
    exams: examMessages['zh-TW'],
    questions: questionMessages['zh-TW'],
    results: resultMessages['zh-TW'],
    accounts: accountMessages['zh-TW'],
    studentResult: studentResultMessages['zh-TW'],
    system: systemMessages['zh-TW'],
    aiQueue: aiQueueMessages['zh-TW'],
    corpus: corpusMessages['zh-TW'],
  },
  en: {
    ...coreMessages.en,
    classes: classesMessages.en,
    exams: examMessages.en,
    questions: questionMessages.en,
    results: resultMessages.en,
    accounts: accountMessages.en,
    studentResult: studentResultMessages.en,
    system: systemMessages.en,
    aiQueue: aiQueueMessages.en,
    corpus: corpusMessages.en,
  },
};

type MessageTree = Record<string, unknown>;

function getByPath(obj: MessageTree, path: string): string {
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur && typeof cur === 'object' && part in (cur as object)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return path;
    }
  }
  return typeof cur === 'string' ? cur : path;
}

export function getTeacherString(
  locale: TeacherLocale | 'vi',
  path: string,
  vars?: Record<string, string | number>,
) {
  const split = path.lastIndexOf('.');
  let result = locale === 'vi'
    ? workspaceVi[path.slice(0, split)]?.[path.slice(split + 1)] ?? getByPath(teacherMessages.en, path)
    : getByPath(teacherMessages[locale], path);
  if (vars) {
    result = result.replace(/\{\{(\w+)\}\}/g, (_, key) => {
      const value = vars[key];
      return value === undefined || value === null ? '' : String(value);
    });
  }
  return result;
}
