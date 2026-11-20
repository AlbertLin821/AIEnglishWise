import type { TeacherNamespace } from './types';

/**
 * AI 批改佇列監控頁面的文案（AiQueueMonitor.tsx）。
 */
export const aiQueueMessages = {
  'zh-TW': {
    title: 'AI 批改進度',
    loadFailed: '佇列載入失敗，將自動重試。先前資料保留，不代表目前已清空。',
    statusLabel: '狀態',
    total: '總筆數',
    queued: '排隊中',
    grading: 'AI 批改中',
    state: {
      grading: 'AI 批改中',
      queued: '排隊中',
      idle: '等待同步',
    },
    waitMinutes: '約 {{minutes}} 分鐘',
    position: '序位',
    estimatedWait: '預估等待',
    class: '班級',
    studentId: '學號',
    student: '學生',
    exam: '考卷',
    question: '題目',
    questionNumber: '第 {{n}} 題',
    empty: '目前沒有 AI 批改佇列。',
  },
  en: {
    title: 'AI queue',
    loadFailed: 'Queue could not load and will retry automatically. Retained data does not mean the current queue is empty.',
    statusLabel: 'Status',
    total: 'Total',
    queued: 'Queued',
    grading: 'AI grading',
    state: {
      grading: 'AI grading',
      queued: 'Queued',
      idle: 'Waiting to sync',
    },
    waitMinutes: 'About {{minutes}} min',
    position: 'Position',
    estimatedWait: 'Est. wait',
    class: 'Class',
    studentId: 'Student ID',
    student: 'Student',
    exam: 'Exam',
    question: 'Question',
    questionNumber: 'Q{{n}}',
    empty: 'The AI grading queue is empty.',
  },
} satisfies TeacherNamespace;
