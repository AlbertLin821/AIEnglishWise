import RunClassChoice, { type RunClass } from '../../components/RunClassChoice';
import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Layout from '../../components/Layout';
import ExamTypeInstructionsBlock from '../../components/ExamTypeInstructionsBlock';
import { examsApi, studentsApi } from '../../api';
import { useStudentLocale } from '../../i18n/StudentLocaleContext';
import type { TypeInstructionsMap } from '../../utils/examTypeInstructions';

type ExamPreview = {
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

const StudentExamIntro: React.FC = () => {
  const { examId } = useParams<{ examId: string }>();
  const navigate = useNavigate();
  const { t, locale } = useStudentLocale();
  const [exam, setExam] = useState<ExamPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [proceeding, setProceeding] = useState(false);
  const [startError, setStartError] = useState('');
  const [classId, setClassId] = useState(0);
  const ongoing = ['in_progress', 'paused'].includes(exam?.sessionStatus ?? '');
  const classes = exam?.classes ?? [];
  const effectiveClassId = ongoing ? exam?.sessionClassId ?? undefined : classId || (classes.length === 1 ? classes[0].id : undefined);
  const classReady = ongoing || classes.length <= 1 || Boolean(effectiveClassId);
  const [inputTest, setInputTest] = useState('');
  const [composing, setComposing] = useState(false);

  const studentData = localStorage.getItem('student');
  const student = studentData ? JSON.parse(studentData) : null;
  const previouslyChecked = ongoing && sessionStorage.getItem(`exam-input-ready:${student?.id}:${examId}`) === 'true';
  const keyboardReady = previouslyChecked || (inputTest === 'Ready' && !composing);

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
        if (!response.data || response.data.kind === 'practice') {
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

    fetchExam();
  }, [examId, navigate, student?.id, t]);

  const formatDate = (dateStr: string) =>
    new Date(dateStr).toLocaleString(locale === 'en' ? 'en-US' : 'zh-TW', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  const handleProceed = async () => {
    if (!keyboardReady || proceeding || !classReady) return;
    setStartError('');
    setProceeding(true);
    try {
      if (!document.fullscreenElement) {
        if (!document.documentElement.requestFullscreen || !document.fullscreenEnabled) {
          setStartError(locale === 'en' ? 'This browser cannot enter fullscreen. Open this exam in a supported desktop browser. No new exam has started.' : '此瀏覽器無法進入全螢幕，請改用支援全螢幕的電腦瀏覽器。尚未開始新的考試。');
          return;
        }
        try {
          await document.documentElement.requestFullscreen();
          if (!document.fullscreenElement) throw new Error('Fullscreen was not activated');
        } catch {
          setStartError(locale === 'en' ? 'Fullscreen was denied. Allow fullscreen and try again. No new exam has started; an existing exam keeps its original deadline.' : '未能進入全螢幕，請允許後重試。尚未開始新的考試；已開始的考試仍依原截止時間計時。');
          return;
        }
      }
      const requestId = new URLSearchParams(window.location.search).get('newRun');
      if (requestId) await examsApi.startNewRun(Number(examId), requestId, effectiveClassId);
      else await examsApi.start(Number(examId), student.id, effectiveClassId);
      sessionStorage.setItem(`exam-input-ready:${student.id}:${examId}`, 'true');
      navigate(`/student/exam/${examId}`);
    } catch { setStartError(t('examIntro.error')); }
    finally { setProceeding(false); }
  };

  if (loading) {
    return (
      <Layout>
        <h1>{t('examIntro.title')}</h1>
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
        <h1>{t('examIntro.title')}</h1>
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
            <p className="text-danger font-bold mb-0">{t('examIntro.ruleWarning')}</p>
            <p className="text-secondary text-sm mt-sm mb-0">{t('examIntro.fullscreenNote')}</p>
          </div>

          <details className="mb-lg"><summary className="cursor-pointer py-sm">{locale === 'en' ? 'Question instructions and exam details' : '展開題型與考卷詳細說明'}</summary>
          {exam.instructions?.trim() && <div className="mb-xl">
            <h3 className="mb-sm">{t('examIntro.instructions')}</h3>
            <div className="text-pre-wrap text-secondary" style={{ lineHeight: 1.75 }}>
              {exam.instructions}
            </div>
          </div>}

          <ExamTypeInstructionsBlock
            questionTypes={exam.questionTypes ?? []}
            typeInstructions={exam.typeInstructions}
          />
          <p className="text-sm text-secondary">{t('examIntro.opens')}: {formatDate(exam.startTime)}<br />{t('examIntro.closes')}: {formatDate(exam.endTime)}</p>
          </details>

          <div className="content-section" style={{ background: 'var(--color-bg-alt)' }}>
            <h4 className="mb-sm">{t('examIntro.examInfo')}</h4>
            <div className="flex flex-col gap-xs text-sm text-secondary">
              <div>{t('examIntro.questions')}: {exam.questionCount}</div>
              <div>{t('examIntro.duration')}: {exam.timeLimit} {t('examIntro.minutes')}</div>
            </div>
          </div>

          {!previouslyChecked && <section className="content-section mt-lg" aria-labelledby="input-method-title">
            <h3 id="input-method-title">{t('examIntro.inputTitle')}</h3>
            <p className="text-secondary text-sm" id="keyboard-rules">{locale === 'en' ? 'Use an English keyboard to type Ready exactly. Pasting is disabled. The timer has not started.' : '請切換英文鍵盤，手打 Ready（大小寫相同，不接受貼上）。此時尚未開始計時。'}</p>
            <label className="form-label" htmlFor="exam-keyboard-test">{t('examIntro.inputTest')}</label>
            <input id="exam-keyboard-test" className="form-input" value={inputTest} autoComplete="off"
              aria-describedby="keyboard-rules keyboard-feedback"
              spellCheck={false} onPaste={(event) => event.preventDefault()}
              onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
              onChange={(event) => setInputTest(event.target.value)} />
            <p id="keyboard-feedback" role="status" className={`text-sm mt-sm ${keyboardReady ? 'text-success font-bold' : ''}`}>{inputTest && (keyboardReady ? (locale === 'en' ? 'Keyboard check complete.' : '鍵盤測試完成。') : (locale === 'en' ? 'Enter exactly Ready, with an uppercase R.' : '請輸入 Ready，R 須大寫，其餘小寫。'))}</p>
          </section>}

          {!ongoing && classes.length > 1 && <RunClassChoice classes={classes} value={classId} onChange={setClassId} />}
          {startError && <p role="alert" className="text-danger mt-md">{startError}</p>}
          <p className="mt-md text-secondary">{ongoing ? (locale === 'en' ? 'Continue with the original deadline.' : '續考沿用原截止時間。') : (locale === 'en' ? `A new exam is timed for ${exam.timeLimit} minutes after fullscreen succeeds.` : `成功進入全螢幕後開始計時 ${exam.timeLimit} 分鐘。`)}</p>
          <div className="flex flex-col-reverse sm:flex-row justify-between gap-md mt-xl">
            <button className="btn btn-secondary" onClick={() => navigate('/student/exams')}>
              {t('examIntro.back')}
            </button>
            <button className="btn btn-primary" onClick={handleProceed} disabled={!keyboardReady || proceeding || !classReady}>
              {exam.sessionStatus === 'in_progress' ? t('examIntro.continue') : t('examIntro.start')}
            </button>
          </div>
        </div>
      </div>
    </Layout>
  );
};

export default StudentExamIntro;
