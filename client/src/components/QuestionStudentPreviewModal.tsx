import { useState } from 'react';
import ChoiceQuestionOptions from './ChoiceQuestionOptions';
import { createPortal } from 'react-dom';
import QuestionRichContent from './QuestionRichContent';
import AcademicDiscussionStudentResponses from './AcademicDiscussionStudentResponses';
import { structuredPlainTextToHtml } from '../utils/questionRichText';
import { resolveTargetWordPair } from '../utils/writingQuestionMeta';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';
import { X } from 'lucide-react';
import './QuestionEditor.css';

export type QuestionStudentPreviewData = {
  type: string;
  options?: string[];
  content?: string;
  contentHtml?: string;
  imageUrl?: string;
  imageAlt?: string;
  getImageSrc?: (url: string) => string;
  word1?: string;
  word2?: string;
  directionsHtml?: string;
  writingPointsHtml?: string;
  emailTo?: string;
  emailSubject?: string;
  student1Name?: string;
  student1ResponseHtml?: string;
  student2Name?: string;
  student2ResponseHtml?: string;
};

function PreviewChoices({ options, multiple, label }: { options: string[]; multiple: boolean; label: string }) {
  const [selected, setSelected] = useState<string[]>([]);
  return <ChoiceQuestionOptions options={options.filter(option => option.trim())} multiple={multiple}
    label={label} selection={selected.join(',')}
    onSelect={letter => setSelected(previous => multiple
      ? previous.includes(letter) ? previous.filter(value => value !== letter) : [...previous, letter]
      : [letter])} />;
}

type QuestionStudentPreviewModalProps = {
  open: boolean;
  onClose: () => void;
  data: QuestionStudentPreviewData;
};

export default function QuestionStudentPreviewModal({
  open,
  onClose,
  data,
}: QuestionStudentPreviewModalProps) {
  const { locale } = useTeacherLocale();
  const copy = locale === 'en' ? {
    title: 'Student view preview', description: 'Approximate layout students will see while answering', close: 'Close', task: 'Writing task', image: 'Question image', directions: 'Directions', words: 'Required vocabulary', wordHint: 'Use the following words in your sentences', professor: 'Professor’s question', question: 'Question instructions', responses: 'Student responses', requirements: 'Task requirements', points: 'Writing points', writing: 'Writing area', to: 'To', subject: 'Subject', unset: '(Not set)', emailBody: '(Students write the email body here)', answer: '(Students enter their answer here)',
  } : {
    title: '學生視圖預覽', description: '此為學生作答時大致會看到的排版', close: '關閉', task: '寫作任務', image: '題目圖片', directions: '作答說明', words: '指定字彙', wordHint: '請務必在句子中使用以下單字', professor: '教授提問', question: '題目說明', responses: '學生回應', requirements: '題目要求', points: '寫作重點', writing: '寫作區', to: '收件人', subject: '主旨', unset: '（尚未設定）', emailBody: '（學生在此撰寫 Email 內文）', answer: '（學生在此輸入答案）',
  };
  if (!open || typeof document === 'undefined') return null;

  const isEssay = data.type === 'essay';
  const isEssayWriting = data.type === 'essay_writing';
  const isEmail = data.type === 'email_writing';
  const isAcademic = data.type === 'academic_discussion';
  const isChinese = data.type === 'chinese_writing';
  const isWriting = ['essay', 'general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion', 'chinese_writing'].includes(data.type);
  const writingPointsLabel = isChinese ? '寫作情境與引導' : isEmail ? copy.requirements : copy.points;
  const imageSrc =
    data.imageUrl && data.getImageSrc
      ? data.getImageSrc(data.imageUrl)
      : data.imageUrl || '';
  const hasImage = !isChinese && Boolean(imageSrc);
  const { word1, word2 } = resolveTargetWordPair(data.word1, data.word2);
  const hasWordPair = Boolean(word1 || word2);

  return createPortal(
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={copy.title}
      onClick={onClose}
    >
      <div
        className="card modal-card modal-card--lg question-student-preview-modal wq-dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="wq-dialog__title">{copy.title}</h2>
        <p className="wq-dialog__lead">{copy.description}</p>

        <div className={`question-student-preview-modal__body${isWriting ? ' exam-question-zone' : ''}`}>
          {isWriting ? (
            <>
              <div className="exam-zone-header">
                <h4 className="exam-zone-header__title mb-0">{isChinese ? '題目' : copy.task}</h4>
              </div>
              <div className={`exam-question-body${hasImage ? ' exam-question-body--split' : ''}`}>
                {hasImage ? (
                  <figure className="exam-question-visual">
                    <div className="exam-question-visual__frame">
                      <img src={imageSrc} alt={data.imageAlt || copy.image} />
                    </div>
                    {data.imageAlt ? <figcaption>{data.imageAlt}</figcaption> : null}
                  </figure>
                ) : null}

                <div className="exam-question-copy">
                  {!isChinese && !isEssayWriting && data.directionsHtml?.trim() ? (
                    <section className="exam-structured-block">
                      <h4 className="exam-structured-block__title">{copy.directions}</h4>
                      <div
                        className="question-rich-content question-rich-content--exam"
                        dangerouslySetInnerHTML={{ __html: structuredPlainTextToHtml(data.directionsHtml) }}
                      />
                    </section>
                  ) : null}

                  {isEssay && hasWordPair ? (
                    <div className="exam-word-pair" role="group" aria-label={copy.words}>
                      <p className="exam-word-pair__label">{copy.words}</p>
                      <p className="exam-word-pair__hint">{copy.wordHint}</p>
                      <div className="exam-word-pair__words">
                        {word1 ? <span className="exam-word-chip">{word1}</span> : null}
                        {word1 && word2 ? <span className="exam-word-pair__plus">+</span> : null}
                        {word2 ? <span className="exam-word-chip">{word2}</span> : null}
                      </div>
                    </div>
                  ) : null}

                  {isAcademic && (data.contentHtml || data.content) ? (
                    <section className="exam-structured-block">
                      <h4 className="exam-structured-block__title">{copy.professor}</h4>
                      <QuestionRichContent
                        content={data.content}
                        contentHtml={data.contentHtml}
                        className="question-rich-content question-rich-content--exam"
                      />
                    </section>
                  ) : !isAcademic ? (
                    isEssayWriting ? (
                      <section className="exam-structured-block">
                        <h4 className="exam-structured-block__title">{copy.question}</h4>
                        <QuestionRichContent
                          content={data.content}
                          contentHtml={data.contentHtml}
                          className="question-rich-content question-rich-content--exam question-rich-content--writing"
                        />
                      </section>
                    ) : (
                      <QuestionRichContent
                        content={data.content}
                        contentHtml={data.contentHtml}
                        className="question-rich-content question-rich-content--exam question-rich-content--writing"
                      />
                    )
                  ) : null}

                  {isAcademic ? (
                    <AcademicDiscussionStudentResponses
                      title={copy.responses}
                      student1={{
                        name: data.student1Name,
                        responseHtml: data.student1ResponseHtml,
                      }}
                      student2={{
                        name: data.student2Name,
                        responseHtml: data.student2ResponseHtml,
                      }}
                    />
                  ) : null}

                  {!isAcademic && !isEssayWriting && (isChinese || data.writingPointsHtml?.trim()) ? (
                    <section className="exam-structured-block">
                      <h4 className="exam-structured-block__title">{writingPointsLabel}</h4>
                      <div
                        className="question-rich-content question-rich-content--exam"
                        dangerouslySetInnerHTML={{ __html: structuredPlainTextToHtml(data.writingPointsHtml) }}
                      />
                    </section>
                  ) : null}
                </div>
              </div>

              {isEmail ? (
                <div className="exam-writing-zone mt-md">
                  <div className="exam-zone-header">
                    <h4 className="exam-zone-header__title mb-0">{isChinese ? '寫作區域' : copy.writing}</h4>
                  </div>
                  <div className="exam-email-compose mt-sm">
                    <div className="exam-email-compose__row">
                      <span className="exam-email-compose__label">{copy.to}</span>
                      <span className="exam-email-compose__input text-secondary">
                        {data.emailTo || copy.unset}
                      </span>
                    </div>
                    <div className="exam-email-compose__row">
                      <span className="exam-email-compose__label">{copy.subject}</span>
                      <span className="exam-email-compose__input text-secondary">
                        {data.emailSubject || copy.unset}
                      </span>
                    </div>
                    <div className="p-md text-secondary text-sm">{copy.emailBody}</div>
                  </div>
                </div>
              ) : (
                <div className="exam-writing-zone mt-md">
                  <div className="exam-zone-header">
                    <h4 className="exam-zone-header__title mb-0">{isChinese ? '寫作區域' : copy.writing}</h4>
                  </div>
                  <div className="p-md text-secondary text-sm">{copy.answer}</div>
                </div>
              )}
            </>
          ) : (
            <div className="p-md">
              {hasImage ? (
                <figure className="exam-question-visual mb-md">
                  <div className="exam-question-visual__frame">
                    <img src={imageSrc} alt={data.imageAlt || copy.image} />
                  </div>
                </figure>
              ) : null}
              <QuestionRichContent
                content={data.content}
                contentHtml={data.contentHtml}
                className="question-rich-content"
              />
              {data.options && <PreviewChoices options={data.options} multiple={data.type === 'multiple_selection'} label={copy.question} />}
            </div>
          )}
        </div>
        {/* Last in the markup so the keyboard starts in the preview; the grid puts it beside the title. */}
        <button type="button" className="staff-dialog__close" onClick={onClose}>
          <X size={18} aria-hidden="true" />
          <span className="staff-sr">{copy.close}</span>
        </button>
      </div>
    </div>,
    document.body,
  );
}
