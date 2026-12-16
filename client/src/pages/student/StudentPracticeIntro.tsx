import RunClassChoice, { type RunClass } from '../../components/RunClassChoice';
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Layout from '../../components/Layout';
import ExamTypeInstructionsBlock from '../../components/ExamTypeInstructionsBlock';
import { examsApi, studentsApi } from '../../api';
import { useStudentLocale } from '../../i18n/StudentLocaleContext';
import type { TypeInstructionsMap } from '../../utils/examTypeInstructions';
import { isWritingQuestionType } from '../../utils/writingQuestionMeta';

type PracticePreview = {
  id: number;
  title: string;
  instructions?: string | null;
  typeInstructions?: TypeInstructionsMap | null;
  questionTypes?: string[];
  difficulty?: string | null;
  timeLimit: number;
  questionCount: number;
  startTime: string;
  endTime: string;
  sessionStatus: string;
  sessionClassId?: number | null;
  classes?: RunClass[];
};

const StudentPracticeIntro: React.FC = () => {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const { t, locale } = useStudentLocale();
  const [exam, setExam] = useState<PracticePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [proceeding, setProceeding] = useState(false);
  const [classId, setClassId] = useState(0);
  const ongoing = ['in_progress', 'paused'].includes(exam?.sessionStatus ?? '');
  const classes = exam?.classes ?? [];
  const effectiveClassId = ongoing ? exam?.sessionClassId ?? undefined : classId || (classes.length === 1 ? classes[0].id : undefined);
  const classReady = ongoing || classes.length <= 1 || Boolean(effectiveClassId);

  const studentData = localStorage.getItem('student');
  const student = studentData ? JSON.parse(studentData) : null;

  useEffect(() => {
    if (!student) {
      navigate('/student/login');
      return;
    }
    if (!examId) {
      navigate('/student/exams');
      return;
    }

    const fetchExam = async () => {
      try {
        const response = await studentsApi.getExamPreview(student.id, Number(examId));
        if (!response.data || response.data.kind !== 'practice') {
          setError(t('examIntro.error'));
          return;
        }
        setExam(response.data);
      } catch {
        setError(t('examIntro.error'));
      } finally {
        setLoading(false);
      }
    };

    void fetchExam();
  }, [examId, navigate, student?.id, t]);

  const handleProceed = async () => {
    if (proceeding || !classReady) return;
    setProceeding(true);
    try {
      const requestId = new URLSearchParams(window.location.search).get('newRun');
      if (requestId) await examsApi.startNewRun(Number(examId), requestId, effectiveClassId);
      else await examsApi.startPractice(Number(examId), effectiveClassId);
      navigate(`/student/practice/${examId}`);
    } catch { setError(t('examIntro.error')); }
    finally { setProceeding(false); }
  };

  if (loading) {
    return (
      <Layout>
        <h1>{t('practice.introTitle')}</h1>
        <div className="flex justify-center items-center" style={{ minHeight: '300px' }}>
          <div className="spinner" />
          <span className="text-secondary text-sm ml-sm">{t('examIntro.loading')}</span>
        </div>
      </Layout>
    );
  }

  if (error || !exam) {
    return (
      <Layout>
        <h1>{t('practice.introTitle')}</h1>
        <div className="card text-center py-3xl">
          <p className="text-danger">{error || t('examIntro.error')}</p>
          <button className="btn btn-secondary mt-lg" onClick={() => navigate('/student/exams')}>
            {t('examIntro.back')}
          </button>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="flex flex-col gap-lg">
        <div className="card">
          <div className="mb-lg">
            <h1 className="mb-xs">{exam.title}</h1>
            <p className="text-secondary mb-0">{t('practice.introSubtitle')}</p>
            {!ongoing && exam.questionTypes?.some(type => isWritingQuestionType(type) && type !== 'chinese_writing') && (
              <p className="mt-sm">
                {locale === 'en'
                  ? 'Complete the first English writing task on your own. On later English writing tasks, you can ask for a planning hint or write a first draft. Each completed response is locked.'
                  : '第一道英文寫作題請獨立完成。後續英文題可先自己寫一稿，也可以先取得規劃提示。每題完成後就不能修改。'}
              </p>
            )}
          </div>

          <div className="mb-xl">
            <h3 className="mb-sm">{t('examIntro.instructions')}</h3>
            <div className="text-pre-wrap text-secondary" style={{ lineHeight: 1.75 }}>
              {exam.instructions?.trim() || t('examIntro.noInstructions')}
            </div>
          </div>

          <ExamTypeInstructionsBlock
            questionTypes={exam.questionTypes ?? []}
            typeInstructions={exam.typeInstructions}
          />

          <div className="content-section" style={{ background: 'var(--color-bg-alt)' }}>
            <h4 className="mb-sm">{t('examIntro.examInfo')}</h4>
            <div className="flex flex-col gap-xs text-sm text-secondary">
              <div>{t('examIntro.questions')}: {exam.questionCount}</div>
              <p>{locale === 'en' ? 'Practice at your own pace. Save before leaving, or finish when you are ready.' : '練習不限時。離開前請儲存，準備好時再完成練習。'}</p>
            </div>
          </div>

          {!ongoing && classes.length > 1 && <RunClassChoice classes={classes} value={classId} onChange={setClassId} />}
          <div className="flex flex-col-reverse sm:flex-row justify-between gap-md mt-xl">
            <button className="btn btn-secondary" onClick={() => navigate('/student/exams')}>
              {t('examIntro.back')}
            </button>
            <button className="btn btn-primary" onClick={handleProceed} disabled={proceeding || !classReady}>
              {exam.sessionStatus === 'in_progress' ? t('practice.introContinue') : t('practice.introStart')}
            </button>
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default StudentPracticeIntro;
