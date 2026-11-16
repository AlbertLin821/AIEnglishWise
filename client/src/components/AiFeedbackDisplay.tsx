import { formatBilingualAiFeedback, getLocalizedAiFeedback } from '../utils/aiFeedbackLocale';
import { renderAiFeedbackMarkup } from '../utils/aiFeedbackMarkup';
import {
  parseStructuredWritingFeedback,
  writingFeedbackSectionLabel,
} from '../utils/parseStructuredWritingFeedback';

type AiFeedbackDisplayProps = {
  feedback: string | null | undefined;
  locale: 'zh-TW' | 'en';
  pending?: boolean;
  pendingLabel?: string;
};

export default function AiFeedbackDisplay({
  feedback,
  locale,
  pending = false,
  pendingLabel,
}: AiFeedbackDisplayProps) {
  if (pending) {
    return <p className="exam-result-feedback-fallback mb-0">{pendingLabel}</p>;
  }

  const localized = getLocalizedAiFeedback(feedback, locale);
  const structured = /VI:\s*\S/i.test(localized) ? null : parseStructuredWritingFeedback(localized);
  if (structured) {
    return (
      <div className="exam-result-feedback-sections">
        {structured.sections.map((section) => (
          <section key={`${section.order}-${section.title}`} className="exam-result-feedback-section">
            <h6 className="exam-result-feedback-section__title">
              {section.order}. {writingFeedbackSectionLabel(section.title, locale)}
            </h6>
            <div className="exam-result-feedback-section__body">
              {renderAiFeedbackMarkup(section.body)}
            </div>
          </section>
        ))}
      </div>
    );
  }

  const formatted = /VI:\s*\S/i.test(localized) ? localized : formatBilingualAiFeedback(localized);
  if (!formatted) {
    return <p className="exam-result-feedback-fallback mb-0">{pendingLabel}</p>;
  }

  return (
    <div className="exam-result-feedback-fallback">
      {renderAiFeedbackMarkup(formatted)}
    </div>
  );
}
