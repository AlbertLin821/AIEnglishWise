import {ClassTools, ClassViews, type ClassLayout as ClassListLayout} from '../../../../speaking/packages/ui/src/components/ClassTools';
import { StudentDirectory } from '../../../../speaking/packages/ui/src/components/StudentDirectory';
async function loadDirectory(q:string,page:number) {
  const {data}=await studentsApi.directory(q,page);
  return {total:data.total,items:data.items.map((s:{id:number;name:string;studentId:string;schoolName:string;classes:{class:{id:number;name:string}}[]})=>({
    id:String(s.id),name:s.name,account:s.studentId,schoolName:s.schoolName,
    classes:s.classes.map(row=>({id:String(row.class.id),name:row.class.name}))
  }))};
}
import { StudentPasswords, newStudentPassword, type StudentCredential } from '../../../../speaking/packages/ui/src/components/StudentPasswords';
import { StudentManager } from '../../../../speaking/packages/ui/src/components/StudentManager';
import { ClassCredits } from './ClassCredits';
import React, { useMemo, useRef, useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { classesApi, studentsApi, teachersApi } from '../../api';
import axios from 'axios';
import * as XLSX from 'xlsx';
import { FileSpreadsheet, Type, Import, ChevronRight, Users } from 'lucide-react';
import {
  formatSessionTotalScore,
  hasCompleteScores,
} from '../../utils/sessionScore';
import ResizableTableContainer from '../../components/ResizableTableContainer';
import ActionMenu from '../../components/ActionMenu';
import { sortClassesByName, type ClassSortMode } from '../../utils/classSort';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import { useTableVirtualizer } from '../../hooks/useTableVirtualizer';

/** 單一考試場次之狀態說明（不含總分，總分另欄呈現） */
function sessionStatusLine(session: any, en = false): string {
  if (en) {
    const title = session.exam?.title ?? 'Assessment';
    const pending = session.answers?.some((answer: any) => answer.aiModel === 'pending_review');
    const states: Record<string, string> = { graded: 'Graded', submitted: 'Submitted, awaiting grading', in_progress: 'In progress', paused: 'Paused', pending: 'Not started' };
    return `${title}: ${pending ? 'Manual review required' : states[session.status] ?? session.status}`;
  }
  const ex = session.exam;
  const title = ex?.title ?? '考卷';
  const now = new Date();
  if (!ex) return `${title}（${session.status}）`;
  const end = new Date(ex.endTime);
  const ended = end.getTime() > 0 && now > end;
  const start = new Date(ex.startTime);

  switch (session.status) {
    case 'graded':
      return `${title}：已評分`;
    case 'submitted':
      return `${title}：已繳卷（待評分）`;
    case 'in_progress':
      return ended ? `${title}：逾期未交` : `${title}：作答中`;
    case 'paused':
      return `${title}：暫停中`;
    case 'pending':
    default:
      if (now < start) return `${title}：尚未開考`;
      if (ended) return `${title}：未應考（已截止）`;
      return `${title}：可進入應考`;
  }
}

function gradedWeightedSummary(sessions: any[] | undefined, en = false): string {
  if (!sessions?.length) return '—';
  const parts = sessions
    .filter((s) => s.status === 'graded' && hasCompleteScores(s.answers))
    .map((s) => `${s.exam?.title ?? '考卷'} ${formatSessionTotalScore(s.answers)} ${en ? 'points' : '分'}`);
  return parts.length ? parts.join('；') : '—';
}

type StudentImportRow = { studentId: string; name: string; schoolName: string };
type ImportMode = 'text' | 'excel';
type ClassImportRow = { name: string; description?: string };
type ClassImportMode = 'text' | 'excel';
type ImportProgress = {
  processed: number;
  total: number;
  batchIndex: number;
  batchCount: number;
};

const IMPORT_BATCH_SIZE = 10;

const STUDENT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*\d[A-Za-z0-9_-]*$/;
const SCHOOL_NAME_HINT_PATTERN = /(校|學校|大學|學院|高中|高職|國中|國小|university|college|school)/i;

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
  const rows = text.split('\n').map((line) => line.trim().split(/\s+/));
  const nonEmpty = rows.filter(row => row.some(Boolean));
  const parsed = parseStudentImportRows(nonEmpty);
  const expected = nonEmpty.length - (nonEmpty.length && getHeaderMap(nonEmpty[0]!) ? 1 : 0);
  if (parsed.length !== expected) throw new Error('Invalid student rows');
  return parsed;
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

type RosterStudent = {
  id: number;
  studentId: string;
  name: string;
  schoolName?: string;
  sessions?: any[];
};

function StudentCells({ student: s }: { student: RosterStudent }) {
  const { t, locale } = useTeacherLocale();
  return (
    <>
      <td className="cell-student-id"><b>{s.studentId}</b></td>
      <td className="cell-nowrap">{s.name}</td>
      <td className="cell-nowrap">{s.schoolName}</td>
      <td className="cell-wrap" data-label={t('classes.sessionStatus')}>
        {s.sessions?.length ? (
          <ul style={{ margin: 0, paddingLeft: '1.15rem', fontSize: '0.875rem', lineHeight: 1.5 }}>
            {s.sessions.map((sess: any) => (
              <li key={sess.id}>{sessionStatusLine(sess, locale === 'en')}</li>
            ))}
          </ul>
        ) : (
          <span className="text-secondary">{t('classes.noSessions')}</span>
        )}
      </td>
      <td className="text-sm cell-wrap-sm" data-label={t('classes.totalScore')}>
        {gradedWeightedSummary(s.sessions, locale === 'en')}
      </td>
    </>
  );
}

function ClassRoster({ classId }: { classId: number }) {
  const { t, locale } = useTeacherLocale();
  const [rows, setRows] = useState<RosterStudent[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    studentsApi.getByClass(classId).then(
      res => { if (active) setRows(res.data); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [classId, attempt]);

  if (failed) return (
    <div className="roster-message" role="alert">
      {locale === 'en' ? 'Could not load students.' : '無法載入學生名單。'}
      <button type="button" className="btn btn-secondary" onClick={() => {
        setFailed(false);
        setAttempt(n => n + 1);
      }}>{locale === 'en' ? 'Retry' : '重試'}</button>
    </div>
  );
  if (!rows) return <div className="spinner" role="status" aria-label={locale === 'en' ? 'Loading students' : '載入學生名單'} />;
  if (!rows.length) return <p className="roster-message">{t('classes.emptyStudents')}</p>;
  return (
    <div className="class-roster__scroll">
      <table className="table table--sticky-header">
        <thead>
          <tr>
            <th>{t('classes.studentId')}</th>
            <th>{t('classes.name')}</th>
            <th>{t('classes.school')}</th>
            <th>{t('classes.sessionStatus')}</th>
            <th>{t('classes.totalScore')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(student => <tr key={student.id}><StudentCells student={student} /></tr>)}
        </tbody>
      </table>
    </div>
  );
}

const ClassManagement: React.FC<{ studentsOnly?: boolean }> = ({ studentsOnly }) => {
  const navigate = useNavigate();
  const { notify } = useToast();
  const confirm = useConfirm();
  const { t, locale } = useTeacherLocale();
  const [classes, setClasses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showClassModal, setShowClassModal] = useState(false);
  const [newClass, setNewClass] = useState({ name: '', description: '' });
  const [editingClassId, setEditingClassId] = useState<number | null>(null);
  const [classListLayout, setClassListLayout] = useState<ClassListLayout>(() => {
    const saved = localStorage.getItem('classListLayout');
    return saved === 'cards' || saved === 'columns' ? saved : 'list';
  });
  const [classSortMode, setClassSortMode] = useState<ClassSortMode>(() => {
    const saved = localStorage.getItem('classSortMode');
    return saved === 'nameDesc' || saved === 'createdDesc' || saved === 'createdAsc' || saved === 'countDesc' ? saved : 'nameAsc';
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
  const {interfaceLocale} = useTeacherLocale();
  const [params, setParams] = useSearchParams();
  const linkedId = params.get('classId');
  const [classDetails, setClassDetails] = useState<any>(null);
  const selectedClass = linkedId && String(classDetails?.id) === linkedId
    ? classDetails : classes.find(c => String(c.id) === linkedId);
  useEffect(()=>{if(linkedId) window.scrollTo(0,0)},[linkedId]);
  const setSelectedClass = (item: { id: number } | null) => {
    setParams(item ? { classId: String(item.id) } : {});
  };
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

  const [showImport, setShowImport] = useState(false);
  const [importMode, setImportMode] = useState<ImportMode | null>(null);
  const [issued, setIssued] = useState<StudentCredential[]>([]);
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
  const importCancelledRef = useRef(false);
  const importSessionIdRef = useRef('');
  const [previewId, setPreviewId] = useState<number | null>(null);
  const sortedClasses = useMemo(() => sortClassesByName(classes, classSortMode), [classes, classSortMode]);
  const preview = sortedClasses.find(c => c.id === previewId) ?? sortedClasses[0];
  const teacherRole = (() => {
    try {
      return JSON.parse(localStorage.getItem('teacher') || '{}')?.role ?? '';
    } catch {
      return '';
    }
  })();


  const [classLoadError, setClassLoadError] = useState(false);
  const fetchClasses = async () => {
    try {
      const res = await classesApi.getAll();
      setClasses(res.data);
      setClassLoadError(false);
    } catch { setClassLoadError(true); }
    finally { setLoading(false); }
  };

  const studentRequest = useRef(0);
  const [rosterId, setRosterId] = useState<number>();
  const [rosterError, setRosterError] = useState(false);
  const fetchStudents = async (classId: number) => {
    const request = ++studentRequest.current;
    setRosterError(false);
    setStudentsLoading(true);
    try {
      const res = await studentsApi.getByClass(classId);
      if (request === studentRequest.current) { setStudents(res.data); setRosterId(classId); }
    } catch { if (request === studentRequest.current) setRosterError(true); }
    finally { if (request === studentRequest.current) setStudentsLoading(false); }
  };

  const detailsRequest=useRef(0);
  const fetchClassDetails = async (classId: number) => {
    const request=++detailsRequest.current;
    setTeachersLoading(true);
    try {
      const [classRes, teachersRes] = await Promise.all([
        classesApi.getById(classId),
        teacherRole === 'admin' ? teachersApi.getAll() : Promise.resolve({ data: [] }),
      ]);
      if(request!==detailsRequest.current)return;
      setClassDetails(classRes.data);
      setAllTeachers(Array.isArray(teachersRes.data)?teachersRes.data:[]);
    } catch (err) {
      console.error(err);
      notify(t('classes.errorLoadTeachers'), 'error');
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
    detailsRequest.current++;
    setClassDetails(null);setRosterId(undefined);
    if (selectedClass?.id) {
      fetchStudents(selectedClass.id);
      if(teacherRole==='admin') void fetchClassDetails(selectedClass.id);
    }
  }, [selectedClass?.id, studentsOnly]);

  // Class Actions
  const handleClassSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingClassId) {
        await classesApi.update(editingClassId, newClass);
        setClassDetails((current:any)=>current?.id===editingClassId?{...current,...newClass}:current);
      }
      setShowClassModal(false);
      setNewClass({ name: '', description: '' });
      setEditingClassId(null);
      fetchClasses();
    } catch { notify(t('classes.errorOperation'), 'error'); }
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
      setClassImportError(t('classes.errorNoClassRows'));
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
      setClassImportError(t('classes.errorExcelSimple'));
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
      setClassImportError(t('classes.errorSheet'));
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
      notify(t('classes.classImportDone', {
        created: res.data?.created ?? 0,
        updated: res.data?.updated ?? 0,
        skipped: res.data?.skippedDuplicates ?? 0,
      }), 'success');
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || t('classes.errorClassImport'), 'error');
    } finally {
      setClassImportSubmitting(false);
    }
  };

  const deleteClass = async (id: number) => {
    const name = classes.find((item: any) => item.id === id)?.name || selectedClass?.name || String(id);
    if (!(await confirm({
      message: t('classes.confirmDelete', { name }),
      title: t('classes.deleteTitle'),
      confirmLabel: t('classes.deleteConfirm'),
      tone: 'danger',
      focusCancel: true,
    }))) return;
    if (!(await confirm({ message: t('classes.finalDelete', { name }), title: t('classes.deleteTitle'), confirmLabel: t('classes.deleteConfirm'),
      cancelLabel: locale === 'en' ? 'Cancel' : '取消', tone: 'danger', confirmFirst: true, focusCancel: true }))) return;
    try {
      await classesApi.delete(id, false);
      if (selectedClass?.id === id) {
        setSelectedClass(null);
      }
      fetchClasses();
    } catch { notify(t('classes.errorDelete'), 'error'); }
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
          ? t('classes.assignedAsOwner', { count: selectedTeacherIds.length })
          : t('classes.invitedAsMember', { count: selectedTeacherIds.length }),
        'success',
      );
      closeTeacherManageModal();
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || t('classes.errorAssignTeacher'), 'error');
    } finally {
      setAssigningTeacher(false);
    }
  };

  const handleRemoveTeacher = async (teacherId: number) => {
    if (!selectedClass) return;
    if (!(await confirm({
      message: t('classes.confirmRemoveTeacher'),
      confirmLabel: t('classes.removeConfirm'),
      tone: 'danger',
    }))) return;
    try {
      await classesApi.removeTeacher(selectedClass.id, teacherId);
      await fetchClassDetails(selectedClass.id);
      await fetchClasses();
      notify(t('classes.removedTeacher'), 'success');
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || t('classes.errorRemoveTeacher'), 'error');
    }
  };

  const assignedTeacherIds = new Set(
    (selectedClass?.teachers ?? []).map((row: any) => Number(row.teacher?.id ?? row.teacherId)),
  );
  const unassignedTeachers = allTeachers.filter(
    (teacher) => !assignedTeacherIds.has(teacher.id) && teacher.id !== myTeacherId,
  );

  // Student Actions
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
      setImportError(t('classes.errorUnrecognised'));
      return;
    }
    const duplicates = findDuplicateStudentIds(rows);
    if (duplicates.length > 0) {
      setImportPreview(sortImportRows(rows));
      setImportError(t('classes.errorDuplicateIds', {
        ids: duplicates.slice(0, 20).join('、'),
        more: duplicates.length > 20 ? '…' : '',
      }));
      return;
    }
    setImportError('');
    setImportPreview(sortImportRows(rows));
  };

  const parseStudentExcelSheet = (workbook: XLSX.WorkBook, sheetName: string) => {
    const ws = workbook.Sheets[sheetName];
    if (!ws) {
      setImportError(t('classes.errorNoSheet'));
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
        setImportError(t('classes.errorExcel'));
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
            setImportError(t('classes.errorMultipleSheets'));
          } else {
            setExcelWorkbook(null);
            setExcelSheetNames([]);
            setSelectedExcelSheet('');
            parseStudentExcelSheet(wb, sheetNames[0]);
          }
        } catch {
          setImportError(t('classes.errorExcelSimple'));
        } finally {
          setImportParsing(false);
        }
      }, 0);
    };
    reader.onerror = () => {
      setImportParsing(false);
      setImportError(t('classes.errorRead'));
    };
    reader.readAsBinaryString(file);
  };

  const handleTxtUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setImportParsing(true);
    setImportError('');
    setImportText('');
    try {
      if (!/\.txt$/i.test(file.name)) throw new Error();
      const content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (input.isConnected) setImportText(content);
    } catch {
      input.value = '';
      if (input.isConnected) setImportError(t('classes.txtError'));
    } finally {
      setImportParsing(false);
    }
  };

  const handleTextPreview = () => {
    if (importParsing) return;
    setImportParsing(true);
    setImportError('');
    window.setTimeout(() => {
      try {
        const data = parseBulkStudentImportText(importText).filter((s) => s.studentId && s.name && s.schoolName);
        setPreviewOrError(data);
      } catch {
        setImportError(t('classes.textHint'));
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
    const credentials: StudentCredential[] = [];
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
        const batch = importPreview.slice(i, i + IMPORT_BATCH_SIZE).map(row => ({
          ...row, initialPassword: newStudentPassword(),
        }));
        setImportProgress({
          processed: i,
          total,
          batchIndex: Math.floor(i / IMPORT_BATCH_SIZE) + 1,
          batchCount,
        });
        // Wait for the in-flight batch even on cancellation so a committed account is never hidden.
        const res = await studentsApi.bulkImport(batch, selectedClass.id, importSessionIdRef.current);
        const newAccounts = new Set<string>(res.data.createdAccounts);
        for (const { studentId, initialPassword } of batch) {
          if (newAccounts.has(studentId)) credentials.push({ account: studentId, password: initialPassword });
        }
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
        notify(t('classes.importCancelled'), 'info');
      } else {
        const msg = err.response?.data?.message;
        notify(Array.isArray(msg) ? msg.join('；') : msg || t('classes.errorImport'), 'error');
      }
    } finally {
      if (credentials.length) setIssued(credentials);
      setImportSubmitting(false);
      setImportProgress(null);
      setImportCancelling(false);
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
  };

  const renderStudentRow = (
    s: any,
    opts?: { index?: number; measureRef?: (node: Element | null) => void },
  ) => (
    <tr key={s.id} data-index={opts?.index} ref={opts?.measureRef}>
      <StudentCells student={s} />
      <td className="action-cell">
        <ActionMenu context={s.name}>
          <button
            type="button"
            className="action-menu__item"
            onClick={() => navigate(`/teacher/result/${s.id}`)}
          >
            {t('classes.gradesAndQuestions')}
          </button>
        </ActionMenu>
      </td>
    </tr>
  );

  const classEditor=showClassModal&&!showTeacherManageModal&&(
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={t('classes.editClass')!}>
          <div className="card modal-card modal-card--sm">
            <h3 className="mb-lg">{t('classes.editClass')}</h3>
            {selectedClass&&teacherRole==='admin'&&<button type="button" className="btn btn-secondary mb-md" onClick={openTeacherManageModal}>{t('classes.manage')}</button>}
            <form onSubmit={handleClassSave}>
              <div className="form-group">
                <label htmlFor="new-class-name">{t('classes.className')}</label>
                <input autoFocus id="new-class-name" className="form-input" value={newClass.name} onChange={e => setNewClass({...newClass, name: e.target.value})} required />
              </div>
              <div className="form-group">
                <label htmlFor="new-class-description">{t('classes.description')}</label>
                <textarea id="new-class-description" className="form-input" value={newClass.description} onChange={e => setNewClass({...newClass, description: e.target.value})} />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" onClick={() => { setShowClassModal(false); setEditingClassId(null); setNewClass({name:'', description:''}); }}>{t('classes.cancel')}</button>
                <button type="submit" className="btn btn-primary">{t('classes.save')}</button>
              </div>
            </form>
          </div>
        </div>
      );
  if (studentsOnly || linkedId) {
    const id = selectedClass?.id;
    const vi=interfaceLocale==='vi';
    const en = locale === 'en';
    return <section className="student-workspace">
      {issued.length > 0 && <StudentPasswords locale={interfaceLocale} issued={issued} onClose={() => setIssued([])} />}
      <div className="staff-heading"><h1>{selectedClass?.name??(vi?'Học sinh':en?'Students':'學生名單')}</h1>
        <div className="staff-actions">
          <Link to="/teacher/classes">{vi?'Danh sách lớp':en?'All classes':'班級列表'}</Link>
          {id&&<Link to={'/teacher/results?classId='+id}>{vi?'Kết quả':en?'Results':'學生成績'}</Link>}
          {id&&<Link to={'/teacher/publications?classId='+id}>{vi?'Công bố':en?'Publications':'發布測驗'}</Link>}
          {id&&teacherRole==='admin'&&<ClassTools locale={interfaceLocale} rooms={sortedClasses} credits={r=><ClassCredits embedded key={r.id} id={Number(r.id)} name={r.name} locale={interfaceLocale}/>} current={selectedClass}/>}
          {id&&<button type="button" className="btn btn-secondary" onClick={()=>{
            setEditingClassId(id);setNewClass({name:selectedClass.name,description:selectedClass.description??''});setShowClassModal(true);
          }}>{vi?'Cài đặt lớp':en?'Class settings':'班級設定'}</button>}
        </div></div>
      <label className="staff-select">{vi?'Lớp học':en ? 'Class' : '班級'}
        <select className="form-input" value={linkedId ?? ''} onChange={e=>e.target.value?setParams({classId:e.target.value}):navigate('/teacher/students')}>
          <option value="">{vi?'Tất cả lớp':en?'All classes':'全部班級'}</option>
          {sortedClasses.map(c=><option key={c.id} value={c.id}>{[c.name,...(c.teachers??[]).map((r:any)=>r.teacher?.name)].filter(Boolean).join(' · ')}</option>)}
        </select>
      </label>
      {!linkedId&&<p className="text-sm text-secondary">{vi?'Chọn lớp để thêm hoặc quản lý học sinh.':en?'Select a class to add or manage students.':teacherRole==='admin'?'選擇班級後可新增學生、匯入名單或管理密碼。':'選擇班級後可新增學生或管理密碼。'}</p>}
      {!linkedId&&<StudentDirectory key={params.get('q')??''} locale={interfaceLocale} initial={params.get('q')??''} load={loadDirectory} choose={(room,focus)=>setParams({classId:room,focus})}/>}
      {classLoadError || (linkedId&&rosterError) ? <div role="alert">{vi?'Không thể tải danh sách':en?'Could not load the roster':'名單載入失敗'} <button className="btn btn-secondary" onClick={()=>id ? fetchStudents(id) : fetchClasses()}>{en?'Retry':'重新載入'}</button></div>
        : loading || (id && rosterId!==id) ? <div role="status">{en?'Loading…':'載入中…'}</div>
        : linkedId&&!id ? <p role="alert">{vi?'Không tìm thấy lớp':en?'Class unavailable':'找不到可管理的班級'}</p> : id && <StudentManager key={id+'-'+(params.get('focus')??'')} focusId={params.get('focus')??undefined}
        onCloseReset={()=>setParams({classId:String(id)},{replace:true})}
        advancedImport={teacherRole==='admin'?openImportModal:undefined} locale={interfaceLocale} admin={teacherRole==='admin'} className={selectedClass.name}
        resetId={params.get('reset') ?? undefined}
        students={students.map(s=>({id:String(s.id),account:s.studentId,name:s.name,schoolName:s.schoolName??''}))}
        reload={()=>{ setParams({classId:String(id)},{replace:true}); void fetchStudents(id); }}
        save={({account,name,schoolName},studentId,initialPassword)=>studentId
          ? studentsApi.update(Number(studentId),{name,schoolName})
          : studentsApi.create({studentId:account,name,schoolName,classId:id,initialPassword})}
        reset={(ids,password)=>studentsApi.resetPasswords(id,ids.map(Number),password)}
        clear={()=>classesApi.clearStudents(id,false)}
        remove={(studentId,permanent)=>studentsApi.delete(Number(studentId),permanent?undefined:id)}
        history={studentId=><Link to={'/teacher/result/'+studentId}>{vi?'Hồ sơ học tập':en?'Learning history':'學習歷程'}</Link>}
        readExcel={async file=>{const book=XLSX.read(await file.arrayBuffer());return XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]!]!,{header:1,raw:false,defval:''})}}
        importBatch={async (rows)=>{
          const res=await studentsApi.bulkImport(rows.map(({account,name,schoolName,initialPassword})=>({studentId:account,name,schoolName,initialPassword})),id);
          if(res.data.errors?.length||res.data.cancelled) throw new Error('Import failed');
          return res.data.createdAccounts;
        }}/>}
      {id&&<><details className="staff-fold"><summary>{vi?'Tóm tắt kết quả':en?'Score summary':'作答與成績摘要'}</summary>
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
                    <th>{t('classes.studentId')}</th>
                    <th>{t('classes.name')}</th>
                    <th>{t('classes.school')}</th>
                    <th>{t('classes.sessionStatus')}</th>
                    <th>{t('classes.totalScore')}</th>
                    <th>{t('classes.actions')}</th>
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
                  {students.length === 0 && <tr><td colSpan={6} className="text-center text-secondary">{t('classes.emptyStudents')}</td></tr>}
                </tbody>
              </table>
            </ResizableTableContainer>
          )}
        </div>


      </details>

        {showImport && (
          <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={t('classes.importStudents')!}>
            <div className={`card modal-card modal-card--relative ${importPreview.length > 0 ? 'modal-card--lg' : 'modal-card--sm'}`}>
              {(importSubmitting || importParsing) && (
                <div className="modal-busy" role="status" aria-live="polite">
                  <div className="spinner" />
                  <p className="text-sm text-secondary mt-sm">
                  {importSubmitting ? t('classes.importingHint') : t('classes.parsingHint')}
                  </p>
                  {importSubmitting && importProgress && (
                    <div className="w-full max-w-sm mt-md">
                      <p className="text-sm text-secondary text-center mb-sm">
                        {t('classes.importProgress', {
                          processed: importProgress.processed,
                          total: importProgress.total,
                          batch: importProgress.batchIndex,
                          batchCount: importProgress.batchCount,
                        })}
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
                            width: '100%',
                            transform: `scaleX(${Math.min(1, importProgress.processed / Math.max(1, importProgress.total))})`,
                            transformOrigin: 'left',
                            height: '100%',
                            background: 'var(--color-primary)',
                            transition: 'transform 180ms ease',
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
                          {importCancelling ? t('classes.cancelling') : t('classes.cancelImport')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {importPreview.length > 0 ? (
                <>
                  <h3 className="mb-md">{t('classes.importPreviewTitle')}</h3>
                  <p className="text-sm text-secondary mb-md">
                    {t('classes.importPreviewHint', { count: importPreview.length, className: selectedClass.name })}
                  </p>
                  <p>{vi ? 'Mỗi tài khoản mới có mật khẩu riêng. Tài khoản hiện có giữ nguyên mật khẩu.' : t('classes.passwordHelp')}</p>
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
                    <button type="button" className="btn btn-secondary" disabled={importSubmitting || importParsing} onClick={() => setImportPreview([])}>{t('classes.backToEdit')}</button>
                    <button type="button" className="btn btn-secondary" disabled={importSubmitting} onClick={closeImportModal}>{t('classes.cancel')}</button>
                    <button type="button" className="btn btn-primary" disabled={importSubmitting || importParsing} onClick={handleConfirmImport}>
                      {importSubmitting ? t('classes.importing') : t('classes.confirmImport')}
                    </button>
                  </div>
                </>
              ) : importMode === null ? (
                <>
                  <h3 className="mb-md">{t('classes.importStudents')}</h3>
                  <p className="text-sm text-secondary mb-lg">
                    {t('classes.importStudentsHint', { className: selectedClass.name })}
                  </p>
                  <div className="action-group mb-lg">
                    <button className="btn btn-secondary btn-sm" onClick={() => selectImportMode('excel')}>
                      <FileSpreadsheet size={16} /> {t('classes.excelImport')}
                    </button>
                    <button className="btn btn-secondary btn-sm" onClick={() => selectImportMode('text')}>
                      <Type size={16} /> {t('classes.textImport')} / TXT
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
                    <label className="form-label">{t('classes.chooseExcel')}</label>
                    <input type="file" className="form-input" accept=".xlsx,.xls" disabled={importParsing} onChange={handleExcelUpload} />
                  </div>
                  {importFileName && <p className="text-sm text-secondary mb-md">{t('classes.fileSelected', { name: importFileName })}</p>}
                  {excelSheetNames.length > 1 && (
                    <div className="form-group">
                      <label className="form-label">{t('classes.chooseSheet')}</label>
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
                  <h3 className="mb-md">{t('classes.textImportTitle')}</h3>
                  <p className="text-sm text-secondary mb-md">{t('classes.textHint')}</p>
                  <label className="form-label" htmlFor="student-txt">{t('classes.txtFile')}</label>
                  <input id="student-txt" type="file" accept=".txt" className="form-input mb-md"
                    disabled={importParsing} onChange={handleTxtUpload} />
                  <textarea className="form-input mb-md" style={{ minHeight: '200px' }}
                    value={importText} onChange={e => setImportText(e.target.value)} disabled={importParsing}
                    placeholder={'學校名稱 111000 王小明\n學校名稱 111001 李小華'} />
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

        {classEditor}
        {showTeacherManageModal && (
          <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={t('classes.manageTeachers')!}>
            <div className="card modal-card modal-card--lg">
              <h3 className="mb-md">{t('classes.manageTeachers')}</h3>
              <p className="text-sm text-secondary mb-md">{t('classes.manageTeachersHint')}</p>

              <div className="form-group mb-md">
                <label className="form-label" htmlFor="new-teacher-role">{t('classes.manageMode')}</label>
                <select
                  id="new-teacher-role"
                  className="form-input w-full"
                  value={selectedTeacherRole}
                  onChange={(e) => setSelectedTeacherRole((e.target.value === 'owner' ? 'owner' : 'member'))}
                  disabled={assigningTeacher}
                >
                  <option value="member">{t('classes.manageModeMember')}</option>
                  <option value="owner">{t('classes.manageModeOwner')}</option>
                </select>
              </div>

              <div className="content-section mb-md" style={{ padding: '0.875rem' }}>
                <h2 className="mb-sm">可邀請教師</h2>
                {teachersLoading ? (
                  <div className="spinner" />
                ) : unassignedTeachers.length === 0 ? (
                  <p className="text-sm text-secondary">{en ? 'No other teachers are available to invite.' : vi ? 'Không còn giáo viên nào khác để mời.' : '目前沒有其他可邀請的教師。'}</p>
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

              <h2 className="mb-sm">{en ? 'Assigned teachers' : vi ? 'Giáo viên đã phân công' : '已加入班級的教師'}</h2>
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
                        <td className="cell-nowrap">{row.teacher?.role === 'admin'
                          ? (vi ? 'Quản trị viên' : en ? 'Administrator' : '管理員')
                          : (vi ? 'Giáo viên' : en ? 'Teacher' : '教師')}</td>
                        <td className="cell-nowrap">{row.role === 'owner' ? '班級負責老師' : '共同管理老師'}</td>
                        <td className="action-cell">
                          <ActionMenu context={row.teacher?.name}>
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
                          {t('classes.noTeachersAssigned')}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </ResizableTableContainer>

              <div className="modal-actions">
                <button type="button" className="btn btn-secondary" disabled={assigningTeacher} onClick={closeTeacherManageModal}>
                  {t('classes.cancel')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={selectedTeacherIds.length === 0 || assigningTeacher || teachersLoading}
                  onClick={handleAssignTeacher}
                >
                  {assigningTeacher ? t('classes.processing') : t('classes.invite')}
                </button>
              </div>
            </div>
          </div>
        )}
      </>}
    </section>;
  }

  return (
    <div className="fade-in">
      <div className="staff-heading">
        <h1>{t('classes.title')}</h1>
        <div className="staff-actions">
          <select
            className="form-input"
            style={{ width: 150, padding: '6px 10px' }}
            value={classSortMode}
            onChange={(e) => setClassSortMode(e.target.value as ClassSortMode)}
            aria-label={t('classSort.aria')}
          >
            <option value="createdDesc">{interfaceLocale==="vi"?"Ngày tạo":locale==="en"?"Created":"新增時間"}</option>
            <option value="nameAsc">{interfaceLocale==="vi"?"Tên":locale==="en"?"Name":"名稱"}</option>
            <option value="countDesc">{interfaceLocale==="vi"?"Sĩ số":locale==="en"?"Size":"人數"}</option>
          </select>
          <ClassViews locale={interfaceLocale} value={classListLayout} change={setClassListLayout} />
          {teacherRole === 'admin' && (
            <>
              <ClassTools locale={interfaceLocale} rooms={sortedClasses} credits={r=><ClassCredits embedded key={r.id} id={Number(r.id)} name={r.name} locale={interfaceLocale}/>} create={async input=>{
                try {
                  const created=await classesApi.create(input);
                  void fetchClasses();
                  setParams({classId:String(created.data.id)});
                } catch(error:any){throw new Error([error.response?.data?.message||t('classes.errorOperation')].flat().join('、'))}
              }}/>
              <button type="button" className="btn btn-secondary class-icon" onClick={() => setShowClassImport(true)}
                title={t('classes.importClass')} aria-label={t('classes.importClass')}>
                <Import size={20} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>

      {loading ? <div className="spinner"></div> : classLoadError ? <div role="alert">{locale === 'en' ? 'Could not load classes.' : '無法載入班級。'} <button className="btn btn-secondary" onClick={fetchClasses}>{locale === 'en' ? 'Retry' : '重試'}</button></div> : !classes.length ? <div className="card empty-guide"><Users size={40} aria-hidden="true" /><h2>{interfaceLocale === 'vi' ? 'Chưa có lớp' : locale === 'en' ? 'No classes yet' : '尚無班級'}</h2><p>{teacherRole === 'admin'
              ? t('classes.empty')
              : interfaceLocale === 'vi' ? 'Khi quản trị viên thêm bạn vào một lớp, lớp đó sẽ hiện ở đây.' : locale === 'en' ? 'Classes appear here once an administrator adds you to one.' : '管理員把你加入班級後，班級會出現在這裡。'}</p></div> : classListLayout === 'columns' ? (
        <div className="class-columns">
          <div className="class-columns__list" role="group" aria-label={t('classes.className')}>
            {sortedClasses.map(c => (
              <button key={c.id} type="button" aria-pressed={preview.id === c.id}
                onClick={() => setPreviewId(c.id)}>
                <span>{c.name}</span>
                <small>{t('classes.studentCount', { count: c._count?.students ?? 0 })}</small>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            ))}
          </div>
          <section className="class-roster" aria-label={preview.name}>
            <div className="class-roster__header">
              <h2 aria-live="polite">{preview.name}</h2>
              <button type="button" className="btn btn-secondary" onClick={() => setSelectedClass(preview)}>
                {locale === 'en' ? 'Manage students' : '學生管理'}
              </button>
            </div>
            <ClassRoster key={preview.id} classId={preview.id} />
          </section>
        </div>
      ) : (
        <div className="scroll-region-y">
          {classListLayout === 'cards' ? (
            <div className="grid class-list">
              {sortedClasses.map(c => (
                <div
                  key={c.id}
                  className="card class-card hover-trigger"
                  onClick={() => setSelectedClass(c)}
                >
                  <div className="class-card__header">
                    <div className="class-card__body">
                      <h2 className="mb-xs">
                        <button type="button" className="class-card__title">{c.name}</button>
                      </h2>
                      <p className="text-secondary text-sm">
                        {c.description || t('classes.noDescription')}
                      </p>
                    </div>
                    <div className="card-actions" onClick={(e) => e.stopPropagation()}>
                      <ActionMenu context={c.name}>
                        <button
                          type="button"
                          className="action-menu__item"
                          onClick={() => { setEditingClassId(c.id); setNewClass({name:c.name, description:c.description||''}); setShowClassModal(true); }}
                        >
                          {t('classes.edit')}
                        </button>
                        <button
                          type="button"
                          className="action-menu__item action-menu__item--danger"
                          onClick={() => deleteClass(c.id)}
                        >
                          {t('classes.delete')}
                        </button>
                      </ActionMenu>
                    </div>
                  </div>

                  <div className="mt-lg pt-md border-t flex justify-between items-center">
                    <span className="badge badge-primary">{t('classes.studentCount', { count: c._count?.students || 0 })}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <ul className="staff-list">{sortedClasses.map(c=><li key={c.id}>
              <div><Link className="staff-class-name" to={'?classId='+c.id}>{c.name}</Link>
                <small>{c._count?.students??0} {interfaceLocale==='vi'?'học sinh':locale==='en'?'students':'人'} · {(c.teachers??[]).map((row:any)=>row.teacher?.name).filter(Boolean).join('、')||'—'}</small>
                {c.description&&<small>{c.description}</small>}</div>
              <div className="staff-actions">
                <Link to={'?classId='+c.id}>{interfaceLocale==='vi'?'Học sinh':locale==='en'?'Students':'學生名單'}</Link>
                <button type="button" className="btn btn-secondary" onClick={()=>{setEditingClassId(c.id);setNewClass({name:c.name,description:c.description||''});setShowClassModal(true)}}>{t('classes.edit')}</button>
                <ActionMenu context={c.name}><button type="button" className="action-menu__item action-menu__item--danger" onClick={()=>deleteClass(c.id)}>{t('classes.delete')}</button></ActionMenu>
              </div>
            </li>)}</ul>
          )}
        </div>
      )}

      {showClassImport && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={t('classes.importClass')!}>
          <div className={`card modal-card modal-card--relative ${classImportPreview.length > 0 ? 'modal-card--lg' : 'modal-card--sm'}`}>
            {(classImportSubmitting || classImportParsing) && (
              <div className="modal-busy" role="status" aria-live="polite">
                <div className="spinner" />
                <p className="text-sm text-secondary mt-sm">
                  {classImportSubmitting ? t('classes.importingClasses') : t('classes.parsingClasses')}
                </p>
              </div>
            )}
            {classImportPreview.length > 0 ? (
              <>
                <h3 className="mb-md">{t('classes.classImportPreviewTitle')}</h3>
                <p className="text-sm text-secondary mb-md">{t('classes.classImportPreviewHint', { count: classImportPreview.length })}</p>
                <ResizableTableContainer className="modal-scroll mb-lg" storageKey="class-import-preview">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>{t('classes.className')}</th>
                        <th>{t('classes.description')}</th>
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
                  <button type="button" className="btn btn-secondary" disabled={classImportSubmitting || classImportParsing} onClick={() => setClassImportPreview([])}>{t('classes.backToEdit')}</button>
                  <button type="button" className="btn btn-secondary" disabled={classImportSubmitting} onClick={closeClassImportModal}>{t('classes.cancel')}</button>
                  <button type="button" className="btn btn-primary" disabled={classImportSubmitting || classImportParsing} onClick={handleConfirmClassImport}>
                    {classImportSubmitting ? t('classes.importing') : t('classes.confirmImport')}
                  </button>
                </div>
              </>
            ) : classImportMode === null ? (
              <>
                <h3 className="mb-md">{t('classes.importClass')}</h3>
                <p className="text-sm text-secondary mb-lg">{t('classes.importClassHint')}</p>
                <div className="action-group mb-lg">
                  <button className="btn btn-secondary btn-sm" onClick={() => setClassImportMode('excel')}>
                    <FileSpreadsheet size={16} /> {t('classes.excelImport')}
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => setClassImportMode('text')}>
                    <Type size={16} /> {t('classes.textImport')}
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
                  <label className="form-label">{t('classes.chooseExcel')}</label>
                  <input type="file" className="form-input" accept=".xlsx,.xls" disabled={classImportParsing} onChange={handleClassExcelUpload} />
                </div>
                {classImportFileName && <p className="text-sm text-secondary mb-md">{t('classes.fileSelected', { name: classImportFileName })}</p>}
                {classExcelSheetNames.length > 1 && (
                  <div className="form-group">
                    <label className="form-label">{t('classes.chooseSheet')}</label>
                    <select className="form-input" value={selectedClassExcelSheet} onChange={(e) => setSelectedClassExcelSheet(e.target.value)}>
                      {classExcelSheetNames.map((name) => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </div>
                )}
                {classImportError && <div className="alert alert-danger mb-md">{classImportError}</div>}
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" disabled={classImportParsing} onClick={() => setClassImportMode(null)}>更換匯入方式</button>
                  <button type="button" className="btn btn-secondary" disabled={classImportParsing} onClick={closeClassImportModal}>{t('classes.cancel')}</button>
                  <button type="button" className="btn btn-primary" disabled={classImportParsing || !selectedClassExcelSheet} onClick={handleLoadSelectedClassExcelSheet}>
                    {classImportParsing ? t('classes.parsing') : t('classes.loadSheet')}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="mb-md">{t('classes.textClassImportTitle')}</h3>
                <p className="text-sm text-secondary mb-md">{t('classes.textClassHint')}</p>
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
                  <button type="button" className="btn btn-secondary" disabled={classImportParsing} onClick={() => setClassImportMode(null)}>{t('classes.back')}</button>
                  <button type="button" className="btn btn-secondary" disabled={classImportParsing} onClick={closeClassImportModal}>{t('classes.cancel')}</button>
                  <button type="button" className="btn btn-primary" disabled={classImportParsing} onClick={handleClassTextPreview}>
                    {classImportParsing ? t('classes.parsing') : t('classes.preview')}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {classEditor}
    </div>
  );
};

export default ClassManagement;
