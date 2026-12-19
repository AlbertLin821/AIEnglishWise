// Keep this import first: it fixes the order of the global stylesheets (see ./styles/global.ts).
import './styles/global';
import { DelayedStatus } from '../../speaking/packages/ui/src/components/PlatformNavigation';
import { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import { StudentLocaleProvider } from './i18n/StudentLocaleContext';
import { TeacherLocaleProvider } from './i18n/TeacherLocaleContext';
import { ToastProvider } from './components/ToastProvider';
import { ConfirmProvider } from './components/ConfirmProvider';
import { SidebarProvider } from './components/SidebarContext';
import { useStudentDocumentLang } from './i18n/useStudentDocumentLang';
import { useTeacherDocumentLang } from './i18n/useTeacherDocumentLang';
import { useEffect } from 'react';

function DocumentLangBridge() {
  const { pathname } = useLocation();
  useStudentDocumentLang(pathname);
  useTeacherDocumentLang(pathname);

  useEffect(() => {
    document.documentElement.setAttribute('translate', 'no');
    document.documentElement.classList.add('notranslate');
    document.body.classList.add('notranslate');
    document.getElementById('root')?.classList.add('notranslate');

    // Only block the context menu inside the exam flow (anti-cheat). Other
    // surfaces keep the browser's native right-click behaviour.
    const isExamSurface = pathname.startsWith('/student/exam/');
    if (!isExamSurface) return;

    const handleContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };

    document.addEventListener('contextmenu', handleContextMenu);
    return () => {
      document.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [pathname]);

  return null;
}

// Lazy-loaded Pages
function ApprovedHomeRedirect() {
  useEffect(() => { window.location.replace('/' + window.location.search + window.location.hash); }, []);
  return <div role="status">正在返回首頁…</div>;
}

const PlatformEntry = lazy(() => import('./pages/PlatformEntry'));
const WritingLoginRedirect = lazy(() => import('./pages/WritingLoginRedirect'));
const StudentPassword = lazy(() => import('./pages/student/StudentPassword'));
const StudentPreferences = lazy(() => import('./pages/student/StudentPreferences'));
const StudentExams = lazy(() => import('./pages/student/StudentExams'));
const StudentExamIntro = lazy(() => import('./pages/student/StudentExamIntro'));
const ExamRoom = lazy(() => import('./pages/student/ExamRoom'));
const WritingPracticeRoom = lazy(() => import('./pages/student/WritingPracticeRoom'));
const StudentPracticeIntro = lazy(() => import('./pages/student/StudentPracticeIntro'));
const ExamResult = lazy(() => import('./pages/student/ExamResult'));
const TeacherDashboard = lazy(() => import('./pages/teacher/TeacherDashboard'));
const ForgotPassword = lazy(() => import('./pages/teacher/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/teacher/ResetPassword'));

function App({ Dashboard = TeacherDashboard }: { Dashboard?: React.ComponentType }) {
  return (
    <BrowserRouter>
      <StudentLocaleProvider>
        <TeacherLocaleProvider>
          <ToastProvider>
          <ConfirmProvider>
          <SidebarProvider>
          <DocumentLangBridge />
          <Suspense fallback={<DelayedStatus><div className="flex items-center justify-center min-h-screen" role="status" aria-live="polite" aria-label="載入中…"><div className="spinner"></div></div></DelayedStatus>}>
          <Routes>
            {/* Public */}
            <Route path="/" element={<ApprovedHomeRedirect />} />
            <Route path="/writing" element={<PlatformEntry writing />} />

            {/* Student */}
            <Route path="/login" element={<WritingLoginRedirect />} />
            <Route path="/writing/login" element={<WritingLoginRedirect />} />
            <Route path="/student/login" element={<WritingLoginRedirect />} />
            <Route path="/student/forgot-password" element={<StudentPassword />} />
            <Route path="/student/change-password" element={<StudentPassword change />} />
            <Route path="/student/preferences" element={<StudentPreferences />} />
            <Route path="/student/exams" element={<StudentExams />} />
            <Route path="/student/exam/:examId/intro" element={<StudentExamIntro />} />
            <Route path="/student/exam/:examId" element={<ExamRoom />} />
            <Route path="/student/practice/:examId/intro" element={<StudentPracticeIntro />} />
            <Route path="/student/practice/:examId" element={<WritingPracticeRoom />} />
            <Route path="/student/result/:examId" element={<ExamResult />} />

            {/* Teacher */}
            <Route path="/teacher/login" element={<WritingLoginRedirect />} />
            <Route path="/teacher/forgot-password" element={<ForgotPassword />} />
            <Route path="/teacher/reset-password" element={<ResetPassword />} />
            <Route path="/teacher/*" element={<Dashboard />} />

            {/* Fallback */}
            <Route path="*" element={<Layout><section className="card missing-page" role="status"><h1>找不到頁面 / Page not found</h1><p className="my-lg">這個網址不存在或已變更。請返回首頁選擇 Writing 或 Speaking。<br />This address is unavailable. Return home to choose Writing or Speaking.</p><Link className="btn btn-primary" to="/">返回首頁 / Home</Link></section></Layout>} />
          </Routes>
          </Suspense>
          </SidebarProvider>
          </ConfirmProvider>
          </ToastProvider>
        </TeacherLocaleProvider>
      </StudentLocaleProvider>
    </BrowserRouter>
  );
}

export default App;
