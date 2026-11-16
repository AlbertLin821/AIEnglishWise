import { createPortal } from 'react-dom';
import QuestionRichContent from './QuestionRichContent';
import AcademicDiscussionStudentResponses from './AcademicDiscussionStudentResponses';
import { structuredPlainTextToHtml } from '../utils/questionRichText';
import { resolveTargetWordPair } from '../utils/writingQuestionMeta';

export type QuestionStudentPreviewData = {
  type: string;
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
  if (!open || typeof document === 'undefined') return null;

  const isEssay = data.type === 'essay';
  const isEssayWriting = data.type === 'essay_writing';
  const isEmail = data.type === 'email_writing';
  const isAcademic = data.type === 'academic_discussion';
  const isWriting = ['essay', 'general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion'].includes(data.type);
  const writingPointsLabel = isEmail ? '題目要求' : '寫作重點';
  const imageSrc =
    data.imageUrl && data.getImageSrc
      ? data.getImageSrc(data.imageUrl)
      : data.imageUrl || '';
  const hasImage = Boolean(imageSrc);
  const { word1, word2 } = resolveTargetWordPair(data.word1, data.word2);
  const hasWordPair = Boolean(word1 || word2);

  return createPortal(
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="學生視圖預覽"
      onClick={onClose}
    >
      <div
        className="card modal-card modal-card--lg question-student-preview-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex justify-between items-center gap-md mb-lg">
          <div className="min-w-0">
            <h3 className="mb-0">學生視圖預覽</h3>
            <p className="text-secondary text-sm mb-0 mt-xs">此為學生作答時大致會看到的排版</p>
          </div>
          <button type="button" className="btn btn-secondary shrink-0" onClick={onClose}>
            關閉
          </button>
        </div>

        <div className={`question-student-preview-modal__body${isWriting ? ' exam-question-zone' : ''}`}>
          {isWriting ? (
            <>
              <div className="exam-zone-header">
                <h4 className="exam-zone-header__title mb-0">寫作任務</h4>
              </div>
              <div className={`exam-question-body${hasImage ? ' exam-question-body--split' : ''}`}>
                {hasImage ? (
                  <figure className="exam-question-visual">
                    <div className="exam-question-visual__frame">
                      <img src={imageSrc} alt={data.imageAlt || '題目圖片'} />
                    </div>
                    {data.imageAlt ? <figcaption>{data.imageAlt}</figcaption> : null}
                  </figure>
                ) : null}

                <div className="exam-question-copy">
                  {!isEssayWriting && data.directionsHtml?.trim() ? (
                    <section className="exam-structured-block">
                      <h4 className="exam-structured-block__title">作答說明</h4>
                      <div
                        className="question-rich-content question-rich-content--exam"
                        dangerouslySetInnerHTML={{ __html: structuredPlainTextToHtml(data.directionsHtml) }}
                      />
                    </section>
                  ) : null}

                  {isEssay && hasWordPair ? (
                    <div className="exam-word-pair" role="group" aria-label="指定字彙">
                      <p className="exam-word-pair__label">指定字彙</p>
                      <p className="exam-word-pair__hint">請務必在句子中使用以下單字</p>
                      <div className="exam-word-pair__words">
                        {word1 ? <span className="exam-word-chip">{word1}</span> : null}
                        {word1 && word2 ? <span className="exam-word-pair__plus">+</span> : null}
                        {word2 ? <span className="exam-word-chip">{word2}</span> : null}
                      </div>
                    </div>
                  ) : null}

                  {isAcademic && (data.contentHtml || data.content) ? (
                    <section className="exam-structured-block">
                      <h4 className="exam-structured-block__title">教授提問</h4>
                      <QuestionRichContent
                        content={data.content}
                        contentHtml={data.contentHtml}
                        className="question-rich-content question-rich-content--exam"
                      />
                    </section>
                  ) : !isAcademic ? (
                    isEssayWriting ? (
                      <section className="exam-structured-block">
                        <h4 className="exam-structured-block__title">題目說明</h4>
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
                      title="學生回應"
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

                  {!isAcademic && !isEssayWriting && data.writingPointsHtml?.trim() ? (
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
                    <h4 className="exam-zone-header__title mb-0">寫作區</h4>
                  </div>
                  <div className="exam-email-compose mt-sm">
                    <div className="exam-email-compose__row">
                      <span className="exam-email-compose__label">收件人</span>
                      <span className="exam-email-compose__input text-secondary">
                        {data.emailTo || '（尚未設定）'}
                      </span>
                    </div>
                    <div className="exam-email-compose__row">
                      <span className="exam-email-compose__label">主旨</span>
                      <span className="exam-email-compose__input text-secondary">
                        {data.emailSubject || '（尚未設定）'}
                      </span>
                    </div>
                    <div className="p-md text-secondary text-sm">（學生在此撰寫 Email 內文）</div>
                  </div>
                </div>
              ) : (
                <div className="exam-writing-zone mt-md">
                  <div className="exam-zone-header">
                    <h4 className="exam-zone-header__title mb-0">寫作區</h4>
                  </div>
                  <div className="p-md text-secondary text-sm">（學生在此輸入答案）</div>
                </div>
              )}
            </>
          ) : (
            <div className="p-md">
              {hasImage ? (
                <figure className="exam-question-visual mb-md">
                  <div className="exam-question-visual__frame">
                    <img src={imageSrc} alt={data.imageAlt || '題目圖片'} />
                  </div>
                </figure>
              ) : null}
              <QuestionRichContent
                content={data.content}
                contentHtml={data.contentHtml}
                className="question-rich-content"
              />
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
