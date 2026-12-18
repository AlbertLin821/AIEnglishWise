interface CardExam {
  id: number;
  kind?: string;
  sessionStatus: string;
  canStartNewRun?: boolean;
}

interface Props {
  exam: CardExam;
  /** Writing is history only: results stay viewable, nothing new can start. */
  readOnly: boolean;
  t: (path: string) => string;
  locale: string;
  onStartExam: (id: number, status: string) => void;
  onStartPractice: (id: number, status: string) => void;
  onViewResult: (id: number) => void;
  onNewRun: (exam: CardExam) => void;
}

/** The action buttons at the foot of a student exam or practice card. */
export function ExamCardActions({ exam, readOnly, t, locale, onStartExam, onStartPractice, onViewResult, onNewRun }: Props) {
  const done = exam.sessionStatus === 'submitted' || exam.sessionStatus === 'graded';
  return (
    <>
      {exam.kind === 'practice' ? (
        done ? (
          <button className="btn btn-secondary w-full" onClick={() => onViewResult(exam.id)}>
            {t('exams.done')}
          </button>
        ) : (
          <button className="btn btn-primary w-full" disabled={readOnly} onClick={() => onStartPractice(exam.id, exam.sessionStatus)}>
            {exam.sessionStatus === 'in_progress' ? t('practice.continue') : t('practice.enter')}
          </button>
        )
      ) : done ? (
        <button className="btn btn-secondary w-full" onClick={() => onViewResult(exam.id)}>{t('exams.done')}</button>
      ) : (
        <button className="btn btn-primary w-full" disabled={readOnly} onClick={() => onStartExam(exam.id, exam.sessionStatus)}>
          {exam.sessionStatus === 'in_progress' ? t('exams.continue') : t('exams.readFirst')}
        </button>
      )}
      {done && exam.canStartNewRun && !readOnly && (
        <button className="btn btn-primary w-full mt-sm" onClick={() => onNewRun(exam)}>{locale === 'en' ? 'Start another session' : '再作答一次'}</button>
      )}
    </>
  );
}
