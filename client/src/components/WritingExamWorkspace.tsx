import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Expand, Eye, Lightbulb, Minimize2, ClipboardCheck, Sparkles, X } from 'lucide-react';
import QuestionRichContent from './QuestionRichContent';
import { getStudentString, type StudentLocale } from '../i18n/studentMessages';
import {
  getSuggestedWordCount,
  isWritingQuestionType,
  resolveTargetWordPair,
  writingTypeLabel,
} from '../utils/writingQuestionMeta';
import { parseQuestionContentMeta } from '../utils/questionContentMeta';
import { sanitizeQuestionHtml, structuredPlainTextToHtml } from '../utils/questionRichText';
import AcademicDiscussionStudentResponses from './AcademicDiscussionStudentResponses';
import { parseEmailAnswer, serializeEmailAnswer } from '../utils/emailAnswerFormat';
import { renderAiFeedbackMarkup } from '../utils/aiFeedbackMarkup';
import AdviceFeedback from './AdviceFeedback';
import CorpusSearchPanel from './CorpusSearchPanel';
import type { CorpusLabels, CorpusSearchResult } from '../utils/corpus';
import { getWritingHintGuidance } from '../utils/writingHintGuidance';

type WritingQuestion = {
  id: number;
  type: string;
  content?: string;
  contentHtml?: string;
  contentJson?: unknown;
  imageUrl?: string;
  imageAlt?: string;
  orderNum: number;
  word1?: string;
  word2?: string;
};

type AiPanelState = {
  kind: 'revision' | 'score';
  title: string;
  body: string;
  aiUsageLogId?: number;
};

type WritingExamWorkspaceProps = {
  question: WritingQuestion;
  questionIndex: number;
  totalQuestions: number;
  userAnswer: string;
  wordCount: number;
  imageSrc: string;
  locale: StudentLocale;
  submitting: boolean;
  placeholder: string;
  mode?: 'exam' | 'practice';
  practiceSupport?: React.ReactNode;
  readOnly?: boolean;
  promptZoneRef?: React.RefObject<HTMLElement | null>;
  aiBusy?: boolean;
  revisionLimit?: number;
  revisionUsed?: number;
  scoreLimit?: number;
  scoreUsed?: number;
  scoreUnavailable?: boolean;
  revisionUnavailable?: boolean;
  revisionHistory?: { id: number; round: number; feedback: string; aiUsageLogId?: number; adopted?: boolean }[];
  onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onFocus: () => void;
  onBlur: () => void;
  onCompositionStart: () => void;
  onCompositionEnd: (event: React.CompositionEvent<HTMLTextAreaElement>) => void;
  onCopy?: (event: React.ClipboardEvent) => void;
  onCut?: (event: React.ClipboardEvent) => void;
  onPaste?: (event: React.ClipboardEvent) => void;
  onContextMenu?: (event: React.MouseEvent) => void;
  onHintOpen?: (level: number) => void;
  onHintClose?: () => void;
  onAiRevision?: () => void;
  onAiScore?: () => void;
  /** Practice-set support rendered under the prompt. */
  scaffoldPanel?: React.ReactNode;
  onAdoptRevision?: (usageLogId: number) => void;
  onFeedbackPanelOpen?: (kind: 'revision' | 'score', aiUsageLogId?: number) => void;
  onFeedbackPanelClose?: (kind: 'revision' | 'score') => void;
  revisionFeedback?: string | null;
  scoreFeedback?: string | null;
  revisionFeedbackOutdated?: boolean;
  scoreFeedbackOutdated?: boolean;
  revisionAiUsageLogId?: number;
  scoreAiUsageLogId?: number;
  /** Present only when the room allows corpus lookup for this question. */
  corpusSearch?: (query: string) => Promise<CorpusSearchResult>;
  onCorpusOpen?: () => void;
  onCorpusClose?: () => void;
};

export default function WritingExamWorkspace({
  question,
  questionIndex,
  totalQuestions,
  userAnswer,
  wordCount,
  imageSrc,
  locale,
  submitting,
  placeholder,
  mode = 'exam',
  practiceSupport,
  readOnly = false,
  promptZoneRef,
  aiBusy = false,
  revisionLimit,
  revisionUsed = 0,
  scoreLimit,
  scoreUsed = 0,
  scoreUnavailable = false,
  revisionUnavailable = false,
  revisionHistory = [],
  onChange,
  onFocus,
  onBlur,
  onCompositionStart,
  onCompositionEnd,
  onCopy,
  onCut,
  onPaste,
  onContextMenu,
  onHintOpen,
  onHintClose,
  onAiRevision,
  onAiScore,
  scaffoldPanel,
  onAdoptRevision,
  onFeedbackPanelOpen,
  onFeedbackPanelClose,
  revisionFeedback,
  scoreFeedback,
  revisionFeedbackOutdated = false,
  scoreFeedbackOutdated = false,
  revisionAiUsageLogId,
  scoreAiUsageLogId,
  corpusSearch,
  onCorpusOpen,
  onCorpusClose,
}: WritingExamWorkspaceProps) {
  const [focusWriting, setFocusWriting] = useState(false);
  const [openHintLevel, setOpenHintLevel] = useState<number | null>(null);
  const [aiPanel, setAiPanel] = useState<AiPanelState | null>(null);
  const [corpusOpen, setCorpusOpen] = useState(false);
  const assistanceRef = useRef<HTMLElement>(null);
  const [usedHintsByQuestion, setUsedHintsByQuestion] = useState<Record<number, number[]>>({});
  const tr = (key: string, vars?: Record<string, string | number>) => getStudentString(locale, key, vars);
  const type = isWritingQuestionType(question.type) ? question.type : 'essay';
  const typeLabel = writingTypeLabel(type, locale === 'en' ? 'en' : 'zh');
  const contentMeta = parseQuestionContentMeta(question.contentJson);
  const hints = contentMeta.hints ?? [];
  const suggestedWords =
    type === 'essay_writing' && contentMeta.suggestedWordCount === '500'
      ? getSuggestedWordCount(type, question.content, question.contentHtml)
      : contentMeta.suggestedWordCount ?? getSuggestedWordCount(type, question.content, question.contentHtml);
  const resolvedPlaceholder =
    type === 'chinese_writing' ? '請在此撰寫中文文章…' : type === 'paragraph_writing' && suggestedWords
      ? tr('exam.chartPlaceholderWithCount', { count: suggestedWords })
      : placeholder;
  const hasImage = type !== 'chinese_writing' && Boolean(imageSrc);
  const { word1: targetWord1, word2: targetWord2 } = resolveTargetWordPair(question.word1, question.word2);
  const hasWordPair = Boolean(targetWord1 || targetWord2);
  const isEmail = type === 'email_writing';
  const isAcademic = type === 'academic_discussion';
  const isChinese = type === 'chinese_writing';
  const isEssayWriting = type === 'essay_writing';
  const writingPointsTitle = isChinese ? '寫作情境與引導' : isEmail ? tr('exam.taskInstructions') : tr('exam.writingPoints');
  const isPractice = mode === 'practice';
  const writingAreaLabel = isChinese ? '寫作區域' : isAcademic ? tr('exam.yourResponse') : tr('exam.writingSection');
  const parsedEmailParts = isEmail ? parseEmailAnswer(userAnswer) : null;
  const emailParts = parsedEmailParts
    ? {
        to: contentMeta.emailTo ?? parsedEmailParts.to,
        subject: contentMeta.emailSubject ?? parsedEmailParts.subject,
        body: parsedEmailParts.body,
      }
    : null;
  const emailToIsFixed = Boolean(contentMeta.emailTo);
  const emailSubjectIsFixed = Boolean(contentMeta.emailSubject);
  const activeHint = hints.find((hint) => hint.level === openHintLevel) ?? null;
  const usedHintLevels = usedHintsByQuestion[question.id] ?? [];
  const hasDraft = Boolean((emailParts?.body ?? userAnswer).trim());
  const aiRevisionLabel = isEssayWriting ? tr('practice.essayAiAdvice') : tr('practice.aiRevision');
  const aiScoreLabel = isEssayWriting ? tr('practice.essayAiReview') : tr('practice.aiScore');
  const viewRevisionLabel = isEssayWriting ? tr('practice.viewEssayAiAdvice') : tr('practice.viewRevision');
  const viewScoreLabel = isEssayWriting ? tr('practice.viewEssayAiReview') : tr('practice.viewScore');

  useEffect(() => {
    setFocusWriting(false);
    setOpenHintLevel(null);
    setAiPanel(null);
    setCorpusOpen(false);
  }, [question.id]);

  useEffect(() => {
    const panel = assistanceRef.current;
    if (!panel) return;
    panel.scrollTop = 0;
    panel.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [openHintLevel, aiPanel]);

  // The corpus panel sits below the hint and AI panels, so opening it scrolls it into view instead of to the top.
  useEffect(() => {
    if (!corpusOpen) return;
    const corpus = assistanceRef.current?.querySelector<HTMLElement>('.corpus-panel');
    if (!corpus) return;
    corpus.scrollIntoView({ block: 'nearest' });
    corpus.querySelector<HTMLInputElement>('.corpus-panel__input')?.focus({ preventScroll: true });
  }, [corpusOpen]);

  const emitAnswer = (next: string) => {
    onChange({
      target: { value: next },
    } as React.ChangeEvent<HTMLTextAreaElement>);
  };

  const updateEmailPart = (field: 'to' | 'subject' | 'body', value: string) => {
    if (!emailParts) return;
    emitAnswer(
      serializeEmailAnswer({
        ...emailParts,
        [field]: value,
      }),
    );
  };

  const toggleHint = (level: number) => {
    if (openHintLevel === level) {
      setOpenHintLevel(null);
      onHintClose?.();
      return;
    }
    if (openHintLevel != null) {
      onHintClose?.();
    }
    if (aiPanel) {
      onFeedbackPanelClose?.(aiPanel.kind);
      setAiPanel(null);
    }
    setUsedHintsByQuestion((current) => {
      const used = current[question.id] ?? [];
      if (used.includes(level)) return current;
      return { ...current, [question.id]: [...used, level] };
    });
    setOpenHintLevel(level);
    onHintOpen?.(level);
  };

  // The corpus panel is independent of the hint and AI feedback panels: it never closes them and they never close it.
  const toggleCorpus = () => {
    if (corpusOpen) {
      setCorpusOpen(false);
      onCorpusClose?.();
      return;
    }
    setCorpusOpen(true);
    onCorpusOpen?.();
  };

  const corpusLabels: CorpusLabels = {
    title: tr('corpus.title'),
    placeholder: tr('corpus.placeholder'),
    search: tr('corpus.search'),
    close: tr('corpus.close'),
    before: tr('corpus.before'),
    after: tr('corpus.after'),
    collocates: tr('corpus.collocates'),
    examples: (shown, total, capped) => tr(capped ? 'corpus.examplesCapped' : 'corpus.examples', { shown, total }),
    empty: tr('corpus.empty'),
    invalid: tr('corpus.invalid'),
    error: tr('corpus.error'),
    retry: tr('corpus.retry'),
    loading: tr('corpus.loading'),
    idle: tr('corpus.idle'),
    noNeighbours: tr('corpus.noNeighbours'),
    unavailable: tr('corpus.unavailable'),
  };
  const showCorpusPanel = Boolean(corpusSearch) && corpusOpen;

  const prepareAiRequest = () => {
    if (openHintLevel != null) {
      onHintClose?.();
      setOpenHintLevel(null);
    }
    if (aiPanel) {
      onFeedbackPanelClose?.(aiPanel.kind);
      setAiPanel(null);
    }
  };

  const openFeedbackPanel = (kind: 'revision' | 'score', body: string, aiUsageLogId?: number) => {
    if (openHintLevel != null) {
      onHintClose?.();
      setOpenHintLevel(null);
    }
    if (aiPanel?.kind === kind) {
      onFeedbackPanelClose?.(kind);
      setAiPanel(null);
      return;
    }
    if (aiPanel) {
      onFeedbackPanelClose?.(aiPanel.kind);
    }
    const title = kind === 'revision' ? aiRevisionLabel : aiScoreLabel;
    setAiPanel({ kind, title, body, aiUsageLogId });
    onFeedbackPanelOpen?.(kind, aiUsageLogId);
  };

  return (
    <div
      className={`exam-writing-shell${focusWriting ? ' exam-writing-shell--focus' : ''}`}
      data-question-type={type}
      data-mode={mode}
    >
      <header className="exam-writing-meta">
        <div className="exam-writing-meta__left">
          <span className="exam-type-badge">{typeLabel}</span>
          {isPractice ? <span className="exam-group-badge">{tr('practice.modeLabel')}</span> : null}
        </div>
        <span className="exam-progress-text" aria-label={tr('exam.progress')} hidden>
          {questionIndex + 1} / {totalQuestions}
        </span>
      </header>

      <section ref={promptZoneRef} className="exam-question-zone" aria-labelledby="exam-question-heading">
        <div className="exam-zone-header">
          <h3 id="exam-question-heading" className="exam-zone-header__title">
            {isChinese ? '題目' : tr('exam.writingTask')}
          </h3>
          <span className="exam-zone-header__index">{tr('exam.question', { n: questionIndex + 1 })}</span>
        </div>

        <div className={`exam-question-body${hasImage ? ' exam-question-body--split' : ''}`}>
          {hasImage ? (
            <figure className="exam-question-visual">
              <div className="exam-question-visual__frame">
                <img
                  src={imageSrc}
                  alt={question.imageAlt || tr('exam.questionImageAlt')}
                  loading="eager"
                  decoding="async"
                />
              </div>
              {question.imageAlt ? <figcaption>{question.imageAlt}</figcaption> : null}
            </figure>
          ) : null}

          <div className="exam-question-copy">
            {!isChinese && !isEssayWriting && contentMeta.directionsHtml ? (
              <section className="exam-structured-block exam-structured-block--directions">
                <h4 className="exam-structured-block__title">{tr('exam.directions')}</h4>
                <div
                  className="question-rich-content question-rich-content--exam"
                  dangerouslySetInnerHTML={{
                    __html: structuredPlainTextToHtml(contentMeta.directionsHtml) || '',
                  }}
                />
              </section>
            ) : null}

            {hasWordPair ? (
              <div className="exam-word-pair" role="group" aria-label={tr('exam.targetWords')}>
                <p className="exam-word-pair__label">{tr('exam.wordPairLabel')}</p>
                <p className="exam-word-pair__hint">{tr('exam.targetWordsMustUse')}</p>
                <div className="exam-word-pair__words">
                  {targetWord1 ? <span className="exam-word-chip">{targetWord1}</span> : null}
                  {targetWord1 && targetWord2 ? (
                    <span className="exam-word-pair__plus" aria-hidden="true">
                      +
                    </span>
                  ) : null}
                  {targetWord2 ? <span className="exam-word-chip">{targetWord2}</span> : null}
                </div>
              </div>
            ) : null}

            {!isAcademic && (question.contentHtml || question.content) ? (
              <section className="exam-structured-block exam-structured-block--prompt">
                <h4 hidden={isChinese} className="exam-structured-block__title">
                  {isEssayWriting ? tr('exam.essayPromptDescription') : tr('exam.prompt')}
                </h4>
                <QuestionRichContent
                  content={question.content}
                  contentHtml={question.contentHtml}
                  className="question-rich-content question-rich-content--exam question-rich-content--writing"
                />
              </section>
            ) : null}

            {isAcademic ? (
              <>
                {question.contentHtml || question.content ? (
                  <section className="exam-structured-block">
                    <h4 className="exam-structured-block__title">{tr('exam.professorQuestion')}</h4>
                    <QuestionRichContent
                      content={question.content}
                      contentHtml={question.contentHtml}
                      className="question-rich-content question-rich-content--exam"
                    />
                  </section>
                ) : null}
                <AcademicDiscussionStudentResponses
                  title={tr('exam.studentResponses')}
                  student1={{
                    name: contentMeta.student1Name,
                    responseHtml: contentMeta.student1ResponseHtml,
                  }}
                  student2={{
                    name: contentMeta.student2Name,
                    responseHtml: contentMeta.student2ResponseHtml,
                  }}
                />
              </>
            ) : null}

            {!isAcademic && !isEssayWriting && contentMeta.writingPointsHtml ? (
              <section className="exam-structured-block exam-structured-block--points">
                <h4 className="exam-structured-block__title">{writingPointsTitle}</h4>
                <div
                  className="question-rich-content question-rich-content--exam"
                  dangerouslySetInnerHTML={{
                    __html: structuredPlainTextToHtml(contentMeta.writingPointsHtml) || '',
                  }}
                />
              </section>
            ) : null}
          </div>
        </div>
      </section>

      <section className="exam-writing-zone" aria-labelledby="exam-writing-heading">
        <div className="exam-zone-header exam-zone-header--writing">
          <h3 id="exam-writing-heading" className="exam-zone-header__title">
            {writingAreaLabel}
          </h3>
          {isPractice && !readOnly && !practiceSupport && (
            <div className="exam-writing-toolbar">
              {hints.length > 0 ? (
                <div className="exam-hint-buttons" role="group" aria-label={tr('practice.hintsLabel')}>
                  {hints.map((hint) => {
                    const guidance = getWritingHintGuidance(hint.level, locale);
                    const tooltipId = `hint-tooltip-${question.id}-${hint.level}`;
                    const isOpen = openHintLevel === hint.level;
                    const isUsed = usedHintLevels.includes(hint.level);
                    return (
                      <div key={hint.level} className="exam-control-tooltip-wrap exam-control-tooltip-wrap--hint">
                        <button
                          type="button"
                          className={`exam-hint-btn${isOpen ? ' exam-hint-btn--active' : ''}${isUsed ? ' exam-hint-btn--used' : ''}`}
                          onClick={() => toggleHint(hint.level)}
                          aria-expanded={isOpen}
                          aria-label={`${guidance.label}：${guidance.description}`}
                          aria-describedby={tooltipId}
                          data-hint-level={hint.level}
                          data-used={isUsed ? 'true' : 'false'}
                        >
                          <Lightbulb size={22} aria-hidden="true" />
                          <span className="exam-hint-btn__level" aria-hidden="true">
                            {hint.level}
                          </span>
                        </button>
                        <span id={tooltipId} role="tooltip" className="exam-control-tooltip">
                          <strong>{guidance.label}</strong>
                          <span>{guidance.description}</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : null}
              <div className="exam-ai-actions">
                {/* A limit of 0 means this question gives no AI advice, such as a practice-set pre-test. */}
                {revisionLimit !== 0 ? <div className="exam-control-tooltip-wrap">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm exam-ai-btn exam-ai-btn--outline"
                    aria-disabled={submitting || aiBusy || !hasDraft || revisionUnavailable || (revisionLimit != null && revisionUsed >= revisionLimit)}
                    aria-describedby={`ai-revision-tooltip-${question.id}`}
                    onClick={() => {
                      if (submitting || aiBusy || !hasDraft || revisionUnavailable || (revisionLimit != null && revisionUsed >= revisionLimit)) return;
                      prepareAiRequest();
                      onAiRevision?.();
                    }}
                  >
                    <Sparkles size={15} aria-hidden="true" />
                    {aiRevisionLabel}{revisionLimit != null ? ` (${revisionUsed}/${revisionLimit})` : ''}
                  </button>
                  <span id={`ai-revision-tooltip-${question.id}`} role="tooltip" className="exam-control-tooltip">
                    <strong>{aiRevisionLabel}</strong>
                    <span>{revisionLimit != null && revisionUsed >= revisionLimit ? (locale === 'en' ? 'All advice rounds used. You can still review previous feedback.' : '建議次數已用完，仍可查看歷次回饋。') : revisionUnavailable ? (locale === 'en' ? 'Checking advice status or waiting for AI feedback.' : '正在確認使用狀態或等待 AI 回饋。') : hasDraft ? tr('practice.aiRevisionHelp') : tr('practice.aiRequiresDraft')}</span>
                  </span>
                </div> : null}
                {revisionHistory.map((entry) => <button key={entry.id} type="button" className="exam-feedback-view-btn exam-feedback-view-btn--history"
                  onClick={() => openFeedbackPanel('revision', entry.feedback, entry.aiUsageLogId)}>
                  {locale === 'en' ? `View advice ${entry.round}` : `查看第 ${entry.round} 次建議`}
                </button>)}
                {revisionFeedback && revisionHistory.length === 0 ? (
                  <div className="exam-control-tooltip-wrap">
                    <button
                      type="button"
                      className="exam-feedback-view-btn"
                      onClick={() => openFeedbackPanel('revision', revisionFeedback, revisionAiUsageLogId)}
                      aria-label={viewRevisionLabel}
                      aria-describedby={`view-revision-tooltip-${question.id}`}
                    >
                      <Eye size={17} aria-hidden="true" />
                      <span className="exam-feedback-ready-dot" aria-hidden="true" />
                    </button>
                    <span id={`view-revision-tooltip-${question.id}`} role="tooltip" className="exam-control-tooltip">
                      <strong>{viewRevisionLabel}</strong>
                      <span>{tr('practice.viewRevisionHelp')}</span>
                    </span>
                  </div>
                ) : null}
                {onAiScore && <div className="exam-control-tooltip-wrap">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm exam-ai-btn exam-ai-btn--outline"
                    aria-disabled={submitting || aiBusy || !hasDraft || scoreUnavailable || (scoreLimit != null && scoreUsed >= scoreLimit)}
                    aria-describedby={`ai-score-tooltip-${question.id}`}
                    onClick={() => {
                      if (submitting || aiBusy || !hasDraft || scoreUnavailable || (scoreLimit != null && scoreUsed >= scoreLimit)) return;
                      prepareAiRequest();
                      onAiScore?.();
                    }}
                  >
                    <ClipboardCheck size={15} aria-hidden="true" />
                    {aiScoreLabel}{scoreLimit != null ? ` (${scoreUsed}/${scoreLimit})` : ''}
                  </button>
                  <span id={`ai-score-tooltip-${question.id}`} role="tooltip" className="exam-control-tooltip">
                    <strong>{aiScoreLabel}</strong>
                    <span>{scoreLimit != null && scoreUsed >= scoreLimit ? (locale === 'en' ? 'All scoring rounds used.' : '評分次數已用完。') : scoreUnavailable ? (locale === 'en' ? 'Checking scoring status or waiting for AI.' : '正在確認使用狀態或等待 AI 評分。') : hasDraft ? tr(isChinese ? 'practice.chineseAiScoreHelp' : 'practice.aiScoreHelp') : tr('practice.aiRequiresDraft')}</span>
                  </span>
                </div>}
                {scoreFeedback ? (
                  <div className="exam-control-tooltip-wrap">
                    <button
                      type="button"
                      className="exam-feedback-view-btn"
                      onClick={() => openFeedbackPanel('score', scoreFeedback, scoreAiUsageLogId)}
                      aria-label={viewScoreLabel}
                      aria-describedby={`view-score-tooltip-${question.id}`}
                    >
                      <Eye size={17} aria-hidden="true" />
                      <span className="exam-feedback-ready-dot" aria-hidden="true" />
                    </button>
                    <span id={`view-score-tooltip-${question.id}`} role="tooltip" className="exam-control-tooltip">
                      <strong>{viewScoreLabel}</strong>
                      <span>{tr('practice.viewScoreHelp')}</span>
                    </span>
                  </div>
                ) : null}
                {corpusSearch ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm exam-ai-btn exam-ai-btn--outline"
                    data-corpus-toggle
                    aria-expanded={corpusOpen}
                    onClick={toggleCorpus}
                  >
                    <BookOpen size={15} aria-hidden="true" />
                    {tr('corpus.button')}
                  </button>
                ) : null}
              </div>
            </div>
          )}
          <button
            type="button"
            className="exam-focus-btn exam-focus-btn--icon"
            onClick={() => setFocusWriting((value) => !value)}
            aria-pressed={focusWriting}
            aria-label={focusWriting ? tr('exam.exitFocusWriting') : tr('exam.focusWriting')}
            title={focusWriting ? tr('exam.exitFocusWriting') : tr('exam.focusWriting')}
          >
            {focusWriting ? <Minimize2 size={18} aria-hidden="true" /> : <Expand size={18} aria-hidden="true" />}
          </button>
        </div>

        {scaffoldPanel}
        {practiceSupport}
        <div className={`exam-writing-workbench${activeHint || aiPanel || showCorpusPanel ? ' exam-writing-workbench--with-assist' : ''}`}>
          <div className="exam-writing-compose">
            <div className="exam-writing-paper-wrap">
              {isEmail && emailParts ? (
                <div className="exam-email-compose" role="group" aria-label={tr('exam.emailCompose')}>
                  <div className="exam-email-compose__row">
                    <label className="exam-email-compose__label" htmlFor={`email-to-${question.id}`}>
                      {tr('exam.emailTo')}
                    </label>
                    <input
                      id={`email-to-${question.id}`}
                      className="exam-email-compose__input"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={tr('exam.emailToPlaceholder')}
                      value={emailParts.to}
                      onChange={(e) => updateEmailPart('to', e.target.value)}
                      onFocus={onFocus}
                      onBlur={onBlur}
                      onCopy={onCopy}
                      onCut={onCut}
                      onPaste={onPaste}
                      onContextMenu={onContextMenu}
                      readOnly={readOnly || emailToIsFixed}
                      disabled={submitting || aiBusy}
                      aria-label={tr('exam.emailTo')}
                      title={emailToIsFixed ? tr('exam.emailFixedField') : undefined}
                    />
                  </div>
                  <div className="exam-email-compose__row">
                    <label className="exam-email-compose__label" htmlFor={`email-subject-${question.id}`}>
                      {tr('exam.emailSubject')}
                    </label>
                    <input
                      id={`email-subject-${question.id}`}
                      className="exam-email-compose__input"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={tr('exam.emailSubjectPlaceholder')}
                      value={emailParts.subject}
                      onChange={(e) => updateEmailPart('subject', e.target.value)}
                      onFocus={onFocus}
                      onBlur={onBlur}
                      onCopy={onCopy}
                      onCut={onCut}
                      onPaste={onPaste}
                      onContextMenu={onContextMenu}
                      readOnly={readOnly || emailSubjectIsFixed}
                      disabled={submitting || aiBusy}
                      aria-label={tr('exam.emailSubject')}
                      title={emailSubjectIsFixed ? tr('exam.emailFixedField') : undefined}
                    />
                  </div>
                  <textarea
                    className="exam-writing-paper exam-writing-paper--email-body"
                    placeholder={resolvedPlaceholder}
                    value={emailParts.body}
                    readOnly={readOnly}
                    onChange={(e) => updateEmailPart('body', e.target.value)}
                    onFocus={onFocus}
                    onBlur={onBlur}
                    onCompositionStart={onCompositionStart}
                    onCompositionEnd={(e) => {
                      const next = serializeEmailAnswer({
                        to: emailParts.to,
                        subject: emailParts.subject,
                        body: e.currentTarget.value,
                      });
                      emitAnswer(next);
                      onCompositionEnd({
                        ...e,
                        currentTarget: { value: next },
                      } as React.CompositionEvent<HTMLTextAreaElement>);
                    }}
                    onCopy={onCopy}
                    onCut={onCut}
                    onPaste={onPaste}
                    onContextMenu={onContextMenu}
                    disabled={submitting || aiBusy}
                    spellCheck={false}
                    autoCorrect="off"
                    autoCapitalize="off"
                    data-gramm="false"
                    data-gramm_editor="false"
                    data-enable-grammarly="false"
                    aria-label={tr('exam.emailBody')}
                  />
                </div>
              ) : (
                <textarea
                  className="exam-writing-paper"
                  placeholder={resolvedPlaceholder}
                  value={userAnswer}
                  readOnly={readOnly}
                  onChange={onChange}
                  onFocus={onFocus}
                  onBlur={onBlur}
                  onCompositionStart={onCompositionStart}
                  onCompositionEnd={onCompositionEnd}
                  onCopy={onCopy}
                  onCut={onCut}
                  onPaste={onPaste}
                  onContextMenu={onContextMenu}
                  disabled={submitting || aiBusy}
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="off"
                  data-gramm="false"
                  data-gramm_editor="false"
                  data-enable-grammarly="false"
                  aria-label={writingAreaLabel}
                />
              )}
            </div>

            <footer className="exam-writing-footer exam-writing-footer--stats">
              <span className="exam-writing-stat">
                {isChinese ? '字數' : tr('exam.wordCount')}：<strong>{isChinese ? (userAnswer.match(/\p{Script=Han}|[A-Za-z]+(?:[-'][A-Za-z]+)*/gu) ?? []).length : wordCount}</strong> {isChinese ? '字' : tr('exam.wordsUnit')}
              </span>
              {!isChinese && isPractice && suggestedWords ? (
                <span className="exam-writing-stat exam-writing-stat--muted">
                  {tr('exam.suggestedWords')}：{suggestedWords} {tr('exam.wordsUnit')}
                </span>
              ) : null}
              {isPractice && !readOnly ? <span className="exam-writing-footer__hint">{tr('practice.workspaceStatus')}</span> : null}
            </footer>
          </div>

          {isPractice && (activeHint || aiPanel || showCorpusPanel) ? (
            <aside
              ref={assistanceRef}
              className="exam-assistance-panel"
              aria-live="polite"
              aria-label={activeHint ? getWritingHintGuidance(activeHint.level, locale).label : aiPanel ? aiPanel.title : tr('corpus.title')}
            >
              {activeHint ? (
                <div className="exam-hint-panel">
                  <div className="exam-assistance-panel__header">
                    <div className="exam-assistance-panel__title">
                      <Lightbulb size={18} aria-hidden="true" />
                      {getWritingHintGuidance(activeHint.level, locale).label}
                    </div>
                    <button
                      type="button"
                      className="exam-assistance-panel__close"
                      onClick={() => toggleHint(activeHint.level)}
                      aria-label={tr('practice.closePanel')}
                      title={tr('practice.closePanel')}
                    >
                      <X size={17} aria-hidden="true" />
                    </button>
                  </div>
                  <div
                    className="exam-hint-panel__body question-rich-content"
                    dangerouslySetInnerHTML={{
                      __html:
                        sanitizeQuestionHtml(activeHint.contentHtml) ||
                        `<p>${String(activeHint.contentHtml ?? '').replace(/</g, '&lt;')}</p>`,
                    }}
                  />
                </div>
              ) : null}

              {aiPanel ? (
                <div className="exam-ai-feedback-panel">
                  <div className="exam-assistance-panel__header">
                    <div className="exam-assistance-panel__title">{aiPanel.title}</div>
                    <button
                      type="button"
                      className="exam-assistance-panel__close"
                      onClick={() => {
                        onFeedbackPanelClose?.(aiPanel.kind);
                        setAiPanel(null);
                      }}
                      aria-label={tr('practice.closePanel')}
                      title={tr('practice.closePanel')}
                    >
                      <X size={17} aria-hidden="true" />
                    </button>
                  </div>
                  {(aiPanel.kind === 'revision' ? revisionFeedbackOutdated : scoreFeedbackOutdated) ? (
                    <div className="alert alert-warning mb-md" role="status">
                      {tr('practice.feedbackOutdated')}
                    </div>
                  ) : null}
                  {aiPanel.kind === 'revision' ? <div className="exam-ai-feedback-panel__body">
                    <AdviceFeedback feedback={aiPanel.body} en={locale === 'en'} />
                  </div> : <div className="exam-ai-feedback-panel__body text-pre-wrap">
                    {renderAiFeedbackMarkup(aiPanel.body)}
                  </div>}
                  {aiPanel.kind === 'revision' && aiPanel.aiUsageLogId && onAdoptRevision && <div className="p-md">
                    <p className="text-sm">{tr('practice.adoptionHelp')}</p>
                    <button type="button" className="btn btn-secondary" disabled={submitting || aiBusy || !hasDraft || revisionHistory.some(entry => entry.aiUsageLogId === aiPanel.aiUsageLogId && entry.adopted)}
                      onClick={() => onAdoptRevision(aiPanel.aiUsageLogId!)}>
                      {revisionHistory.some(entry => entry.aiUsageLogId === aiPanel.aiUsageLogId && entry.adopted) ? tr('practice.adoptionSaved') : tr('practice.saveAdoption')}
                    </button>
                  </div>}
                </div>
              ) : null}

              {showCorpusPanel && corpusSearch ? (
                <CorpusSearchPanel search={corpusSearch} labels={corpusLabels} onClose={toggleCorpus} />
              ) : null}
            </aside>
          ) : null}
        </div>
      </section>
    </div>
  );
}
