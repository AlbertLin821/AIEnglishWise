import React from 'react';
import type { StudentLocale } from '../i18n/studentMessages';
import {
  orderedQuestionTypes,
  resolveTypeInstructionText,
  type QuestionTypeKey,
  type TypeInstructionsMap,
} from '../utils/examTypeInstructions';
import { useStudentLocale } from '../i18n/StudentLocaleContext';
import { getStudentString } from '../i18n/studentMessages';
import { writingTypeLabel } from '../utils/writingQuestionMeta';

type ExamTypeInstructionsBlockProps = {
  questionTypes: string[];
  typeInstructions?: TypeInstructionsMap | null;
};

function typeSectionTitle(type: QuestionTypeKey, locale: StudentLocale): string {
  const lang = locale === 'en' ? 'en' : 'zh';
  if (type === 'multiple_choice') {
    return lang === 'en' ? 'Multiple Choice' : '選擇題（單選）';
  }
  if (type === 'multiple_selection') {
    return lang === 'en' ? 'Multiple Selection' : '選擇題（多選）';
  }
  return writingTypeLabel(
    type as 'essay' | 'general_paragraph_writing' | 'essay_writing' | 'paragraph_writing' | 'email_writing' | 'academic_discussion',
    lang,
  );
}

const ExamTypeInstructionsBlock: React.FC<ExamTypeInstructionsBlockProps> = ({
  questionTypes,
  typeInstructions,
}) => {
  const { locale, t } = useStudentLocale();
  const ordered = orderedQuestionTypes(questionTypes);
  if (ordered.length === 0) return null;

  return (
    <div className="mb-xl">
      <h3 className="mb-sm">{t('examIntro.typeInstructionsTitle')}</h3>
      <div className="flex flex-col gap-md">
        {ordered.map((type) => (
          <div key={type} className="card" style={{ background: 'var(--color-bg-alt)', padding: 'var(--space-md)' }}>
            <h4 className="mb-xs text-sm">{typeSectionTitle(type, locale)}</h4>
            <p className="text-secondary text-sm mb-0" style={{ lineHeight: 1.75, whiteSpace: 'pre-wrap' }}>
              {resolveTypeInstructionText(type, locale, typeInstructions)}
            </p>
          </div>
        ))}
      </div>
      <p className="text-xs text-secondary mt-sm mb-0">{getStudentString(locale, 'examIntro.typeInstructionsNote')}</p>
    </div>
  );
};

export default ExamTypeInstructionsBlock;
