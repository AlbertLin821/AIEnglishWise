import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, FileSpreadsheet, FileText, Image as ImageIcon, Pencil, Trash2, Type } from 'lucide-react';
import * as XLSX from 'xlsx';
import { questionsApi, examsApi, getServerOrigin } from '../../api';
import ResizableTableContainer from '../../components/ResizableTableContainer';
import { mergeQuestionContentMeta, parseQuestionContentMeta } from '../../utils/questionContentMeta';
import RichQuestionEditor from '../../components/RichQuestionEditor';
import WritingQuestionEditorFields, {
  DEFAULT_ACADEMIC_DISCUSSION_DIRECTIONS,
} from '../../components/WritingQuestionEditorFields';
import QuestionImageUploadField from '../../components/QuestionImageUploadField';
import QuestionStudentPreviewModal from '../../components/QuestionStudentPreviewModal';
import { defaultSuggestedWordCount, isWritingQuestionType, writingTypeLabel } from '../../utils/writingQuestionMeta';
import { questionHtmlToPlainText } from '../../utils/questionRichText';
import { getWritingHintGuidance } from '../../utils/writingHintGuidance';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';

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
  word1?: string;
  word2?: string;
}

interface Exam {
  id: number;
  title: string;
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

function questionTypeLabel(type: string): string {
  if (isWritingQuestionType(type)) {
    return writingTypeLabel(type, 'zh');
  }
  switch (type) {
    case 'multiple_choice':
      return '單選';
    case 'multiple_selection':
      return '複選';
    default:
      return type;
  }
}

function isChoiceQuestion(type: string): boolean {
  return type === 'multiple_choice' || type === 'multiple_selection';
}

function isWritingQuestion(type: string): boolean {
  return ['essay', 'general_paragraph_writing', 'paragraph_writing', 'email_writing', 'academic_discussion'].includes(
    type,
  );
}

function getPromptPlaceholder(type: string): string {
  switch (type) {
    case 'general_paragraph_writing':
      return '請輸入段落寫作題目、主題、寫作目的與內容要求。';
    case 'email_writing':
      return '請輸入 Email 情境說明（Situation），描述寫信背景、對象關係與溝通目的。';
    case 'academic_discussion':
      return '請輸入 Academic Discussion 題幹，可排版教授提問、學生回覆與任務要求。';
    default:
      return '請輸入題目敘述，可使用粗體、標題、清單與連結。';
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
  const { notify } = useToast();
  const confirm = useConfirm();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [exams, setExams] = useState<Exam[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<number | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [qLoading, setQLoading] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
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
  const [studentPreviewOpen, setStudentPreviewOpen] = useState(false);
  const [options, setOptions] = useState(['', '', '', '']);
  const [answer, setAnswer] = useState('');
  const [maxPoints, setMaxPoints] = useState(100);
  const [hint1Html, setHint1Html] = useState('');
  const [hint2Html, setHint2Html] = useState('');
  const [hint3Html, setHint3Html] = useState('');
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

  useEffect(() => {
    const examIdParam = searchParams.get('examId');
    examsApi.getAll().then((res) => {
      setExams(res.data);
      setLoading(false);
      if (examIdParam) {
        const id = Number(examIdParam);
        setSelectedExamId(id);
        fetchQuestions(id);
      }
    });
  }, [searchParams]);

  const fetchQuestions = async (examId: number) => {
    setQLoading(true);
    try {
      const res = await questionsApi.getByExam(examId);
      setQuestions(res.data);
    } catch (e) {
      console.error(e);
    } finally {
      setQLoading(false);
    }
  };

  const selectExam = (id: number) => {
    setSelectedExamId(id);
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
    setHint1Html('');
    setHint2Html('');
    setHint3Html('');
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
      setImportError('找不到可匯入的選擇題，請確認題目、選項與答案格式。');
      return;
    }
    setImportPreview(parsed);
    setImportError('');
  };

  const parseQuestionExcelSheet = (workbook: XLSX.WorkBook, sheetName: string) => {
    const ws = workbook.Sheets[sheetName];
    if (!ws) {
      setImportError('找不到指定工作表，請重新選擇 Excel 檔案。');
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
        setImportError('Excel 解析失敗，請確認檔案格式或工作表內容。');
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

  const buildQuestionPayload = () => {
    const mp = Math.min(1000, Math.max(1, Math.round(Number(maxPoints)) || 100));
    const payload: any = { type, maxPoints: mp };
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
      const hints = [
        {
          level: 1,
          title: getWritingHintGuidance(1).label,
          contentHtml: hint1Html.trim(),
        },
        {
          level: 2,
          title: getWritingHintGuidance(2).label,
          contentHtml: hint2Html.trim(),
        },
        {
          level: 3,
          title: getWritingHintGuidance(3).label,
          contentHtml: hint3Html.trim(),
        },
      ].filter((hint) => hint.contentHtml);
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
      notify('請選擇圖片檔案', 'error');
      return;
    }
    setUploadingImage(true);
    try {
      const res = await questionsApi.uploadImage(file);
      setImageUrl(res.data.imageUrl);
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || '圖片上傳失敗', 'error');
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
          setImportError('TXT 解析失敗，請確認檔案格式。');
        } finally {
          setImportParsing(false);
          input.value = '';
        }
      }, 0);
    };
    reader.onerror = () => {
      setImportParsing(false);
      setImportError('讀取檔案失敗。');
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
            setImportError('偵測到多個工作表，請選擇要載入的工作表。');
          } else {
            setExcelWorkbook(null);
            setExcelSheetNames([]);
            setSelectedExcelSheet('');
            parseQuestionExcelSheet(wb, sheetNames[0]);
          }
        } catch {
          setImportError('Excel 解析失敗，請確認檔案格式。');
        } finally {
          setImportParsing(false);
        }
      }, 0);
    };
    reader.onerror = () => {
      setImportParsing(false);
      setImportError('讀取檔案失敗。');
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
        throw new Error('目前 Word 匯入僅支援 .docx，請先另存新檔後再匯入。');
      }
      const mammoth = await import('mammoth/mammoth.browser');
      const arrayBuffer = await file.arrayBuffer();
      const result = await mammoth.extractRawText({ arrayBuffer });
      setImportPreviewOrError(parseChoiceQuestionsFromText(result.value || ''));
    } catch (err: any) {
      setImportError(err?.message || 'Word 解析失敗，請確認檔案格式。');
    } finally {
      setImportParsing(false);
      input.value = '';
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExamId) return;
    if (!content.trim()) {
      notify('請先輸入題目內容', 'error');
      return;
    }
    try {
      const payload: any = {
        ...buildQuestionPayload(),
        orderNum: questions.length + 1,
      };
      await questionsApi.create(selectedExamId, payload);
      resetForm();
      fetchQuestions(selectedExamId);
    } catch {
      notify('新增題目失敗', 'error');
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
        })),
      );
      closeImportModal();
      fetchQuestions(selectedExamId);
      notify(`匯入完成，共新增 ${importPreview.length} 題選擇題。`, 'success');
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || '匯入失敗', 'error');
    } finally {
      setImportSubmitting(false);
    }
  };

  const handleEdit = async (id: number) => {
    if (!content.trim()) {
      notify('請先輸入題目內容', 'error');
      return;
    }
    try {
      const payload: any = buildQuestionPayload();
      await questionsApi.update(id, payload);
      setEditingId(null);
      if (selectedExamId) fetchQuestions(selectedExamId);
    } catch {
      notify('更新題目失敗', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    if (
      !(await confirm({
        message: '確認刪除此題目？',
        title: '刪除題目',
        confirmLabel: '刪除',
        tone: 'danger',
      }))
    )
      return;
    try {
      await questionsApi.delete(id);
      if (selectedExamId) fetchQuestions(selectedExamId);
    } catch {
      notify('刪除失敗', 'error');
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
    setHint1Html(meta.hints?.find((h) => h.level === 1)?.contentHtml || '');
    setHint2Html(meta.hints?.find((h) => h.level === 2)?.contentHtml || '');
    setHint3Html(meta.hints?.find((h) => h.level === 3)?.contentHtml || '');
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
    setOptions(q.options && Array.isArray(q.options) ? [...q.options, '', '', ''].slice(0, 4) : ['', '', '', '']);
  };

  return (
    <div>
      <div className="page-header">
        <div className="flex items-center gap-md">
          <button className="btn btn-secondary btn-xs btn-square" onClick={() => navigate('/teacher/exams')}>
            <ArrowLeft size={16} /> 返回考卷列表
          </button>
          <h3 style={{ margin: 0 }}>
            {searchParams.get('examId') && exams.find((ex) => ex.id === selectedExamId)
              ? `題目管理: ${exams.find((ex) => ex.id === selectedExamId)?.title}`
              : '題目管理'}
          </h3>
        </div>
        {selectedExamId && (
          <div className="toolbar">
            <button
              className="btn btn-secondary btn-square"
              onClick={() => {
                resetImportState();
                setShowImportModal(true);
              }}
            >
              匯入選擇題
            </button>
            <button
              className="btn btn-primary btn-square"
              onClick={() => {
                setEditingId(null);
                setShowAdd(true);
              }}
            >
              + 新增單題
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="spinner" />
      ) : (
        !searchParams.get('examId') && (
          <div className="mb-lg">
            <label className="form-label">選擇考卷</label>
            <select
              className="form-input select-compact"
              value={selectedExamId || ''}
              onChange={(e) => selectExam(Number(e.target.value))}
            >
              <option value="" disabled>
                — 請選擇考卷 —
              </option>
              {exams.map((ex) => (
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
        )
      )}

      {selectedExamId && (
        <div className="card">
          {qLoading ? (
            <div className="spinner" />
          ) : questions.length === 0 ? (
            <div className="text-center py-3xl text-secondary">
              <div className="flex justify-center mb-md">
                <FileText size={48} />
              </div>
              <p>此考卷尚無題目，請點擊上方按鈕新增</p>
            </div>
          ) : (
            <ResizableTableContainer storageKey="question-management-list">
              <table className="table">
                <thead>
                  <tr>
                    <th>序號</th>
                    <th>類型</th>
                    <th>配分</th>
                    <th>內容</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {questions.map((q) => (
                    <tr key={q.id}>
                      <td>{q.orderNum}</td>
                      <td>
                        <span className="text-xs text-secondary">{questionTypeLabel(q.type)}</span>
                      </td>
                      {editingId === q.id ? (
                        <td colSpan={3} className="question-editor-cell">
                          <div className="p-sm bg-alt border-radius flex flex-col gap-sm question-editor-form">
                            <select
                              className="form-input text-sm"
                              value={type}
                              onChange={(e) => {
                                const nextType = e.target.value;
                                setType(nextType);
                                const defaults = applyWritingTypeDefaults(nextType);
                                if (defaults.suggestedWordCount) {
                                  setSuggestedWordCount(defaults.suggestedWordCount);
                                }
                                if (defaults.directionsHtml) {
                                  setDirectionsHtml(defaults.directionsHtml);
                                }
                              }}
                            >
                              <option value="multiple_choice">單選</option>
                              <option value="multiple_selection">複選</option>
                              <option value="essay">{writingTypeLabel('essay', 'zh')}</option>
                              <option value="general_paragraph_writing">
                                {writingTypeLabel('general_paragraph_writing', 'zh')}
                              </option>
                              <option value="paragraph_writing">{writingTypeLabel('paragraph_writing', 'zh')}</option>
                              <option value="email_writing">{writingTypeLabel('email_writing', 'zh')}</option>
                              <option value="academic_discussion">
                                {writingTypeLabel('academic_discussion', 'zh')}
                              </option>
                            </select>
                            <label className="form-label text-sm">配分（滿分）</label>
                            <input
                              type="number"
                              className="form-input text-sm"
                              min={1}
                              max={1000}
                              value={maxPoints}
                              onChange={(e) => setMaxPoints(Number(e.target.value))}
                            />
                            {isWritingQuestion(type) ? (
                              <WritingQuestionEditorFields
                                compact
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
                                hint1Html={hint1Html}
                                hint2Html={hint2Html}
                                hint3Html={hint3Html}
                                onHint1Change={setHint1Html}
                                onHint2Change={setHint2Html}
                                onHint3Change={setHint3Html}
                                imageUrl={imageUrl}
                                imageAlt={imageAlt}
                                getImageSrc={getQuestionImageSrc}
                              />
                            ) : (
                              <>
                                <div className="flex justify-end mb-sm">
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => setStudentPreviewOpen(true)}
                                  >
                                    預覽學生畫面
                                  </button>
                                </div>
                                <RichQuestionEditor
                                  content={contentHtml || content}
                                  placeholder={getPromptPlaceholder(type)}
                                  onChange={(value) => {
                                    setContent(value.text);
                                    setContentHtml(value.html);
                                    setContentJson(value.json);
                                  }}
                                />
                              </>
                            )}
                            {isWritingQuestion(type) ? (
                              <div className="form-group">
                                <label className="form-label text-sm">
                                  題目圖片{' '}
                                  {type === 'essay' || type === 'paragraph_writing' ? '（建議必填）' : '（選填）'}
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
                                <label className="form-label text-sm">選項</label>
                                <div className="grid grid-cols-2 gap-sm">
                                  {options.map((opt, i) => (
                                    <input
                                      key={i}
                                      className="form-input text-sm"
                                      placeholder={`選項 ${String.fromCharCode(65 + i)}`}
                                      value={opt}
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
                                  placeholder="正確答案，例如 A 或 A,B"
                                  value={answer}
                                  onChange={(e) => setAnswer(e.target.value)}
                                />
                              </div>
                            )}
                            <div className="card-actions mt-sm">
                              <button className="btn btn-xs btn-square btn-primary" onClick={() => handleEdit(q.id)}>
                                儲存
                              </button>
                              <button
                                className="btn btn-xs btn-square btn-secondary"
                                onClick={() => setEditingId(null)}
                              >
                                取消
                              </button>
                            </div>
                          </div>
                        </td>
                      ) : (
                        <>
                          <td className="text-sm">{q.maxPoints ?? 100}</td>
                          <td>
                            <div className="flex items-start gap-sm">
                              {q.imageUrl && (
                                <img
                                  className="question-thumb"
                                  src={getQuestionImageSrc(q.imageUrl)}
                                  alt={q.imageAlt || '題目圖片'}
                                />
                              )}
                              <div className="min-w-0">
                                <div className="text-sm text-truncate question-content-truncate">
                                  {questionHtmlToPlainText(q.contentHtml || q.content) || '（無題目文字）'}
                                </div>
                                {q.imageUrl && (
                                  <div className="text-xs text-secondary">
                                    <ImageIcon size={12} /> 含圖片
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td>
                            <div className="table-actions">
                              <button
                                type="button"
                                className="btn btn-xs btn-ghost btn-square btn-ghost-secondary"
                                aria-label="編輯"
                                title="編輯"
                                onClick={() => startEdit(q)}
                              >
                                <Pencil size={16} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                className="btn btn-xs btn-ghost btn-square btn-ghost-danger"
                                aria-label="刪除"
                                title="刪除"
                                onClick={() => handleDelete(q.id)}
                              >
                                <Trash2 size={16} aria-hidden="true" />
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

      {selectedExamId && showAdd && (
        <div className="card mt-lg" style={{ background: 'var(--color-bg-alt)' }}>
          <h4 className="mb-md">新增題目</h4>
          <form onSubmit={handleAdd} className="question-editor-form">
            <div className="mb-md">
              <label className="form-label">題目類型</label>
              <select
                className="form-input"
                value={type}
                onChange={(e) => {
                  const nextType = e.target.value;
                  setType(nextType);
                  const defaults = applyWritingTypeDefaults(nextType);
                  if (defaults.suggestedWordCount) {
                    setSuggestedWordCount(defaults.suggestedWordCount);
                  }
                  if (defaults.directionsHtml) {
                    setDirectionsHtml(defaults.directionsHtml);
                  }
                }}
              >
                <option value="multiple_choice">選擇題 (單選)</option>
                <option value="multiple_selection">選擇題 (複選)</option>
                <option value="essay">{writingTypeLabel('essay', 'zh')}</option>
                <option value="general_paragraph_writing">
                  {writingTypeLabel('general_paragraph_writing', 'zh')}（約 500 字）
                </option>
                <option value="paragraph_writing">{writingTypeLabel('paragraph_writing', 'zh')}（50–70 字）</option>
                <option value="email_writing">{writingTypeLabel('email_writing', 'zh')}</option>
                <option value="academic_discussion">{writingTypeLabel('academic_discussion', 'zh')}</option>
              </select>
            </div>

            <div className="form-group mb-md">
              <label className="form-label">此題配分（滿分）</label>
              <input
                type="number"
                className="form-input field-min-sm"
                min={1}
                max={1000}
                value={maxPoints}
                onChange={(e) => setMaxPoints(Number(e.target.value))}
                required
              />
              <p className="text-xs text-secondary mt-xs">
                該題占整份考卷的分數
              </p>
            </div>

            {isWritingQuestion(type) ? (
              <WritingQuestionEditorFields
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
                hint1Html={hint1Html}
                hint2Html={hint2Html}
                hint3Html={hint3Html}
                onHint1Change={setHint1Html}
                onHint2Change={setHint2Html}
                onHint3Change={setHint3Html}
                imageUrl={imageUrl}
                imageAlt={imageAlt}
                getImageSrc={getQuestionImageSrc}
              />
            ) : (
              <div className="form-group mb-md">
                <div className="flex justify-between items-center gap-md mb-sm">
                  <label className="form-label mb-0">題目內容</label>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setStudentPreviewOpen(true)}
                  >
                    預覽學生畫面
                  </button>
                </div>
                <RichQuestionEditor
                  content={contentHtml || content}
                  placeholder={getPromptPlaceholder(type)}
                  onChange={(value) => {
                    setContent(value.text);
                    setContentHtml(value.html);
                    setContentJson(value.json);
                  }}
                />
              </div>
            )}

            {isWritingQuestion(type) ? (
              <div className="form-group mb-md">
                <label className="form-label">
                  題目圖片 {type === 'essay' || type === 'paragraph_writing' ? '（建議必填）' : '（選填）'}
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
                <label className="form-label">選項 (每行一個選項，或填入下方空格)</label>
                <div className="grid grid-cols-2 gap-sm">
                  {options.map((opt, i) => (
                    <input
                      key={i}
                      className="form-input"
                      placeholder={`選項 ${String.fromCharCode(65 + i)}`}
                      value={opt}
                      onChange={(e) => {
                        const newOpts = [...options];
                        newOpts[i] = e.target.value;
                        setOptions(newOpts);
                      }}
                    />
                  ))}
                </div>
                <div className="mt-sm">
                  <label className="form-label text-sm">正確答案 (單選填 A, B... | 複選填 A,B...)</label>
                  <input
                    className="form-input"
                    placeholder="例: A"
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    required
                  />
                </div>
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn btn-secondary btn-square" onClick={() => setShowAdd(false)}>
                取消
              </button>
              <button type="submit" className="btn btn-primary btn-square">
                確認新增
              </button>
            </div>
          </form>
        </div>
      )}

      {showImportModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="匯入題目">
          <div
            className={`card modal-card modal-card--relative ${importPreview.length > 0 ? 'modal-card--lg' : 'modal-card--sm'}`}
          >
            {importPreview.length > 0 ? (
              <>
                <h3 className="mb-md">檢視即將匯入的題目</h3>
                <p className="text-sm text-secondary mb-md">
                  即將匯入 {importPreview.length} 題選擇題至「
                  {exams.find((exam) => exam.id === selectedExamId)?.title ?? '此考卷'}
                  」。
                </p>
                <ResizableTableContainer className="modal-scroll mb-lg" storageKey="question-import-preview">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>類型</th>
                        <th>配分</th>
                        <th>題目</th>
                        <th>選項</th>
                        <th>答案</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importPreview.map((item, index) => (
                        <tr key={`${item.content}-${index}`}>
                          <td className="cell-nowrap">{questionTypeLabel(item.type)}</td>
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
                    返回修改
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={importSubmitting}
                    onClick={closeImportModal}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={importSubmitting || !!importError}
                    onClick={handleBulkImport}
                  >
                    {importSubmitting ? '匯入中…' : '確認匯入'}
                  </button>
                </div>
              </>
            ) : importMode === null ? (
              <>
                <h3 className="mb-md">匯入選擇題</h3>
                <p className="text-sm text-secondary mb-lg">
                  支援 TXT、Excel、Word（.docx）檔案，自動擷取題目、選項與答案，匯入前會先提供預覽。
                </p>
                <div className="action-group mb-lg">
                  <button className="btn btn-secondary btn-sm" onClick={() => setImportMode('txt')}>
                    <Type size={16} /> TXT 匯入
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => setImportMode('excel')}>
                    <FileSpreadsheet size={16} /> Excel 匯入
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => setImportMode('word')}>
                    <FileText size={16} /> Word 匯入
                  </button>
                </div>
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" onClick={closeImportModal}>
                    取消
                  </button>
                </div>
              </>
            ) : importMode === 'txt' ? (
              <>
                <h3 className="mb-md">TXT 匯入</h3>
                <p className="text-sm text-secondary mb-md">
                  建議格式：題目一行，選項每行以 A. / B. / C. 開頭，答案以「答案: A」或「Answer: A」標示。
                </p>
                <div className="form-group">
                  <label className="form-label">選擇 TXT 檔案</label>
                  <input
                    type="file"
                    className="form-input mb-md"
                    accept=".txt"
                    disabled={importParsing}
                    onChange={handleTxtUpload}
                  />
                </div>
                {importFileName && <p className="text-sm text-secondary mb-md">已選擇：{importFileName}</p>}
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
                    返回
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={closeImportModal}>
                    取消
                  </button>
                  <button type="button" className="btn btn-primary" disabled={importParsing} onClick={parseTxtImport}>
                    {importParsing ? '解析中…' : '檢視資料'}
                  </button>
                </div>
              </>
            ) : importMode === 'excel' ? (
              <>
                <h3 className="mb-md">Excel 匯入</h3>
                <p className="text-sm text-secondary mb-md">
                  建議欄位：題目、A、B、C、D、E、F、答案、類型、配分。系統會自動辨識常見中英文標題。
                </p>
                <div className="form-group">
                  <label className="form-label">選擇 Excel 檔案</label>
                  <input
                    type="file"
                    className="form-input"
                    accept=".xlsx,.xls"
                    disabled={importParsing}
                    onChange={handleExcelUpload}
                  />
                </div>
                {importFileName && <p className="text-sm text-secondary mb-md">已選擇：{importFileName}</p>}
                {excelSheetNames.length > 1 && (
                  <div className="form-group">
                    <label className="form-label">選擇工作表</label>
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
                    返回
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={closeImportModal}>
                    取消
                  </button>
                  {excelSheetNames.length > 1 && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={importParsing || !selectedExcelSheet}
                      onClick={handleLoadSelectedExcelSheet}
                    >
                      {importParsing ? '解析中…' : '載入工作表'}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <h3 className="mb-md">Word 匯入</h3>
                <p className="text-sm text-secondary mb-md">
                  目前支援 .docx。請將題目整理成與 TXT 類似的格式：題目一行、選項多行、答案一行。
                </p>
                <div className="form-group">
                  <label className="form-label">選擇 Word 檔案</label>
                  <input
                    type="file"
                    className="form-input"
                    accept=".doc,.docx"
                    disabled={importParsing}
                    onChange={handleWordUpload}
                  />
                </div>
                {importFileName && <p className="text-sm text-secondary mb-md">已選擇：{importFileName}</p>}
                {importError && <div className="alert alert-danger mb-md">{importError}</div>}
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => setImportMode(null)}>
                    返回
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={closeImportModal}>
                    取消
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <QuestionStudentPreviewModal
        open={studentPreviewOpen}
        onClose={() => setStudentPreviewOpen(false)}
        data={{
          type,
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
