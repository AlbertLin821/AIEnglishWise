import { useId, useState, useLayoutEffect, useRef } from 'react';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';
import { Plus, Trash2 } from 'lucide-react';
import RichQuestionEditor from './RichQuestionEditor';
import QuestionStudentPreviewModal from './QuestionStudentPreviewModal';
import { defaultSuggestedWordCount, isWritingQuestionType } from '../utils/writingQuestionMeta';
import { getWritingHintGuidance } from '../utils/writingHintGuidance';

type WritingQuestionEditorFieldsProps = {
  examId: number;
  type: string;
  compact?: boolean;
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
  hintHtmls: string[];
  onHintsChange: (value: string[]) => void;
  imageUrl?: string;
  imageAlt?: string;
  getImageSrc?: (url: string) => string;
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
  compact = false,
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
  hintHtmls,
  onHintsChange,
  imageUrl = '',
  imageAlt = '',
  getImageSrc,
}: WritingQuestionEditorFieldsProps) {
  const { locale, t } = useTeacherLocale();
  const en = locale === 'en';
  const directionsRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = directionsRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${Math.max(100, el.scrollHeight)}px`; }
  }, [directionsHtml, type]);
  const fieldIdPrefix = useId();
  const [previewOpen, setPreviewOpen] = useState(false);
  const isEssay = type === 'essay';
  const isChinese = type === 'chinese_writing';
  const isGeneralParagraph = type === 'general_paragraph_writing';
  const isEssayWriting = type === 'essay_writing';
  const isChart = type === 'paragraph_writing';
  const isEmail = type === 'email_writing';
  const isAcademic = type === 'academic_discussion';
  const showDirections = isGeneralParagraph || isChart || isEmail || isAcademic;
  const inputClass = compact ? 'form-input text-sm' : 'form-input';
  const labelClass = compact ? 'form-label text-sm' : 'form-label';
  const hintLabelClass = compact ? 'form-hint-label text-xs' : 'form-hint-label';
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

  return (
    <div className="writing-question-fields">
      <div className="flex justify-end mb-md">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreviewOpen(true)}>
          {t('questions.previewStudent')}
        </button>
      </div>

      {showDirections ? (
        <div className="form-group mb-md">
          <label className={labelClass}>{en ? 'Directions' : '作答說明'}</label>
          <textarea
            ref={directionsRef}
            className={inputClass}
            rows={compact ? 3 : 4}
            placeholder={en ? 'Enter the instructions students should follow.' : getDirectionsPlaceholder(type)}
            value={directionsHtml}
            onChange={(e) => onDirectionsChange(e.target.value)}
          />
        </div>
      ) : null}

      <div className="form-group mb-md">
        <label className={labelClass}>{promptLabel}</label>
        <RichQuestionEditor
          examId={examId}
          content={contentHtml || content}
          placeholder={en ? 'Enter the question or writing task.' : getPromptPlaceholder(type)}
          onChange={onContentChange}
        />
      </div>

      <QuestionStudentPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        data={{
          type,
          content,
          contentHtml,
          imageUrl,
          imageAlt,
          getImageSrc,
          word1,
          word2,
          directionsHtml,
          writingPointsHtml,
          emailTo,
          emailSubject,
          student1Name,
          student1ResponseHtml,
          student2Name,
          student2ResponseHtml,
        }}
      />

      {isAcademic ? (
        <div className="form-group mb-md">
          <label className={labelClass}>{en ? 'Student responses' : '學生回應'}</label>
          <div className="grid grid-cols-1 gap-md">
            {[
              {
                name: student1Name,
                response: student1ResponseHtml,
                onNameChange: onStudent1NameChange,
                onResponseChange: onStudent1ResponseChange,
                namePlaceholder: en ? 'First student name, e.g. Emily' : '學生一姓名，例：Emily',
                responsePlaceholder: en ? 'First student response' : '學生一回覆（英文，可含中文說明）',
              },
              {
                name: student2Name,
                response: student2ResponseHtml,
                onNameChange: onStudent2NameChange,
                onResponseChange: onStudent2ResponseChange,
                namePlaceholder: en ? 'Second student name, e.g. Jason' : '學生二姓名，例：Jason',
                responsePlaceholder: en ? 'Second student response' : '學生二回覆（英文，可含中文說明）',
              },
            ].map((student, index) => (
              <div key={index} className="card p-sm">
                <input
                  className={`${inputClass} mb-sm`}
                  placeholder={student.namePlaceholder}
                  value={student.name}
                  onChange={(e) => student.onNameChange(e.target.value)}
                />
                <textarea
                  className={inputClass}
                  rows={compact ? 3 : 4}
                  placeholder={student.responsePlaceholder}
                  value={student.response}
                  onChange={(e) => student.onResponseChange(e.target.value)}
                />
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {isEssay ? (
        <div className="form-group mb-md">
          <label className={labelClass}>{en ? 'Required vocabulary' : '指定單字'}</label>
          <div className="grid grid-cols-2 gap-sm">
            <input
              className={inputClass}
              placeholder={en ? 'First word, e.g. create' : 'word1，例：create'}
              value={word1}
              onChange={(e) => onWord1Change(e.target.value)}
            />
            <input
              className={inputClass}
              placeholder={en ? 'Second word, e.g. task' : 'word2，例：task'}
              value={word2}
              onChange={(e) => onWord2Change(e.target.value)}
            />
          </div>
        </div>
      ) : null}

      {!isAcademic && !isEssayWriting ? (
        <div className="form-group mb-md">
          <label className={labelClass} htmlFor={`${fieldIdPrefix}-writing-guidance`}>{writingPointsLabel}</label>
          <textarea
            id={`${fieldIdPrefix}-writing-guidance`}
            name="writingGuidance"
            className={inputClass}
            rows={compact ? 3 : 4}
            placeholder={en ? 'Describe the requirements and points students should cover.' : writingPointsPlaceholder}
            value={writingPointsHtml}
            onChange={(e) => onWritingPointsChange(e.target.value)}
          />
        </div>
      ) : null}

      {isEmail ? (
        <div className="form-group mb-md">
          <label className={labelClass}>{en ? 'Fixed email fields' : '固定信件欄位'}</label>
          <p className="text-sm text-secondary mt-0 mb-sm">{en ? 'Students see the recipient and subject below as read-only fields.' : '學生作答時會直接看到以下收件人與主旨，且不能修改。'}</p>
          <div className="form-group mb-sm">
            <label className={hintLabelClass}>{en ? 'Recipient' : '收件人'}</label>
            <input
              className={inputClass}
              value={emailTo}
              placeholder={en ? 'e.g. groupmembers@example.edu' : '例：groupmembers@example.edu'}
              onChange={(event) => onEmailToChange?.(event.target.value)}
            />
          </div>
          <div className="form-group mb-0">
            <label className={hintLabelClass}>{en ? 'Subject' : '主旨'}</label>
            <input
              className={inputClass}
              value={emailSubject}
              placeholder={en ? 'e.g. Meeting about our group project' : '例：Meeting about our group project'}
              onChange={(event) => onEmailSubjectChange?.(event.target.value)}
            />
          </div>
        </div>
      ) : null}

      <details className="writing-hints-settings form-group mb-md" open={isEssayWriting || isChinese || undefined}>
        <summary className={labelClass}>
          {en ? (isEssayWriting || isChinese ? 'Practice hints' : 'Suggested length and practice hints') : isChinese ? '中文提示設定（練習模式用）' : isEssayWriting ? '提示設定（練習模式用）' : '字數建議與提示（練習模式用）'}
        </summary>
        <div className="writing-hints-settings__content">
          {!isEssayWriting && !isChinese ? (
            <div className="form-group mb-sm">
              <label className={hintLabelClass}>{en ? 'Suggested length' : '字數建議'}</label>
              <input
                className={inputClass}
                placeholder={isWritingQuestionType(type) ? (defaultSuggestedWordCount(type) ?? '80–120') : '80–120'}
                value={suggestedWordCount}
                onChange={(e) => onSuggestedWordCountChange(e.target.value)}
              />
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-sm mb-sm">
            <span className={hintLabelClass} aria-live="polite">{en ? 'Number of hints: ' : '提示數量：'}{hintHtmls.length}</span>
            <button type="button" aria-label={en ? 'Add hint' : '新增提示'} title={en ? 'Add hint' : '新增提示'} className="btn btn-secondary btn-sm" onClick={() => onHintsChange([...hintHtmls, ''])}>
              <Plus size={18} aria-hidden="true" />
            </button>
          </div>
          <p className="text-sm text-secondary">{en ? 'Add or remove hints. Only hints containing text are saved and shown to students.' : '可新增或刪除提示；空白提示不會儲存或顯示給學生。'}</p>
          {hintHtmls.length === 0 ? <p className="text-sm text-secondary">{en ? 'No hints yet. Choose Add hint to write one.' : '目前不提供提示。按「新增提示」即可加入。'}</p> : null}
          {hintHtmls.map((value, index) => {
            const hint = { level: index + 1, value };
            const guidance = getWritingHintGuidance(hint.level, locale);
            return (
              <div key={hint.level} className="form-group mb-sm writing-hint-editor">
                <label className={hintLabelClass} htmlFor={`${fieldIdPrefix}-writing-hint-${hint.level}`}>
                  {guidance.label}
                </label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm mb-sm"
                  aria-label={en ? `Remove hint ${hint.level}` : `刪除提示 ${hint.level}`}
                  onClick={() => onHintsChange(hintHtmls.filter((_, hintIndex) => hintIndex !== index))}
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
                <textarea
                  id={`${fieldIdPrefix}-writing-hint-${hint.level}`}
                  className={inputClass}
                  rows={compact ? 2 : 3}
                  placeholder={guidance.teacherPlaceholder}
                  value={hint.value}
                  onChange={(e) => onHintsChange(hintHtmls.map((html, hintIndex) => hintIndex === index ? e.target.value : html))}
                  aria-describedby={`${fieldIdPrefix}-writing-hint-help-${hint.level}`}
                />
                <span id={`${fieldIdPrefix}-writing-hint-help-${hint.level}`} className="form-hint-label text-xs">
                  {guidance.description}
                </span>
              </div>
            );
          })}
        </div>
      </details>
    </div>
  );
}
