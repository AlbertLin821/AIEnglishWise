import React, { useMemo, useRef, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { classesApi, studentsApi, teachersApi } from '../../api';
import axios from 'axios';
import * as XLSX from 'xlsx';
import { FileSpreadsheet, Type, List, LayoutGrid } from 'lucide-react';
import {
  formatSessionTotalScore,
  hasCompleteScores,
} from '../../utils/sessionScore';
import ResizableTableContainer from '../../components/ResizableTableContainer';
import ActionMenu from '../../components/ActionMenu';
import { CLASS_SORT_MODES, sortClassesByName, type ClassSortMode } from '../../utils/classSort';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import { useTableVirtualizer } from '../../hooks/useTableVirtualizer';

/** 單一考試場次之狀態說明（不含總分，總分另欄呈現） */
function sessionStatusLine(session: any): string {
  const ex = session.exam;
  const title = ex?.title ?? '考卷';
  const now = new Date();
  if (!ex) return `${title}（${session.status}）`;
  const end = new Date(ex.endTime);
  const start = new Date(ex.startTime);

  switch (session.status) {
    case 'graded':
      return `${title}：已評分`;
    case 'submitted':
      return `${title}：已繳卷（待評分）`;
    case 'in_progress':
      return now > end ? `${title}：逾期未交` : `${title}：作答中`;
    case 'paused':
      return `${title}：暫停中`;
    case 'pending':
    default:
      if (now < start) return `${title}：尚未開考`;
      if (now > end) return `${title}：未應考（已截止）`;
      return `${title}：可進入應考`;
  }
}

function gradedWeightedSummary(sessions: any[] | undefined): string {
  if (!sessions?.length) return '—';
  const parts = sessions
    .filter((s) => s.status === 'graded' && hasCompleteScores(s.answers))
    .map((s) => `${s.exam?.title ?? '考卷'} ${formatSessionTotalScore(s.answers)} 分`);
  return parts.length ? parts.join('；') : '—';
}

type StudentImportRow = { studentId: string; name: string; schoolName: string };
type ImportMode = 'text' | 'excel';
type ClassImportRow = { name: string; description?: string };
type ClassImportMode = 'text' | 'excel';
type ClassListLayout = 'cards' | 'list';
type ImportProgress = {
  processed: number;
  total: number;
  batchIndex: number;
  batchCount: number;
};

const IMPORT_BATCH_SIZE = 10;

const STUDENT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*\d[A-Za-z0-9_-]*$/;
const SCHOOL_NAME_HINT_PATTERN = /(校|學校|大學|學院|高中|高職|國中|國小|university|college|school|ncyu)/i;

function normalizeImportCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function isStudentIdValue(value: string): boolean {
  return STUDENT_ID_PATTERN.test(value) && value.length >= 4;
}

function isSchoolNameValue(value: string): boolean {
  return SCHOOL_NAME_HINT_PATTERN.test(value);
}

function detectHeaderColumn(value: string): keyof StudentImportRow | null {
  const normalized = value.toLowerCase().replace(/[\s_-]+/g, '');
  if (/校名|學校|school|university|college/.test(normalized)) return 'schoolName';
  if (/學號|studentid|studentno|id/.test(normalized)) return 'studentId';
  if (/姓名|名字|name/.test(normalized)) return 'name';
  return null;
}

function getHeaderMap(row: string[]): Partial<Record<keyof StudentImportRow, number>> | null {
  const map: Partial<Record<keyof StudentImportRow, number>> = {};
  row.forEach((cell, index) => {
    const column = detectHeaderColumn(cell);
    if (column && map[column] === undefined) {
      map[column] = index;
    }
  });

  return map.schoolName !== undefined && map.studentId !== undefined && map.name !== undefined
    ? map
    : null;
}

function rowFromHeader(row: string[], headerMap: Partial<Record<keyof StudentImportRow, number>>): StudentImportRow | null {
  const schoolName = row[headerMap.schoolName ?? -1]?.trim() ?? '';
  const studentId = row[headerMap.studentId ?? -1]?.trim() ?? '';
  const name = row[headerMap.name ?? -1]?.trim() ?? '';
  return schoolName && studentId && name ? { schoolName, studentId, name } : null;
}

function inferStudentImportRow(values: string[]): StudentImportRow | null {
  const cells = values.map(normalizeImportCell).filter(Boolean);
  const studentIdIndex = cells.findIndex(isStudentIdValue);
  if (studentIdIndex < 0 || cells.length < 3) return null;

  const studentId = cells[studentIdIndex]!;
  const before = cells.slice(0, studentIdIndex);
  const after = cells.slice(studentIdIndex + 1);
  let schoolName = '';
  let name = '';

  if (studentIdIndex === 0) {
    const schoolIndex = after.findIndex(isSchoolNameValue);
    if (schoolIndex >= 0) {
      name = after.slice(0, schoolIndex).join(' ');
      schoolName = after.slice(schoolIndex).join(' ');
      if (!name) {
        schoolName = after.slice(0, Math.max(1, after.length - 1)).join(' ');
        name = after.slice(Math.max(1, after.length - 1)).join(' ');
      }
    } else {
      name = after[0] ?? '';
      schoolName = after.slice(1).join(' ');
    }
  } else if (studentIdIndex === cells.length - 1) {
    const schoolIndex = before.findIndex(isSchoolNameValue);
    if (schoolIndex >= 0) {
      name = before.slice(0, schoolIndex).join(' ');
      schoolName = before.slice(schoolIndex).join(' ');
      if (!name) {
        schoolName = before.slice(0, Math.max(1, before.length - 1)).join(' ');
        name = before.slice(Math.max(1, before.length - 1)).join(' ');
      }
    } else {
      schoolName = before[0] ?? '';
      name = before.slice(1).join(' ');
    }
  } else if (before.some(isSchoolNameValue) && after.length > 0) {
    schoolName = before.join(' ');
    name = after.join(' ');
  } else if (after.some(isSchoolNameValue) && before.length > 0) {
    schoolName = after.join(' ');
    name = before.join(' ');
  } else {
    schoolName = before.join(' ');
    name = after.join(' ');
  }

  return schoolName && studentId && name ? { schoolName, studentId, name } : null;
}

function parseStudentImportRows(rows: unknown[][]): StudentImportRow[] {
  const normalizedRows = rows
    .map((row) => row.map(normalizeImportCell))
    .filter((row) => row.some(Boolean));

  if (normalizedRows.length === 0) return [];

  const headerMap = getHeaderMap(normalizedRows[0]!);
  if (headerMap) {
    return normalizedRows
      .slice(1)
      .map((row) => rowFromHeader(row, headerMap))
      .filter((row): row is StudentImportRow => row !== null);
  }

  return normalizedRows
    .map(inferStudentImportRow)
    .filter((row): row is StudentImportRow => row !== null);
}

function parseBulkStudentImportText(text: string): StudentImportRow[] {
  const rows = text.split('\n').map((line) => line.split(/\s+/));
  return parseStudentImportRows(rows);
}

function detectClassHeaderColumn(value: string): keyof ClassImportRow | null {
  const normalized = value.toLowerCase().replace(/[\s_-]+/g, '');
  if (/班級名稱|班級|classname|class|name/.test(normalized)) return 'name';
  if (/說明|描述|備註|description|desc|note/.test(normalized)) return 'description';
  return null;
}

function parseClassImportRows(rows: unknown[][]): ClassImportRow[] {
  const normalizedRows = rows
    .map((row) => row.map(normalizeImportCell))
    .filter((row) => row.some(Boolean));
  if (normalizedRows.length === 0) return [];

  const headerMap: Partial<Record<keyof ClassImportRow, number>> = {};
  normalizedRows[0]!.forEach((cell, index) => {
    const column = detectClassHeaderColumn(cell);
    if (column && headerMap[column] === undefined) {
      headerMap[column] = index;
    }
  });

  const bodyRows = headerMap.name !== undefined ? normalizedRows.slice(1) : normalizedRows;
  return bodyRows
    .map((row) => {
      const name = headerMap.name !== undefined ? row[headerMap.name] : row[0];
      const description = headerMap.description !== undefined ? row[headerMap.description] : row.slice(1).join(' ');
      return {
        name: normalizeImportCell(name),
        description: normalizeImportCell(description),
      };
    })
    .filter((row) => row.name.length > 0);
}

function parseClassImportText(text: string): ClassImportRow[] {
  const rows = text
    .split('\n')
    .map((line) => line.split(/\t|,/).map((cell) => cell.trim()))
    .map((row) => (row.length === 1 ? row[0]!.split(/\s{2,}/) : row));
  return parseClassImportRows(rows);
}

function dedupeClassImportRows(rows: ClassImportRow[]): ClassImportRow[] {
  const seen = new Set<string>();
  const out: ClassImportRow[] = [];
  for (const row of rows) {
    const name = row.name.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name, description: row.description?.trim() || '' });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'zh-TW', { numeric: true }));
}

function sortImportRows(rows: StudentImportRow[]): StudentImportRow[] {
  return [...rows].sort((a, b) => a.studentId.localeCompare(b.studentId, 'en', { numeric: true, sensitivity: 'base' }));
}

function findDuplicateStudentIds(rows: StudentImportRow[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const row of rows) {
    const studentId = String(row.studentId || '').trim();
    if (!studentId) continue;
    if (seen.has(studentId)) {
      duplicates.add(studentId);
      continue;
    }
    seen.add(studentId);
  }
  return [...duplicates].sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }));
}

const ClassManagement: React.FC = () => {
  const navigate = useNavigate();
  const { notify } = useToast();
  const confirm = useConfirm();
  const { t } = useTeacherLocale();
  const [classes, setClasses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showClassModal, setShowClassModal] = useState(false);
  const [newClass, setNewClass] = useState({ name: '', description: '' });
  const [editingClassId, setEditingClassId] = useState<number | null>(null);
  const [classListLayout, setClassListLayout] = useState<ClassListLayout>(() => {
    const saved = localStorage.getItem('classListLayout');
    return saved === 'list' ? 'list' : 'cards';
  });
  const [classSortMode, setClassSortMode] = useState<ClassSortMode>(() => {
    const saved = localStorage.getItem('classSortMode');
    return saved === 'nameDesc' || saved === 'createdDesc' || saved === 'createdAsc' ? saved : 'nameAsc';
  });
  const [showClassImport, setShowClassImport] = useState(false);
  const [classImportMode, setClassImportMode] = useState<ClassImportMode | null>(null);
  const [classImportText, setClassImportText] = useState('');
  const [classImportPreview, setClassImportPreview] = useState<ClassImportRow[]>([]);
  const [classImportError, setClassImportError] = useState('');
  const [classImportFileName, setClassImportFileName] = useState('');
  const [classExcelWorkbook, setClassExcelWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [classExcelSheetNames, setClassExcelSheetNames] = useState<string[]>([]);
  const [selectedClassExcelSheet, setSelectedClassExcelSheet] = useState('');
  const [classImportParsing, setClassImportParsing] = useState(false);
  const [classImportSubmitting, setClassImportSubmitting] = useState(false);

  // Drill-down State
  const [selectedClass, setSelectedClass] = useState<any>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const studentsScrollRef = useRef<HTMLDivElement | null>(null);
  const studentsVirtual = useTableVirtualizer({
    count: students.length,
    scrollRef: studentsScrollRef,
    threshold: 50,
    estimateSize: 56,
  });
  const [teachersLoading, setTeachersLoading] = useState(false);
  const [allTeachers, setAllTeachers] = useState<any[]>([]);
  const [myTeacherId, setMyTeacherId] = useState<number | null>(null);
  const [showTeacherManageModal, setShowTeacherManageModal] = useState(false);
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<number[]>([]);
  const [selectedTeacherRole, setSelectedTeacherRole] = useState<'owner' | 'member'>('member');
  const [assigningTeacher, setAssigningTeacher] = useState(false);
  const [showStudentModal, setShowStudentModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<any>(null);
  const [showImport, setShowImport] = useState(false);
  const [importMode, setImportMode] = useState<ImportMode | null>(null);
  const [importText, setImportText] = useState('');
  const [importPreview, setImportPreview] = useState<StudentImportRow[]>([]);
  const [importError, setImportError] = useState('');
  const [importFileName, setImportFileName] = useState('');
  const [excelWorkbook, setExcelWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [excelSheetNames, setExcelSheetNames] = useState<string[]>([]);
  const [selectedExcelSheet, setSelectedExcelSheet] = useState('');
  const [importParsing, setImportParsing] = useState(false);
  const [importSubmitting, setImportSubmitting] = useState(false);
  const [importProgress, setImportProgress] = useState<ImportProgress | null>(null);
  const [importCancelling, setImportCancelling] = useState(false);
  const [activeImportController, setActiveImportController] = useState<AbortController | null>(null);
  const importCancelledRef = useRef(false);
  const importSessionIdRef = useRef('');
  const sortedClasses = useMemo(() => sortClassesByName(classes, classSortMode), [classes, classSortMode]);
  const teacherRole = (() => {
    try {
      return JSON.parse(localStorage.getItem('teacher') || '{}')?.role ?? '';
    } catch {
      return '';
    }
  })();
  const canManageStudents = teacherRole === 'admin';

  const fetchClasses = async () => {
    try {
      const res = await classesApi.getAll();
      setClasses(res.data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const fetchStudents = async (classId: number) => {
    setStudentsLoading(true);
    try {
      const res = await studentsApi.getByClass(classId);
      setStudents(res.data);
    } catch (err) { console.error(err); }
    finally { setStudentsLoading(false); }
  };

  const fetchClassDetails = async (classId: number) => {
    setTeachersLoading(true);
    try {
      const [classRes, teachersRes] = await Promise.all([
        classesApi.getById(classId),
        teachersApi.getAll(),
      ]);
      setSelectedClass(classRes.data);
      setAllTeachers(teachersRes.data);
    } catch (err) {
      console.error(err);
      notify('讀取班級教師資料失敗', 'error');
    } finally {
      setTeachersLoading(false);
    }
  };

  useEffect(() => {
    fetchClasses();
    teachersApi
      .getProfile()
      .then((res) => setMyTeacherId(res.data?.id ?? null))
      .catch(() => setMyTeacherId(null));
  }, []);

  useEffect(() => {
    localStorage.setItem('classListLayout', classListLayout);
  }, [classListLayout]);

  useEffect(() => {
    localStorage.setItem('classSortMode', classSortMode);
  }, [classSortMode]);

  useEffect(() => {
    if (selectedClass?.id) {
      fetchStudents(selectedClass.id);
      fetchClassDetails(selectedClass.id);
    }
  }, [selectedClass?.id]);

  // Class Actions
  const handleClassSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingClassId) {
        await classesApi.update(editingClassId, newClass);
      } else {
        await classesApi.create(newClass);
      }
      setShowClassModal(false);
      setNewClass({ name: '', description: '' });
      setEditingClassId(null);
      fetchClasses();
    } catch { notify('操作失敗', 'error'); }
  };

  const resetClassImport = () => {
    setClassImportMode(null);
    setClassImportText('');
    setClassImportPreview([]);
    setClassImportError('');
    setClassImportFileName('');
    setClassExcelWorkbook(null);
    setClassExcelSheetNames([]);
    setSelectedClassExcelSheet('');
    setClassImportParsing(false);
    setClassImportSubmitting(false);
  };

  const closeClassImportModal = () => {
    if (classImportSubmitting || classImportParsing) return;
    setShowClassImport(false);
    resetClassImport();
  };

  const loadClassImportPreview = (rows: ClassImportRow[]) => {
    const parsed = dedupeClassImportRows(rows);
    if (parsed.length === 0) {
      setClassImportError('沒有解析到可匯入的班級資料');
      return;
    }
    setClassImportError('');
    setClassImportPreview(parsed);
  };

  const handleClassTextPreview = () => {
    setClassImportParsing(true);
    try {
      loadClassImportPreview(parseClassImportText(classImportText));
    } finally {
      setClassImportParsing(false);
    }
  };

  const handleClassExcelUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    setClassImportFileName(file?.name || '');
    setClassImportError('');
    setClassExcelWorkbook(null);
    setClassExcelSheetNames([]);
    setSelectedClassExcelSheet('');
    if (!file) return;
    setClassImportParsing(true);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      setClassExcelWorkbook(workbook);
      setClassExcelSheetNames(workbook.SheetNames);
      const firstSheet = workbook.SheetNames[0] || '';
      setSelectedClassExcelSheet(firstSheet);
      if (workbook.SheetNames.length <= 1 && firstSheet) {
        const sheet = workbook.Sheets[firstSheet];
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as unknown[][];
        loadClassImportPreview(parseClassImportRows(rows));
      }
    } catch {
      setClassImportError('Excel 解析失敗，請確認檔案格式');
    } finally {
      setClassImportParsing(false);
    }
  };

  const handleLoadSelectedClassExcelSheet = () => {
    if (!classExcelWorkbook || !selectedClassExcelSheet) return;
    setClassImportParsing(true);
    try {
      const sheet = classExcelWorkbook.Sheets[selectedClassExcelSheet];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as unknown[][];
      loadClassImportPreview(parseClassImportRows(rows));
    } catch {
      setClassImportError('工作表解析失敗');
    } finally {
      setClassImportParsing(false);
    }
  };

  const handleConfirmClassImport = async () => {
    if (classImportPreview.length === 0 || classImportSubmitting) return;
    setClassImportSubmitting(true);
    try {
      const res = await classesApi.bulkImport(classImportPreview);
      await fetchClasses();
      setShowClassImport(false);
      resetClassImport();
      notify(`班級匯入完成：新增 ${res.data?.created ?? 0}，更新 ${res.data?.updated ?? 0}，略過重複 ${res.data?.skippedDuplicates ?? 0}`, 'success');
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || '班級匯入失敗', 'error');
    } finally {
      setClassImportSubmitting(false);
    }
  };

  const deleteClass = async (id: number) => {
    if (!(await confirm({
      message: '確認刪除此班級？系統會一併移除此班學生關聯，並自動刪除已不屬於任何班級的學生資料。',
      title: '刪除班級',
      confirmLabel: '刪除',
      tone: 'danger',
    }))) return;
    try {
      await classesApi.delete(id, true);
      if (selectedClass?.id === id) {
        setSelectedClass(null);
      }
      fetchClasses();
    } catch { notify('刪除失敗', 'error'); }
  };

  const clearClassStudents = async () => {
    if (!selectedClass) return;
    if (!(await confirm({
      message: `確認清空「${selectedClass.name}」的所有學生？系統會移除此班學生關聯，並刪除已不屬於任何班級的學生資料。`,
      title: '清空班級學生',
      confirmLabel: '清空',
      tone: 'danger',
    }))) return;
    try {
      const res = await classesApi.clearStudents(selectedClass.id, true);
      const deletedStudentCount = Number(res.data?.deletedStudentCount || 0);
      const removedMemberships = Number(res.data?.removedMemberships || 0);
      await fetchStudents(selectedClass.id);
      await fetchClasses();
      notify(`已清除 ${removedMemberships} 筆班級學生關聯，刪除 ${deletedStudentCount} 筆無班級學生資料。`, 'success');
    } catch {
      notify('清空學生失敗', 'error');
    }
  };

  const openTeacherManageModal = async () => {
    if (!selectedClass) return;
    setShowTeacherManageModal(true);
    setSelectedTeacherIds([]);
    setSelectedTeacherRole('member');
    await fetchClassDetails(selectedClass.id);
  };

  const closeTeacherManageModal = () => {
    setShowTeacherManageModal(false);
    setSelectedTeacherIds([]);
    setSelectedTeacherRole('member');
  };

  const toggleTeacherSelection = (teacherId: number) => {
    setSelectedTeacherIds((current) =>
      current.includes(teacherId)
        ? current.filter((id) => id !== teacherId)
        : [...current, teacherId],
    );
  };

  const handleAssignTeacher = async () => {
    if (!selectedClass || selectedTeacherIds.length === 0 || assigningTeacher) return;
    setAssigningTeacher(true);
    try {
      await Promise.all(
        selectedTeacherIds.map((teacherId) =>
          classesApi.addTeacher(selectedClass.id, teacherId, selectedTeacherRole),
        ),
      );
      setSelectedTeacherIds([]);
      setSelectedTeacherRole('member');
      await fetchClassDetails(selectedClass.id);
      await fetchClasses();
      notify(
        selectedTeacherRole === 'owner'
          ? `已交付班級給 ${selectedTeacherIds.length} 位老師`
          : `已邀請 ${selectedTeacherIds.length} 位老師共同管理班級`,
        'success',
      );
      closeTeacherManageModal();
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || '指派教師失敗', 'error');
    } finally {
      setAssigningTeacher(false);
    }
  };

  const handleRemoveTeacher = async (teacherId: number) => {
    if (!selectedClass) return;
    if (!(await confirm({
      message: '確認移除此老師的班級管理權限？移除後該老師將無法監控本班考試。',
      confirmLabel: '移除',
      tone: 'danger',
    }))) return;
    try {
      await classesApi.removeTeacher(selectedClass.id, teacherId);
      await fetchClassDetails(selectedClass.id);
      await fetchClasses();
      notify('已移除班級管理老師', 'success');
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || '移除失敗', 'error');
    }
  };

  const assignedTeacherIds = new Set(
    (selectedClass?.teachers ?? []).map((row: any) => Number(row.teacher?.id ?? row.teacherId)),
  );
  const unassignedTeachers = allTeachers.filter(
    (teacher) => !assignedTeacherIds.has(teacher.id) && teacher.id !== myTeacherId,
  );

  // Student Actions
  const handleStudentSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingStudent.id) {
        await studentsApi.update(editingStudent.id, {
          name: editingStudent.name,
          schoolName: editingStudent.schoolName,
        });
      } else {
        await studentsApi.create({ ...editingStudent, classId: selectedClass.id });
      }
      setShowStudentModal(false);
      fetchStudents(selectedClass.id);
    } catch (err: any) { notify(err.response?.data?.message || '儲存失敗', 'error'); }
  };

  const removeStudentFromClass = async (id: number) => {
    if (!(await confirm({
      message: '確認將此學生移出目前班級？若該生已不屬於任何班級，系統會一併刪除學生資料。',
      confirmLabel: '移出',
      tone: 'danger',
    }))) return;
    try {
      await studentsApi.delete(id, selectedClass.id);
      fetchStudents(selectedClass.id);
      fetchClasses();
    } catch { notify('移出失敗', 'error'); }
  };

  const resetImportState = () => {
    setImportMode(null);
    setImportText('');
    setImportPreview([]);
    setImportError('');
    setImportFileName('');
    setExcelWorkbook(null);
    setExcelSheetNames([]);
    setSelectedExcelSheet('');
    setImportParsing(false);
    setImportSubmitting(false);
    setImportProgress(null);
    setImportCancelling(false);
    setActiveImportController(null);
    importCancelledRef.current = false;
    importSessionIdRef.current = '';
  };

  const openImportModal = () => {
    resetImportState();
    setShowImport(true);
  };

  const closeImportModal = () => {
    resetImportState();
    setShowImport(false);
  };

  const selectImportMode = (mode: ImportMode) => {
    setImportMode(mode);
    setImportPreview([]);
    setImportError('');
    setImportFileName('');
    setExcelWorkbook(null);
    setExcelSheetNames([]);
    setSelectedExcelSheet('');
  };

  const setPreviewOrError = (rows: StudentImportRow[]) => {
    if (rows.length === 0) {
      setImportPreview([]);
      setImportError('無法辨識資料，請確認至少包含校名、學號、姓名。');
      return;
    }
    const duplicates = findDuplicateStudentIds(rows);
    if (duplicates.length > 0) {
      setImportPreview(sortImportRows(rows));
      setImportError(`發現重複學號，請先修正後再匯入：${duplicates.slice(0, 20).join('、')}${duplicates.length > 20 ? '…' : ''}`);
      return;
    }
    setImportError('');
    setImportPreview(sortImportRows(rows));
  };

  const parseStudentExcelSheet = (workbook: XLSX.WorkBook, sheetName: string) => {
    const ws = workbook.Sheets[sheetName];
    if (!ws) {
      setImportError('找不到指定工作表，請重新選擇 Excel 檔案。');
      return;
    }
    const data = XLSX.utils.sheet_to_json(ws, { header: 1 }) as unknown[][];
    setPreviewOrError(parseStudentImportRows(data));
  };

  const handleLoadSelectedExcelSheet = () => {
    if (!excelWorkbook || !selectedExcelSheet || importParsing) return;
    setImportParsing(true);
    setImportError('');
    window.setTimeout(() => {
      try {
        parseStudentExcelSheet(excelWorkbook, selectedExcelSheet);
      } catch {
        setImportError('Excel 解析失敗，請確認檔案格式或工作表內容。');
      } finally {
        setImportParsing(false);
      }
    }, 0);
  };

  const handleExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedClass) return;
    setImportFileName(file.name);
    setImportError('');
    setImportPreview([]);
    setImportParsing(true);
    const reader = new FileReader();
    reader.onload = (evt) => {
      window.setTimeout(() => {
        try {
          const bstr = evt.target?.result;
          const wb = XLSX.read(bstr, { type: 'binary' });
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
            parseStudentExcelSheet(wb, sheetNames[0]);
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

  const handleTextPreview = () => {
    if (importParsing) return;
    setImportParsing(true);
    setImportError('');
    window.setTimeout(() => {
      try {
        const data = parseBulkStudentImportText(importText).filter((s) => s.studentId && s.name && s.schoolName);
        setPreviewOrError(data);
      } finally {
        setImportParsing(false);
      }
    }, 0);
  };

  const handleConfirmImport = async () => {
    if (importSubmitting || importParsing) return;
    if (importPreview.length === 0) {
      setImportError('請先檢視並確認要匯入的資料。');
      return;
    }
    if (importError) {
      return;
    }
    setImportSubmitting(true);
    setImportCancelling(false);
    importCancelledRef.current = false;
    importSessionIdRef.current =
      (typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `import-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    setImportProgress({
      processed: 0,
      total: importPreview.length,
      batchIndex: 0,
      batchCount: Math.max(1, Math.ceil(importPreview.length / IMPORT_BATCH_SIZE)),
    });
    try {
      let created = 0;
      let updated = 0;
      const errors: string[] = [];
      const total = importPreview.length;
      const batchCount = Math.max(1, Math.ceil(total / IMPORT_BATCH_SIZE));

      for (let i = 0; i < total; i += IMPORT_BATCH_SIZE) {
        if (importCancelledRef.current) {
          throw new Error('IMPORT_CANCELLED');
        }
        const batch = importPreview.slice(i, i + IMPORT_BATCH_SIZE);
        setImportProgress({
          processed: i,
          total,
          batchIndex: Math.floor(i / IMPORT_BATCH_SIZE) + 1,
          batchCount,
        });
        const controller = new AbortController();
        setActiveImportController(controller);
        const res = await studentsApi.bulkImport(batch, selectedClass.id, importSessionIdRef.current, {
          signal: controller.signal,
        });
        if (importCancelledRef.current || res.data?.cancelled) {
          throw new Error('IMPORT_CANCELLED');
        }
        const data = res.data as { created?: number; updated?: number; errors?: string[] };
        created += data.created ?? 0;
        updated += data.updated ?? 0;
        if (Array.isArray(data.errors) && data.errors.length > 0) {
          errors.push(...data.errors);
        }
        setImportProgress({
          processed: Math.min(i + batch.length, total),
          total,
          batchIndex: Math.floor(i / IMPORT_BATCH_SIZE) + 1,
          batchCount,
        });
        setActiveImportController(null);
      }

      if (errors.length > 0) {
        notify(
          `匯入完成：新增 ${created} 位、更新 ${updated} 位。\n失敗 ${errors.length} 筆。\n前 10 筆錯誤：\n${errors.slice(0, 10).join('\n')}`,
          'warning',
        );
      } else {
        notify(`匯入完成：新增 ${created} 位、更新 ${updated} 位。`, 'success');
      }
      closeImportModal();
      fetchStudents(selectedClass.id);
    } catch (err: any) {
      const cancelled =
        err?.message === 'IMPORT_CANCELLED' ||
        err?.code === 'ERR_CANCELED' ||
        axios.isCancel(err);
      if (cancelled) {
        notify('已終止上傳程序', 'info');
      } else {
        const msg = err.response?.data?.message;
        notify(Array.isArray(msg) ? msg.join('；') : msg || '匯入失敗', 'error');
      }
    } finally {
      setImportSubmitting(false);
      setImportProgress(null);
      setImportCancelling(false);
      setActiveImportController(null);
      importCancelledRef.current = false;
    }
  };

  const handleCancelImport = () => {
    if (!importSubmitting) return;
    setImportCancelling(true);
    importCancelledRef.current = true;
    if (importSessionIdRef.current) {
      void studentsApi.cancelBulkImport(importSessionIdRef.current).catch(() => {
        /* best effort */
      });
    }
    activeImportController?.abort();
  };

  const renderStudentRow = (
    s: any,
    opts?: { index?: number; measureRef?: (node: Element | null) => void },
  ) => (
    <tr key={s.id} data-index={opts?.index} ref={opts?.measureRef}>
      <td className="cell-student-id"><b>{s.studentId}</b></td>
      <td className="cell-nowrap">{s.name}</td>
      <td className="cell-nowrap">{s.schoolName}</td>
      <td className="cell-wrap">
        {s.sessions?.length ? (
          <ul style={{ margin: 0, paddingLeft: '1.15rem', fontSize: '0.875rem', lineHeight: 1.5 }}>
            {s.sessions.map((sess: any) => (
              <li key={sess.id}>{sessionStatusLine(sess)}</li>
            ))}
          </ul>
        ) : (
          <span className="text-secondary">尚未有考試紀錄</span>
        )}
      </td>
      <td className="text-sm cell-wrap-sm">
        {gradedWeightedSummary(s.sessions)}
      </td>
      <td className="action-cell">
        <ActionMenu>
          <button
            type="button"
            className="action-menu__item"
            onClick={() => navigate(`/teacher/result/${s.id}`)}
          >
            成績與題目
          </button>
          {canManageStudents && (
            <>
              <button type="button" className="action-menu__item" onClick={() => { setEditingStudent(s); setShowStudentModal(true); }}>編輯</button>
              <button
                type="button"
                className="action-menu__item action-menu__item--danger"
                onClick={() => removeStudentFromClass(s.id)}
              >
                移出班級
              </button>
            </>
          )}
        </ActionMenu>
      </td>
    </tr>
  );

  if (selectedClass) {
    return (
      <div className="fade-in">
        <div className="page-header">
          <div className="flex items-center gap-md">
            <button className="btn btn-secondary btn-xs" onClick={() => setSelectedClass(null)}>← 返回班級列表</button>
            <h3>{selectedClass.name} - 學生管理</h3>
          </div>
          <div className="toolbar">
            <button className="btn btn-secondary" onClick={openTeacherManageModal}>
              管理
            </button>
            {canManageStudents && (
              <>
                <button className="btn btn-primary flex items-center gap-xs" onClick={openImportModal}>
                  <FileSpreadsheet size={16} /> 匯入
                </button>
                <button className="btn btn-primary" onClick={() => { setEditingStudent({ studentId: '', name: '', schoolName: '國立嘉義大學' }); setShowStudentModal(true); }}>
                  + 新增學生
                </button>
                <button className="btn btn-danger" onClick={clearClassStudents}>
                  清空全班學生
                </button>
              </>
            )}
          </div>
        </div>

        <div className="card table-card">
          {studentsLoading ? <div className="spinner"></div> : (
            <ResizableTableContainer
              className="scroll-region-y"
              storageKey="class-management-students"
              columnsSignature="class-students-6"
              scrollRef={studentsScrollRef}
            >
              <table className="table">
                <thead>
                  <tr>
                    <th>學號</th>
                    <th>姓名</th>
                    <th>校名</th>
                    <th>各場次狀況</th>
                    <th>總分</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {studentsVirtual.enabled ? (
                    <>
                      {studentsVirtual.paddingTop > 0 && (
                        <tr aria-hidden="true">
                          <td colSpan={6} style={{ height: studentsVirtual.paddingTop, padding: 0, border: 0 }} />
                        </tr>
                      )}
                      {studentsVirtual.items.map((vi) =>
                        renderStudentRow(students[vi.index], {
                          index: vi.index,
                          measureRef: studentsVirtual.measureElement,
                        }),
                      )}
                      {studentsVirtual.paddingBottom > 0 && (
                        <tr aria-hidden="true">
                          <td colSpan={6} style={{ height: studentsVirtual.paddingBottom, padding: 0, border: 0 }} />
                        </tr>
                      )}
                    </>
                  ) : (
                    students.map((s) => renderStudentRow(s))
                  )}
                  {students.length === 0 && <tr><td colSpan={6} className="text-center text-secondary">尚無學生資料</td></tr>}
                </tbody>
              </table>
            </ResizableTableContainer>
          )}
        </div>

        {showStudentModal && (
          <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={editingStudent.id ? '編輯學生' : '新增學生'}>
            <div className="card modal-card modal-card--sm">
              <h3 className="mb-lg">{editingStudent.id ? '編輯' : '新增'}</h3>
              <form onSubmit={handleStudentSave}>
                <div className="form-group">
                  <label>學號</label>
                  <input className="form-input" value={editingStudent.studentId} disabled={!!editingStudent.id} 
                    onChange={e => setEditingStudent({...editingStudent, studentId: e.target.value})} required />
                </div>
                <div className="form-group">
                  <label>姓名</label>
                  <input className="form-input" value={editingStudent.name} 
                    onChange={e => setEditingStudent({...editingStudent, name: e.target.value})} required />
                </div>
                <div className="form-group">
                  <label>校名</label>
                  <input className="form-input" value={editingStudent.schoolName ?? ''}
                    onChange={e => setEditingStudent({...editingStudent, schoolName: e.target.value})} required />
                </div>
                <div className="form-group">
                  <label>班級名稱</label>
                  <input className="form-input" value={selectedClass.name} disabled />
                </div>
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => setShowStudentModal(false)}>取消</button>
                  <button type="submit" className="btn btn-primary">儲存</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {showImport && (
          <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="匯入學生">
            <div className={`card modal-card modal-card--relative ${importPreview.length > 0 ? 'modal-card--lg' : 'modal-card--sm'}`}>
              {(importSubmitting || importParsing) && (
                <div className="modal-busy" role="status" aria-live="polite">
                  <div className="spinner" />
                  <p className="text-sm text-secondary mt-sm">
                  {importSubmitting ? '匯入中，請勿關閉視窗或重複按鈕…' : '正在解析資料…'}
                  </p>
                  {importSubmitting && importProgress && (
                    <div className="w-full max-w-sm mt-md">
                      <p className="text-sm text-secondary text-center mb-sm">
                        已完成 {importProgress.processed} / {importProgress.total} 筆
                        （第 {importProgress.batchIndex} / {importProgress.batchCount} 批）
                      </p>
                      <div
                        style={{
                          width: '100%',
                          height: '10px',
                          background: 'var(--color-bg-alt)',
                          borderRadius: '999px',
                          overflow: 'hidden',
                          border: '1px solid var(--color-border)',
                        }}
                      >
                        <div
                          style={{
                            width: `${Math.min(100, Math.round((importProgress.processed / Math.max(1, importProgress.total)) * 100))}%`,
                            height: '100%',
                            background: 'var(--color-primary)',
                            transition: 'width 180ms ease',
                          }}
                        />
                      </div>
                      <div className="action-group mt-md justify-center">
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={handleCancelImport}
                          disabled={importCancelling}
                        >
                          {importCancelling ? '終止中…' : '取消匯入'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {importPreview.length > 0 ? (
                <>
                  <h3 className="mb-md">檢視即將匯入的資料</h3>
                  <p className="text-sm text-secondary mb-md">
                    即將匯入 {importPreview.length} 位學生至「{selectedClass.name}」。
                  </p>
                  <ResizableTableContainer className="modal-scroll mb-lg" storageKey="class-management-import-preview">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>校名</th>
                          <th>學號</th>
                          <th>姓名</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importPreview.map((s, index) => (
                          <tr key={`${s.studentId}-${index}`}>
                            <td className="cell-nowrap">{s.schoolName}</td>
                            <td className="cell-student-id"><b>{s.studentId}</b></td>
                            <td className="cell-nowrap">{s.name}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ResizableTableContainer>
                  <div className="modal-actions">
                    <button type="button" className="btn btn-secondary" disabled={importSubmitting || importParsing} onClick={() => setImportPreview([])}>返回修改</button>
                    <button type="button" className="btn btn-secondary" disabled={importSubmitting} onClick={closeImportModal}>取消</button>
                    <button type="button" className="btn btn-primary" disabled={importSubmitting || importParsing} onClick={handleConfirmImport}>
                      {importSubmitting ? '匯入中…' : '確認匯入'}
                    </button>
                  </div>
                </>
              ) : importMode === null ? (
                <>
                  <h3 className="mb-md">匯入學生</h3>
                  <p className="text-sm text-secondary mb-lg">
                    請選擇匯入方式。班級名稱將使用目前的「{selectedClass.name}」。
                  </p>
                  <div className="action-group mb-lg">
                    <button className="btn btn-secondary btn-sm" onClick={() => selectImportMode('excel')}>
                      <FileSpreadsheet size={16} /> Excel 匯入
                    </button>
                    <button className="btn btn-secondary btn-sm" onClick={() => selectImportMode('text')}>
                      <Type size={16} /> 文字匯入
                    </button>
                  </div>
                  <div className="modal-actions">
                    <button className="btn btn-secondary" onClick={closeImportModal}>取消</button>
                  </div>
                </>
              ) : importMode === 'excel' ? (
                <>
                  <h3 className="mb-md">Excel 匯入</h3>
                  <p className="text-sm text-secondary mb-md">
                    建議欄位順序為：<b>校名、學號、姓名</b>。若有標題列或欄位順序不同，系統會嘗試自動辨識。
                  </p>
                  <div className="form-group">
                    <label className="form-label">選擇 Excel 檔案</label>
                    <input type="file" className="form-input" accept=".xlsx,.xls" disabled={importParsing} onChange={handleExcelUpload} />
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
                          <option key={name} value={name}>{name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {importError && <div className="alert alert-danger mb-md">{importError}</div>}
                  <div className="modal-actions">
                    <button className="btn btn-secondary" onClick={() => selectImportMode('text')}>改用文字匯入</button>
                    <button className="btn btn-secondary" onClick={() => setImportMode(null)}>返回</button>
                    <button className="btn btn-secondary" onClick={closeImportModal}>取消</button>
                    {excelSheetNames.length > 1 && (
                      <button className="btn btn-primary" disabled={importParsing || !selectedExcelSheet} onClick={handleLoadSelectedExcelSheet}>
                        {importParsing ? '解析中…' : '載入工作表'}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <h3 className="mb-md">文字匯入</h3>
                  <p className="text-sm text-secondary mb-md">
                    建議格式為：<b>校名 學號 姓名</b>（空白分隔）。也可貼上「學號 姓名 校名」等格式，系統會嘗試自動辨識。
                  </p>
                  <textarea className="form-input mb-md" style={{ minHeight: '200px' }}
                    value={importText} onChange={e => setImportText(e.target.value)} disabled={importParsing}
                    placeholder={'國立嘉義大學 111000 王小明\n國立嘉義大學 111001 李小華'} />
                  {importError && <div className="alert alert-danger mb-md">{importError}</div>}
                  <div className="modal-actions">
                    <button className="btn btn-secondary" onClick={() => selectImportMode('excel')}>改用 Excel 匯入</button>
                    <button className="btn btn-secondary" onClick={() => setImportMode(null)}>返回</button>
                    <button className="btn btn-secondary" onClick={closeImportModal}>取消</button>
                    <button type="button" className="btn btn-primary" disabled={importParsing} onClick={handleTextPreview}>
                      {importParsing ? '解析中…' : '檢視資料'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {showTeacherManageModal && (
          <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="管理班級老師">
            <div className="card modal-card modal-card--lg">
              <h3 className="mb-md">管理班級老師</h3>
              <p className="text-sm text-secondary mb-md">
                可複選老師後邀請共同管理班級，或交付班級給所選老師；被加入的老師即可監控學生考試狀況。
              </p>

              <div className="form-group mb-md">
                <label className="form-label">管理方式</label>
                <select
                  className="form-input w-full"
                  value={selectedTeacherRole}
                  onChange={(e) => setSelectedTeacherRole((e.target.value === 'owner' ? 'owner' : 'member'))}
                  disabled={assigningTeacher}
                >
                  <option value="member">共同管理</option>
                  <option value="owner">交付班級</option>
                </select>
              </div>

              <div className="card mb-md" style={{ padding: '0.875rem' }}>
                <h4 className="mb-sm">可邀請教師</h4>
                {teachersLoading ? (
                  <div className="spinner" />
                ) : unassignedTeachers.length === 0 ? (
                  <p className="text-sm text-secondary">目前沒有可新增的教師。</p>
                ) : (
                  <div className="grid grid-2 gap-sm">
                    {unassignedTeachers.map((teacher) => (
                      <label
                        key={teacher.id}
                        className="flex items-start gap-sm"
                        style={{ padding: '0.5rem 0.25rem', cursor: 'pointer' }}
                      >
                        <input
                          type="checkbox"
                          checked={selectedTeacherIds.includes(teacher.id)}
                          onChange={() => toggleTeacherSelection(teacher.id)}
                          disabled={assigningTeacher}
                        />
                        <span className="text-sm">
                          <strong>{teacher.name}</strong>
                          <br />
                          <span className="text-secondary">{teacher.email}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <ResizableTableContainer className="modal-scroll mb-lg" storageKey="class-management-teachers">
                <table className="table">
                  <thead>
                    <tr>
                      <th>姓名</th>
                      <th>電子郵件</th>
                      <th>系統角色</th>
                      <th>班級權限</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedClass.teachers ?? []).map((row: any) => (
                      <tr key={`${row.teacherId}-${row.classId}`}>
                        <td className="cell-nowrap">{row.teacher?.name ?? '—'}</td>
                        <td className="cell-nowrap">{row.teacher?.email ?? '—'}</td>
                        <td className="cell-nowrap">{row.teacher?.role ?? 'teacher'}</td>
                        <td className="cell-nowrap">{row.role === 'owner' ? '班級負責老師' : '共同管理老師'}</td>
                        <td className="action-cell">
                          <ActionMenu>
                            <button
                              type="button"
                              className="action-menu__item action-menu__item--danger"
                              onClick={() => handleRemoveTeacher(Number(row.teacher?.id ?? row.teacherId))}
                            >
                              移除
                            </button>
                          </ActionMenu>
                        </td>
                      </tr>
                    ))}
                    {(selectedClass.teachers ?? []).length === 0 && (
                      <tr>
                        <td colSpan={5} className="text-center text-secondary">
                          尚未指派班級管理老師
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </ResizableTableContainer>

              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" disabled={assigningTeacher} onClick={closeTeacherManageModal}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={selectedTeacherIds.length === 0 || assigningTeacher || teachersLoading}
                  onClick={handleAssignTeacher}
                >
                  {assigningTeacher ? '處理中…' : '邀請'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="fade-in">
      <div className="page-header">
        <h3>班級管理</h3>
        <div className="toolbar">
          <select
            className="form-input"
            style={{ width: 150, padding: '6px 10px' }}
            value={classSortMode}
            onChange={(e) => setClassSortMode(e.target.value as ClassSortMode)}
            aria-label={t('classSort.aria')}
          >
            {CLASS_SORT_MODES.map((value) => (
              <option key={value} value={value}>{t(`classSort.${value}`)}</option>
            ))}
          </select>
          <div className="view-toggle" role="group" aria-label="班級列表版面">
            <button
              type="button"
              className={`view-toggle__btn ${classListLayout === 'list' ? 'view-toggle__btn--active' : ''}`}
              onClick={() => setClassListLayout('list')}
              title="條列式顯示"
              aria-label="條列式顯示"
              aria-pressed={classListLayout === 'list'}
            >
              <List size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`view-toggle__btn ${classListLayout === 'cards' ? 'view-toggle__btn--active' : ''}`}
              onClick={() => setClassListLayout('cards')}
              title="塊狀顯示"
              aria-label="塊狀顯示"
              aria-pressed={classListLayout === 'cards'}
            >
              <LayoutGrid size={18} aria-hidden="true" />
            </button>
          </div>
          <button className="btn btn-secondary" onClick={() => setShowClassImport(true)}>
            <FileSpreadsheet size={16} /> 匯入班級
          </button>
          <button className="btn btn-primary" onClick={() => setShowClassModal(true)}>+ 新增班級</button>
        </div>
      </div>

      {loading ? <div className="spinner"></div> : (
        <div className="scroll-region-y">
          {classListLayout === 'cards' ? (
            <div className="grid class-list">
              {sortedClasses.map(c => (
                <div
                  key={c.id}
                  className="card class-card hover-trigger"
                  onClick={() => setSelectedClass({ id: c.id, name: c.name, description: c.description })}
                >
                  <div className="class-card__header">
                    <div className="class-card__body">
                      <h4 className="mb-xs">{c.name}</h4>
                      <p className="text-secondary text-sm">
                        {c.description || '暫無說明'}
                      </p>
                    </div>
                    <div className="card-actions" onClick={(e) => e.stopPropagation()}>
                      <ActionMenu>
                        <button
                          type="button"
                          className="action-menu__item"
                          onClick={(e) => { e.stopPropagation(); setEditingClassId(c.id); setNewClass({name:c.name, description:c.description||''}); setShowClassModal(true); }}
                        >
                          編輯
                        </button>
                        <button
                          type="button"
                          className="action-menu__item action-menu__item--danger"
                          onClick={(e) => { e.stopPropagation(); deleteClass(c.id); }}
                        >
                          刪除
                        </button>
                      </ActionMenu>
                    </div>
                  </div>

                  <div className="mt-lg pt-md border-t flex justify-between items-center">
                    <span className="badge badge-primary">{c._count?.students || 0} 位學生</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="card table-card">
              <ResizableTableContainer storageKey="class-management-class-list">
                <table className="table">
                  <thead>
                    <tr>
                      <th>班級名稱</th>
                      <th>說明</th>
                      <th>學生數</th>
                      <th>管理教師</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedClasses.map((c) => (
                      <tr key={c.id}>
                        <td className="cell-nowrap">
                          <button
                            type="button"
                            className="btn btn-xs btn-secondary"
                            onClick={() => setSelectedClass({ id: c.id, name: c.name, description: c.description })}
                          >
                            {c.name}
                          </button>
                        </td>
                        <td className="cell-wrap-sm">{c.description || '暫無說明'}</td>
                        <td className="cell-nowrap">{c._count?.students || 0}</td>
                        <td className="cell-wrap-sm">
                          {(c.teachers ?? []).map((row: any) => row.teacher?.name).filter(Boolean).join('、') || '—'}
                        </td>
                        <td className="action-cell">
                          <ActionMenu>
                            <button
                              type="button"
                              className="action-menu__item"
                              onClick={() => { setEditingClassId(c.id); setNewClass({name:c.name, description:c.description||''}); setShowClassModal(true); }}
                            >
                              編輯
                            </button>
                            <button type="button" className="action-menu__item action-menu__item--danger" onClick={() => deleteClass(c.id)}>
                              刪除
                            </button>
                          </ActionMenu>
                        </td>
                      </tr>
                    ))}
                    {classes.length === 0 && (
                      <tr><td colSpan={5} className="text-center text-secondary">尚無班級資料</td></tr>
                    )}
                  </tbody>
                </table>
              </ResizableTableContainer>
            </div>
          )}
        </div>
      )}

      {showClassImport && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="匯入班級">
          <div className={`card modal-card modal-card--relative ${classImportPreview.length > 0 ? 'modal-card--lg' : 'modal-card--sm'}`}>
            {(classImportSubmitting || classImportParsing) && (
              <div className="modal-busy" role="status" aria-live="polite">
                <div className="spinner" />
                <p className="text-sm text-secondary mt-sm">
                  {classImportSubmitting ? '匯入班級中…' : '正在解析班級資料…'}
                </p>
              </div>
            )}
            {classImportPreview.length > 0 ? (
              <>
                <h3 className="mb-md">檢視即將匯入的班級</h3>
                <p className="text-sm text-secondary mb-md">即將匯入 {classImportPreview.length} 個班級。既有同名班級會更新說明並指派目前管理員為負責人。</p>
                <ResizableTableContainer className="modal-scroll mb-lg" storageKey="class-import-preview">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>班級名稱</th>
                        <th>說明</th>
                      </tr>
                    </thead>
                    <tbody>
                      {classImportPreview.map((row, index) => (
                        <tr key={`${row.name}-${index}`}>
                          <td className="cell-nowrap"><b>{row.name}</b></td>
                          <td className="cell-wrap-sm">{row.description || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResizableTableContainer>
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" disabled={classImportSubmitting || classImportParsing} onClick={() => setClassImportPreview([])}>返回修改</button>
                  <button type="button" className="btn btn-secondary" disabled={classImportSubmitting} onClick={closeClassImportModal}>取消</button>
                  <button type="button" className="btn btn-primary" disabled={classImportSubmitting || classImportParsing} onClick={handleConfirmClassImport}>
                    {classImportSubmitting ? '匯入中…' : '確認匯入'}
                  </button>
                </div>
              </>
            ) : classImportMode === null ? (
              <>
                <h3 className="mb-md">匯入班級</h3>
                <p className="text-sm text-secondary mb-lg">支援 Excel 或文字匯入。欄位可使用「班級名稱、說明」。</p>
                <div className="action-group mb-lg">
                  <button className="btn btn-secondary btn-sm" onClick={() => setClassImportMode('excel')}>
                    <FileSpreadsheet size={16} /> Excel 匯入
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => setClassImportMode('text')}>
                    <Type size={16} /> 文字匯入
                  </button>
                </div>
                <div className="modal-actions">
                  <button className="btn btn-secondary" onClick={closeClassImportModal}>取消</button>
                </div>
              </>
            ) : classImportMode === 'excel' ? (
              <>
                <h3 className="mb-md">Excel 匯入班級</h3>
                <p className="text-sm text-secondary mb-md">建議欄位：班級名稱、說明。若有多個工作表，請先選擇要載入的工作表。</p>
                <div className="form-group">
                  <label className="form-label">選擇 Excel 檔案</label>
                  <input type="file" className="form-input" accept=".xlsx,.xls" disabled={classImportParsing} onChange={handleClassExcelUpload} />
                </div>
                {classImportFileName && <p className="text-sm text-secondary mb-md">已選擇：{classImportFileName}</p>}
                {classExcelSheetNames.length > 1 && (
                  <div className="form-group">
                    <label className="form-label">選擇工作表</label>
                    <select className="form-input" value={selectedClassExcelSheet} onChange={(e) => setSelectedClassExcelSheet(e.target.value)}>
                      {classExcelSheetNames.map((name) => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </div>
                )}
                {classImportError && <div className="alert alert-danger mb-md">{classImportError}</div>}
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" disabled={classImportParsing} onClick={() => setClassImportMode(null)}>返回</button>
                  <button type="button" className="btn btn-secondary" disabled={classImportParsing} onClick={closeClassImportModal}>取消</button>
                  <button type="button" className="btn btn-primary" disabled={classImportParsing || !selectedClassExcelSheet} onClick={handleLoadSelectedClassExcelSheet}>
                    {classImportParsing ? '解析中…' : '載入工作表'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="mb-md">文字匯入班級</h3>
                <p className="text-sm text-secondary mb-md">每列一個班級，格式可為「班級名稱, 說明」或以 Tab 分隔。</p>
                <textarea
                  className="form-input mb-md"
                  rows={10}
                  placeholder={'班級名稱,說明\nA班,114-2 寫作測驗 A 級\nB班,114-2 寫作測驗 B 級'}
                  value={classImportText}
                  onChange={(e) => setClassImportText(e.target.value)}
                  disabled={classImportParsing}
                />
                {classImportError && <div className="alert alert-danger mb-md">{classImportError}</div>}
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" disabled={classImportParsing} onClick={() => setClassImportMode(null)}>返回</button>
                  <button type="button" className="btn btn-secondary" disabled={classImportParsing} onClick={closeClassImportModal}>取消</button>
                  <button type="button" className="btn btn-primary" disabled={classImportParsing} onClick={handleClassTextPreview}>
                    {classImportParsing ? '解析中…' : '檢視資料'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {showClassModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={editingClassId ? '編輯班級' : '新增班級'}>
          <div className="card modal-card modal-card--sm">
            <h3 className="mb-lg">{editingClassId ? '編輯班級' : '新增班級'}</h3>
            <form onSubmit={handleClassSave}>
              <div className="form-group">
                <label>班級名稱</label>
                <input className="form-input" value={newClass.name} onChange={e => setNewClass({...newClass, name: e.target.value})} required />
              </div>
              <div className="form-group">
                <label>說明</label>
                <textarea className="form-input" value={newClass.description} onChange={e => setNewClass({...newClass, description: e.target.value})} />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" onClick={() => { setShowClassModal(false); setEditingClassId(null); setNewClass({name:'', description:''}); }}>取消</button>
                <button type="submit" className="btn btn-primary">儲存</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ClassManagement;
