import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Layout from '../../components/Layout';
import api, { getServerOrigin, announcementsApi, studentsApi } from '../../api';
import { AdaptivePractice } from '../../../../speaking/packages/ui/src/components/AdaptivePractice';
import { PortfolioExport } from '../../../../speaking/packages/ui/src/components/PortfolioExport';
import type { PortfolioData } from '../../../../speaking/packages/shared/src/portfolio';
import { useStudentLocale } from '../../i18n/StudentLocaleContext';
import { getStudentString } from '../../i18n/studentMessages';

interface Exam {
  id: number;
  title: string;
  difficulty: string;
  kind?: string;
  timeLimit: number;
  questionCount: number;
  startTime: string;
  endTime: string;
  sessionStatus: string;
  usedRuns?: number;
  maxRuns?: number;
  canStartNewRun?: boolean;
}

interface Announcement {
  id: number;
  title: string;
  content: string;
  createdAt: string;
}

type ExamZoneTab = 'assessment' | 'practice';

const StudentExams: React.FC = () => {
  const [exams, setExams] = useState<Exam[]>([]);
  const [adaptiveCount, setAdaptiveCount] = useState<number>();
  const [activeTab, setActiveTab] = useState<ExamZoneTab>('assessment');
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcementIndex, setAnnouncementIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [announcementError, setAnnouncementError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [announcementPaused, setAnnouncementPaused] = useState(true);
  const [announcementHovered, setAnnouncementHovered] = useState(false);
  const [announcementFocused, setAnnouncementFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const tabRefs = useRef<Partial<Record<ExamZoneTab, HTMLButtonElement | null>>>({});
  const navigate = useNavigate();
  const { t, locale } = useStudentLocale();

  const studentData = localStorage.getItem('student');
  const student = useMemo(() => {
    try { return studentData ? JSON.parse(studentData) : null; }
    catch { return null; }
  }, [studentData]);

  useEffect(() => {
    if (!student) {
      navigate('/student/login');
      return;
    }

    let cancelled = false;
    const fetchExams = async () => {
      setLoading(true);
      setError('');
      setAnnouncementError(false);
      try {
        const [response, announcementResponse] = await Promise.allSettled([
          studentsApi.getExams(student.id),
          announcementsApi.getActive(),
        ]);
        if (cancelled) return;
        if (response.status === 'fulfilled') setExams(response.value.data);
        else setError(getStudentString(locale, 'exams.errorFetch'));
        if (announcementResponse.status === 'fulfilled') {
          setAnnouncements(Array.isArray(announcementResponse.value.data) ? announcementResponse.value.data : []);
        } else setAnnouncementError(true);
      } catch {
        if (!cancelled) setError(getStudentString(locale, 'exams.errorFetch'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void fetchExams();
    void api.get<{ count: number }>('/adaptive/count').then(({ data }) => {
      if (!cancelled && Number.isInteger(data.count)) setAdaptiveCount(data.count);
    }).catch(() => {
      if (!cancelled) setAdaptiveCount(undefined);
    });
    return () => { cancelled = true; };
  }, [student, navigate, locale, retry]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (announcementIndex > 0 && announcementIndex >= announcements.length) {
      setAnnouncementIndex(0);
    }
  }, [announcements, announcementIndex]);

  useEffect(() => {
    if (announcements.length <= 1 || reducedMotion || announcementPaused || announcementHovered || announcementFocused) return;
    const timer = setInterval(() => {
      setAnnouncementIndex((prev) => (prev + 1) % announcements.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [announcements.length, reducedMotion, announcementPaused, announcementHovered, announcementFocused]);

  const showPrevAnnouncement = () => {
    setAnnouncementPaused(true);
    setAnnouncementIndex((prev) => (prev - 1 + announcements.length) % announcements.length);
  };

  const showNextAnnouncement = () => {
    setAnnouncementPaused(true);
    setAnnouncementIndex((prev) => (prev + 1) % announcements.length);
  };

  const requestFullscreenSilently = () => {
    const el = document.documentElement;
    if (document.fullscreenElement || !el.requestFullscreen) return;
    void el.requestFullscreen().catch(() => {
      /* Browser may deny fullscreen outside a supported gesture. */
    });
  };

  const handleStartExam = (examId: number, sessionStatus: string) => {
    requestFullscreenSilently();
    navigate(sessionStatus === 'in_progress' ? `/student/exam/${examId}` : `/student/exam/${examId}/intro`);
  };

  const handleStartPractice = (examId: number, sessionStatus: string) => {
    navigate(
      sessionStatus === 'in_progress'
        ? `/student/practice/${examId}`
        : `/student/practice/${examId}/intro`,
    );
  };

  const assessmentExams = useMemo(
    () => exams.filter((exam) => exam.kind !== 'practice'),
    [exams],
  );
  const practiceExams = useMemo(
    () => exams.filter((exam) => exam.kind === 'practice'),
    [exams],
  );
  const visibleExams = activeTab === 'assessment' ? assessmentExams : practiceExams;
  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    let next: ExamZoneTab;
    if (event.key === 'Home') next = 'assessment';
    else if (event.key === 'End') next = 'practice';
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') next = activeTab === 'assessment' ? 'practice' : 'assessment';
    else return;
    event.preventDefault();
    setActiveTab(next);
    tabRefs.current[next]?.focus();
  };

  const renderExamCard = (exam: Exam) => (
    <div key={exam.id} className="card flex flex-col justify-between">
      <div>
        <div className="flex justify-between items-center flex-wrap gap-sm mb-md">
          <span className={`badge ${
            exam.difficulty === 'hard' ? 'badge-danger' :
            exam.difficulty === 'medium' ? 'badge-warning' : 'badge-success'
          }`}>
            {exam.difficulty === 'hard' ? t('exams.diffHard') :
             exam.difficulty === 'medium' ? t('exams.diffMedium') : t('exams.diffEasy')}
          </span>
          <span className="text-xs text-secondary">
            {exam.questionCount} {locale === 'en' && exam.questionCount === 1 ? 'question' : t('exams.questions')}
            {exam.kind !== 'practice' ? ` | ${exam.timeLimit} ${t('exams.minutes')}` : ''}
          </span>
        </div>
        <h3 className="mb-sm">{exam.title}</h3>
        {exam.kind === 'practice' ? (
          <span className="badge badge-primary mb-sm">{t('practice.modeLabel')}</span>
        ) : null}
        {exam.kind !== 'practice' ? (
          <div className="text-xs text-secondary mt-md">
            <div>{t('exams.opens')}: {formatDate(exam.startTime)}</div>
            <div>{t('exams.closes')}: {formatDate(exam.endTime)}</div>
          </div>
        ) : null}
      </div>

      <div className="mt-xl">
        {exam.maxRuns && exam.maxRuns > 1 ? <p className="mb-sm text-sm text-secondary">{locale === 'en' ? 'Sessions' : '作答場次'}: {exam.usedRuns ?? 0} / {exam.maxRuns}</p> : null}
        {exam.kind === 'practice' ? (
          exam.sessionStatus === 'submitted' || exam.sessionStatus === 'graded' ? (
            <button className="btn btn-secondary w-full" onClick={() => handleViewResult(exam.id)}>
              {t('exams.done')}
            </button>
          ) : (
            <button
              className="btn btn-primary w-full"
              onClick={() => handleStartPractice(exam.id, exam.sessionStatus)}
            >
              {exam.sessionStatus === 'in_progress' ? t('practice.continue') : t('practice.enter')}
            </button>
          )
        ) : exam.sessionStatus === 'submitted' || exam.sessionStatus === 'graded' ? (
          <button className="btn btn-secondary w-full" onClick={() => handleViewResult(exam.id)}>{t('exams.done')}</button>
        ) : (
          <button
            className="btn btn-primary w-full"
            onClick={() => handleStartExam(exam.id, exam.sessionStatus)}
          >
            {exam.sessionStatus === 'in_progress' ? t('exams.continue') : t('exams.readFirst')}
          </button>
        )}
        {['submitted', 'graded'].includes(exam.sessionStatus) && exam.canStartNewRun && <button className="btn btn-primary w-full mt-sm" onClick={() => navigate(`/student/${exam.kind === 'practice' ? 'practice' : 'exam'}/${exam.id}/intro?newRun=${crypto.randomUUID()}`)}>{locale === 'en' ? 'Start another session' : '再作答一次'}</button>}
      </div>
    </div>
  );

  const handleViewResult = (examId: number) => {
    navigate(`/student/result/${examId}`);
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleString(locale === 'en' ? 'en-US' : 'zh-TW', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  };

  return (
    <Layout>
      <header className={`writing-student-welcome${adaptiveCount && (!exams.length || activeTab === 'practice') ? ' writing-student-welcome--adaptive' : ''}`}>
        <div>
          <h1>{t('exams.greeting', { name: student?.name ?? '' })}</h1>
          <p>{[student?.schoolName, student?.className, student?.studentId].filter(Boolean).join(' · ')}</p>
        </div>
        {!loading && !error && <dl>
          <div><dt>{t('exams.zoneAssessment')}</dt><dd>{assessmentExams.length}</dd></div>
          <div>
            <dt>{adaptiveCount == null ? (locale === 'en' ? 'Standalone practice' : '單次練習') : t('exams.zonePractice')}</dt>
            <dd>{practiceExams.length + (adaptiveCount ?? 0)}</dd>
          </div>
        </dl>}
      </header>

      {announcementError && <div className="alert alert-danger mb-lg" role="alert">
        <p>{locale === 'en' ? 'Announcements could not be loaded.' : '公告載入失敗。'}</p>
        <button type="button" className="btn btn-secondary" disabled={loading} onClick={() => setRetry(value => value + 1)}>{locale === 'en' ? 'Retry' : '重新載入'}</button>
      </div>}
      {announcements.length > 0 && (() => {
        const activeIndex = Math.min(announcementIndex, announcements.length - 1);
        const announcement = announcements[activeIndex];
        const hasMultiple = announcements.length > 1;
        return (
          <div className="announcement-carousel mb-xl"
            onMouseEnter={() => setAnnouncementHovered(true)}
            onMouseLeave={() => setAnnouncementHovered(false)}
            onFocusCapture={() => setAnnouncementFocused(true)}
            onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setAnnouncementFocused(false); }}>
            <section
              className="announcement-card"
              aria-label={locale === 'en' ? 'Announcements' : '公告'}
            >
              <div className="announcement-card__label">
                {locale === 'en' ? 'Announcement' : '公告'}
                {hasMultiple && (
                  <span className="announcement-card__count">
                    {activeIndex + 1} / {announcements.length}
                  </span>
                )}
              </div>
              <h3 className="announcement-card__title">{announcement.title}</h3>
              <p className="announcement-card__content">{announcement.content}</p>
              {hasMultiple && (
                <>
                <div className="flex items-center flex-wrap gap-sm mt-md">
                  <button type="button" className="btn btn-secondary btn-xs" aria-label={locale === 'en' ? 'Previous announcement' : '上一則公告'} onClick={showPrevAnnouncement}><ChevronLeft size={18} aria-hidden="true" /></button>
                  {!reducedMotion && <button type="button" className="btn btn-secondary btn-xs" onClick={() => setAnnouncementPaused(value => !value)}>{announcementPaused ? (locale === 'en' ? 'Resume rotation' : '繼續輪播') : (locale === 'en' ? 'Pause rotation' : '暫停輪播')}</button>}
                  <button type="button" className="btn btn-secondary btn-xs" aria-label={locale === 'en' ? 'Next announcement' : '下一則公告'} onClick={showNextAnnouncement}><ChevronRight size={18} aria-hidden="true" /></button>
                </div>
                <div className="announcement-carousel__dots">
                  {announcements.map((item, index) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`announcement-carousel__dot${index === activeIndex ? ' is-active' : ''}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        setAnnouncementPaused(true);
                        setAnnouncementIndex(index);
                      }}
                      aria-current={index === activeIndex ? 'true' : undefined}
                      aria-label={`${locale === 'en' ? 'Announcement' : '公告'} ${index + 1}`}
                    />
                  ))}
                </div>
                </>
              )}
            </section>
          </div>
        );
      })()}

      {loading ? (
        <div className="flex justify-center items-center gap-sm" role="status" style={{ minHeight: '180px' }}><span className="spinner" aria-hidden="true" /><p>{locale === 'en' ? 'Loading assessments and practice…' : '正在載入測驗與練習…'}</p></div>
      ) : error ? (
        <div className="alert alert-danger" role="alert"><p>{error}</p><button type="button" className="btn btn-secondary" onClick={() => setRetry(value => value + 1)}>{locale === 'en' ? 'Retry' : '重新載入'}</button></div>
      ) : exams.length === 0 ? (
        <AdaptivePractice locale={locale} load={()=>api.get('/adaptive').then(v=>v.data)} send={body=>api.post('/adaptive',body,{timeout:185000}).then(v=>v.data)}/>
      ) : (
        <>
          <div className="exam-zone-tabs mb-lg" role="tablist" aria-label={locale === 'en' ? 'Exam zones' : '考卷分區'}>
            <button
              type="button"
              role="tab"
              id="student-zone-assessment"
              aria-controls="student-zone-panel-assessment"
              tabIndex={activeTab === 'assessment' ? 0 : -1}
              ref={element => { tabRefs.current.assessment = element; }}
              onKeyDown={handleTabKeyDown}
              aria-selected={activeTab === 'assessment'}
              className={`exam-zone-tabs__btn${activeTab === 'assessment' ? ' exam-zone-tabs__btn--active' : ''}`}
              onClick={() => setActiveTab('assessment')}
            >
              <span className="exam-zone-tabs__title">{t('exams.zoneAssessment')}</span>
              <span className="exam-zone-tabs__desc">{t('exams.zoneAssessmentDesc')}</span>
            </button>
            <button
              type="button"
              role="tab"
              id="student-zone-practice"
              aria-controls="student-zone-panel-practice"
              tabIndex={activeTab === 'practice' ? 0 : -1}
              ref={element => { tabRefs.current.practice = element; }}
              onKeyDown={handleTabKeyDown}
              aria-selected={activeTab === 'practice'}
              className={`exam-zone-tabs__btn${activeTab === 'practice' ? ' exam-zone-tabs__btn--active' : ''}`}
              onClick={() => setActiveTab('practice')}
            >
              <span className="exam-zone-tabs__title">{t('exams.zonePractice')}</span>
              <span className="exam-zone-tabs__desc">{t('exams.zonePracticeDesc')}</span>
            </button>
          </div>

          <div id={`student-zone-panel-${activeTab}`} role="tabpanel" aria-labelledby={`student-zone-${activeTab}`} tabIndex={0}>
          {activeTab==='practice'&&<AdaptivePractice locale={locale} load={()=>api.get('/adaptive').then(v=>v.data)} send={body=>api.post('/adaptive',body,{timeout:185000}).then(v=>v.data)}/>}
          {visibleExams.length === 0 ? (
            <div className="card text-center py-3xl">
              <p className="text-secondary">
                {activeTab === 'assessment' ? t('exams.emptyAssessment') : locale === 'en' ? 'No additional standalone practice.' : '目前沒有其他單次練習。'}
              </p>
            </div>
          ) : (
            <section aria-label={activeTab === 'assessment' ? t('exams.zoneAssessment') : t('exams.zonePractice')}>
              {activeTab === 'practice' && <h2 className="mt-lg mb-md">{locale === 'en' ? 'Standalone practice' : '單次練習'}</h2>}
              <div className="exam-card-grid">
                {visibleExams.map(renderExamCard)}
              </div>
            </section>
          )}
          </div>
          <div id={`student-zone-panel-${activeTab === 'assessment' ? 'practice' : 'assessment'}`} role="tabpanel" aria-labelledby={`student-zone-${activeTab === 'assessment' ? 'practice' : 'assessment'}`} hidden />
        </>
      )}
      {student && <PortfolioExport identifier={student.studentId} assetBase={getServerOrigin()} locale={locale} load={query => api.get<PortfolioData>(`/students/${student.id}/portfolio?${query}`).then(response => response.data)} />}
    </Layout>
  );
};

export default StudentExams;
