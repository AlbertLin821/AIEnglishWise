import { useState } from 'react';
import { feedbackVersions, formatBilingualAiFeedback, type FeedbackLanguage } from '../utils/aiFeedbackLocale';
import { parseWritingAssessment } from '../utils/writingAssessment';
import WritingAssessment from './WritingAssessment';
import { renderAiFeedbackMarkup } from '../utils/aiFeedbackMarkup';
import {
  parseStructuredWritingFeedback,
  writingFeedbackSectionLabel,
} from '../utils/parseStructuredWritingFeedback';

type AiFeedbackDisplayProps = {
  feedback: string | Partial<Record<FeedbackLanguage, string | null>> | null | undefined;
  locale: 'zh-TW' | 'en';
  pending?: boolean;
  pendingLabel?: string;
  title?: string;
  answer?: string;
};

export default function AiFeedbackDisplay({
  feedback,
  locale,
  pending = false,
  pendingLabel,
  title,
  answer = '',
}: AiFeedbackDisplayProps) {
  const [selection, setSelection] = useState<FeedbackLanguage>();
  const overall = feedback && typeof feedback === 'object' ? feedback : null;
  const { versions, fallback } = feedbackVersions(!pending && typeof feedback === 'string' ? feedback : '');
  if (overall && !pending) {
    for (const lang of ['zh-TW', 'en', 'vi'] as const) {
      const body = overall[lang]?.trim();
      if (body) versions.set(lang, body);
    }
  }
  const Heading = overall ? 'h3' : 'h5';
  const languages = (['zh-TW', 'en', 'vi'] as const).filter(lang => versions.has(lang));
  const language = selection && versions.has(selection) ? selection : versions.has(locale) ? locale : languages[0];
  const text = versions.get(language) ?? fallback;
  const labels = { 'zh-TW': '繁中', en: 'EN', vi: 'VI' };
  return <>
    <div className="feedback-heading">
      {title && <Heading className="exam-result-block__label">{title}</Heading>}
      {languages.length > 1 && <div className="feedback-switch" role="group"
        aria-label={locale === 'en' ? 'Feedback language' : '評語語言'}>
        {languages.map(lang => <button key={lang} type="button" lang={lang}
          aria-pressed={language === lang} onClick={() => setSelection(lang)}>
          {labels[lang]}
        </button>)}
      </div>}
    </div>
    {overall ? <p lang={language} className="exam-result-overall__text">{text}</p> : <div lang={language}>
      {text ? <FeedbackBody text={text} locale={language ?? locale} versions={versions} answer={answer} />
        : <p className="exam-result-feedback-fallback mb-0">{pendingLabel}</p>}
    </div>}
  </>;
}

function FeedbackBody({ text, locale, versions, answer }: {
  text: string;
  locale: FeedbackLanguage;
  versions: Map<FeedbackLanguage, string>;
  answer: string;
}) {
  const report = parseWritingAssessment(text);
  if (report) {
    const sources = (['en', 'zh-TW', 'vi'] as const).flatMap(lang => {
      const version = versions.get(lang);
      if (!version) return [];
      const source = version === text ? report : parseWritingAssessment(version);
      if (!source || source.criteria.length !== report.criteria.length) return [];
      return [source.criteria];
    });
    return <WritingAssessment report={report} answer={answer} sources={sources} locale={locale} />;
  }
  const structured = locale === 'vi' ? null : parseStructuredWritingFeedback(text);
  if (structured) {
    return (
      <div className="exam-result-feedback-sections">
        {structured.sections.map((section) => (
          <section key={`${section.order}-${section.title}`} className="exam-result-feedback-section">
            <h6 className="exam-result-feedback-section__title">
              {section.order}. {locale === 'vi' ? section.title : writingFeedbackSectionLabel(section.title, locale)}
            </h6>
            <div className="exam-result-feedback-section__body">
              {renderAiFeedbackMarkup(section.body)}
            </div>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="exam-result-feedback-fallback">
      {renderAiFeedbackMarkup(versions.size ? text : formatBilingualAiFeedback(text))}
    </div>
  );
}
