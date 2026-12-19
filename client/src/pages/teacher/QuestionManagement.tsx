import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { FileSpreadsheet, FileText, Type, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { questionsApi, examsApi, getServerOrigin, type PracticeQuestionDraft } from '../../api';
import ActionMenu from '../../components/ActionMenu';
import { mergeQuestionContentMeta, parseQuestionContentMeta } from '../../utils/questionContentMeta';
import type { Scaffolds } from '../../utils/practiceScaffolds';
import RichQuestionEditor from '../../components/RichQuestionEditor';
import PracticeQuestionGenerator from '../../components/PracticeQuestionGenerator';
import WritingQuestionEditorFields, {
  DEFAULT_ACADEMIC_DISCUSSION_DIRECTIONS,
} from '../../components/WritingQuestionEditorFields';
import QuestionImageUploadField from '../../components/QuestionImageUploadField';
import QuestionStudentPreviewModal from '../../components/QuestionStudentPreviewModal';
import QuestionLearningMaterial from '../../components/QuestionLearningMaterial';
import { materialLabels } from '../../components/materialLabels';
import { defaultSuggestedWordCount, isWritingQuestionType, writingTypeLabel } from '../../utils/writingQuestionMeta';
import { plainTextToQuestionHtml, questionHtmlToPlainText } from '../../utils/questionRichText';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { StaffBadge, StaffEmpty, StaffPageHeader, StaffPager, usePagination } from '../../../../speaking/packages/ui/src/components/StaffPatterns';
import './QuestionManagement.css';

interface Question {
  id: number;
  type: string;
  content?: string;
  contentHtml?: string;
  contentJson?: unknown;
  imageUrl?: string;
  imageAlt?: string;
  options?: string[];
  answer?: string;
  orderNum: number;
  maxPoints?: number;
  timeLimit?: number | null;
  word1?: string;
  word2?: string;
}

interface Exam {
  kind?: string;
  canManage?: boolean;
  id: number;
  title: string;
  timeLimit: number;
  examClasses?: { class: { id: number; name: string } }[];
  _count?: { questions: number };
}

type ImportMode = 'txt' | 'excel' | 'word';
type ImportedChoiceQuestion = {
  type: 'multiple_choice' | 'multiple_selection';
  content: string;
  options: string[];
  answer: string;
  maxPoints: number;
};

function questionTypeLabel(type: string, t: (path: string) => string, locale: 'zh-TW' | 'en'): string {
  if (isWritingQuestionType(type)) {
    return writingTypeLabel(type, locale === 'en' ? 'en' : 'zh');
  }
  switch (type) {
    case 'multiple_choice':
      return t('questions.type.multiple_choice');
    case 'multiple_selection':
      return t('questions.type.multiple_selection');
    default:
      return type;
  }
}

const WRITING_TYPE_VALUES = [
  'essay',
  'general_paragraph_writing',
  'essay_writing',
  'paragraph_writing',
  'email_writing',
  'chinese_writing',
  'academic_discussion',
] as const;

// The bank opens on the exam used last time (kept in this browser), otherwise on the first exam of the list.
const LAST_EXAM_KEY = 'aew.writing.questionBank.exam';

function rememberExam(id: number) {
  try {
    localStorage.setItem(LAST_EXAM_KEY, String(id));
  } catch {
    /* private mode */
  }
}

function defaultExam<T extends { id: number }>(rows: T[]): T | undefined {
  let last = 0;
  try {
    last = Number(localStorage.getItem(LAST_EXAM_KEY));
  } catch {
    /* private mode */
  }
  return rows.find((row) => row.id === last) ?? rows[0];
}

function isChoiceQuestion(type: string): boolean {
  return type === 'multiple_choice' || type === 'multiple_selection';
}

function isWritingQuestion(type: string): boolean {
  return ['essay', 'general_paragraph_writing', 'essay_writing', 'paragraph_writing', 'email_writing', 'academic_discussion', 'chinese_writing'].includes(
    type,
  );
}

function getPromptPlaceholder(type: string, t: (path: string) => string): string {
  switch (type) {
    case 'general_paragraph_writing':
      return t('questions.prompt.paragraph');
    case 'essay_writing':
      return t('questions.prompt.essay');
    case 'email_writing':
      return t('questions.prompt.email');
    case 'academic_discussion':
      return t('questions.prompt.discussion');
    default:
      return t('questions.prompt.general');
  }
}

function applyWritingTypeDefaults(type: string): Partial<{
  suggestedWordCount: string;
  directionsHtml: string;
}> {
  if (!isWritingQuestionType(type)) return {};
  const suggested = defaultSuggestedWordCount(type);
  const result: Partial<{
    suggestedWordCount: string;
    directionsHtml: string;
  }> = {};
  if (suggested) result.suggestedWordCount = suggested;
  if (type === 'academic_discussion') {
    result.directionsHtml = DEFAULT_ACADEMIC_DISCUSSION_DIRECTIONS;
  }
  return result;
}

function normalizeCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function normalizeAnswerValue(value: string): string {
  return value
    .toUpperCase()
    .replace(/[，、；;／/|\s]+/g, ',')
    .replace(/,+/g, ',')
    .replace(/^,|,$/g, '');
}

function sanitizeImportedQuestion(question: ImportedChoiceQuestion | null): ImportedChoiceQuestion | null {
  if (!question) return null;
  const content = question.content.trim();
  const options = question.options.map((option) => option.trim()).filter(Boolean);
  const answer = normalizeAnswerValue(question.answer);
  if (!content || options.length < 2 || !answer) {
    return null;
  }
  const parts = answer.split(',').filter(Boolean);
  const type = parts.length > 1 ? 'multiple_selection' : question.type;
  return {
    type,
    content,
    options,
    answer,
    maxPoints: Math.min(1000, Math.max(1, Math.round(Number(question.maxPoints) || 100))),
  };
}

function flushParsedQuestion(target: ImportedChoiceQuestion[], current: ImportedChoiceQuestion | null) {
  const sanitized = sanitizeImportedQuestion(current);
  if (sanitized) {
    target.push(sanitized);
  }
}

function parseChoiceQuestionsFromText(text: string): ImportedChoiceQuestion[] {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const parsed: ImportedChoiceQuestion[] = [];
  let current: ImportedChoiceQuestion | null = null;

  for (const line of lines) {
    const answerMatch = line.match(/^(?:答案|answer)\s*[:：]\s*(.+)$/i);
    if (answerMatch) {
      if (!current) {
        continue;
      }
      current.answer = answerMatch[1] ?? '';
      const normalized = normalizeAnswerValue(current.answer);
      current.type = normalized.includes(',') ? 'multiple_selection' : 'multiple_choice';
      continue;
    }

    const optionMatch = line.match(/^([A-H])[.)．、:：]\s*(.+)$/i);
    if (optionMatch) {
      if (!current) {
        continue;
      }
      current.options.push(optionMatch[2] ?? '');
      continue;
    }

    const questionMatch = line.match(/^(?:Q?\d+[.)．、:]?\s*)(.+)$/i);
    if (questionMatch) {
      if (current && current.options.length > 0) {
        flushParsedQuestion(parsed, current);
      }
      current = {
        type: 'multiple_choice',
        content: questionMatch[1] ?? '',
        options: [],
        answer: '',
        maxPoints: 100,
      };
      continue;
    }

    if (!current) {
      current = {
        type: 'multiple_choice',
        content: line,
        options: [],
        answer: '',
        maxPoints: 100,
      };
      continue;
    }

    if (current.options.length === 0) {
      current.content = `${current.content} ${line}`.trim();
    } else if (current.options.length > 0) {
      const lastIndex = current.options.length - 1;
      current.options[lastIndex] = `${current.options[lastIndex]} ${line}`.trim();
    }
  }

  flushParsedQuestion(parsed, current);
  return parsed;
}

function detectExcelQuestionColumn(
  value: string,
):
  | 'content'
  | 'optionA'
  | 'optionB'
  | 'optionC'
  | 'optionD'
  | 'optionE'
  | 'optionF'
  | 'answer'
  | 'type'
  | 'maxPoints'
  | null {
  const normalized = value.toLowerCase().replace(/[\s_-]+/g, '');
  if (/題目|question|content/.test(normalized)) return 'content';
  if (/^a$|選項a|optiona/.test(normalized)) return 'optionA';
  if (/^b$|選項b|optionb/.test(normalized)) return 'optionB';
  if (/^c$|選項c|optionc/.test(normalized)) return 'optionC';
  if (/^d$|選項d|optiond/.test(normalized)) return 'optionD';
  if (/^e$|選項e|optione/.test(normalized)) return 'optionE';
  if (/^f$|選項f|optionf/.test(normalized)) return 'optionF';
  if (/答案|answer|correct/.test(normalized)) return 'answer';
  if (/類型|type/.test(normalized)) return 'type';
  if (/配分|分數|points|maxpoints|score/.test(normalized)) return 'maxPoints';
  return null;
}

function parseChoiceQuestionsFromRows(rows: unknown[][]): ImportedChoiceQuestion[] {
  const normalizedRows = rows.map((row) => row.map(normalizeCell)).filter((row) => row.some(Boolean));

  if (normalizedRows.length === 0) return [];

  const headerMap: Record<string, number> = {};
  normalizedRows[0]?.forEach((cell, index) => {
    const column = detectExcelQuestionColumn(cell);
    if (column && headerMap[column] === undefined) {
      headerMap[column] = index;
    }
  });

  const hasHeader = headerMap.content !== undefined && headerMap.answer !== undefined;
  const sourceRows = hasHeader ? normalizedRows.slice(1) : normalizedRows;

  return sourceRows
    .map((row) => {
      const content = hasHeader ? (row[headerMap.content] ?? '') : (row[0] ?? '');
      const options = hasHeader
        ? ['optionA', 'optionB', 'optionC', 'optionD', 'optionE', 'optionF']
            .map((key) => row[headerMap[key] ?? -1] ?? '')
            .filter(Boolean)
        : [row[1] ?? '', row[2] ?? '', row[3] ?? '', row[4] ?? '', row[5] ?? '', row[6] ?? ''].filter(Boolean);
      const answer = hasHeader ? (row[headerMap.answer] ?? '') : (row[7] ?? '');
      const typeRaw = hasHeader ? (row[headerMap.type] ?? '') : (row[8] ?? '');
      const maxPointsRaw = hasHeader ? (row[headerMap.maxPoints] ?? '') : (row[9] ?? '');
      const normalizedAnswer = normalizeAnswerValue(answer);
      const normalizedType = String(typeRaw).toLowerCase();
      const type =
        normalizedType === 'multiple_selection' || normalizedAnswer.includes(',')
          ? 'multiple_selection'
          : 'multiple_choice';
      return sanitizeImportedQuestion({
        type,
        content,
        options,
        answer: normalizedAnswer,
        maxPoints: Number(maxPointsRaw) || 100,
      });
    })
    .filter((row): row is ImportedChoiceQuestion => row !== null);
}

const QuestionManagement: React.FC = () => {
  const { t, locale,interfaceLocale } = useTeacherLocale();
  const { notify } = useToast();
  const confirm = useConfirm();
  const [searchParams] = useSearchParams();
  const returnToExams=()=>navigate('/teacher/exams?'+new URLSearchParams(searchParams.get('back')??'').toString());
  const navigate = useNavigate();
  const [exams, setExams] = useState<Exam[]>([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const questionRequestRef = useRef(0);
  const examRequestRef = useRef(0);
  const questionClasses = Array.from(new Map(exams.flatMap(ex => (ex.examClasses ?? []).map(ec => [ec.class.id, ec.class] as const))).values());
  const visibleExams = exams.filter(ex => !selectedClassId || ex.examClasses?.some(ec => ec.class.id === Number(selectedClassId)));
  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const selectedExam = exams.find(exam => exam.id === selectedExamId);
  const timed = selectedExam?.kind !== 'practice';
  const canManageSelected = Boolean(selectedExam && selectedExam.canManage !== false);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [qLoading, setQLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [questionError, setQuestionError] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [materialQuestionId, setMaterialQuestionId] = useState<number | null>(null);
  const materialPanel = useRef<HTMLDivElement>(null);
  // The material editor opens as a dialog: focus it, close on Escape, and give focus back to the row button.
  const materialOpener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (materialQuestionId === null) return;
    materialPanel.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMaterialQuestionId(null); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); materialOpener.current?.focus(); };
  }, [materialQuestionId]);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importMode, setImportMode] = useState<ImportMode | null>(null);
  const [importPreview, setImportPreview] = useState<ImportedChoiceQuestion[]>([]);
  const [importError, setImportError] = useState('');
  const [importParsing, setImportParsing] = useState(false);
  const [importSubmitting, setImportSubmitting] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importText, setImportText] = useState('');
  const [excelWorkbook, setExcelWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [excelSheetNames, setExcelSheetNames] = useState<string[]>([]);
  const [selectedExcelSheet, setSelectedExcelSheet] = useState('');

  const [type, setType] = useState('multiple_choice');
  const [content, setContent] = useState('');
  const [contentHtml, setContentHtml] = useState('');
  const [contentJson, setContentJson] = useState<unknown>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [studentPreviewOpen, setStudentPreviewOpen] = useState(false);
  // List view only: the row whose student view is open, and the filters above the table.
  const [previewQuestion, setPreviewQuestion] = useState<Question | null>(null);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [answer, setAnswer] = useState('');
  const [maxPoints, setMaxPoints] = useState(100);
  const [questionTimeLimit, setQuestionTimeLimit] = useState(1);
  const [legacyScaffolds, setLegacyScaffolds] = useState<Scaffolds>();
  const [suggestedWordCount, setSuggestedWordCount] = useState('');
  const [word1, setWord1] = useState('');
  const [word2, setWord2] = useState('');
  const [writingPointsHtml, setWritingPointsHtml] = useState('');
  const [directionsHtml, setDirectionsHtml] = useState('');
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [student1Name, setStudent1Name] = useState('');
  const [student1ResponseHtml, setStudent1ResponseHtml] = useState('');
  const [student2Name, setStudent2Name] = useState('');
  const [student2ResponseHtml, setStudent2ResponseHtml] = useState('');

  const fillPracticeDraft = (draft: PracticeQuestionDraft, attachedImage?: string) => {
    const defaults = applyWritingTypeDefaults(type);
    const academic = type === 'academic_discussion';
    const email = type === 'email_writing';
    setContent(draft.content);
    setContentHtml(plainTextToQuestionHtml(draft.content));
    setContentJson(null);
    setLegacyScaffolds(undefined);
    setSuggestedWordCount(type === 'chinese_writing' ? '' : draft.suggestedWordCount ?? defaults.suggestedWordCount ?? '');
    setDirectionsHtml(academic || email || type === 'general_paragraph_writing' || type === 'paragraph_writing'
      ? draft.directions ?? defaults.directionsHtml ?? '' : '');
    setWritingPointsHtml(academic || type === 'essay_writing' ? '' : draft.writingPoints ?? '');
    setWord1(type === 'essay' ? draft.word1 ?? '' : '');
    setWord2(type === 'essay' ? draft.word2 ?? '' : '');
    setEmailTo(email ? draft.emailTo ?? '' : '');
    setEmailSubject(email ? draft.emailSubject ?? '' : '');
    setStudent1Name(academic ? draft.student1Name ?? '' : '');
    setStudent1ResponseHtml(academic ? draft.student1Response ?? '' : '');
    setStudent2Name(academic ? draft.student2Name ?? '' : '');
    setStudent2ResponseHtml(academic ? draft.student2Response ?? '' : '');
    if (attachedImage && attachedImage !== imageUrl) {
      setImageUrl(attachedImage);
      setImageAlt('');
    }
  };

  const renderPracticeGenerator = () => {
    if (timed || !canManageSelected || !selectedExamId || !isWritingQuestionType(type)) return null;
    const defaults = applyWritingTypeDefaults(type);
    const hasDraft = [
      content, word1, word2, writingPointsHtml, emailTo, emailSubject, student1Name, student1ResponseHtml,
      student2Name, student2ResponseHtml,
    ].some(value => value.trim()) || /<img\b/i.test(contentHtml)
      || Boolean(directionsHtml.trim() && directionsHtml !== defaults.directionsHtml)
      || Boolean(suggestedWordCount.trim() && suggestedWordCount !== defaults.suggestedWordCount);
    return (
      <PracticeQuestionGenerator
        key={[selectedExamId, editingId, type].join(':')}
        examId={selectedExamId}
        type={type}
        hasDraft={hasDraft}
        hasImage={Boolean(imageUrl || imageAlt.trim())}
        uploadingImage={uploadingImage}
        busy={generating}
        onBusyChange={setGenerating}
        onDraft={fillPracticeDraft}
      />
    );
  };

  useEffect(() => {
    resetForm();
    setSelectedExamId(null); setSelectedClassId('');setQuestions([]);setQLoading(false);
    setQuery(''); setTypeFilter(''); setPreviewQuestion(null);
    void fetchExams();
    return () => {
      examRequestRef.current += 1;
      questionRequestRef.current += 1;
    };
  }, [searchParams]);

  const fetchExams = async () => {
    const requestId = ++examRequestRef.current;
    const examIdParam = searchParams.get('examId');
    setLoading(true);
    setLoadError(false);
    try {
      const res = await examsApi.getAll();
      if (requestId !== examRequestRef.current) return;
      const rows: Exam[] = Array.isArray(res.data) ? res.data : res.data?.items ?? [];
      setExams(rows);
      if (examIdParam) {
        const id = Number(examIdParam);
        const matching = rows.find((row) => row.id === id);
        if(!matching){setLoadError(true);return}
        setSelectedExamId(id);
        setShowAdd(searchParams.get('add')==='1'&&matching.canManage!==false);
        void fetchQuestions(id);
      } else {
        // Never open on an empty page: show the exam used last time, or the first one.
        const first = defaultExam(rows);
        if (first) {
          setSelectedExamId(first.id);
          void fetchQuestions(first.id);
        }
      }
    } catch {
      if (requestId === examRequestRef.current) setLoadError(true);
    } finally {
      if (requestId === examRequestRef.current) setLoading(false);
    }
  };

  const fetchQuestions = async (examId: number) => {
    const requestId = ++questionRequestRef.current;
    setQLoading(true);
    setQuestionError(false);
    try {
      const res = await questionsApi.getByExam(examId);
      if (requestId === questionRequestRef.current) setQuestions(res.data);
    } catch {
      if (requestId === questionRequestRef.current) setQuestionError(true);
    } finally {
      if (requestId === questionRequestRef.current) setQLoading(false);
    }
  };

  useEffect(()=>{if(showAdd&&!loading){
    const el=document.getElementById('new-question-type');el?.focus({preventScroll:true});el?.scrollIntoView({block:'center'});
  }},[showAdd,loading]);
  const selectExam = (id: number) => {
    if(!id){questionRequestRef.current++;setSelectedExamId(null);setQuestions([]);setShowAdd(false);setQLoading(false);return}
    setSelectedExamId(id);
    rememberExam(id);
    setQuestions([]);
    setQuery('');
    setTypeFilter('');
    fetchQuestions(id);
    setShowAdd(false);
    setEditingId(null);
  };

  // Changing the class keeps the current exam when it belongs to that class, otherwise moves to the first exam of the class.
  const changeClass = (value: string) => {
    setSelectedClassId(value);
    const inScope = exams.filter((ex) => !value || ex.examClasses?.some((ec) => ec.class.id === Number(value)));
    if (selectedExamId && inScope.some((ex) => ex.id === selectedExamId)) return;
    questionRequestRef.current += 1;
    setQLoading(false);
    setQuestionError(false);
    setQuestions([]);
    setShowAdd(false);
    setEditingId(null);
    const first = defaultExam(inScope);
    if (first) selectExam(first.id);
    else setSelectedExamId(null);
  };

  const changeType = (nextType: string) => {
    setType(nextType);
    const defaults = applyWritingTypeDefaults(nextType);
    if (defaults.suggestedWordCount) {
      setSuggestedWordCount(defaults.suggestedWordCount);
    }
    if (defaults.directionsHtml) {
      setDirectionsHtml(defaults.directionsHtml);
    }
  };

  const resetForm = () => {
    setType('multiple_choice');
    setContent('');
    setContentHtml('');
    setContentJson(null);
    setImageUrl('');
    setImageAlt('');
    setUploadingImage(false);
    setOptions(['', '', '', '']);
    setAnswer('');
    setMaxPoints(100);
    setQuestionTimeLimit(1);
    setLegacyScaffolds(undefined);
    setSuggestedWordCount('');
    setWord1('');
    setWord2('');
    setWritingPointsHtml('');
    setDirectionsHtml('');
    setEmailTo('');
    setEmailSubject('');
    setStudent1Name('');
    setStudent1ResponseHtml('');
    setStudent2Name('');
    setStudent2ResponseHtml('');
    setShowAdd(false);
    setEditingId(null);
  };

  const resetImportState = () => {
    setImportMode(null);
    setImportPreview([]);
    setImportError('');
    setImportParsing(false);
    setImportSubmitting(false);
    setImportFileName('');
    setImportText('');
    setExcelWorkbook(null);
    setExcelSheetNames([]);
    setSelectedExcelSheet('');
  };

  const closeImportModal = () => {
    resetImportState();
    setShowImportModal(false);
  };

  const setImportPreviewOrError = (parsed: ImportedChoiceQuestion[]) => {
    if (parsed.length === 0) {
      setImportPreview([]);
      setImportError(t('questions.importError.noChoice'));
      return;
    }
    setImportPreview(parsed);
    setImportError('');
  };

  const parseQuestionExcelSheet = (workbook: XLSX.WorkBook, sheetName: string) => {
    const ws = workbook.Sheets[sheetName];
    if (!ws) {
      setImportError(t('questions.importError.noSheet'));
      return;
    }
    const data = XLSX.utils.sheet_to_json(ws, { header: 1 }) as unknown[][];
    setImportPreviewOrError(parseChoiceQuestionsFromRows(data));
  };

  const handleLoadSelectedExcelSheet = () => {
    if (!excelWorkbook || !selectedExcelSheet || importParsing) return;
    setImportParsing(true);
    setImportError('');
    window.setTimeout(() => {
      try {
        parseQuestionExcelSheet(excelWorkbook, selectedExcelSheet);
      } catch {
        setImportError(t('questions.importError.excel'));
      } finally {
        setImportParsing(false);
      }
    }, 0);
  };

  const parseTxtImport = () => {
    setImportParsing(true);
    setImportError('');
    window.setTimeout(() => {
      try {
        setImportPreviewOrError(parseChoiceQuestionsFromText(importText));
      } finally {
        setImportParsing(false);
      }
    }, 0);
  };

  const getQuestionImageSrc = (url?: string) => {
    if (!url) return '';
    return /^https?:\/\//i.test(url) ? url : `${getServerOrigin()}${url}`;
  };

  const renderWritingEditor = (examId: number) => (
    <div inert={generating}>
      <WritingQuestionEditorFields
        examId={examId}
        type={type}
        content={content}
        contentHtml={contentHtml}
        onContentChange={(value) => {
          setContent(value.text);
          setContentHtml(value.html);
          setContentJson(value.json);
        }}
        word1={word1}
        word2={word2}
        onWord1Change={setWord1}
        onWord2Change={setWord2}
        writingPointsHtml={writingPointsHtml}
        onWritingPointsChange={setWritingPointsHtml}
        directionsHtml={directionsHtml}
        onDirectionsChange={setDirectionsHtml}
        emailTo={emailTo}
        emailSubject={emailSubject}
        onEmailToChange={setEmailTo}
        onEmailSubjectChange={setEmailSubject}
        student1Name={student1Name}
        student1ResponseHtml={student1ResponseHtml}
        student2Name={student2Name}
        student2ResponseHtml={student2ResponseHtml}
        onStudent1NameChange={setStudent1Name}
        onStudent1ResponseChange={setStudent1ResponseHtml}
        onStudent2NameChange={setStudent2Name}
        onStudent2ResponseChange={setStudent2ResponseHtml}
        suggestedWordCount={suggestedWordCount}
        onSuggestedWordCountChange={setSuggestedWordCount}
        practice={!timed}
      />
    </div>
  );

  const buildQuestionPayload = () => {
    const mp = Math.min(1000, Math.max(1, Math.round(Number(maxPoints)) || 100));
    const payload: any = { type, maxPoints: mp, ...(timed && { timeLimit: questionTimeLimit }) };
    if (imageUrl) {
      payload.imageUrl = imageUrl;
      payload.imageAlt = imageAlt.trim() || null;
    } else {
      payload.imageUrl = null;
      payload.imageAlt = null;
    }
    payload.content = content;
    payload.contentHtml = contentHtml;
    if (isWritingQuestion(type)) {
      payload.contentJson = mergeQuestionContentMeta(contentJson, {
        scaffolds: legacyScaffolds,
        suggestedWordCount: suggestedWordCount.trim() || undefined,
        writingPointsHtml: writingPointsHtml.trim() || undefined,
        directionsHtml: directionsHtml.trim() || undefined,
        emailTo: emailTo.trim(),
        emailSubject: emailSubject.trim(),
        student1Name: student1Name.trim() || undefined,
        student1ResponseHtml: student1ResponseHtml.trim() || undefined,
        student2Name: student2Name.trim() || undefined,
        student2ResponseHtml: student2ResponseHtml.trim() || undefined,
      });
      if (type === 'essay') {
        payload.word1 = word1.trim() || null;
        payload.word2 = word2.trim() || null;
      } else {
        payload.word1 = null;
        payload.word2 = null;
      }
    } else {
      payload.contentJson = contentJson;
    }
    if (isChoiceQuestion(type)) {
      payload.options = options.filter((o) => o.trim());
      payload.answer = answer;
    } else {
      payload.options = null;
      payload.answer = null;
    }
    return payload;
  };

  const handleQuestionImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify(t('questions.errorImageRequired'), 'error');
      return;
    }
    setUploadingImage(true);
    try {
      const res = await questionsApi.uploadImage(file, selectedExamId ?? undefined);
      setImageUrl(res.data.imageUrl);
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || t('questions.errorImageUpload'), 'error');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleTxtUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const input = e.target;
    if (!file) return;
    setImportParsing(true);
    setImportError('');
    setImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = (evt) => {
      window.setTimeout(() => {
        try {
          const text = String(evt.target?.result ?? '');
          setImportText(text);
          setImportPreviewOrError(parseChoiceQuestionsFromText(text));
        } catch {
          setImportError(t('questions.importError.txt'));
        } finally {
          setImportParsing(false);
          input.value = '';
        }
      }, 0);
    };
    reader.onerror = () => {
      setImportParsing(false);
      setImportError(t('questions.importError.read'));
      input.value = '';
    };
    reader.readAsText(file);
  };

  const handleExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportParsing(true);
    setImportError('');
    setImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = (evt) => {
      window.setTimeout(() => {
        try {
          const wb = XLSX.read(evt.target?.result, { type: 'binary' });
          const sheetNames = wb.SheetNames.filter((name) => wb.Sheets[name]);
          if (sheetNames.length > 1) {
            setExcelWorkbook(wb);
            setExcelSheetNames(sheetNames);
            setSelectedExcelSheet(sheetNames[0]);
            setImportError(t('questions.importError.multipleSheets'));
          } else {
            setExcelWorkbook(null);
            setExcelSheetNames([]);
            setSelectedExcelSheet('');
            parseQuestionExcelSheet(wb, sheetNames[0]);
          }
        } catch {
          setImportError(t('questions.importError.excelSimple'));
        } finally {
          setImportParsing(false);
        }
      }, 0);
    };
    reader.onerror = () => {
      setImportParsing(false);
      setImportError(t('questions.importError.read'));
    };
    reader.readAsBinaryString(file);
  };

  const handleWordUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const input = e.target;
    if (!file) return;
    setImportParsing(true);
    setImportError('');
    setImportFileName(file.name);
    try {
      if (!/\.docx$/i.test(file.name)) {
        throw new Error(t('questions.importError.wordUnsupported'));
      }
      const mammoth = await import('mammoth/mammoth.browser');
      const arrayBuffer = await file.arrayBuffer();
      const result = await mammoth.extractRawText({ arrayBuffer });
      setImportPreviewOrError(parseChoiceQuestionsFromText(result.value || ''));
    } catch (err: any) {
      setImportError(err?.message || t('questions.importError.word'));
    } finally {
      setImportParsing(false);
      input.value = '';
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExamId || generating) return;
    if (!content.trim()) {
      notify(t('questions.errorContentRequired'), 'error');
      return;
    }
    try {
      const payload: any = {
        ...buildQuestionPayload(),
        orderNum: questions.reduce((last, question) => Math.max(last, question.orderNum), 0) + 1,
      };
      await questionsApi.create(selectedExamId, payload);
      resetForm();
      fetchQuestions(selectedExamId);
    } catch (error: any) {
      const message = error.response?.data?.message;
      notify(Array.isArray(message) ? message.join('；') : message || t('questions.errorCreate'), 'error');
    }
  };

  const handleBulkImport = async () => {
    if (!selectedExamId || importPreview.length === 0 || importSubmitting) return;
    setImportSubmitting(true);
    try {
      await questionsApi.bulkCreate(
        selectedExamId,
        importPreview.map((question) => ({
          type: question.type,
          content: question.content,
          options: question.options,
          answer: question.answer,
          maxPoints: question.maxPoints,
          ...(timed && { timeLimit: 1 }),
        })),
      );
      closeImportModal();
      fetchQuestions(selectedExamId);
      notify(t('questions.bank.importDone', { count: importPreview.length }), 'success');
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || t('questions.errorImport'), 'error');
    } finally {
      setImportSubmitting(false);
    }
  };

  const handleEdit = async (id: number) => {
    if (generating) return;
    if (!content.trim()) {
      notify(t('questions.errorContentRequired'), 'error');
      return;
    }
    try {
      const payload: any = buildQuestionPayload();
      await questionsApi.update(id, payload);
      setEditingId(null);
      if (selectedExamId) fetchQuestions(selectedExamId);
    } catch (error: any) {
      const message = error.response?.data?.message;
      notify(Array.isArray(message) ? message.join('；') : message || t('questions.errorUpdate'), 'error');
    }
  };

  const handleDelete = async (id: number) => {
    if (
      !(await confirm({
        message: t('questions.deleteMessage'),
        title: t('questions.deleteTitle'),
        confirmLabel: t('questions.deleteConfirm'),
        tone: 'danger',
      }))
    )
      return;
    try {
      await questionsApi.delete(id);
      if (selectedExamId) fetchQuestions(selectedExamId);
    } catch (error: any) {
      const message = error.response?.data?.message;
      notify(Array.isArray(message) ? message.join('；') : message || t('questions.errorDelete'), 'error');
    }
  };

  const startEdit = (q: Question) => {
    setShowAdd(false);
    setEditingId(q.id);
    setType(q.type);
    setContent(q.content || '');
    setContentHtml(q.contentHtml || '');
    setContentJson(q.contentJson ?? null);
    const meta = parseQuestionContentMeta(q.contentJson);
    setLegacyScaffolds(meta.scaffolds);
    setSuggestedWordCount(
      meta.suggestedWordCount || (isWritingQuestionType(q.type) ? (defaultSuggestedWordCount(q.type) ?? '') : ''),
    );
    setWritingPointsHtml(meta.writingPointsHtml || '');
    setDirectionsHtml(meta.directionsHtml || '');
    setEmailTo(meta.emailTo || '');
    setEmailSubject(meta.emailSubject || '');
    setStudent1Name(meta.student1Name || '');
    setStudent1ResponseHtml(meta.student1ResponseHtml || '');
    setStudent2Name(meta.student2Name || '');
    setStudent2ResponseHtml(meta.student2ResponseHtml || '');
    setWord1(q.word1 || '');
    setWord2(q.word2 || '');
    setImageUrl(q.imageUrl || '');
    setImageAlt(q.imageAlt || '');
    setAnswer(q.answer || '');
    setMaxPoints(typeof q.maxPoints === 'number' ? q.maxPoints : 100);
    setQuestionTimeLimit(q.timeLimit ?? 1);
    const savedOptions = Array.isArray(q.options) ? q.options : [];
    setOptions(Array.from({ length: Math.max(4, savedOptions.length) }, (_, i) => savedOptions[i] ?? ''));
  };

  // ---- What the screen shows -------------------------------------------------------------
  const bankTitle = interfaceLocale === 'vi' ? 'Ngân hàng câu hỏi' : locale === 'en' ? 'Question bank' : '題庫';
  const fromExams = Boolean(searchParams.get('examId'));
  const examsHref = '/teacher/exams?' + new URLSearchParams(searchParams.get('back') ?? '').toString();
  const writingLocale = locale === 'en' ? 'en' : 'zh';
  const typeOptions = [
    { value: 'multiple_choice', label: t('questions.type.multiple_choice') },
    { value: 'multiple_selection', label: t('questions.type.multiple_selection') },
    ...WRITING_TYPE_VALUES.map((value) => ({ value: value as string, label: writingTypeLabel(value, writingLocale) })),
  ];
  const editingQuestion = editingId !== null ? questions.find((q) => q.id === editingId) : undefined;
  const editorOpen = Boolean(selectedExamId && canManageSelected && (showAdd || editingQuestion));
  const ready = !loading && !loadError;

  // The list: filtered in memory, 25 per page.
  const typesInList = Array.from(new Set(questions.map((q) => q.type)));
  const needle = query.trim().toLowerCase();
  const shownQuestions = questions.filter(
    (q) =>
      (!typeFilter || q.type === typeFilter) &&
      (!needle || questionHtmlToPlainText(q.contentHtml || q.content).toLowerCase().includes(needle)),
  );
  const paging = usePagination(shownQuestions, 25);
  const setListPage = paging.setPage;
  useEffect(() => {
    setListPage(1);
  }, [needle, typeFilter, selectedExamId, setListPage]);
  const filtersSet = Boolean(query || typeFilter || selectedClassId);
  const clearFilters = () => {
    setQuery('');
    setTypeFilter('');
    if (selectedClassId) changeClass('');
  };

  const openImport = () => {
    resetImportState();
    setShowImportModal(true);
  };
  const openAdd = () => {
    resetForm();
    setShowAdd(true);
  };
  const openMaterial = (id: number, opener?: HTMLElement) => {
    // Focus goes back to the button that opened the dialog. A menu item is gone once its menu closes,
    // so from the menu it goes back to the row's menu button.
    materialOpener.current =
      opener ?? document.querySelector<HTMLElement>(`[data-question-row="${id}"] .action-menu__trigger`);
    setMaterialQuestionId(id);
  };
  const crumbLink = (href: string, label: string) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        if (href.startsWith('/teacher/exams')) returnToExams();
        else resetForm();
      }}
    >
      {label}
    </a>
  );
  const closeButton = (onClose: () => void, disabled = false) => (
    <button type="button" className="staff-dialog__close" onClick={onClose} disabled={disabled}>
      <X size={18} aria-hidden="true" />
      <span className="staff-sr">{t('questions.bank.close')}</span>
    </button>
  );

  const rowPreviewData = (q: Question) => {
    const meta = parseQuestionContentMeta(q.contentJson);
    return {
      type: q.type,
      options: Array.isArray(q.options) ? q.options : undefined,
      content: q.content,
      contentHtml: q.contentHtml,
      imageUrl: q.imageUrl,
      imageAlt: q.imageAlt,
      getImageSrc: getQuestionImageSrc,
      word1: q.word1,
      word2: q.word2,
      directionsHtml: meta.directionsHtml,
      writingPointsHtml: meta.writingPointsHtml,
      emailTo: meta.emailTo,
      emailSubject: meta.emailSubject,
      student1Name: meta.student1Name,
      student1ResponseHtml: meta.student1ResponseHtml,
      student2Name: meta.student2Name,
      student2ResponseHtml: meta.student2ResponseHtml,
    };
  };

  const renderList = () => {
    if (!selectedExamId) return null;
    if (qLoading) {
      return (
        <div className="staff-loading" role="status">
          <span className="staff-spinner" />
          {t('questions.bank.loadingQuestions')}
        </div>
      );
    }
    if (questionError) {
      return (
        <div className="staff-error" role="alert">
          <p className="staff-error__title">{t('questions.bank.loadFailed')}</p>
          <p className="staff-error__text">{t('questions.bank.questionsFailed')}</p>
          <button type="button" className="staff-btn" onClick={() => void fetchQuestions(selectedExamId)}>
            {t('questions.bank.retry')}
          </button>
        </div>
      );
    }
    if (questions.length === 0) {
      return (
        <StaffEmpty
          title={t('questions.bank.emptyTitle')}
          description={canManageSelected ? t('questions.bank.emptyHint') : t('questions.bank.emptyHintReadOnly')}
          action={
            canManageSelected ? (
              <>
                <button type="button" className="staff-btn" onClick={openAdd}>
                  {t('questions.addQuestion')}
                </button>
                <button type="button" className="staff-btn staff-btn--quiet" onClick={openImport}>
                  {t('questions.importChoice')}
                </button>
              </>
            ) : undefined
          }
        />
      );
    }
    if (shownQuestions.length === 0) {
      return (
        <StaffEmpty
          title={t('questions.bank.noMatchTitle')}
          description={t('questions.bank.noMatchHint')}
          action={
            <button type="button" className="staff-btn" onClick={clearFilters}>
              {t('questions.bank.clear')}
            </button>
          }
        />
      );
    }
    return (
      <>
        <div className="staff-table-wrap">
          <table className="staff-table wq-table" data-narrow="rows">
            <thead>
              <tr>
                <th className="staff-table__num wq-table__order">{t('questions.order')}</th>
                <th>{t('questions.questionLabel')}</th>
                <th>{t('questions.typeLabel')}</th>
                <th className="staff-table__num">{t('questions.bank.points')}</th>
                {timed && <th className="staff-table__num">{t('questions.timeLimitHeader')}</th>}
                <th>
                  <span className="staff-sr">{t('questions.actionsHeader')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {paging.pageItems.map((q) => {
                const text = questionHtmlToPlainText(q.contentHtml || q.content);
                const words = isWritingQuestionType(q.type) ? parseQuestionContentMeta(q.contentJson).suggestedWordCount : '';
                const details = [
                  q.imageUrl ? t('questions.hasImage') : '',
                  words ? t('questions.bank.words', { count: words }) : '',
                ].filter(Boolean);
                return (
                  <tr key={q.id} data-question-row={q.id}>
                    <td className="staff-table__num wq-table__order" data-cell="fact" data-label={t('questions.order')}>
                      {q.orderNum}
                    </td>
                    <td data-cell="name">
                      <div className="wq-question">
                        {q.imageUrl && (
                          <img
                            className="question-thumb"
                            src={getQuestionImageSrc(q.imageUrl)}
                            alt={q.imageAlt || t('questions.imageAlt')}
                          />
                        )}
                        <div className="wq-question__body">
                          <span className="wq-question__text" title={text}>
                            {text || t('questions.emptyText')}
                          </span>
                          {details.length > 0 && <span className="staff-table__sub">{details.join(' · ')}</span>}
                        </div>
                      </div>
                    </td>
                    <td data-cell="status">
                      <StaffBadge tone="neutral" title={questionTypeLabel(q.type, t, locale)}>
                        {questionTypeLabel(q.type, t, locale)}
                      </StaffBadge>
                    </td>
                    <td className="staff-table__num" data-cell="fact" data-label={t('questions.bank.points')}>
                      {q.maxPoints ?? 100}
                    </td>
                    {timed && (
                      <td className="staff-table__num" data-cell="fact" data-label={t('questions.timeLimitHeader')}>
                        {q.timeLimit ? t('questions.minutes', { count: q.timeLimit }) : t('questions.timeLimitNotSet')}
                      </td>
                    )}
                    <td data-cell="actions">
                      {canManageSelected && (
                        <button
                          type="button"
                          className="staff-btn staff-btn--quiet staff-btn--compact staff-only-wide"
                          onClick={() => startEdit(q)}
                        >
                          {t('questions.edit')}
                        </button>
                      )}
                      <button
                        type="button"
                        className="staff-btn staff-btn--quiet staff-btn--compact staff-only-wide"
                        aria-haspopup="dialog"
                        onClick={(event) => openMaterial(q.id, event.currentTarget)}
                      >
                        {materialLabels(locale).title}
                      </button>
                      <ActionMenu label={t('questions.bank.rowMenu', { order: q.orderNum })}>
                        {canManageSelected && (
                          <button type="button" className="action-menu__item" onClick={() => startEdit(q)}>
                            {t('questions.edit')}
                          </button>
                        )}
                        <button type="button" className="action-menu__item" onClick={() => setPreviewQuestion(q)}>
                          {t('questions.previewStudent')}
                        </button>
                        <button type="button" className="action-menu__item" onClick={() => openMaterial(q.id)}>
                          {materialLabels(locale).title}
                        </button>
                        {canManageSelected && (
                          <button
                            type="button"
                            className="action-menu__item action-menu__item--danger"
                            onClick={() => handleDelete(q.id)}
                          >
                            {t('questions.delete')}
                          </button>
                        )}
                      </ActionMenu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <StaffPager {...paging.pager} locale={interfaceLocale} />
      </>
    );
  };

  const renderEditor = (examId: number) => {
    const generator = renderPracticeGenerator();
    return (
      <section className="staff-panel wq-editor-panel">
        <form
          className="question-editor-form staff-form wq-editor"
          onSubmit={
            editingQuestion
              ? (event) => {
                  event.preventDefault();
                  void handleEdit(editingQuestion.id);
                }
              : handleAdd
          }
        >
          <section className="staff-form__section">
            <h2 className="staff-form__title">{t('questions.bank.sectionBasics')}</h2>
            <div className="staff-field">
              <label className="staff-field__label" htmlFor="new-question-type">
                {t('questions.typeLabel')}
              </label>
              <select
                id="new-question-type"
                className="staff-input"
                value={type}
                onChange={(e) => changeType(e.target.value)}
              >
                {typeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="staff-form__row">
              <div className="staff-field">
                <label className="staff-field__label" htmlFor="question-max-points">
                  {t('questions.maxPointsLabel')}
                </label>
                <input
                  id="question-max-points"
                  type="number"
                  className="staff-input"
                  min={1}
                  max={1000}
                  value={maxPoints}
                  onChange={(e) => setMaxPoints(Number(e.target.value))}
                  aria-describedby="question-max-points-help"
                  required
                />
                <p className="staff-field__help" id="question-max-points-help">
                  {t('questions.maxPointsHint')}
                </p>
              </div>
              {timed && (
                <div className="staff-field">
                  <label className="staff-field__label" htmlFor="question-time-limit">
                    {t('questions.timeLimitLabel')}
                  </label>
                  <input
                    id="question-time-limit"
                    type="number"
                    className="staff-input"
                    min={1}
                    value={questionTimeLimit}
                    onChange={(e) => setQuestionTimeLimit(Number(e.target.value))}
                    required
                  />
                </div>
              )}
            </div>
          </section>

          {generator && (
            <section className="staff-form__section">
              <h2 className="staff-form__title">{t('questions.bank.sectionAuthoring')}</h2>
              {generator}
            </section>
          )}

          <section className="staff-form__section">
            <h2 className="staff-form__title">{t('questions.contentLabel')}</h2>
            {isWritingQuestion(type) ? (
              renderWritingEditor(examId)
            ) : (
              <div className="staff-field" role="group" aria-labelledby="question-stem-label">
                <span className="staff-field__label" id="question-stem-label">
                  {t('questions.bank.stem')}
                </span>
                <RichQuestionEditor
                  examId={examId}
                  content={contentHtml || content}
                  placeholder={getPromptPlaceholder(type, t)}
                  onChange={(value) => {
                    setContent(value.text);
                    setContentHtml(value.html);
                    setContentJson(value.json);
                  }}
                />
              </div>
            )}

            {isWritingQuestion(type) && type !== 'essay_writing' && type !== 'chinese_writing' ? (
              <div className="staff-field" role="group" aria-labelledby="question-image-label" inert={generating}>
                <span className="staff-field__label" id="question-image-label">
                  {t('questions.questionImage')}
                  {locale === 'en' ? ' ' : ''}
                  {type === 'essay' || type === 'paragraph_writing' ? t('questions.recommended') : t('questions.optional')}
                </span>
                <QuestionImageUploadField
                  imageUrl={imageUrl}
                  imageAlt={imageAlt}
                  uploading={uploadingImage}
                  getImageSrc={getQuestionImageSrc}
                  onUpload={handleQuestionImageUpload}
                  onAltChange={setImageAlt}
                  onRemove={() => {
                    setImageUrl('');
                    setImageAlt('');
                  }}
                />
              </div>
            ) : null}

            {isChoiceQuestion(type) && (
              <>
                <div className="staff-field" role="group" aria-labelledby="question-options-label">
                  <span className="staff-field__label" id="question-options-label">
                    {t('questions.optionsLabel')}
                  </span>
                  <div className="wq-options">
                    {options.map((opt, i) => {
                      const letter = String.fromCharCode(65 + i);
                      return (
                        <label key={i} className="wq-option">
                          <span className="wq-option__letter" aria-hidden="true">
                            {letter}
                          </span>
                          <input
                            className="staff-input"
                            aria-label={t('questions.optionPlaceholder', { letter })}
                            value={opt}
                            onChange={(e) => {
                              const newOpts = [...options];
                              newOpts[i] = e.target.value;
                              setOptions(newOpts);
                            }}
                          />
                        </label>
                      );
                    })}
                  </div>
                  <p className="staff-field__help">{t('questions.bank.optionsHelp')}</p>
                </div>
                <div className="staff-field">
                  <label className="staff-field__label" htmlFor="question-answer">
                    {t('questions.bank.answer')}
                  </label>
                  <input
                    id="question-answer"
                    className="staff-input wq-answer"
                    placeholder={t('questions.bank.answerExample')}
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    aria-describedby="question-answer-help"
                    required={!editingQuestion}
                  />
                  <p className="staff-field__help" id="question-answer-help">
                    {t('questions.bank.answerHelp')}
                  </p>
                </div>
              </>
            )}
          </section>

          <div className="staff-formbar staff-editor-actions">
            <span className="wq-formbar__exam">{selectedExam?.title}</span>
            <button
              type="button"
              className="staff-btn staff-btn--quiet"
              aria-haspopup="dialog"
              onClick={() => setStudentPreviewOpen(true)}
            >
              {t('questions.previewStudent')}
            </button>
            <button type="button" className="staff-btn" onClick={() => resetForm()}>
              {t('questions.cancel')}
            </button>
            <button type="submit" disabled={generating} className="staff-btn staff-btn--primary">
              {editingQuestion ? t('questions.saveQuestion') : t('questions.bank.addToBank')}
            </button>
          </div>
        </form>
      </section>
    );
  };

  const importBack = (
    <button type="button" className="btn btn-ghost wq-dialog__back" onClick={() => setImportMode(null)}>
      {t('questions.bank.back')}
    </button>
  );
  const importCancel = (
    <button type="button" className="btn btn-secondary" disabled={importSubmitting} onClick={closeImportModal}>
      {t('questions.cancel')}
    </button>
  );
  const importAlert = importError ? (
    <div className="alert alert-danger" role="alert">
      {importError}
    </div>
  ) : null;
  const importFile = importFileName ? (
    <p className="staff-field__help">{t('questions.fileSelected', { name: importFileName })}</p>
  ) : null;

  return (
    <div className="wq-page">
      {editorOpen && selectedExamId ? (
        <>
          <StaffPageHeader
            title={
              editingQuestion ? t('questions.bank.editTitle', { order: editingQuestion.orderNum }) : t('questions.addQuestion')
            }
            breadcrumb={
              fromExams
                ? [
                    { label: t('questions.bank.examsCrumb'), href: examsHref },
                    { label: selectedExam?.title ?? bankTitle, href: '/teacher/questions' },
                  ]
                : [{ label: bankTitle, href: '/teacher/questions' }, { label: selectedExam?.title ?? '' }]
            }
            link={crumbLink}
            locale={interfaceLocale}
          />
          {renderEditor(selectedExamId)}
        </>
      ) : (
        <>
          <StaffPageHeader
            title={bankTitle}
            breadcrumb={
              fromExams
                ? [{ label: t('questions.bank.examsCrumb'), href: examsHref }, { label: selectedExam?.title ?? bankTitle }]
                : undefined
            }
            link={crumbLink}
            locale={interfaceLocale}
            actions={
              ready && selectedExamId && canManageSelected && !questionError ? (
                <>
                  <button type="button" className="staff-btn" aria-haspopup="dialog" onClick={openImport}>
                    {t('questions.importChoice')}
                  </button>
                  <button type="button" className="staff-btn staff-btn--primary" onClick={openAdd}>
                    {t('questions.addSingle')}
                  </button>
                </>
              ) : undefined
            }
          />

          {loading ? (
            <div className="staff-loading" role="status">
              <span className="staff-spinner" />
              {t('questions.bank.loadingExams')}
            </div>
          ) : loadError ? (
            <div className="staff-error" role="alert">
              <p className="staff-error__title">{t('questions.bank.loadFailed')}</p>
              <p className="staff-error__text">{t('questions.bank.examsFailed')}</p>
              <button type="button" className="staff-btn" onClick={() => void fetchExams()}>
                {t('questions.bank.retry')}
              </button>
            </div>
          ) : exams.length === 0 ? (
            <StaffEmpty
              title={t('questions.noExamsTitle')}
              description={t('questions.noExamsHint')}
              action={
                <button type="button" className="staff-btn staff-btn--primary" onClick={() => navigate('/teacher/exams')}>
                  {t('questions.goToExams')}
                </button>
              }
            />
          ) : (
            <>
              <div className="staff-toolbar">
                <label className="staff-toolbar__field staff-toolbar__field--search">
                  {t('questions.bank.search')}
                  <input
                    type="search"
                    className="staff-input"
                    value={query}
                    placeholder={t('questions.bank.searchPlaceholder')}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </label>
                {!fromExams && questionClasses.length > 0 && (
                  <label className="staff-toolbar__field">
                    {t('questions.bank.classLabel')}
                    <select
                      id="question-class"
                      className="staff-input"
                      value={selectedClassId}
                      onChange={(event) => changeClass(event.target.value)}
                    >
                      <option value="">{t('questions.allClasses')}</option>
                      {questionClasses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {!fromExams && (
                  <label className="staff-toolbar__field wq-toolbar__exam">
                    {t('questions.bank.examLabel')}
                    <select
                      id="question-exam"
                      className="staff-input"
                      value={selectedExamId || ''}
                      onChange={(e) => selectExam(Number(e.target.value))}
                    >
                      <option value="" disabled hidden>
                        {t('questions.selectExamPlaceholder')}
                      </option>
                      {visibleExams.map((ex) => (
                        <option key={ex.id} value={ex.id}>
                          {ex.title}
                          {ex.examClasses?.length
                            ? ` (${ex.examClasses
                                .map((ec) => ec.class?.name)
                                .filter(Boolean)
                                .join('、')})`
                            : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {typesInList.length > 1 && (
                  <label className="staff-toolbar__field">
                    {t('questions.typeLabel')}
                    <select className="staff-input" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
                      <option value="">{t('questions.bank.allTypes')}</option>
                      {typesInList.map((value) => (
                        <option key={value} value={value}>
                          {questionTypeLabel(value, t, locale)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {filtersSet && (
                  <button type="button" className="staff-btn staff-btn--quiet" onClick={clearFilters}>
                    {t('questions.bank.clear')}
                  </button>
                )}
                {selectedExamId && !qLoading && !questionError && questions.length > 0 && (
                  <p className="staff-toolbar__end wq-count" aria-live="polite">
                    {shownQuestions.length === questions.length
                      ? t('questions.bank.count', { count: questions.length })
                      : t('questions.bank.countFiltered', { shown: shownQuestions.length, count: questions.length })}
                  </p>
                )}
              </div>

              {selectedExamId && !qLoading && !questionError && (timed || !canManageSelected) && (
                <p className="wq-note">
                  {timed &&
                    t('questions.timeSummary', {
                      total: questions.reduce((sum, question) => sum + (question.timeLimit ?? 0), 0),
                      exam: selectedExam?.timeLimit ?? '',
                    }) + (questions.some((question) => !question.timeLimit) ? t('questions.timeSummaryIncomplete') : '')}
                  {timed && !canManageSelected ? ' ' : ''}
                  {!canManageSelected && t('questions.bank.readOnly')}
                </p>
              )}

              {renderList()}
            </>
          )}
        </>
      )}

      {showImportModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={t('questions.importTitle')!}>
          <div className={`card modal-card wq-dialog${importPreview.length > 0 ? ' modal-card--lg' : ''}`}>
            {importPreview.length > 0 ? (
              <>
                <h2 className="wq-dialog__title">{t('questions.importPreviewTitle')}</h2>
                <p className="wq-dialog__lead">
                  {t('questions.importPreviewHint', {
                    count: importPreview.length,
                    exam: selectedExam?.title ?? t('questions.examFallback'),
                  })}
                </p>
                <div className="staff-table-wrap staff-table-wrap--scroll">
                  <table className="staff-table wq-import-table">
                    <thead>
                      <tr>
                        <th>{t('questions.questionLabel')}</th>
                        <th>{t('questions.typeLabel')}</th>
                        <th>{t('questions.optionsLabel')}</th>
                        <th>{t('questions.answerLabelShort')}</th>
                        <th className="staff-table__num">{t('questions.bank.points')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importPreview.map((item, index) => (
                        <tr key={`${item.content}-${index}`}>
                          <td data-cell="name">{item.content}</td>
                          <td data-cell="status">
                            <StaffBadge tone="neutral">{questionTypeLabel(item.type, t, locale)}</StaffBadge>
                          </td>
                          <td>
                            {item.options
                              .map((option, optionIndex) => `${String.fromCharCode(65 + optionIndex)}. ${option}`)
                              .join('；')}
                          </td>
                          <td>{item.answer}</td>
                          <td className="staff-table__num">{item.maxPoints}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {importAlert}
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn btn-ghost wq-dialog__back"
                    disabled={importSubmitting}
                    onClick={() => setImportPreview([])}
                  >
                    {t('questions.backToEdit')}
                  </button>
                  {importCancel}
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={importSubmitting || !!importError}
                    onClick={handleBulkImport}
                  >
                    {importSubmitting ? t('questions.importing') : t('questions.confirmImport')}
                  </button>
                </div>
              </>
            ) : importMode === null ? (
              <>
                <h2 className="wq-dialog__title">{t('questions.importChoice')}</h2>
                <p className="wq-dialog__lead">{t('questions.importOverview')}</p>
                <div className="wq-import-options question-import-options" role="group" aria-label={t('questions.bank.importPick')}>
                  <button type="button" className="btn btn-secondary" onClick={() => setImportMode('txt')}>
                    <Type size={16} aria-hidden="true" /> {t('questions.txtImport')}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setImportMode('excel')}>
                    <FileSpreadsheet size={16} aria-hidden="true" /> {t('questions.excelImport')}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setImportMode('word')}>
                    <FileText size={16} aria-hidden="true" /> {t('questions.wordImport')}
                  </button>
                </div>
                <div className="modal-actions">{importCancel}</div>
              </>
            ) : importMode === 'txt' ? (
              <>
                <h2 className="wq-dialog__title">{t('questions.txtImportTitle')}</h2>
                <p className="wq-dialog__lead">{t('questions.txtHint')}</p>
                <div className="staff-form wq-dialog__form">
                  <div className="staff-field">
                    <label className="staff-field__label" htmlFor="question-import-txt-file">
                      {t('questions.chooseTxt')}
                    </label>
                    <input
                      id="question-import-txt-file"
                      type="file"
                      accept=".txt"
                      disabled={importParsing}
                      onChange={handleTxtUpload}
                    />
                    {importFile}
                  </div>
                  <div className="staff-field">
                    <label className="staff-field__label" htmlFor="question-import-txt">
                      {t('questions.questions')}
                    </label>
                    <textarea
                      id="question-import-txt"
                      className="form-input wq-import-text"
                      value={importText}
                      onChange={(e) => setImportText(e.target.value)}
                      disabled={importParsing}
                      placeholder={t('questions.sampleFormat')}
                    />
                  </div>
                  {importAlert}
                </div>
                <div className="modal-actions">
                  {importBack}
                  {importCancel}
                  <button type="button" className="btn btn-primary" disabled={importParsing} onClick={parseTxtImport}>
                    {importParsing ? t('questions.parsing') : t('questions.preview')}
                  </button>
                </div>
              </>
            ) : importMode === 'excel' ? (
              <>
                <h2 className="wq-dialog__title">{t('questions.excelImportTitle')}</h2>
                <p className="wq-dialog__lead">{t('questions.excelHint')}</p>
                <div className="staff-form wq-dialog__form">
                  <div className="staff-field">
                    <label className="staff-field__label" htmlFor="question-import-excel-file">
                      {t('questions.chooseExcel')}
                    </label>
                    <input
                      id="question-import-excel-file"
                      type="file"
                      accept=".xlsx,.xls"
                      disabled={importParsing}
                      onChange={handleExcelUpload}
                    />
                    {importFile}
                  </div>
                  {excelSheetNames.length > 1 && (
                    <div className="staff-field">
                      <label className="staff-field__label" htmlFor="question-import-sheet">
                        {t('questions.chooseSheet')}
                      </label>
                      <select
                        id="question-import-sheet"
                        className="form-input"
                        value={selectedExcelSheet}
                        disabled={importParsing}
                        onChange={(e) => setSelectedExcelSheet(e.target.value)}
                      >
                        {excelSheetNames.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {importAlert}
                </div>
                <div className="modal-actions">
                  {importBack}
                  {importCancel}
                  {excelSheetNames.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={importParsing || !selectedExcelSheet}
                      onClick={handleLoadSelectedExcelSheet}
                    >
                      {importParsing ? t('questions.parsing') : t('questions.loadSheet')}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <h2 className="wq-dialog__title">{t('questions.wordImportTitle')}</h2>
                <p className="wq-dialog__lead">{t('questions.wordHint')}</p>
                <div className="staff-form wq-dialog__form">
                  <div className="staff-field">
                    <label className="staff-field__label" htmlFor="question-import-word-file">
                      {t('questions.chooseWord')}
                    </label>
                    <input
                      id="question-import-word-file"
                      type="file"
                      accept=".doc,.docx"
                      disabled={importParsing}
                      onChange={handleWordUpload}
                    />
                    {importFile}
                  </div>
                  {importAlert}
                </div>
                <div className="modal-actions">
                  {importBack}
                  {importCancel}
                </div>
              </>
            )}
            {closeButton(closeImportModal, importSubmitting)}
          </div>
        </div>
      )}

      {materialQuestionId !== null && <div className="modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setMaterialQuestionId(null); }}>
        <div ref={materialPanel} tabIndex={-1} className="card modal-card modal-card--lg modal-card--relative material-dialog" role="dialog" aria-modal="true" aria-labelledby="material-dialog-title">
          <div className="material-dialog__head">
            <h2 id="material-dialog-title">{materialLabels(locale).title}</h2>
            <button type="button" className="staff-dialog__close" aria-label={materialLabels(locale).close} title={materialLabels(locale).close} onClick={() => setMaterialQuestionId(null)}><X size={18} aria-hidden="true" /></button>
          </div>
          <div className="material-dialog__body">
            <QuestionLearningMaterial key={materialQuestionId} questionId={materialQuestionId} locale={locale} editable={canManageSelected} />
          </div>
        </div>
      </div>}
      <QuestionStudentPreviewModal
        open={studentPreviewOpen || previewQuestion !== null}
        onClose={() => {
          setStudentPreviewOpen(false);
          setPreviewQuestion(null);
        }}
        data={
          previewQuestion
            ? rowPreviewData(previewQuestion)
            : {
                type,
                options,
                content,
                contentHtml,
                imageUrl,
                imageAlt,
                getImageSrc: getQuestionImageSrc,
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
              }
        }
      />
    </div>
  );
};

export default QuestionManagement;
