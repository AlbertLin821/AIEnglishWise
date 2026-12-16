import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, FileSpreadsheet, FileText, Image as ImageIcon, Pencil, Trash2, Type, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { questionsApi, examsApi, getServerOrigin, type PracticeQuestionDraft } from '../../api';
import ResizableTableContainer from '../../components/ResizableTableContainer';
import { mergeQuestionContentMeta, parseQuestionContentMeta } from '../../utils/questionContentMeta';
import RichQuestionEditor from '../../components/RichQuestionEditor';
import PracticeQuestionGenerator from '../../components/PracticeQuestionGenerator';
import WritingQuestionEditorFields, {
  DEFAULT_ACADEMIC_DISCUSSION_DIRECTIONS,
} from '../../components/WritingQuestionEditorFields';
import QuestionImageUploadField from '../../components/QuestionImageUploadField';
import QuestionStudentPreviewModal from '../../components/QuestionStudentPreviewModal';
import QuestionLearningMaterial, { materialLabels } from '../../components/QuestionLearningMaterial';
import { defaultSuggestedWordCount, isWritingQuestionType, writingTypeLabel } from '../../utils/writingQuestionMeta';
import { plainTextToQuestionHtml, questionHtmlToPlainText } from '../../utils/questionRichText';
import { getWritingHintGuidance } from '../../utils/writingHintGuidance';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';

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
  const [options, setOptions] = useState(['', '', '', '']);
  const [answer, setAnswer] = useState('');
  const [maxPoints, setMaxPoints] = useState(100);
  const [questionTimeLimit, setQuestionTimeLimit] = useState(1);
  const [hintHtmls, setHintHtmls] = useState<string[]>(['', '', '']);
  const hintDraftsByLanguage = useRef<Record<string, string[]>>({});
  const changeQuestionType = (nextType: string) => {
    const currentLanguage = type === 'chinese_writing' ? 'zh' : 'en';
    const nextLanguage = nextType === 'chinese_writing' ? 'zh' : 'en';
    if (currentLanguage !== nextLanguage) {
      hintDraftsByLanguage.current[currentLanguage] = [...hintHtmls];
      setHintHtmls(hintDraftsByLanguage.current[nextLanguage] ?? ['', '', '']);
    }
    setType(nextType);
  };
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
    setHintHtmls(draft.hints);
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
      student2Name, student2ResponseHtml, ...hintHtmls,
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
      setExams(Array.isArray(res.data) ? res.data : res.data?.items ?? []);
      if (examIdParam) {
        const id = Number(examIdParam);
        const matching=(Array.isArray(res.data)?res.data:res.data?.items??[]).find((row:{id:number})=>row.id===id);
        if(!matching){setLoadError(true);return}
        setSelectedExamId(id);
        setShowAdd(searchParams.get('add')==='1'&&matching.canManage!==false);
        void fetchQuestions(id);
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
    setQuestions([]);
    fetchQuestions(id);
    setShowAdd(false);
    setEditingId(null);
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
    setHintHtmls(['', '', '']);
    hintDraftsByLanguage.current = {};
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
        compact={editingId !== null}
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
        hintHtmls={hintHtmls}
        onHintsChange={setHintHtmls}
        imageUrl={imageUrl}
        imageAlt={imageAlt}
        getImageSrc={getQuestionImageSrc}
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
      const hints = hintHtmls.map((html) => html.trim()).filter(Boolean).map((html, index) => ({
        level: index + 1,
        title: getWritingHintGuidance(index + 1).label,
        contentHtml: html,
      }));
      payload.contentJson = mergeQuestionContentMeta(contentJson, {
        hints,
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
      notify(`匯入完成，共新增 ${importPreview.length} 題選擇題。`, 'success');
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
    hintDraftsByLanguage.current = {};
    setContent(q.content || '');
    setContentHtml(q.contentHtml || '');
    setContentJson(q.contentJson ?? null);
    const meta = parseQuestionContentMeta(q.contentJson);
    setHintHtmls((meta.hints ?? []).slice().sort((a, b) => a.level - b.level).map((hint) => hint.contentHtml ?? ''));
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

  return (
    <div>
      <div className="staff-heading">
        <div className="staff-actions">
          {searchParams.get("examId")&&<button className="btn btn-secondary" onClick={returnToExams}>
            <ArrowLeft size={16} /> {t('questions.backToExams')}
          </button>}
          <h1 style={{ margin: 0 }}>
            {selectedExamId && exams.find((ex) => ex.id === selectedExamId)
              ? t('questions.titleWithExam', { title: exams.find((ex) => ex.id === selectedExamId)?.title ?? '' })
              : interfaceLocale==='vi'?'Ngân hàng câu hỏi':locale==='en'?'Question bank':'題庫'}
          </h1>
        </div>
        {selectedExamId && canManageSelected && !showAdd && (
          <div className="staff-actions">
            <button
              className="btn btn-secondary btn-square"
              onClick={() => {
                resetImportState();
                setShowImportModal(true);
              }}
            >
              {t('questions.importChoice')}
            </button>
            <button
              className="btn btn-primary btn-square"
              onClick={() => {
                resetForm();
                setShowAdd(true);
              }}
            >
              {t('questions.addSingle')}
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="spinner" role="status" aria-label={locale === 'en' ? 'Loading assessments' : '正在載入考卷'} />
      ) : loadError ? (
        <div className="card mb-lg" role="alert">
          <p>{locale === 'en' ? 'Assessments could not be loaded. Please try again.' : '考卷載入失敗，請重新載入。'}</p>
          <button type="button" className="btn btn-secondary" onClick={() => void fetchExams()}>{locale === 'en' ? 'Retry' : '重新載入'}</button>
        </div>
      ) : (
        !searchParams.get('examId') && (
          <div className="mb-lg form-grid">
            <div>
              <label className="form-label" htmlFor="question-class">{t('questions.classFilter')}</label>
              <select id="question-class" className="form-input" value={selectedClassId}
                onChange={(event) => {
                  questionRequestRef.current += 1;
                  setQLoading(false); setQuestionError(false);
                  setSelectedClassId(event.target.value); setSelectedExamId(null); setQuestions([]); setShowAdd(false); setEditingId(null);
                }}>
                <option value="">{t('questions.allClasses')}</option>
                {questionClasses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
            <label className="form-label" htmlFor="question-exam">{t('questions.selectExam')}</label>
            <select
              id="question-exam"
              className="form-input select-compact"
              value={selectedExamId || ''}
              onChange={(e) => selectExam(Number(e.target.value))}
            >
              <option value="" disabled>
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
            </div>
          </div>
        )
      )}

      {!loading && !loadError && !selectedExamId && !searchParams.get('examId') && (
        <div className="card empty-guide">
          <FileText size={40} aria-hidden="true" />
          <h2>{visibleExams.length ? t('questions.pickExamTitle') : t('questions.noExamsTitle')}</h2>
          <p>{visibleExams.length ? t('questions.pickExamHint') : t('questions.noExamsHint')}</p>
          {!visibleExams.length && <button type="button" className="btn btn-primary" onClick={() => navigate('/teacher/exams')}>{t('questions.goToExams')}</button>}
        </div>
      )}

      {!loading && !loadError && selectedExamId && !showAdd && (
        <div className="card">
          {timed && !qLoading && !questionError && <p className="text-sm text-secondary mb-md">
            {t('questions.timeSummary', {
              total: questions.reduce((sum, question) => sum + (question.timeLimit ?? 0), 0),
              exam: exams.find((exam) => exam.id === selectedExamId)?.timeLimit ?? '—',
            })}
            {questions.some((question) => !question.timeLimit) ? t('questions.timeSummaryIncomplete') : ''}
          </p>}
          {qLoading ? (
            <div className="spinner" role="status" aria-label={locale === 'en' ? 'Loading questions' : '正在載入題目'} />
          ) : questionError ? (
            <div role="alert">
              <p>{locale === 'en' ? 'Questions could not be loaded. Please try again.' : '題目載入失敗，請重新載入。'}</p>
              <button type="button" className="btn btn-secondary" onClick={() => void fetchQuestions(selectedExamId)}>{locale === 'en' ? 'Retry' : '重新載入'}</button>
            </div>
          ) : questions.length === 0 ? (
            <div className="text-center py-3xl text-secondary">
              <div className="flex justify-center mb-md">
                <FileText size={48} />
              </div>
              <p>{t('questions.emptyExam')}</p>
            </div>
          ) : (
            <ResizableTableContainer autoFit storageKey="question-management-list" className="question-management-table-container">
              <table className="table question-management-table">
                <thead>
                  <tr>
                    <th>{t('questions.order')}</th>
                    <th>{t('questions.typeLabel')}</th>
                    <th>{t('questions.maxPointsLabel')}</th>
                    {timed && <th>{t('questions.timeLimitHeader')}</th>}
                    <th>{t('questions.contentHeader')}</th>
                    <th>{t('questions.actionsHeader')}</th>
                  </tr>
                </thead>
                <tbody>
                  {questions.map((q) => (
                    <tr key={q.id}>
                      {editingId === q.id ? (
                        <td colSpan={timed ? 6 : 5} className="question-editor-cell">
                          <div className="p-sm bg-alt border-radius flex flex-col gap-sm question-editor-form">
                            <strong>{t('questions.edit')} · {t('questions.order')} {q.orderNum}</strong>
                            <select
                              aria-label={t('questions.typeLabel')}
                              className="form-input text-sm"
                              value={type}
                              onChange={(e) => {
                                const nextType = e.target.value;
                                changeQuestionType(nextType);
                                const defaults = applyWritingTypeDefaults(nextType);
                                if (defaults.suggestedWordCount) {
                                  setSuggestedWordCount(defaults.suggestedWordCount);
                                }
                                if (defaults.directionsHtml) {
                                  setDirectionsHtml(defaults.directionsHtml);
                                }
                              }}
                            >
                              <option value="multiple_choice">{t('questions.type.multiple_choice')}</option>
                              <option value="multiple_selection">{t('questions.type.multiple_selection')}</option>
                              <option value="essay">{writingTypeLabel('essay', locale === 'en' ? 'en' : 'zh')}</option>
                              <option value="general_paragraph_writing">
                                {writingTypeLabel('general_paragraph_writing', locale === 'en' ? 'en' : 'zh')}
                              </option>
                              <option value="essay_writing">{writingTypeLabel('essay_writing', locale === 'en' ? 'en' : 'zh')}</option>
                              <option value="paragraph_writing">{writingTypeLabel('paragraph_writing', locale === 'en' ? 'en' : 'zh')}</option>
                              <option value="email_writing">{writingTypeLabel('email_writing', locale === 'en' ? 'en' : 'zh')}</option>
                              <option value="chinese_writing">{writingTypeLabel('chinese_writing', locale === 'en' ? 'en' : 'zh')}</option>
                <option value="academic_discussion">
                                {writingTypeLabel('academic_discussion', locale === 'en' ? 'en' : 'zh')}
                              </option>
                            </select>
                            {renderPracticeGenerator()}
                            <label className="form-label text-sm">{t('questions.maxPointsLabel')}</label>
                            <input
                              type="number"
                              className="form-input text-sm"
                              min={1}
                              max={1000}
                              aria-label={t('questions.maxPointsLabel')} value={maxPoints}
                              onChange={(e) => setMaxPoints(Number(e.target.value))}
                            />
                            {timed && <><label className="form-label text-sm">{t('questions.timeLimitLabel')}</label>
                            <input type="number" className="form-input text-sm" min={1} aria-label={t('questions.timeLimitLabel')} value={questionTimeLimit} onChange={(e) => setQuestionTimeLimit(Number(e.target.value))} required /></>}
                            {isWritingQuestion(type) ? (
                              renderWritingEditor(selectedExamId)
                            ) : (
                              <>
                                <div className="flex justify-end mb-sm">
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => setStudentPreviewOpen(true)}
                                  >
                                    {t('questions.previewStudent')}
                                  </button>
                                </div>
                                <RichQuestionEditor
                                  examId={selectedExamId ?? undefined}
                                  content={contentHtml || content}
                                  placeholder={getPromptPlaceholder(type, t)}
                                  onChange={(value) => {
                                    setContent(value.text);
                                    setContentHtml(value.html);
                                    setContentJson(value.json);
                                  }}
                                />
                              </>
                            )}
                            {isWritingQuestion(type) && type !== 'essay_writing' && type !== 'chinese_writing' ? (
                              <div className="form-group" inert={generating}>
                                <label className="form-label text-sm">
                                  {t('questions.questionImage')}{' '}
                                  {type === 'essay' || type === 'paragraph_writing' ? t('questions.recommended') : t('questions.optional')}
                                </label>
                                <QuestionImageUploadField
                                  compact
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
                              <div className="mb-sm">
                                <label className="form-label text-sm">{t('questions.optionsLabel')}</label>
                                <div className="grid grid-cols-2 gap-sm">
                                  {options.map((opt, i) => (
                                    <input
                                      key={i}
                                      className="form-input text-sm"
                                      placeholder={t('questions.optionPlaceholder', { letter: String.fromCharCode(65 + i) })}
                                      aria-label={t('questions.optionPlaceholder', { letter: String.fromCharCode(65 + i) })} value={opt}
                                      onChange={(e) => {
                                        const newOpts = [...options];
                                        newOpts[i] = e.target.value;
                                        setOptions(newOpts);
                                      }}
                                    />
                                  ))}
                                </div>
                                <input
                                  className="form-input text-sm mt-sm"
                                  placeholder={t('questions.answerPlaceholder')}
                                  aria-label={t('questions.answerPlaceholder')} value={answer}
                                  onChange={(e) => setAnswer(e.target.value)}
                                />
                              </div>
                            )}
                            <div className="card-actions mt-sm">
                              <button className="btn btn-xs btn-square btn-primary" disabled={generating} onClick={() => handleEdit(q.id)}>
                                {t('questions.save')}
                              </button>
                              <button
                                className="btn btn-xs btn-square btn-secondary"
                                onClick={() => setEditingId(null)}
                              >
                                {t('questions.cancel')}
                              </button>
                            </div>
                          </div>
                        </td>
                      ) : (
                        <>
                          <td data-label={t('questions.order')}>{q.orderNum}</td>
                          <td data-label={t('questions.typeLabel')} className="text-sm">{questionTypeLabel(q.type, t, locale)}</td>
                          <td data-label={t('questions.maxPointsLabel')} className="text-sm">{q.maxPoints ?? 100}</td>
                          {timed && <td data-label={t('questions.timeLimitHeader')} className="text-sm">{q.timeLimit ? t('questions.minutes', { count: q.timeLimit }) : t('questions.timeLimitNotSet')}</td>}
                          <td data-label={t('questions.contentHeader')} className="question-management-content">
                            <div className="flex items-start gap-sm">
                              {q.imageUrl && (
                                <img
                                  className="question-thumb"
                                  src={getQuestionImageSrc(q.imageUrl)}
                                  alt={q.imageAlt || t('questions.imageAlt')}
                                />
                              )}
                              <div className="min-w-0">
                                <div className="text-sm staff-question-text" title={questionHtmlToPlainText(q.contentHtml||q.content)}>
                                  {questionHtmlToPlainText(q.contentHtml || q.content) || t('questions.emptyText')}
                                </div>
                                {q.imageUrl && (
                                  <div className="text-xs text-secondary">
                                    <ImageIcon size={12} /> {t('questions.hasImage')}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td data-label={t('questions.actionsHeader')} className="question-management-actions">
                            <div className="table-actions">
                              <button type="button" className="btn btn-sm btn-secondary" aria-haspopup="dialog" onClick={(event) => { materialOpener.current = event.currentTarget; setMaterialQuestionId(q.id); }}>{materialLabels(locale).title}</button>
                              <button
                                type="button"
                                className="btn btn-sm btn-secondary"
                                aria-label={t('questions.edit')}
                                title={t('questions.edit')}
                                onClick={() => startEdit(q)}
                                disabled={!canManageSelected}
                              >
                                <Pencil size={16} aria-hidden="true" /> {t('questions.edit')}
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-ghost btn-ghost-danger"
                                aria-label={t('questions.delete')}
                                title={t('questions.delete')}
                                onClick={() => handleDelete(q.id)}
                                disabled={!canManageSelected}
                              >
                                <Trash2 size={16} aria-hidden="true" /> {t('questions.delete')}
                              </button>
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </ResizableTableContainer>
          )}
        </div>
      )}

      {selectedExamId && canManageSelected && showAdd && (
        <div className="card mt-lg" style={{ background: 'var(--color-bg-alt)' }}>
          <h2 className="mb-md">{t('questions.addQuestion')}</h2>
          <form onSubmit={handleAdd} className="question-editor-form">
            <div className="mb-md">
              <label className="form-label" htmlFor="new-question-type">{t('questions.typeLabel')}</label>
              <select id="new-question-type"
                className="form-input"
                value={type}
                onChange={(e) => {
                  const nextType = e.target.value;
                  changeQuestionType(nextType);
                  const defaults = applyWritingTypeDefaults(nextType);
                  if (defaults.suggestedWordCount) {
                    setSuggestedWordCount(defaults.suggestedWordCount);
                  }
                  if (defaults.directionsHtml) {
                    setDirectionsHtml(defaults.directionsHtml);
                  }
                }}
              >
                <option value="multiple_choice">{t('questions.type.multiple_choice')}</option>
                <option value="multiple_selection">{t('questions.type.multiple_selection')}</option>
                <option value="essay">{writingTypeLabel('essay', locale === 'en' ? 'en' : 'zh')}</option>
                <option value="general_paragraph_writing">
                  {writingTypeLabel('general_paragraph_writing', locale === 'en' ? 'en' : 'zh')}
                </option>
                <option value="essay_writing">{writingTypeLabel('essay_writing', locale === 'en' ? 'en' : 'zh')}</option>
                <option value="paragraph_writing">{writingTypeLabel('paragraph_writing', locale === 'en' ? 'en' : 'zh')}</option>
                <option value="email_writing">{writingTypeLabel('email_writing', locale === 'en' ? 'en' : 'zh')}</option>
                <option value="chinese_writing">{writingTypeLabel('chinese_writing', locale === 'en' ? 'en' : 'zh')}</option>
                <option value="academic_discussion">{writingTypeLabel('academic_discussion', locale === 'en' ? 'en' : 'zh')}</option>
              </select>
            </div>
            {renderPracticeGenerator()}

            <div className="form-group mb-md">
              <label className="form-label">{t('questions.maxPointsLabel')}</label>
              <input
                type="number"
                className="form-input field-min-sm"
                min={1}
                max={1000}
                aria-label={t('questions.maxPointsLabel')} value={maxPoints}
                onChange={(e) => setMaxPoints(Number(e.target.value))}
                required
              />
              <p className="text-xs text-secondary mt-xs">
                {t('questions.maxPointsHint')}
              </p>
            </div>

            {timed && <div className="form-group mb-md">
              <label className="form-label">{t('questions.timeLimitLabel')}</label>
              <input type="number" className="form-input field-min-sm" min={1} aria-label={t('questions.timeLimitLabel')} value={questionTimeLimit} onChange={(e) => setQuestionTimeLimit(Number(e.target.value))} required />
            </div>}

            {isWritingQuestion(type) ? (
              renderWritingEditor(selectedExamId)
            ) : (
              <div className="form-group mb-md">
                <div className="flex justify-between items-center gap-md mb-sm">
                  <label className="form-label mb-0">{t('questions.contentLabel')}</label>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setStudentPreviewOpen(true)}
                  >
                    {t('questions.previewStudent')}
                  </button>
                </div>
                <RichQuestionEditor
                                  examId={selectedExamId ?? undefined}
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
              <div className="form-group mb-md" inert={generating}>
                <label className="form-label">
                  {t('questions.questionImage')} {type === 'essay' || type === 'paragraph_writing' ? t('questions.recommended') : t('questions.optional')}
                </label>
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
              <div className="mb-md">
                <label className="form-label">{t('questions.optionsLabelLong')}</label>
                <div className="grid grid-cols-2 gap-sm">
                  {options.map((opt, i) => (
                    <input
                      key={i}
                      className="form-input"
                      placeholder={t('questions.optionPlaceholder', { letter: String.fromCharCode(65 + i) })}
                      aria-label={t('questions.optionPlaceholder', { letter: String.fromCharCode(65 + i) })} value={opt}
                      onChange={(e) => {
                        const newOpts = [...options];
                        newOpts[i] = e.target.value;
                        setOptions(newOpts);
                      }}
                    />
                  ))}
                </div>
                <div className="mt-sm">
                  <label className="form-label text-sm">{t('questions.answerLabel')}</label>
                  <input
                    className="form-input"
                    placeholder={t('questions.answerPlaceholder')}
                    aria-label={t('questions.answerPlaceholder')} value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            <div className="modal-actions staff-editor-actions">
              <small>{exams.find(ex=>ex.id===selectedExamId)?.title}</small>
              <button type="button" className="btn btn-secondary" onClick={() => resetForm()}>
                {t('questions.cancel')}
              </button>
              <button type="submit" disabled={generating} className="btn btn-primary btn-square">
                {!timed && isWritingQuestionType(type)
                  ? interfaceLocale === 'vi' ? 'Thêm vào ngân hàng câu hỏi' : interfaceLocale === 'en' ? 'Add to question bank' : '加入題庫'
                  : t('questions.confirmAdd')}
              </button>
            </div>
          </form>
        </div>
      )}

      {showImportModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={t('questions.importTitle')!}>
          <div
            className={`card modal-card modal-card--relative ${importPreview.length > 0 ? 'modal-card--lg' : 'modal-card--sm'}`}
          >
            {importPreview.length > 0 ? (
              <>
                <h3 className="mb-md">{t('questions.importPreviewTitle')}</h3>
                <p className="text-sm text-secondary mb-md">
                  {t('questions.importPreviewHint', {
                    count: importPreview.length,
                    exam: exams.find((exam) => exam.id === selectedExamId)?.title ?? t('questions.examFallback'),
                  })}
                </p>
                <ResizableTableContainer className="modal-scroll mb-lg" storageKey="question-import-preview">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>{t('questions.typeLabel')}</th>
                        <th>{t('questions.maxPointsLabel')}</th>
                        <th>{t('questions.questionLabel')}</th>
                        <th>{t('questions.optionsLabel')}</th>
                        <th>{t('questions.answerLabelShort')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importPreview.map((item, index) => (
                        <tr key={`${item.content}-${index}`}>
                          <td className="cell-nowrap">{questionTypeLabel(item.type, t, locale)}</td>
                          <td>{item.maxPoints}</td>
                          <td className="cell-wrap">{item.content}</td>
                          <td className="cell-wrap">
                            {item.options
                              .map((option, optionIndex) => `${String.fromCharCode(65 + optionIndex)}. ${option}`)
                              .join('；')}
                          </td>
                          <td className="cell-nowrap">{item.answer}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResizableTableContainer>
                {importError && <div className="alert alert-danger mb-md">{importError}</div>}
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={importSubmitting}
                    onClick={() => setImportPreview([])}
                  >
                    {t('questions.backToEdit')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={importSubmitting}
                    onClick={closeImportModal}
                  >
                    {t('questions.cancel')}
                  </button>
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
                <h3 className="mb-md">{t('questions.importChoice')}</h3>
                <p className="text-sm text-secondary mb-lg">
                  {t('questions.importOverview')}
                </p>
                <div className="action-group question-import-options mb-lg">
                  <button className="btn btn-secondary btn-sm" onClick={() => setImportMode('txt')}>
                    <Type size={16} /> {t('questions.txtImport')}
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => setImportMode('excel')}>
                    <FileSpreadsheet size={16} /> {t('questions.excelImport')}
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => setImportMode('word')}>
                    <FileText size={16} /> {t('questions.wordImport')}
                  </button>
                </div>
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" onClick={closeImportModal}>
                    {t('questions.cancel')}
                  </button>
                </div>
              </>
            ) : importMode === 'txt' ? (
              <>
                <h3 className="mb-md">{t('questions.txtImportTitle')}</h3>
                <p className="text-sm text-secondary mb-md">
                  {t('questions.txtHint')}
                </p>
                <div className="form-group">
                  <label className="form-label">{t('questions.chooseTxt')}</label>
                  <input
                    type="file"
                    className="form-input mb-md"
                    accept=".txt"
                    disabled={importParsing}
                    onChange={handleTxtUpload}
                  />
                </div>
                {importFileName && <p className="text-sm text-secondary mb-md">{t('questions.fileSelected', { name: importFileName })}</p>}
                <textarea
                  className="form-input mb-md"
                  style={{ minHeight: '240px' }}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  disabled={importParsing}
                  placeholder={
                    '1. What is the capital of Taiwan?\nA. Taipei\nB. Kaohsiung\nC. Tainan\nD. Taichung\n答案: A'
                  }
                />
                {importError && <div className="alert alert-danger mb-md">{importError}</div>}
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => setImportMode(null)}>
                    {locale === 'en' ? 'Back' : '返回'}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={closeImportModal}>
                    {t('questions.cancel')}
                  </button>
                  <button type="button" className="btn btn-primary" disabled={importParsing} onClick={parseTxtImport}>
                    {importParsing ? t('questions.parsing') : t('questions.preview')}
                  </button>
                </div>
              </>
            ) : importMode === 'excel' ? (
              <>
                <h3 className="mb-md">{t('questions.excelImportTitle')}</h3>
                <p className="text-sm text-secondary mb-md">
                  {t('questions.excelHint')}
                </p>
                <div className="form-group">
                  <label className="form-label">{t('questions.chooseExcel')}</label>
                  <input
                    type="file"
                    className="form-input"
                    accept=".xlsx,.xls"
                    disabled={importParsing}
                    onChange={handleExcelUpload}
                  />
                </div>
                {importFileName && <p className="text-sm text-secondary mb-md">{t('questions.fileSelected', { name: importFileName })}</p>}
                {excelSheetNames.length > 1 && (
                  <div className="form-group">
                    <label className="form-label">{t('questions.chooseSheet')}</label>
                    <select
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
                {importError && <div className="alert alert-danger mb-md">{importError}</div>}
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => setImportMode(null)}>
                    {locale === 'en' ? 'Back' : '返回'}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={closeImportModal}>
                    {t('questions.cancel')}
                  </button>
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
                <h3 className="mb-md">{t('questions.wordImportTitle')}</h3>
                <p className="text-sm text-secondary mb-md">
                  {t('questions.wordHint')}
                </p>
                <div className="form-group">
                  <label className="form-label">{t('questions.chooseWord')}</label>
                  <input
                    type="file"
                    className="form-input"
                    accept=".doc,.docx"
                    disabled={importParsing}
                    onChange={handleWordUpload}
                  />
                </div>
                {importFileName && <p className="text-sm text-secondary mb-md">{t('questions.fileSelected', { name: importFileName })}</p>}
                {importError && <div className="alert alert-danger mb-md">{importError}</div>}
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => setImportMode(null)}>
                    {locale === 'en' ? 'Back' : '返回'}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={closeImportModal}>
                    {t('questions.cancel')}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {materialQuestionId !== null && <div className="modal-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setMaterialQuestionId(null); }}>
        <div ref={materialPanel} tabIndex={-1} className="card modal-card modal-card--lg modal-card--relative material-dialog" role="dialog" aria-modal="true" aria-labelledby="material-dialog-title">
          <div className="material-dialog__head">
            <h2 id="material-dialog-title">{materialLabels(locale).title}</h2>
            <button type="button" className="btn btn-sm btn-ghost" aria-label={materialLabels(locale).close} title={materialLabels(locale).close} onClick={() => setMaterialQuestionId(null)}><X size={18} aria-hidden="true" /></button>
          </div>
          <div className="material-dialog__body">
            <QuestionLearningMaterial key={materialQuestionId} questionId={materialQuestionId} locale={locale} editable={canManageSelected} />
          </div>
        </div>
      </div>}
      <QuestionStudentPreviewModal
        open={studentPreviewOpen}
        onClose={() => setStudentPreviewOpen(false)}
        data={{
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
        }}
      />
    </div>
  );
};

export default QuestionManagement;
