import { sanitizeQuestionHtml } from '../utils/questionRichText';

type StudentResponse = {
  name?: string;
  responseHtml?: string;
};

type AcademicDiscussionStudentResponsesProps = {
  student1?: StudentResponse;
  student2?: StudentResponse;
  title: string;
  className?: string;
};

function renderResponse(name: string | undefined, responseHtml: string | undefined) {
  const html = sanitizeQuestionHtml(responseHtml);
  if (!name?.trim() && !html) return null;
  return (
    <article className="exam-student-response">
      {name?.trim() ? <h5 className="exam-student-response__name">{name.trim()}</h5> : null}
      {html ? (
        <div
          className="question-rich-content question-rich-content--exam exam-student-response__body"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : null}
    </article>
  );
}

export default function AcademicDiscussionStudentResponses({
  student1,
  student2,
  title,
  className = '',
}: AcademicDiscussionStudentResponsesProps) {
  const first = renderResponse(student1?.name, student1?.responseHtml);
  const second = renderResponse(student2?.name, student2?.responseHtml);
  if (!first && !second) return null;

  return (
    <section className={`exam-structured-block exam-student-responses${className ? ` ${className}` : ''}`}>
      <h4 className="exam-structured-block__title">{title}</h4>
      <div className="exam-student-responses__list">
        {first}
        {second}
      </div>
    </section>
  );
}
