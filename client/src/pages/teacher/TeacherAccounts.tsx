import React, { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { teachersApi } from '../../api';
import { getTeacherRole } from '../../utils/teacherRole';
import ResizableTableContainer from '../../components/ResizableTableContainer';
import ActionMenu from '../../components/ActionMenu';
import PasswordInput from '../../components/PasswordInput';
import { PlatformTeacherProvisioning } from './PlatformTeacherProvisioning';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import * as XLSX from 'xlsx';
import { FileSpreadsheet, Type } from 'lucide-react';

type TeacherImportRow = {
  email: string;
  name: string;
  password: string;
  role: string;
};

type ImportMode = 'text' | 'excel';
type TeacherRole = 'teacher' | 'admin';

function roleLabel(role: string, t: (path: string) => string): string {
  switch (role) {
    case 'admin':
      return t('accounts.roles.admin');
    case 'disabled':
      return t('accounts.roles.disabled');
    case 'teacher':
      return t('accounts.roles.teacher');
    default:
      return role;
  }
}

function normalizeCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function detectTeacherImportColumn(value: string): keyof TeacherImportRow | null {
  const normalized = value.toLowerCase().replace(/[\s_-]+/g, '');
  if (/email|mail|電子郵件/.test(normalized)) return 'email';
  if (/name|姓名|名字/.test(normalized)) return 'name';
  if (/password|密碼|passwd|pwd/.test(normalized)) return 'password';
  if (/role|角色/.test(normalized)) return 'role';
  return null;
}

function normalizeRole(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (['admin', '管理員'].includes(normalized)) return 'admin';
  if (['teacher', '教師', '老師', ''].includes(normalized)) return 'teacher';
  return normalized;
}

function parseTeacherImportRows(rows: unknown[][]): TeacherImportRow[] {
  const normalizedRows = rows
    .map((row) => row.map(normalizeCell))
    .filter((row) => row.some(Boolean));

  if (normalizedRows.length === 0) return [];

  const headerMap: Partial<Record<keyof TeacherImportRow, number>> = {};
  normalizedRows[0]?.forEach((cell, index) => {
    const column = detectTeacherImportColumn(cell);
    if (column && headerMap[column] === undefined) {
      headerMap[column] = index;
    }
  });

  const hasHeader =
    headerMap.email !== undefined &&
    headerMap.name !== undefined &&
    headerMap.password !== undefined;

  const sourceRows = hasHeader ? normalizedRows.slice(1) : normalizedRows;

  return sourceRows
    .map((row) => {
      const email = hasHeader
        ? row[headerMap.email ?? -1] ?? ''
        : row[0] ?? '';
      const name = hasHeader
        ? row[headerMap.name ?? -1] ?? ''
        : row[1] ?? '';
      const password = hasHeader
        ? row[headerMap.password ?? -1] ?? ''
        : row[2] ?? '';
      const roleRaw = hasHeader
        ? row[headerMap.role ?? -1] ?? ''
        : row[3] ?? '';

      if (!email || !name || !password) return null;
      return {
        email: email.toLowerCase(),
        name,
        password,
        role: normalizeRole(roleRaw || 'teacher'),
      };
    })
    .filter((row): row is TeacherImportRow => row !== null);
}

function parseTeacherImportText(text: string): TeacherImportRow[] {
  const rows = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) =>
      line
        .split(/\t|,|\s{2,}/)
        .map((part) => part.trim())
        .filter(Boolean),
    );
  return parseTeacherImportRows(rows);
}

import {StaffPoints,StaffGrant} from '../../../../speaking/packages/ui/src/components/StaffPoints';
const TeacherAccounts: React.FC = () => {
  const target=new URLSearchParams(window.location.search).get('teacher');
  const [points,setPoints]=useState(!!target);
  const { locale, interfaceLocale, t } = useTeacherLocale();
  const { notify } = useToast();
  const confirm = useConfirm();
  const [teachers, setTeachers] = useState<any[]>([]);
  const [search,setSearch]=useState('');
  const visible=teachers.filter(row=>(row.name+' '+row.email).toLowerCase().includes(search.trim().toLowerCase()));
  const [editing,setEditing]=useState<number>();
  const [myId, setMyId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [provision, setProvision] = useState<'new' | { name: string; email: string; role: TeacherRole } | null>(null);
  const [resetId, setResetId] = useState<number | null>(null);
  const [resetPass, setResetPass] = useState('');
  const [showImportModal, setShowImportModal] = useState(false);
  const [importMode, setImportMode] = useState<ImportMode | null>(null);
  const [importText, setImportText] = useState('');
  const [importPreview, setImportPreview] = useState<TeacherImportRow[]>([]);
  const [importError, setImportError] = useState('');
  const [importParsing, setImportParsing] = useState(false);
  const [importSubmitting, setImportSubmitting] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [excelWorkbook, setExcelWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [excelSheetNames, setExcelSheetNames] = useState<string[]>([]);
  const [selectedExcelSheet, setSelectedExcelSheet] = useState('');
  const [updatingRoleId, setUpdatingRoleId] = useState<number | null>(null);

  const [grant, setGrant] = useState<{ id: number; amount: string; key: string } | null>(()=>target?{id:Number(target),amount:'',key:crypto.randomUUID()}:null);
  const [grantError,setGrantError]=useState('');
  const [savingGrant, setSavingGrant] = useState(false);
  const en = locale === 'en';
  const recipient = teachers.find(teacher => teacher.id === grant?.id);
  async function addCredits(event: React.FormEvent) {
    event.preventDefault();
    if (!grant || !recipient || recipient.role!=='teacher' || savingGrant || !window.confirm(['Writing',recipient.name,recipient.email,recipient.aiCredits+' + '+Number(grant.amount)+' → '+(Number(recipient.aiCredits)+Number(grant.amount))+' credits','NT$'+(Number(grant.amount)*10)].join('\n'))) return;
    setSavingGrant(true);
    try {
      await teachersApi.grantCredits(grant.id, Number(grant.amount), grant.key);
      setGrant(null);
      setPoints(false);
      loadTeachers();
      notify(en ? 'Credits added' : '已加值', 'success');
    } catch (error: any) {
      setGrantError(String(error.response?.data?.message || (en ? 'Could not confirm top-up. Retry to check.' : '未能確認加值結果，請重試。')));
    } finally {
      setSavingGrant(false);
    }
  }

  const [loadFailed,setLoadFailed]=useState(false);
  const loadTeachers = () => {
    setLoadFailed(false);setLoading(true);
    teachersApi
      .getAll()
      .then((res) => {
        setTeachers(res.data);
        setLoading(false);
      })
      .catch(() => {setLoadFailed(true);setLoading(false)});
  };

  useEffect(() => {
    loadTeachers();
    teachersApi
      .getProfile()
      .then((res) => setMyId(res.data?.id ?? null))
      .catch(() => setMyId(null));
  }, []);

  if (getTeacherRole() !== 'admin') {
    return <Navigate to="/teacher/overview" replace />;
  }

  const resetImportState = () => {
    setImportMode(null);
    setImportText('');
    setImportPreview([]);
    setImportError('');
    setImportParsing(false);
    setImportSubmitting(false);
    setImportFileName('');
    setExcelWorkbook(null);
    setExcelSheetNames([]);
    setSelectedExcelSheet('');
  };

  const closeImportModal = () => {
    resetImportState();
    setShowImportModal(false);
  };

  const setImportPreviewOrError = (rows: TeacherImportRow[]) => {
    if (rows.length === 0) {
      setImportPreview([]);
      setImportError(t('accounts.errorUnrecognised'));
      return;
    }
    const emails = new Set<string>();
    const duplicates = new Set<string>();
    for (const row of rows) {
      if (emails.has(row.email)) {
        duplicates.add(row.email);
      }
      emails.add(row.email);
    }
    setImportPreview(
      [...rows].sort((a, b) => a.email.localeCompare(b.email, 'en', { sensitivity: 'base' })),
    );
    setImportError(
      duplicates.size > 0
        ? t('accounts.errorDuplicateEmail', { emails: [...duplicates].join('、') })
        : '',
    );
  };

  const parseTeacherExcelSheet = (workbook: XLSX.WorkBook, sheetName: string) => {
    const ws = workbook.Sheets[sheetName];
    if (!ws) {
      setImportError(t('accounts.errorNoSheet'));
      return;
    }
    const data = XLSX.utils.sheet_to_json(ws, { header: 1 }) as unknown[][];
    setImportPreviewOrError(parseTeacherImportRows(data));
  };

  const handleLoadSelectedExcelSheet = () => {
    if (!excelWorkbook || !selectedExcelSheet || importParsing) return;
    setImportParsing(true);
    setImportError('');
    window.setTimeout(() => {
      try {
        parseTeacherExcelSheet(excelWorkbook, selectedExcelSheet);
      } catch {
        setImportError(t('accounts.errorExcel'));
      } finally {
        setImportParsing(false);
      }
    }, 0);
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
            setImportError(t('accounts.errorMultipleSheets'));
          } else {
            setExcelWorkbook(null);
            setExcelSheetNames([]);
            setSelectedExcelSheet('');
            parseTeacherExcelSheet(wb, sheetNames[0]);
          }
        } catch {
          setImportError(t('accounts.errorExcelSimple'));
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
        setImportPreviewOrError(parseTeacherImportText(importText));
      } finally {
        setImportParsing(false);
      }
    }, 0);
  };

  const handleConfirmImport = async () => {
    if (importSubmitting || importPreview.length === 0 || importError) return;
    setImportSubmitting(true);
    try {
      const res = await teachersApi.bulkImport(importPreview);
      const { created = 0, updated = 0, errors = [] } = res.data ?? {};
      if (Array.isArray(errors) && errors.length > 0) {
        notify(
          `匯入完成：新增 ${created} 位、更新 ${updated} 位。\n失敗 ${errors.length} 筆。\n前 10 筆錯誤：\n${errors
            .slice(0, 10)
            .join('\n')}`,
          'warning',
        );
      } else {
        notify(`匯入完成：新增 ${created} 位、更新 ${updated} 位。`, 'success');
      }
      closeImportModal();
      loadTeachers();
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { message?: string | string[] } } };
      const msg = ax.response?.data?.message;
      const text = Array.isArray(msg) ? msg.join('；') : msg || t('accounts.errorImport');
      notify(text, 'error');
    } finally {
      setImportSubmitting(false);
    }
  };

  const handleResetPassword = async (id: number) => {
    if (!resetPass) return;
    if (resetPass.trim().length < 8) {
      notify(t('accounts.errorPasswordTooShort'), 'error');
      return;
    }
    try {
      await teachersApi.updatePassword(id, resetPass);
      setResetId(null);
      setResetPass('');
      notify(t('accounts.successPassword'), 'success');
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { message?: string | string[] } } };
      const msg = ax.response?.data?.message;
      const text = Array.isArray(msg) ? msg.join('；') : msg || t('accounts.errorUpdate');
      notify(text, 'error');
    }
  };

  const handleUpdateRole = async (teacher: any, role: TeacherRole) => {
    if (teacher.role === role || updatingRoleId !== null) return;
    if (myId !== null && teacher.id === myId) {
      notify(t('accounts.cannotChangeOwnRole'), 'error');
      return;
    }
    if (!(await confirm(t('accounts.confirmRoleChange', { email: teacher.email, role: roleLabel(role, t) })+'\n'+roleLabel(teacher.role,t)+' → '+roleLabel(role,t)))) {
      return;
    }
    setUpdatingRoleId(teacher.id);
    try {
      await teachersApi.updateRole(teacher.id, role);setEditing(undefined);
      loadTeachers();
      notify(t('accounts.successRole'), 'success');
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { message?: string | string[] } } };
      const msg = ax.response?.data?.message;
      const text = Array.isArray(msg) ? msg.join('；') : msg || t('accounts.errorRoleUpdate');
      notify(text, 'error');
    } finally {
      setUpdatingRoleId(null);
    }
  };

  const handleDeleteTeacher = async (id: number, email: string) => {
    if (!(await confirm({
      message: t('accounts.confirmDelete', { email }),
      title: t('accounts.deleteTitle'),
      confirmLabel: t('accounts.deleteConfirm'),
      tone: 'danger',
    }))) return;
    try {
      await teachersApi.delete(id);
      loadTeachers();
      notify(t('accounts.successDelete'), 'success');
    } catch (err: unknown) {
      const ax = err as { response?: { data?: { message?: string | string[] } } };
      const msg = ax.response?.data?.message;
      const text = Array.isArray(msg) ? msg.join('；') : msg || t('accounts.errorDelete');
      notify(text, 'error');
    }
  };

  if(loadFailed)return <div role="alert">{en?'Could not load staff.':'教職員名單載入失敗。'} <button className="btn btn-secondary" onClick={loadTeachers}>{en?'Retry':'重試'}</button></div>;
  const creditEditor=loading?<div className="spinner"/>:<>
    <StaffGrant locale={interfaceLocale} price={10} busy={savingGrant}
      rows={teachers.filter(r=>r.role==='teacher').map(r=>({...r,id:String(r.id),remaining:r.aiCredits}))}
      id={String(grant?.id??'')} amount={grant?.amount??''} submit={addCredits}
      select={id=>{setGrantError('');setGrant(id?{id:Number(id),amount:'',key:crypto.randomUUID()}:null)}}
      change={amount=>{setGrantError('');if(grant)setGrant({...grant,amount,key:crypto.randomUUID()})}}/>
    {grantError&&<p role="alert">{grantError}</p>}
  </>;
  return (
    <div className="fade-in">
      <div className="page-header">
        <div>
          <h1 className="mb-xs">{en?'Staff and permissions':'教職員與權限'}</h1>
        </div>
        <StaffPoints locale={interfaceLocale} open={points} busy={savingGrant} show={()=>{setGrant(null);setPoints(true)}} close={()=>{setGrantError('');setPoints(false)}}>{creditEditor}</StaffPoints>
      </div>

      <div className="card">
        <div className="flex justify-between items-center flex-wrap gap-md mb-md">
          <label className="staff-select account-search">{en?'Search staff':'搜尋教職員'}<input className="form-input" type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
          <div className="action-group">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                resetImportState();
                setShowImportModal(true);
              }}
            >
              {t('accounts.importAccounts')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setProvision('new')}
            >
              {t('accounts.create')}
            </button>
          </div>
        </div>
        {loading ? (
          <div className="spinner" />
        ) : (
          <ul className="staff-list account-list">
            {!visible.length&&<li>{t('accounts.empty')}</li>}
            {visible.map(teacherRow=><li key={teacherRow.id}>
              <div><strong>{teacherRow.name} · {roleLabel(teacherRow.role,t)}</strong>
                <small>{teacherRow.email} {teacherRow.createdAt&&' · '+new Date(teacherRow.createdAt).toLocaleDateString()}</small>
              </div>
              <div className="staff-actions">
                {teacherRow.role==='teacher'&&<button type="button" aria-haspopup="dialog" className="btn btn-secondary" onClick={()=>{setGrant({id:teacherRow.id,amount:'',key:crypto.randomUUID()});setPoints(true)}}>{en?'Credits':'點數'} · {teacherRow.aiCredits}</button>}
                {teacherRow.id!==myId&&<button type="button" className="btn btn-secondary" aria-expanded={editing===teacherRow.id} onClick={()=>setEditing(editing===teacherRow.id?undefined:teacherRow.id)}>{en?'Edit role':'編輯權限'}</button>}
                {editing===teacherRow.id&&<select
                        className="form-input account-role"
                        aria-label={teacherRow.name + ' ' + t('accounts.role')}
                        value={teacherRow.role}
                        disabled={(myId !== null && teacherRow.id === myId) || updatingRoleId === teacherRow.id}
                        title={myId !== null && teacherRow.id === myId ? t('accounts.cannotChangeOwnRole') : undefined}
                        onChange={(e) => void handleUpdateRole(teacherRow, e.target.value as TeacherRole)}
                      >
                        <option value="teacher">{t('accounts.roles.teacher')}</option>
                        <option value="admin">{t('accounts.roles.admin')}</option>
                      </select>}
                                        {resetId === teacherRow.id ? (
                          <>
                            <PasswordInput
                              className="form-input field-min-sm"
                              placeholder={t('accounts.newPasswordPlaceholder')}
                              value={resetPass}
                              onChange={(e) => setResetPass(e.target.value)}
                            />
                            <button type="button" className="btn btn-xs btn-primary" onClick={() => handleResetPassword(teacherRow.id)}>
                              {t('accounts.confirm')}
                            </button>
                            <button type="button" className="btn btn-xs btn-secondary" onClick={() => setResetId(null)}>
                              {t('accounts.cancel')}
                            </button>
                          </>
                        ) : (
                          <ActionMenu context={teacherRow.name}>
                            <button type="button" className="action-menu__item" onClick={() => setProvision(teacherRow)}>
                              {en ? 'Enable' : '開通'}
                            </button>
                            <button type="button" className="action-menu__item" onClick={() => {setResetPass("");setResetId(teacherRow.id)}}>
                              {t('accounts.resetPassword')}
                            </button>
                            <button
                              type="button"
                              className="action-menu__item action-menu__item--danger"
                              disabled={myId !== null && teacherRow.id === myId}
                              title={myId !== null && teacherRow.id === myId ? t('accounts.cannotDeleteSelf') : undefined}
                              onClick={() => handleDeleteTeacher(teacherRow.id, teacherRow.email)}
                            >
                              {t('accounts.delete')}
                            </button>
                          </ActionMenu>
                        )}

              </div></li>)}
          </ul>
        )}
      </div>

      {provision && <PlatformTeacherProvisioning
        existing={provision === 'new' ? undefined : provision}
        onClose={() => setProvision(null)}
        onCreated={loadTeachers}
      />}

      {showImportModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={t('accounts.importAccounts')!}>
          <div className={`card modal-card modal-card--relative ${importPreview.length > 0 ? 'modal-card--lg' : 'modal-card--sm'}`}>
            {importPreview.length > 0 ? (
              <>
                <h3 className="mb-md">{t('accounts.importPreviewTitle')}</h3>
                <p className="text-sm text-secondary mb-md">
                  {t('accounts.importPreviewHint', { count: importPreview.length })}
                </p>
                <ResizableTableContainer className="modal-scroll mb-lg" storageKey="teacher-import-preview">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>{t('accounts.email')}</th>
                        <th>{t('accounts.name')}</th>
                        <th>{t('accounts.role')}</th>
                        <th>{t('accounts.password')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importPreview.map((row, index) => (
                        <tr key={`${row.email}-${index}`}>
                          <td>{row.email}</td>
                          <td>{row.name}</td>
                          <td>{roleLabel(row.role, t)}</td>
                          <td aria-label={en ? 'Password provided' : '已提供密碼'}>••••••••</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResizableTableContainer>
                {importError && <div className="alert alert-danger mb-md">{importError}</div>}
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" disabled={importSubmitting} onClick={() => setImportPreview([])}>
                    {t('accounts.backToEdit')}
                  </button>
                  <button type="button" className="btn btn-secondary" disabled={importSubmitting} onClick={closeImportModal}>
                    {t('accounts.cancel')}
                  </button>
                  <button type="button" className="btn btn-primary" disabled={importSubmitting || !!importError} onClick={handleConfirmImport}>
                    {importSubmitting ? t('accounts.importing') : t('accounts.confirm')}
                  </button>
                </div>
              </>
            ) : importMode === null ? (
              <>
                <h3 className="mb-md">{t('accounts.importAccounts')}</h3>
                <p className="text-sm text-secondary mb-lg">
                  {t('accounts.importHint2')}
                </p>
                <div className="action-group mb-lg">
                  <button className="btn btn-secondary btn-sm" onClick={() => setImportMode('excel')}>
                    <FileSpreadsheet size={16} /> {t('accounts.excelImport')}
                  </button>
                  <button className="btn btn-secondary btn-sm" onClick={() => setImportMode('text')}>
                    <Type size={16} /> {t('accounts.textImport')}
                  </button>
                </div>
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" onClick={closeImportModal}>
                    {t('accounts.cancel')}
                  </button>
                </div>
              </>
            ) : importMode === 'excel' ? (
              <>
                <h3 className="mb-md">{t('accounts.excelImportTitle')}</h3>
                <p className="text-sm text-secondary mb-md">
                  {t('accounts.excelHint')}
                </p>
                <div className="form-group">
                  <label className="form-label">{t('accounts.chooseExcel')}</label>
                  <input type="file" className="form-input" accept=".xlsx,.xls" disabled={importParsing} onChange={handleExcelUpload} />
                </div>
                {importFileName && <p className="text-sm text-secondary mb-md">{t('accounts.fileSelected', { name: importFileName })}</p>}
                {excelSheetNames.length > 1 && (
                  <div className="form-group">
                    <label className="form-label">{t('accounts.chooseSheet')}</label>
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
                  <button type="button" className="btn btn-secondary" onClick={() => setImportMode('text')}>
                    {t('accounts.switchToText')}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setImportMode(null)}>
                    {t('accounts.back')}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={closeImportModal}>
                    {t('accounts.cancel')}
                  </button>
                  {excelSheetNames.length > 1 && (
                    <button type="button" className="btn btn-primary" disabled={importParsing || !selectedExcelSheet} onClick={handleLoadSelectedExcelSheet}>
                      {importParsing ? t('accounts.parsing') : t('accounts.loadSheet')}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <h3 className="mb-md">{t('accounts.textImportTitle')}</h3>
                <p className="text-sm text-secondary mb-md">
                  {t('accounts.textHint')}
                </p>
                <textarea
                  className="form-input mb-md"
                  style={{ minHeight: '220px' }}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  disabled={importParsing}
                  placeholder={'teacher1@example.com,王老師,Password123,teacher\nadmin@example.com,管理員,Password123,admin'}
                />
                {importError && <div className="alert alert-danger mb-md">{importError}</div>}
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" onClick={() => setImportMode('excel')}>
                    {t('accounts.switchToExcel')}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => setImportMode(null)}>
                    {t('accounts.back')}
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={closeImportModal}>
                    {t('accounts.cancel')}
                  </button>
                  <button type="button" className="btn btn-primary" disabled={importParsing} onClick={handleTextPreview}>
                    {importParsing ? t('accounts.parsing') : t('accounts.preview')}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default TeacherAccounts;
