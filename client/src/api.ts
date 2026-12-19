import axios, { type AxiosRequestConfig, type AxiosResponse } from 'axios';
import { sortClassesByName } from './utils/classSort';
import { clearRejectedSession } from './utils/rejectedSession';
import { LOGIN_URL, renewWritingToken } from './accountsSession';
import { readOnlyAwareError } from './readOnlyAccess';
import type { WritingQuestionType } from './utils/writingQuestionMeta';
import type { Scores } from './utils/efl';

/**
 * REST 使用 `${origin}/api`，Socket.IO 使用 `${origin}/cheat`。
 * `.env` 可能寫成 `http://localhost:3000` 或誤帶 `/api` 後綴，需正規化避免 `/api/api`。
 */
export function normalizeServerOrigin(raw: string | undefined): string {
  const browserOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const fallback =
    raw === undefined || raw === null || String(raw).trim() === ''
      ? browserOrigin
      : raw;
  const trimmed = String(fallback)
    .trim()
    .replace(/\/$/, '');
  const withoutApi = trimmed.replace(/\/api\/?$/, '');
  if (
    typeof window !== 'undefined' &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(withoutApi) &&
    !/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname)
  ) {
    return browserOrigin;
  }
  if (withoutApi) {
    return withoutApi;
  }
  return browserOrigin;
}

export function getServerOrigin(): string {
  return normalizeServerOrigin(import.meta.env.VITE_API_URL);
}

const api = axios.create({
  baseURL: `${getServerOrigin()}/api`,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

type CachedResponse = AxiosResponse<any>;
type CacheEntry = {
  response?: CachedResponse;
  timestamp: number;
  promise?: Promise<CachedResponse>;
};

const GET_CACHE_TTL_MS = 45_000;
const getCache = new Map<string, CacheEntry>();

function stableParams(params: unknown): string {
  if (!params || typeof params !== 'object') return '';
  const entries = Object.entries(params as Record<string, unknown>)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(entries);
}

/** Student-role APIs must not send a leftover teacher JWT (would 403). */
function isStudentScopedApi(url: string): boolean {
  const path = String(url || '').split('?')[0];
  return (
    // Teacher GET /students/:id is teacher-scoped; only exam subpaths are student-scoped.
    /^\/students\/\d+\/exams(\/|$)/.test(path) ||
    /^\/exams\/\d+\/start$/.test(path) ||
    /^\/exams\/\d+\/practice\//.test(path) ||
    /^\/exams\/sessions\//.test(path) ||
    /^\/writing\/sessions\//.test(path) ||
    /^\/cheat\/report/.test(path)
  );
}

function resolveAuthToken(requestUrl = ''): string {
  const teacherToken = localStorage.getItem('token') ?? '';
  const studentToken = localStorage.getItem('studentToken') ?? '';
  const pathname =
    typeof window !== 'undefined' ? window.location.pathname : '';
  const onStudentPage = pathname.startsWith('/student');
  const onTeacherPage = pathname.startsWith('/teacher');

  // Page context wins: teacher UI must keep teacher JWT even if studentToken exists.
  if (onTeacherPage) {
    return teacherToken || studentToken;
  }
  if (isStudentScopedApi(requestUrl) || onStudentPage) {
    return studentToken || teacherToken;
  }
  return teacherToken || studentToken;
}

function getCacheKey(url: string, config?: AxiosRequestConfig): string {
  const token = resolveAuthToken(url);
  return `${token}|${url}|${stableParams(config?.params)}`;
}

function cachedGet(url: string, config?: AxiosRequestConfig, ttlMs = GET_CACHE_TTL_MS) {
  const key = getCacheKey(url, config);
  const cached = getCache.get(key);
  const now = Date.now();

  if (cached?.response && now - cached.timestamp < ttlMs) {
    return Promise.resolve(cached.response);
  }

  if (cached?.promise) {
    return cached.promise;
  }

  const request = api.get(url, config).then((response) => {
    getCache.set(key, { response, timestamp: Date.now() });
    return response;
  }).catch((error) => {
    if (cached?.response) {
      getCache.set(key, { response: cached.response, timestamp: cached.timestamp });
    } else {
      getCache.delete(key);
    }
    throw error;
  });

  getCache.set(key, { ...cached, promise: request, timestamp: cached?.timestamp ?? now });
  return request;
}

function invalidateGetCache(pathIncludes: string[]) {
  for (const key of getCache.keys()) {
    if (pathIncludes.some((path) => key.includes(path))) {
      getCache.delete(key);
    }
  }
}

// Attach JWT: student pages / student-scoped APIs prefer studentToken
api.interceptors.request.use((config) => {
  const token = resolveAuthToken(String(config.url ?? ''));
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const status = err.response?.status;
    // Do not hard-redirect on 403: resource-level forbidden (e.g. one student)
    // must be handled by the page so teachers are not kicked to login/home.
    if (status === 401) {
      const config = err.config as (AxiosRequestConfig & { _renewed?: boolean }) | undefined;
      const sent = String(config?.headers?.Authorization ?? '').replace(/^Bearer\s+/i, '');
      // One silent renewal through the account center cookie, then replay the request.
      if (config && !config._renewed && sent) {
        const renewed = await renewWritingToken();
        if (renewed) {
          config._renewed = true;
          config.headers = { ...(config.headers as Record<string, unknown>), Authorization: `Bearer ${renewed}` } as never;
          return api.request(config);
        }
      }
      const expired = clearRejectedSession(sent, localStorage);
      if (expired === 'teacher' && window.location.pathname.startsWith('/teacher')) {
        window.location.href = LOGIN_URL;
      }
    }
    return Promise.reject(readOnlyAwareError(err));
  },
);
// Sign in, password reset and sign out live in the account center, see accountsSession.ts.
// Teachers
export const teachersApi = {
  getProfile: () => cachedGet('/teachers/me'),
  getAll: () => cachedGet('/teachers'),
  create: (data: { email: string; password: string; name: string; role?: string; provisionRequestId?: string }) =>
    api.post('/teachers', data).then((res) => {
      invalidateGetCache(['/teachers', '/dashboard']);
      return res;
    }),
  bulkImport: (teachers: { email: string; password: string; name: string; role?: string }[]) =>
    api.post('/teachers/import', { teachers }, { timeout: 120_000 }).then((res) => {
      invalidateGetCache(['/teachers', '/dashboard']);
      return res;
    }),
  // TODO(task 9): the account center has no admin reset for staff passwords yet, so this route is gone server side.
  updatePassword: (id: number, password: string) =>
    api.patch(`/teachers/${id}/password`, { password }),
  grantCredits: (id: number, amount: number, requestId: string) =>
    api.post(`/teachers/${id}/credits`, { amount, requestId }).then(res => {
      invalidateGetCache(['/teachers']);
      return res;
    }),
  updateRole: (id: number, role: 'teacher' | 'admin') =>
    api.patch(`/teachers/${id}/role`, { role }).then((res) => {
      invalidateGetCache(['/teachers', '/dashboard']);
      return res;
    }),
  delete: (id: number) => api.delete(`/teachers/${id}`).then((res) => {
    invalidateGetCache(['/teachers', '/dashboard']);
    return res;
  }),
};

// Classes
export const classesApi = {
  getHistoryOptions: () => cachedGet('/classes/options', { params: { includeDeleted: true } }),
  getAll: () => cachedGet('/classes').then((res) => ({
    ...res,
    data: Array.isArray(res.data) ? sortClassesByName(res.data) : res.data,
  })),
  getOptions: () => cachedGet('/classes/options').then((res) => ({
    ...res,
    data: Array.isArray(res.data) ? sortClassesByName(res.data) : res.data,
  })),
  getById: (id: number) => cachedGet(`/classes/${id}`),
  getStats: (id: number) => cachedGet(`/classes/${id}/stats`),
  create: (data: { name: string; description?: string; teacherEmail?:string; assistantEmails?:string[]; students?:string[] }) => api.post('/classes', data).then((res) => {
    invalidateGetCache(['/classes', '/students', '/exams', '/dashboard']);
    return res;
  }),
  bulkImport: (classes: { name: string; description?: string }[]) =>
    api.post('/classes/import', { classes }, { timeout: 120_000 }).then((res) => {
      invalidateGetCache(['/classes', '/students', '/exams', '/dashboard']);
      return res;
    }),
  update: (id: number, data: any) => api.put(`/classes/${id}`, data).then((res) => {
    invalidateGetCache(['/classes', '/students', '/exams', '/dashboard']);
    return res;
  }),
  delete: (id: number, deleteStudents = false) => api.delete(`/classes/${id}`, { params: { deleteStudents } }).then((res) => {
    invalidateGetCache(['/classes', '/students', '/exams', '/dashboard']);
    return res;
  }),
  clearStudents: (id: number, deleteStudentRecords = false) =>
    api.post(`/classes/${id}/clear-students`, { deleteStudentRecords }).then((res) => {
      invalidateGetCache(['/classes', '/students', '/dashboard']);
      return res;
    }),
  addTeacher: (classId: number, teacherId: number, role: 'owner' | 'member' = 'member') =>
    api.post(`/classes/${classId}/teachers`, { teacherId, role }).then((res) => {
      invalidateGetCache(['/classes', '/teachers']);
      return res;
    }),
  removeTeacher: (classId: number, teacherId: number) =>
    api.delete(`/classes/${classId}/teachers/${teacherId}`).then((res) => {
      invalidateGetCache(['/classes', '/teachers']);
      return res;
    }),
};

// Students
export const studentsApi = {
  directory: (q:string,page:number) => api.get('/students/directory',{params:{q,page}}),
  /** 管理員：未帶 classId 時為全校列表（分頁） */
  getAll: (page?: number, limit?: number) =>
    cachedGet('/students', { params: { page, limit } }),
  getByClass: (classId: number) => cachedGet(`/students`, { params: { classId } }),
  getById: (id: number) => cachedGet(`/students/${id}`),
  getExams: (id: number) => cachedGet(`/students/${id}/exams`, undefined, 20_000),
  getExamPreview: (id: number, examId: number) => cachedGet(`/students/${id}/exams/${examId}`, undefined, 20_000),
  getExamResult: (id: number, examId: number, sessionId?: number) =>
    api.get(`/students/${id}/exams/${examId}/result`, { params: { sessionId } }),
  getExamHistory: (id: number, examId: number, sessionId?: number) =>
    api.get(`/students/${id}/exams/${examId}/history`, { params: { sessionId } }),
  bulkImport: (
    students: { studentId: string; name: string; schoolName: string; initialPassword: string }[],
    classId: number,
    importSessionId?: string,
    config?: AxiosRequestConfig,
  ) =>
    api.post('/students/import', { students, classId, importSessionId }, config).then((res) => {
      invalidateGetCache(['/students', '/classes', '/dashboard']);
      return res;
    }),
  resetPasswords: (classId: number, studentIds: number[], passwords: string[]) =>
    api.post('/students/reset-passwords', { classId, studentIds, passwords }),
  cancelBulkImport: (importSessionId: string) => api.post('/students/import/cancel', { importSessionId }),
  create: (data: any) => api.post('/students', data).then((res) => {
    invalidateGetCache(['/students', '/classes', '/dashboard']);
    return res;
  }),
  update: (id: number, data: any) => api.put(`/students/${id}`, data).then((res) => {
    invalidateGetCache(['/students', '/classes', '/dashboard']);
    return res;
  }),
  delete: (id: number, classId?: number) => api.delete(`/students/${id}`, { params: { classId } }).then((res) => {
    invalidateGetCache(['/students', '/classes', '/dashboard']);
    return res;
  }),
};

// Exams
export const examsApi = {
  getAll: (classId?: number) =>
    cachedGet('/exams', { params: classId ? { classId } : {} }),
  getOptions: (classId?: number) =>
    cachedGet('/exams/options', { params: classId ? { classId } : {} }),
  getById: (id: number) => cachedGet(`/exams/${id}`),
  create: (data: any) => api.post('/exams', data).then((res) => {
    invalidateGetCache(['/exams', '/classes', '/students', '/dashboard']);
    return res;
  }),
  update: (id: number, data: any) => api.put(`/exams/${id}`, data).then((res) => {
    invalidateGetCache(['/exams', '/classes', '/students', '/dashboard']);
    return res;
  }),
  delete: (id: number) => api.delete(`/exams/${id}`).then((res) => {
    invalidateGetCache(['/exams', '/classes', '/students', '/dashboard']);
    return res;
  }),
  copy: (id: number, input?: { classIds: number[]; schoolName: string; folderName: string; requestId: string }) => api.post(`/exams/${id}/copy`, input ?? {}).then((res) => {
    invalidateGetCache(['/exams', '/classes', '/students', '/dashboard']);
    return res;
  }),
  publish: (id: number) => api.post(`/exams/${id}/publish`).then((res) => {
    invalidateGetCache(['/exams', '/students', '/dashboard']);
    return res;
  }),
  unpublish: (id: number) => api.post(`/exams/${id}/unpublish`).then((res) => {
    invalidateGetCache(['/exams', '/students', '/dashboard']);
    return res;
  }),
  start: (examId: number, studentId: number, classId?: number) =>
    api.post(`/exams/${examId}/start`, { studentId, classId }).then((res) => {
      invalidateGetCache(['/students', '/exams/results', '/dashboard']);
      return res;
    }),
  startPractice: (examId: number, classId?: number) =>
    api.post(`/exams/${examId}/practice/start`, { classId }).then((res) => {
      invalidateGetCache(['/students', '/exams/results', '/dashboard']);
      return res;
    }),
  startNewRun: (examId: number, requestId: string, classId?: number) =>
    api.post(`/exams/${examId}/runs`, { requestId, classId }).then(res => {
      invalidateGetCache(['/students', '/exams/results', '/dashboard']);
      return res;
    }),
  submitAnswer: (
    sessionId: number,
    questionId: number,
    content: string,
    metrics?: { writingDurationSeconds?: number; timeSpentSeconds?: number; wordCount?: number },
  ) =>
    api.post(`/exams/sessions/${sessionId}/answer`, { questionId, content, ...metrics }, { timeout: 15_000 }),
  submitTelemetry: (
    sessionId: number,
    payload: {
      events?: unknown[];
      snapshots?: unknown[];
      aiUsages?: unknown[];
    },
    options?: { keepalive?: boolean },
  ) => {
    if (options?.keepalive) {
      const token = resolveAuthToken(`/exams/sessions/${sessionId}/telemetry`);
      return fetch(`${getServerOrigin()}/api/exams/sessions/${sessionId}/telemetry`, {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      }).then(async (response) => {
        if (!response.ok) {
          throw new Error(`telemetry ${response.status}`);
        }
        return response.json();
      });
    }
    return api.post(`/exams/sessions/${sessionId}/telemetry`, payload, { timeout: 15_000 });
  },
  submit: (
    sessionId: number,
    answers?: Array<{
      questionId: number;
      content: string;
      writingDurationSeconds?: number;
      wordCount?: number;
    }>,
  ) =>
    api.post(`/exams/sessions/${sessionId}/submit`, answers ? { answers } : undefined, { timeout: 30_000 }).then((res) => {
      invalidateGetCache(['/students', '/exams/results', '/dashboard']);
      return res;
    }),
  getResults: (classId?: number | null, examId?: number | null, date?: string, history: 'current' | 'all' = 'current', attemptNo?: number) =>
    cachedGet('/exams/results', { params: { history, ...(attemptNo ? { attemptNo } : {}), ...(classId ? { classId } : {}), ...(examId ? { examId } : {}), ...(date ? { date } : {}) } }, 20_000),
};

// Questions
export type PracticeQuestionDraft = {
  content: string;
  directions?: string;
  writingPoints?: string;
  suggestedWordCount?: string;
  word1?: string;
  word2?: string;
  emailTo?: string;
  emailSubject?: string;
  student1Name?: string;
  student1Response?: string;
  student2Name?: string;
  student2Response?: string;
  hints: string[];
};

type PracticeQuestionRequest = {
  type: WritingQuestionType;
  level: string;
  keywords?: string;
  documentText?: string;
  images?: string[];
  attachImage?: boolean;
};

function uploadQuestionImage(fileName: string, mimeType: string, data: string, examId?: number, signal?: AbortSignal) {
  return api.post<{ imageUrl: string }>('/questions/image', {
    fileName, mimeType, data, ...(examId ? { examId } : {}),
  }, { signal });
}

export const questionsApi = {
  getByExam: (examId: number) => cachedGet(`/questions/exam/${examId}`),
  generatePractice: (examId: number, data: PracticeQuestionRequest, signal: AbortSignal) =>
    api.post<{ draft: PracticeQuestionDraft; model: string; promptVersion: string }>(
      `/questions/exam/${examId}/generate`, data, { signal, timeout: 120_000 },
    ),
  attachPracticeImage: (examId: number, jpeg: string, signal: AbortSignal) =>
    uploadQuestionImage('practice.jpg', 'image/jpeg', jpeg, examId, signal),
  uploadImage: (file: File, examId?: number) =>
    new Promise<{ data: { imageUrl: string } }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        uploadQuestionImage(file.name, file.type, String(reader.result ?? ''), examId).then(resolve).catch(reject);
      };
      reader.onerror = () => reject(new Error('圖片讀取失敗'));
      reader.readAsDataURL(file);
    }),
  create: (examId: number, data: any) => api.post(`/questions/exam/${examId}`, data).then((res) => {
    invalidateGetCache(['/questions', '/exams']);
    return res;
  }),
  bulkCreate: (examId: number, questions: any[]) =>
    api.post(`/questions/exam/${examId}/bulk`, { questions }).then((res) => {
      invalidateGetCache(['/questions', '/exams']);
      return res;
    }),
  update: (id: number, data: any) => api.put(`/questions/${id}`, data).then((res) => {
    invalidateGetCache(['/questions', '/exams']);
    return res;
  }),
  delete: (id: number) => api.delete(`/questions/${id}`).then((res) => {
    invalidateGetCache(['/questions', '/exams']);
    return res;
  }),
};

// Scoring
export const scoringApi = {
  getQueueOverview: () => cachedGet('/scoring/queue/overview', undefined, 5_000),
  scoreSession: (sessionId: number) => api.post(`/scoring/session/${sessionId}`).then((res) => {
    invalidateGetCache(['/students', '/exams/results', '/dashboard']);
    return res;
  }),
  batchEssayGrade: (examId: number, classId: number) =>
    api.post(`/scoring/exams/${examId}/batch-essay-grade`, { classId }).then((res) => {
      invalidateGetCache(['/students', '/exams/results', '/dashboard']);
      return res;
    }),
  manualGradeAnswer: (answerId: number, body: { aiScore: number; aiFeedback?: string }) =>
    api.patch(`/scoring/answers/${answerId}`, body).then((res) => {
      invalidateGetCache(['/students', '/exams/results', '/dashboard']);
      return res;
    }),
};

export const writingApi = {
  activities: (sessionId: number) => api.get(`/writing/sessions/${sessionId}/activities`),
  activityReview: (sessionId: number) => api.get(`/writing/sessions/${sessionId}/activities/review`),
  myScaffoldHistory: () => api.get('/writing/practice/scaffold-history'),
  studentScaffoldHistory: (studentId: number) => api.get(`/writing/students/${studentId}/scaffold-history`),
  reviewActivity: (sessionId: number, questionId: number, decision: { reason: string; scores?: Scores }) =>
    api.post(`/writing/sessions/${sessionId}/questions/${questionId}/activity/review`, decision).then(response => {
      invalidateGetCache(['/students', '/exams/results']);
      return response;
    }),
  previewActivity: (sessionId: number, questionId: number) =>
    api.post(`/writing/sessions/${sessionId}/questions/${questionId}/activity/preview`, {}, { timeout: 120_000 }),
  completeActivity: (sessionId: number, questionId: number, content: string) =>
    api.post(`/writing/sessions/${sessionId}/questions/${questionId}/activity`, { content }, { timeout: 200_000 }),
  revisionState: (sessionId: number, questionId: number) =>
    api.get(`/writing/sessions/${sessionId}/questions/${questionId}/ai-revisions`),
  aiRevision: (sessionId: number, questionId: number, content: string, requestId: string) =>
    api.post(`/writing/sessions/${sessionId}/questions/${questionId}/ai-revision`, { content, requestId }, { timeout: 120_000 }),
  aiScore: (sessionId: number, questionId: number, content: string) =>
    api.post(`/writing/sessions/${sessionId}/questions/${questionId}/ai-score`, { content }, { timeout: 120_000 }),
  adoptSuggestion: (sessionId: number, usageLogId: number) =>
    api.post(`/writing/sessions/${sessionId}/ai-usage/${usageLogId}/adopt`),
  getMetrics: (studentId: number, examId: number) =>
    cachedGet(`/writing/students/${studentId}/exams/${examId}/metrics`, undefined, 10_000),
  exportMetricsCsv: (studentId: number, examId: number) =>
    api.get(`/writing/students/${studentId}/exams/${examId}/metrics/export`, {
      responseType: 'blob',
    }),
  /** 依考卷匯出整班／全考卷研究指標 CSV（可選 classId） */
  exportExamMetricsCsv: (examId: number, classId?: number | null, date?: string, history: 'current' | 'all' = 'current', attemptNo?: number) =>
    api.get(`/writing/exams/${examId}/metrics/export`, {
      params: { history, ...(attemptNo ? { attemptNo } : {}), ...(classId != null ? { classId } : {}), ...(date ? { date } : {}) },
      responseType: 'blob',
    }),
  /** 依考卷匯出完整原始 log（事件／快照／AI 使用） */
  exportExamRawLogCsv: (examId: number, classId?: number | null, date?: string, history: 'current' | 'all' = 'current', attemptNo?: number) =>
    api.get(`/writing/exams/${examId}/raw-log/export`, {
      params: { history, ...(attemptNo ? { attemptNo } : {}), ...(classId != null ? { classId } : {}), ...(date ? { date } : {}) },
      responseType: 'blob',
    }),
};

export const reviewApi = {
  requestExamReview: (studentId: number, examId: number, sessionId?: number) =>
    api.post(`/students/${studentId}/exams/${examId}/review-request`, undefined, { params: { sessionId } }).then((res) => {
      invalidateGetCache(['/students', '/dashboard']);
      return res;
    }),
  resolveExamReview: (studentId: number, examId: number, sessionId?: number) =>
    api.post(`/students/${studentId}/exams/${examId}/review-resolve`, undefined, { params: { sessionId } }).then((res) => {
      invalidateGetCache(['/students', '/dashboard']);
      return res;
    }),
};

export const announcementsApi = {
  getActive: () => cachedGet('/announcements/active', undefined, 30_000),
  getAll: () => cachedGet('/announcements', undefined, 15_000),
  create: (data: { title: string; content: string; isActive?: boolean }) =>
    api.post('/announcements', data).then((res) => {
      invalidateGetCache(['/announcements']);
      return res;
    }),
  update: (id: number, data: { title?: string; content?: string; isActive?: boolean }) =>
    api.put(`/announcements/${id}`, data).then((res) => {
      invalidateGetCache(['/announcements']);
      return res;
    }),
  delete: (id: number) => api.delete(`/announcements/${id}`).then((res) => {
    invalidateGetCache(['/announcements']);
    return res;
  }),
};

// Cheat
export const cheatApi = {
  report: (sessionId: number, eventType: string, details?: unknown) =>
    api.post('/cheat/report', { sessionId, eventType, details }),
  getAlerts: (page?: number, limit?: number, scope?: 'pending' | 'recent') =>
    cachedGet('/cheat/alerts', { params: { page, limit, scope } }, 5_000),
  getSessionLogs: (sessionId: number) => cachedGet(`/cheat/session/${sessionId}`, undefined, 10_000),
  unlock: (logId: number) => api.post(`/cheat/${logId}/unlock`).then((res) => {
    invalidateGetCache(['/cheat', '/dashboard']);
    return res;
  }),
  terminate: (logId: number) => api.post(`/cheat/${logId}/terminate`).then((res) => {
    invalidateGetCache(['/cheat', '/dashboard']);
    return res;
  }),
};

// Dashboard
export const dashboardApi = {
  getStats: () => cachedGet('/dashboard/stats', undefined, 15_000),
  getOverview: () => cachedGet('/adaptive/overview', undefined, 15_000),
  cachedOverview: () => {
    const entry = getCache.get(getCacheKey('/adaptive/overview'));
    return entry && Date.now() - entry.timestamp < 60_000 ? entry.response?.data : undefined;
  },
  refresh: () => invalidateGetCache(['/dashboard/stats', '/adaptive/overview']),
};

export const outcomesApi = {
  dashboard: () => api.get('/writing/outcomes'),
  report: (classId: number, examId: number, questionId?: number) =>
    api.get(`/writing/outcomes/classes/${classId}/exams/${examId}/report`, { params: questionId ? { questionId } : {} }),
  insights: (classId: number, examId: number, questionId?: number) =>
    api.get(`/writing/outcomes/classes/${classId}/exams/${examId}/insights`, { params: questionId ? { questionId } : {}, timeout: 200_000 }),
};

export const corpusApi = {
  search: (sessionId: number, questionId: number, q: string) =>
    api.get(`/writing/sessions/${sessionId}/corpus/search`, { params: { q, questionId } }),
  trial: (q: string) => api.get('/writing/corpus/search', { params: { q } }),
  list: () => api.get('/writing/corpus'),
  get: (id: number) => api.get(`/writing/corpus/${id}`),
  create: (body: { title: string; category?: string; content: string }) => api.post('/writing/corpus', body),
  update: (id: number, body: { title: string; category?: string; content: string }) => api.put(`/writing/corpus/${id}`, body),
  remove: (id: number) => api.delete(`/writing/corpus/${id}`),
};

export default api;
