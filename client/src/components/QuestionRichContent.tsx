import {
  absolutizeUploadSrc,
  plainTextToQuestionHtml,
  sanitizeQuestionHtml,
} from '../utils/questionRichText';
import { getServerOrigin } from '../api';

type QuestionRichContentProps = {
  content?: string | null;
  contentHtml?: string | null;
  className?: string;
};

export default function QuestionRichContent({
  content,
  contentHtml,
  className,
}: QuestionRichContentProps) {
  const html = absolutizeUploadSrc(
    sanitizeQuestionHtml(contentHtml) || plainTextToQuestionHtml(content),
    getServerOrigin(),
  );

  if (!html) {
    return null;
  }

  return (
    <div
      className={className}
      // Server sanitizes saved content; client sanitizes again for defense in depth.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
