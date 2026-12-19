import { useId, useLayoutEffect, useRef } from 'react';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';
import RichQuestionEditor from './RichQuestionEditor';
import { defaultSuggestedWordCount, isWritingQuestionType } from '../utils/writingQuestionMeta';
import './QuestionEditor.css';

type WritingQuestionEditorFieldsProps = {
  examId: number;
  type: string;
  content: string;
  contentHtml: string;
  onContentChange: (value: { text: string; html: string; json: unknown }) => void;
  word1: string;
  word2: string;
  onWord1Change: (value: string) => void;
  onWord2Change: (value: string) => void;
  writingPointsHtml: string;
  onWritingPointsChange: (value: string) => void;
  directionsHtml: string;
  onDirectionsChange: (value: string) => void;
  emailTo?: string;
  emailSubject?: string;
  onEmailToChange?: (value: string) => void;
  onEmailSubjectChange?: (value: string) => void;
  student1Name: string;
  student1ResponseHtml: string;
  student2Name: string;
  student2ResponseHtml: string;
  onStudent1NameChange: (value: string) => void;
  onStudent1ResponseChange: (value: string) => void;
  onStudent2NameChange: (value: string) => void;
  onStudent2ResponseChange: (value: string) => void;
  suggestedWordCount: string;
  onSuggestedWordCountChange: (value: string) => void;
  practice: boolean;
};

export const DEFAULT_ACADEMIC_DISCUSSION_DIRECTIONS =
  'A professor has posted a question about a field-specific issue in one department. Two students have responded with different views.\nWrite a post of at least 100 words. State which student you agree with more, support your opinion with reasons or examples from your own knowledge, and give your own viewpoint.\n\n教授提出一個與各系專業相關的學術討論問題，兩位同學已發表不同看法。\n請寫一段至少 100 字的英文回覆，表明你較同意哪位同學，並提出理由、例子與自己的觀點。';

function getPromptPlaceholder(type: string): string {
  switch (type) {
    case 'essay':
      return '題目說明：描述任務、指定單字用法與評分方向（中英皆可）。';
    case 'general_paragraph_writing':
      return '題目說明：描述段落主題、寫作目的、內容範圍與評分方向（中英皆可）。';
    case 'essay_writing':
      return '題目說明：描述作文主題、立場、寫作目的、內容要求與評分方向（中英皆可）。';
    case 'paragraph_writing':
      return '題目說明：描述圖表主題、資料背景與寫作任務。';
    case 'email_writing':
      return '情境說明：請寫明收件對象、溝通目的與背景，並在下方設定學生看到的固定收件人與主旨。';
    case 'academic_discussion':
      return '教授提問：英文問題與中文說明（中英皆可）。';
    default:
      return '請輸入題目敘述。';
  }
}

function getDirectionsPlaceholder(type: string): string {
  switch (type) {
    case 'general_paragraph_writing':
      return '例：請依題目撰寫英文段落，包含明確主旨、支持理由、說明或例子，以及適當結尾。';
    case 'essay_writing':
      return '例：請依題目撰寫英文作文，包含引言與明確主旨、完整的正文論述，以及適當結論。';
    case 'paragraph_writing':
      return '例：請根據圖表寫一段 50–70 字的英文短文，需包含主題、趨勢、數字與比較。';
    case 'email_writing':
      return '例：請閱讀下面情境，寫一封 80–120 字的英文 Email。收件人與主旨由題目預先設定；內文須包含題目要求的所有重點。';
    case 'academic_discussion':
      return DEFAULT_ACADEMIC_DISCUSSION_DIRECTIONS;
    default:
      return '';
  }
}

export default function WritingQuestionEditorFields({
  examId,
  type,
  content,
  contentHtml,
  onContentChange,
  word1,
  word2,
  onWord1Change,
  onWord2Change,
  writingPointsHtml,
  onWritingPointsChange,
  directionsHtml,
  onDirectionsChange,
  emailTo = '',
  emailSubject = '',
  onEmailToChange,
  onEmailSubjectChange,
  student1Name,
  student1ResponseHtml,
  student2Name,
  student2ResponseHtml,
  onStudent1NameChange,
  onStudent1ResponseChange,
  onStudent2NameChange,
  onStudent2ResponseChange,
  suggestedWordCount,
  onSuggestedWordCountChange,
  practice,
}: WritingQuestionEditorFieldsProps) {
  const { locale } = useTeacherLocale();
  const en = locale === 'en';
  const directionsRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = directionsRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${Math.max(100, el.scrollHeight)}px`; }
  }, [directionsHtml, type]);
  const id = useId();
  const isEssay = type === 'essay';
  const isChinese = type === 'chinese_writing';
  const isGeneralParagraph = type === 'general_paragraph_writing';
  const isEssayWriting = type === 'essay_writing';
  const isChart = type === 'paragraph_writing';
  const isEmail = type === 'email_writing';
  const isAcademic = type === 'academic_discussion';
  const showDirections = isGeneralParagraph || isChart || isEmail || isAcademic;
  const promptLabel = en
    ? (isAcademic ? 'Professor’s question' : isEmail ? 'Email scenario' : 'Question prompt')
    : isChinese ? '題目' : isAcademic
    ? '教授提問'
    : isEmail
      ? '情境說明'
      : '題目說明';
  const writingPointsLabel = en
    ? (isChinese ? 'Writing context and guidance' : isEmail ? 'Task requirements' : 'Writing points')
    : isChinese ? '寫作情境與引導' : isEmail ? '題目要求' : '寫作重點';
  const writingPointsPlaceholder = isChinese ? '請說明寫作背景、對象、目的與引導問題。' : isEmail
    ? '條列 Email 須包含的重點，例：explain why you are writing / suggest a meeting time'
    : isEssayWriting
      ? '條列作文須包含的內容，例：明確論點、2–3 個正文段落、支持理由與例證、反方觀點及結論。'
      : isGeneralParagraph
      ? '條列段落須包含的內容，例：明確主旨、2–3 個支持理由、具體例子與結尾。'
      : '條列寫作要求，例：描述動作、使用指定字彙、文法提示。';
  const students = [
    {
      title: en ? 'First student' : '學生一',
      name: student1Name,
      response: student1ResponseHtml,
      onNameChange: onStudent1NameChange,
      onResponseChange: onStudent1ResponseChange,
      namePlaceholder: en ? 'e.g. Emily' : '例：Emily',
      responsePlaceholder: en ? 'First student response' : '學生一回覆（英文，可含中文說明）',
    },
    {
      title: en ? 'Second student' : '學生二',
      name: student2Name,
      response: student2ResponseHtml,
      onNameChange: onStudent2NameChange,
      onResponseChange: onStudent2ResponseChange,
      namePlaceholder: en ? 'e.g. Jason' : '例：Jason',
      responsePlaceholder: en ? 'Second student response' : '學生二回覆（英文，可含中文說明）',
    },
  ];

  return (
    <div className="writing-question-fields">
      {showDirections ? (
        <div className="staff-field">
          <label className="staff-field__label" htmlFor={`${id}-directions`}>{en ? 'Directions' : '作答說明'}</label>
          <textarea
            id={`${id}-directions`}
            ref={directionsRef}
            className="staff-input"
            rows={4}
            placeholder={en ? 'Enter the instructions students should follow.' : getDirectionsPlaceholder(type)}
            value={directionsHtml}
            onChange={(e) => onDirectionsChange(e.target.value)}
          />
        </div>
      ) : null}

      <div className="staff-field" role="group" aria-labelledby={`${id}-prompt`}>
        <span className="staff-field__label" id={`${id}-prompt`}>{promptLabel}</span>
        <RichQuestionEditor
          examId={examId}
          content={contentHtml || content}
          placeholder={en ? 'Enter the question or writing task.' : getPromptPlaceholder(type)}
          onChange={onContentChange}
        />
      </div>

      {isAcademic ? (
        <div className="writing-question-fields__group" role="group" aria-labelledby={`${id}-responses`}>
          <p className="writing-question-fields__group-title" id={`${id}-responses`}>{en ? 'Student responses' : '學生回應'}</p>
          {students.map((student, index) => (
            <div key={index} className="writing-question-fields__student">
              <div className="staff-field">
                <label className="staff-field__label" htmlFor={`${id}-student-${index}-name`}>
                  {en ? `${student.title}: name` : `${student.title}姓名`}
                </label>
                <input
                  id={`${id}-student-${index}-name`}
                  className="staff-input writing-question-fields__short"
                  placeholder={student.namePlaceholder}
                  value={student.name}
                  onChange={(e) => student.onNameChange(e.target.value)}
                />
              </div>
              <div className="staff-field">
                <label className="staff-field__label" htmlFor={`${id}-student-${index}-response`}>
                  {en ? `${student.title}: response` : `${student.title}回覆`}
                </label>
                <textarea
                  id={`${id}-student-${index}-response`}
                  className="staff-input"
                  rows={4}
                  placeholder={student.responsePlaceholder}
                  value={student.response}
                  onChange={(e) => student.onResponseChange(e.target.value)}
                />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {isEssay ? (
        <div className="staff-field" role="group" aria-labelledby={`${id}-words-pair`}>
          <span className="staff-field__label" id={`${id}-words-pair`}>{en ? 'Required vocabulary' : '指定單字'}</span>
          <div className="staff-form__row">
            <input
              className="staff-input"
              aria-label={en ? 'First required word' : '指定單字一'}
              placeholder={en ? 'First word, e.g. create' : 'word1，例：create'}
              value={word1}
              onChange={(e) => onWord1Change(e.target.value)}
            />
            <input
              className="staff-input"
              aria-label={en ? 'Second required word' : '指定單字二'}
              placeholder={en ? 'Second word, e.g. task' : 'word2，例：task'}
              value={word2}
              onChange={(e) => onWord2Change(e.target.value)}
            />
          </div>
        </div>
      ) : null}

      {!isAcademic && !isEssayWriting ? (
        <div className="staff-field">
          <label className="staff-field__label" htmlFor={`${id}-writing-guidance`}>{writingPointsLabel}</label>
          <textarea
            id={`${id}-writing-guidance`}
            name="writingGuidance"
            className="staff-input"
            rows={4}
            placeholder={en ? 'Describe the requirements and points students should cover.' : writingPointsPlaceholder}
            value={writingPointsHtml}
            onChange={(e) => onWritingPointsChange(e.target.value)}
          />
        </div>
      ) : null}

      {isEmail ? (
        <div className="writing-question-fields__group" role="group" aria-labelledby={`${id}-email`}>
          <p className="writing-question-fields__group-title" id={`${id}-email`}>{en ? 'Fixed email fields' : '固定信件欄位'}</p>
          <p className="staff-field__help">{en ? 'Students see the recipient and subject below as read-only fields.' : '學生作答時會直接看到以下收件人與主旨，且不能修改。'}</p>
          <div className="staff-field">
            <label className="staff-field__label" htmlFor={`${id}-email-to`}>{en ? 'Recipient' : '收件人'}</label>
            <input
              id={`${id}-email-to`}
              className="staff-input"
              value={emailTo}
              placeholder={en ? 'e.g. groupmembers@example.edu' : '例：groupmembers@example.edu'}
              onChange={(event) => onEmailToChange?.(event.target.value)}
            />
          </div>
          <div className="staff-field">
            <label className="staff-field__label" htmlFor={`${id}-email-subject`}>{en ? 'Subject' : '主旨'}</label>
            <input
              id={`${id}-email-subject`}
              className="staff-input"
              value={emailSubject}
              placeholder={en ? 'e.g. Meeting about our group project' : '例：Meeting about our group project'}
              onChange={(event) => onEmailSubjectChange?.(event.target.value)}
            />
          </div>
        </div>
      ) : null}

      {!isChinese && <div className="staff-field">
        <label className="staff-field__label" htmlFor={`${id}-words`}>{en ? 'Suggested length' : '字數建議'}</label>
        <input id={`${id}-words`} className="staff-input writing-question-fields__short"
          aria-describedby={`${id}-words-help`}
          placeholder={isWritingQuestionType(type) ? (defaultSuggestedWordCount(type) ?? '80–120') : '80–120'}
          value={suggestedWordCount} onChange={e => onSuggestedWordCountChange(e.target.value)} />
        <p className="staff-field__help" id={`${id}-words-help`}>{en
          ? 'Include the intended reader, purpose and essential details in the task so that the four criteria can be assessed.'
          : '請在題目中寫明讀者、寫作目的與必要資訊，讓系統能判斷內容和語氣是否合宜。'}
          {practice && (en ? ' The first English task is independent. Later tasks provide one bilingual hint at a time.' : '第一道英文題是獨立前測。後續題目會依學生作答，每輪提供一個雙語提示。')}
        </p>
      </div>}
    </div>
  );
}
