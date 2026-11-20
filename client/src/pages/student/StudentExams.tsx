import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Layout from '../../components/Layout';
import api, { getServerOrigin, announcementsApi, studentsApi } from '../../api';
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
  const [activeTab, setActiveTab] = useState<ExamZoneTab>('assessment');
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcementIndex, setAnnouncementIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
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

    const fetchExams = async () => {
      try {
        const [response, announcementResponse] = await Promise.all([
          studentsApi.getExams(student.id),
          announcementsApi.getActive().catch(() => ({ data: [] })),
        ]);
        setExams(response.data);
        setAnnouncements(Array.isArray(announcementResponse.data) ? announcementResponse.data : []);
      } catch {
        setError(getStudentString(locale, 'exams.errorFetch'));
      } finally {
        setLoading(false);
      }
    };

    fetchExams();
  }, [student, navigate, locale]);

  useEffect(() => {
    if (announcementIndex > 0 && announcementIndex >= announcements.length) {
      setAnnouncementIndex(0);
    }
  }, [announcements, announcementIndex]);

  useEffect(() => {
    if (announcements.length <= 1) return;
    const timer = setInterval(() => {
      setAnnouncementIndex((prev) => (prev + 1) % announcements.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [announcements.length]);

  const showPrevAnnouncement = () => {
    setAnnouncementIndex((prev) => (prev - 1 + announcements.length) % announcements.length);
  };

  const showNextAnnouncement = () => {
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
            {exam.questionCount} {t('exams.questions')}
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

  if (loading) {
    return (
      <Layout>
        <div className="flex justify-center items-center" style={{ minHeight: '300px' }}>
          <div className="spinner"></div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="mb-xl">
        <h2 className="mb-xs">{t('exams.greeting', { name: student?.name ?? '' })}</h2>
        <p className="text-secondary text-sm">
          {t('exams.metaSchool')}: {student?.schoolName ?? '—'} | {t('exams.metaClass')}: {student?.className ?? '—'} | {t('exams.metaId')}: {student?.studentId} | {t('exams.metaName')}: {student?.name}
        </p>
      </div>

      {student && <PortfolioExport assetBase={getServerOrigin()} locale={locale} load={query => api.get<PortfolioData>(`/students/${student.id}/portfolio?${query}`).then(response => response.data)} />}
      {announcements.length > 0 && (() => {
        const activeIndex = Math.min(announcementIndex, announcements.length - 1);
        const announcement = announcements[activeIndex];
        const hasMultiple = announcements.length > 1;
        const handleCardClick = (event: React.MouseEvent<HTMLElement>) => {
          if (!hasMultiple) return;
          const { left, width } = event.currentTarget.getBoundingClientRect();
          if (event.clientX - left < width / 2) {
            showPrevAnnouncement();
          } else {
            showNextAnnouncement();
          }
        };
        return (
          <div className="announcement-carousel mb-xl">
            <section
              key={announcement.id}
              className={`announcement-card${hasMultiple ? ' announcement-card--clickable' : ''}`}
              onClick={handleCardClick}
            >
              {hasMultiple && (
                <>
                  <span className="announcement-card__hint announcement-card__hint--prev" aria-hidden="true">
                    <ChevronLeft size={22} />
                  </span>
                  <span className="announcement-card__hint announcement-card__hint--next" aria-hidden="true">
                    <ChevronRight size={22} />
                  </span>
                </>
              )}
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
                <div className="announcement-carousel__dots">
                  {announcements.map((item, index) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`announcement-carousel__dot${index === activeIndex ? ' is-active' : ''}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        setAnnouncementIndex(index);
                      }}
                      aria-label={`${locale === 'en' ? 'Announcement' : '公告'} ${index + 1}`}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        );
      })()}

      {error ? (
        <div className="alert alert-danger">{error}</div>
      ) : exams.length === 0 ? (
        <div className="card text-center py-3xl">
          <p className="text-secondary">{t('exams.empty')}</p>
        </div>
      ) : (
        <>
          <div className="exam-zone-tabs mb-lg" role="tablist" aria-label={locale === 'en' ? 'Exam zones' : '考卷分區'}>
            <button
              type="button"
              role="tab"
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
              aria-selected={activeTab === 'practice'}
              className={`exam-zone-tabs__btn${activeTab === 'practice' ? ' exam-zone-tabs__btn--active' : ''}`}
              onClick={() => setActiveTab('practice')}
            >
              <span className="exam-zone-tabs__title">{t('exams.zonePractice')}</span>
              <span className="exam-zone-tabs__desc">{t('exams.zonePracticeDesc')}</span>
            </button>
          </div>

          {visibleExams.length === 0 ? (
            <div className="card text-center py-3xl">
              <p className="text-secondary">
                {activeTab === 'assessment' ? t('exams.emptyAssessment') : t('exams.emptyPractice')}
              </p>
            </div>
          ) : (
            <div className="exam-card-grid">
              {visibleExams.map(renderExamCard)}
            </div>
          )}
        </>
      )}
    </Layout>
  );
};

export default StudentExams;
