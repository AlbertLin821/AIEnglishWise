import React, { useMemo, useState, useEffect, useRef } from 'react';
import { examsApi, classesApi } from '../../api';
import ResizableTableContainer from '../../components/ResizableTableContainer';
import ActionMenu from '../../components/ActionMenu';
import { getTeacherRole } from '../../utils/teacherRole';
import { CLASS_SORT_MODES, sortClassesByName, type ClassSortMode } from '../../utils/classSort';
import { QUESTION_TYPE_ORDER, type QuestionTypeKey } from '../../utils/examTypeInstructions';
import { getStudentString } from '../../i18n/studentMessages';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { useToast } from '../../components/ToastProvider';
import { useConfirm } from '../../components/ConfirmProvider';

const TYPE_INSTRUCTION_LABELS: Record<QuestionTypeKey, string> = {
  multiple_choice: '選擇題（單選）',
  multiple_selection: '選擇題（多選）',
  essay: '照片句子寫作題',
  general_paragraph_writing: '段落寫作',
  paragraph_writing: '圖表描述題',
  email_writing: 'Email 撰寫',
  academic_discussion: '學術討論題',
};

function buildTypeInstructionsPayload(source: Record<string, string>) {
  const result: Record<string, { zh: string }> = {};
  for (const [key, value] of Object.entries(source)) {
    const trimmed = String(value ?? '').trim();
    if (trimmed) result[key] = { zh: trimmed };
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function parseTypeInstructionsZh(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object') return {};
  const map: Record<string, string> = {};
  for (const key of QUESTION_TYPE_ORDER) {
    const entry = (input as Record<string, { zh?: string }>)[key];
    if (entry?.zh?.trim()) map[key] = entry.zh.trim();
  }
  return map;
}

function toDatetimeLocalValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toDatetimeLocalInput(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : toDatetimeLocalValue(parsed);
}

function toApiDatetime(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
}

const ExamManagement: React.FC = () => {
  const { t } = useTeacherLocale();
  const { notify } = useToast();
  const confirm = useConfirm();
  const role = getTeacherRole();
  const canManageExams = role === 'admin';
  const [exams, setExams] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [newExam, setNewExam] = useState<any>({
    title: '', instructions: '', classIds: [] as number[], difficulty: 'medium', kind: 'assessment', timeLimit: 30,
    startTime: '', endTime: '', typeInstructionsZh: {} as Record<string, string>,
  });
  const [editingExamId, setEditingExamId] = useState<number | null>(null);
  const [, setTick] = useState(0);
  const [classMenuOpen, setClassMenuOpen] = useState(false);
  const classMenuRef = useRef<HTMLDivElement>(null);
  const [saveSubmitting, setSaveSubmitting] = useState(false);
  const [examActionId, setExamActionId] = useState<number | null>(null);
  const [classSortMode, setClassSortMode] = useState<ClassSortMode>(() => {
    const saved = localStorage.getItem('examClassSortMode');
    return saved === 'nameDesc' || saved === 'createdDesc' || saved === 'createdAsc' ? saved : 'nameAsc';
  });
  const sortedClasses = useMemo(() => sortClassesByName(classes, classSortMode), [classes, classSortMode]);

  useEffect(() => {
    const interval = setInterval(() => setTick(t => t + 1), 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!classMenuOpen) return;
    const close = (e: MouseEvent) => {
      if (classMenuRef.current && !classMenuRef.current.contains(e.target as Node)) {
        setClassMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [classMenuOpen]);

  useEffect(() => {
    if (!showModal) setClassMenuOpen(false);
  }, [showModal]);

  useEffect(() => {
    localStorage.setItem('examClassSortMode', classSortMode);
  }, [classSortMode]);

  const toggleClassId = (id: number) => {
    setNewExam((prev: any) => {
      const ids = [...(prev.classIds as number[])];
      const i = ids.indexOf(id);
      if (i >= 0) ids.splice(i, 1);
      else ids.push(id);
      return { ...prev, classIds: ids };
    });
  };

  const fetchExams = async () => {
    try {
      const res = await examsApi.getAll();
      setExams(res.data);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const openCreateModal = () => {
    setEditingExamId(null);
    setNewExam({
      title: '', instructions: '', classIds: classes[0]?.id ? [classes[0].id] : [], difficulty: 'medium', kind: 'assessment', timeLimit: 30,
      startTime: '', endTime: '', typeInstructionsZh: {},
    });
    setShowModal(true);
  };

  const openEditModal = (exam: any) => {
    setEditingExamId(exam.id);
    const ids = exam.examClasses?.map((ec: { classId: number }) => ec.classId) ?? [];
    setNewExam({
      title: exam.title,
      instructions: exam.instructions ?? '',
      classIds: ids.length ? ids : (classes[0]?.id ? [classes[0].id] : []),
      difficulty: exam.difficulty || 'medium',
      kind: exam.kind || 'assessment',
      timeLimit: exam.timeLimit,
      startTime: toDatetimeLocalInput(exam.startTime),
      endTime: toDatetimeLocalInput(exam.endTime),
      typeInstructionsZh: parseTypeInstructionsZh(exam.typeInstructions),
    });
    setShowModal(true);
  };

  useEffect(() => {
    fetchExams();
    classesApi.getAll().then(res => {
      setClasses(res.data);
      if (res.data.length > 0) {
        setNewExam((prev: any) => ({
          ...prev,
          classIds: prev.classIds?.length ? prev.classIds : [res.data[0].id],
        }));
      }
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Logic: Deadline - Release Time >= Duration
    const start = new Date(newExam.startTime).getTime();
    const end = new Date(newExam.endTime).getTime();
    const limit = newExam.timeLimit * 60000;
    
    if (end - start < limit) {
      notify('發放時間到截止時間的間隔不應小於作答時間！', 'error');
      return;
    }

    if (!newExam.classIds?.length) {
      notify('請至少選擇一個適用班級', 'error');
      return;
    }

    const payload = {
      title: newExam.title,
      instructions: newExam.instructions,
      typeInstructions: buildTypeInstructionsPayload(newExam.typeInstructionsZh ?? {}),
      classIds: newExam.classIds as number[],
      difficulty: newExam.difficulty,
      kind: newExam.kind,
      timeLimit: newExam.timeLimit,
      startTime: toApiDatetime(newExam.startTime),
      endTime: toApiDatetime(newExam.endTime),
    };

    setSaveSubmitting(true);
    try {
      if (editingExamId) {
        await examsApi.update(editingExamId, payload);
      } else {
        await examsApi.create(payload);
      }
      setShowModal(false);
      fetchExams();
    } catch { notify(editingExamId ? '更新失敗' : '建立失敗', 'error'); }
    finally { setSaveSubmitting(false); }
  };

  const handleDelete = async (id: number) => {
    if (!(await confirm({
      message: '確認移除此考卷？學生已提交的成績與作答紀錄會保留在成績後台；考卷將自管理列表隱藏，且學生端不再顯示此測驗。',
      title: '移除考卷',
      confirmLabel: '移除',
      tone: 'danger',
    }))) return;
    try {
      await examsApi.delete(id);
      fetchExams();
    } catch { notify('刪除失敗', 'error'); }
  };

  const handleCopy = async (id: number) => {
    if (!(await confirm({
      message: '確認複製此考卷？系統會建立一份草稿，包含原考卷題目、圖片與適用班級。',
      confirmLabel: '複製',
    }))) return;
    try {
      setExamActionId(id);
      await examsApi.copy(id);
      await fetchExams();
    } catch (err: any) {
      const msg = err.response?.data?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || '複製考卷失敗', 'error');
    } finally {
      setExamActionId(null);
    }
  };

  return (
    <div>
      <div className="page-header">
        <h3>考卷管理</h3>
        {canManageExams && (
          <button className="btn btn-primary" onClick={openCreateModal}>+ 新增考卷</button>
        )}
      </div>

      <div className="card table-card">
        {loading ? <div className="spinner"></div> : (
          <ResizableTableContainer storageKey="exam-management-list">
            <table className="table">
              <thead>
                <tr>
                  <th>名稱</th>
                  <th>適用班級</th>
                  <th>狀態</th>
                  <th>難度</th>
                  <th>時限</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {exams.map(e => (
                  <tr key={e.id}>
                    <td>
                      <div className="exam-name-with-zone">
                        <b>{e.title}</b>
                        {e.kind === 'practice'
                          ? <span className="badge badge-primary">多元評量區</span>
                          : <span className="badge badge-secondary">寫作前後測驗區</span>}
                      </div>
                    </td>
                    <td className="cell-wrap-sm">
                      {sortClassesByName(
                        (e.examClasses ?? [])
                          .map((ec: { class?: { id?: number; name?: string } }) => ec.class)
                          .filter(Boolean),
                      )
                        .map((c) => c.name)
                        .filter(Boolean)
                        .join('、') || '—'}
                    </td>
                    <td>
                      {(() => {
                        if (e.status !== 'published') return <span className="badge badge-warning">草稿</span>;
                        const now = new Date().getTime();
                        const start = new Date(e.startTime).getTime();
                        const end = new Date(e.endTime).getTime();
                        if (now > end) return <span className="badge badge-danger">已結束</span>;
                        if (now < start) return <span className="badge badge-secondary">未開始</span>;
                        return <span className="badge badge-success">進行中</span>;
                      })()}
                    </td>
                    <td>{e.difficulty}</td>
                    <td>{e.timeLimit} 分</td>
                    <td className="action-cell">
                      <ActionMenu>
                        <button type="button" className="action-menu__item" onClick={() => window.location.href = `/teacher/questions?examId=${e.id}`}>題目管理</button>
                        {canManageExams && <button type="button" className="action-menu__item" onClick={() => openEditModal(e)}>設定</button>}
                        {canManageExams && (
                          <button type="button" className="action-menu__item" disabled={examActionId !== null} onClick={() => handleCopy(e.id)}>
                            {examActionId === e.id ? '複製中…' : '複製考卷'}
                          </button>
                        )}
                        {canManageExams && e.status === 'draft' && (
                          <button
                            type="button"
                            className="action-menu__item"
                            disabled={examActionId !== null}
                            onClick={async () => {
                              if (examActionId !== null) return;
                              setExamActionId(e.id);
                              try {
                                await examsApi.publish(e.id);
                                await fetchExams();
                              } catch {
                                notify('發放失敗', 'error');
                              } finally {
                                setExamActionId(null);
                              }
                            }}
                          >
                            {examActionId === e.id ? '發放中…' : '發放'}
                          </button>
                        )}
                        {canManageExams && e.status === 'published' && (
                          <button
                            type="button"
                            className="action-menu__item"
                            disabled={examActionId !== null}
                            onClick={async () => {
                              if (
                                !(await confirm({
                                  message:
                                    '確定取消發放？考卷將變回草稿，學生端將不顯示此測驗。僅在尚無任何學生進入考試時可執行。',
                                  confirmLabel: '取消發放',
                                  tone: 'danger',
                                }))
                              ) {
                                return;
                              }
                              if (examActionId !== null) return;
                              setExamActionId(e.id);
                              try {
                                await examsApi.unpublish(e.id);
                                await fetchExams();
                              } catch (err: unknown) {
                                const ax = err as { response?: { data?: { message?: unknown } } };
                                const m = ax.response?.data?.message;
                                notify(typeof m === 'string' ? m : '取消發放失敗', 'error');
                              } finally {
                                setExamActionId(null);
                              }
                            }}
                          >
                            {examActionId === e.id ? '處理中…' : '取消發放'}
                          </button>
                        )}
                        {canManageExams && <button type="button" className="action-menu__item action-menu__item--danger" onClick={() => handleDelete(e.id)}>刪除</button>}
                      </ActionMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ResizableTableContainer>
        )}
      </div>

      {canManageExams && showModal && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label={editingExamId ? '設定考卷' : '建立新考卷'}>
          <div className="card modal-card modal-card--md">
            <h3 className="mb-lg">{editingExamId ? '設定考卷' : '建立新考卷'}</h3>
            <form onSubmit={handleSave}>
              <div className="form-group">
                <label className="form-label">考卷標題</label>
                <input className="form-input" value={newExam.title} onChange={e => setNewExam({ ...newExam, title: e.target.value })} required />
              </div>
              <div className="form-group">
                <label className="form-label">考卷說明</label>
                <textarea
                  className="form-input"
                  rows={5}
                  placeholder="請輸入考卷目的、作答方式、注意事項。學生開始作答前會先看到這段說明。"
                  value={newExam.instructions}
                  onChange={e => setNewExam({ ...newExam, instructions: e.target.value })}
                />
              </div>
              <div className="form-grid mb-md">
                <div className="form-group w-full" ref={classMenuRef} style={{ position: 'relative' }}>
                  <label className="form-label">適用班級</label>
                  <button
                    type="button"
                    className="form-input dropdown-trigger"
                    onClick={() => setClassMenuOpen((o) => !o)}
                    aria-expanded={classMenuOpen}
                    aria-haspopup="listbox"
                  >
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        flex: 1,
                        color: newExam.classIds?.length ? 'var(--color-text)' : 'var(--color-text-light)',
                      }}
                    >
                      {newExam.classIds?.length
                        ? sortedClasses
                            .filter((c) => newExam.classIds.includes(c.id))
                            .map((c) => c.name)
                            .join('、')
                        : '點此選擇班級（可複選）'}
                    </span>
                    <span style={{ flexShrink: 0, fontSize: '0.75rem', color: 'var(--color-text-secondary)' }} aria-hidden>
                      {classMenuOpen ? '▲' : '▼'}
                    </span>
                  </button>
                  {classMenuOpen && (
                    <div
                      role="listbox"
                      aria-multiselectable
                      className="form-input dropdown-panel"
                      onMouseDown={(e) => e.preventDefault()}
                    >
                      <div className="flex justify-end mb-sm" onMouseDown={(e) => e.stopPropagation()}>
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
                      </div>
                      {sortedClasses.map((c) => {
                        const checked = newExam.classIds?.includes(c.id);
                        return (
                          <label
                            key={c.id}
                            className="flex items-center gap-sm"
                            style={{
                              padding: '6px 4px',
                              cursor: 'pointer',
                              borderRadius: 'var(--radius-sm)',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleClassId(c.id)}
                            />
                            <span className="text-sm">{c.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                  <p className="text-sm text-secondary mt-xs">已選 {newExam.classIds?.length ?? 0} 個班級</p>
                </div>
                <div className="form-group w-full">
                  <label className="form-label">難度</label>
                  <select className="form-input" value={newExam.difficulty} onChange={e => setNewExam({ ...newExam, difficulty: e.target.value })}>
                    <option value="easy">初級</option>
                    <option value="medium">中級</option>
                    <option value="hard">進階</option>
                  </select>
                </div>
                <div className="form-group w-full">
                  <label className="form-label">考卷區域</label>
                  <select className="form-input exam-zone-select" value={newExam.kind || 'assessment'} onChange={e => setNewExam({ ...newExam, kind: e.target.value })}>
                    <option value="assessment">寫作前後測驗區</option>
                    <option value="practice">多元評量區</option>
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">各題型作答說明（選填）</label>
                <p className="text-xs text-secondary mb-sm">留空則使用系統預設說明；學生會在開始前看到本卷實際出現的題型說明。</p>
                <div className="flex flex-col gap-md">
                  {QUESTION_TYPE_ORDER.map((typeKey) => (
                    <div key={typeKey}>
                      <label className="form-label text-sm">{TYPE_INSTRUCTION_LABELS[typeKey]}</label>
                      <textarea
                        className="form-input"
                        rows={3}
                        placeholder={getStudentString('zh-TW', `typeInstructions.${typeKey}`)}
                        value={newExam.typeInstructionsZh?.[typeKey] ?? ''}
                        onChange={(e) => setNewExam({
                          ...newExam,
                          typeInstructionsZh: {
                            ...(newExam.typeInstructionsZh ?? {}),
                            [typeKey]: e.target.value,
                          },
                        })}
                      />
                    </div>
                  ))}
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">作答時間 (分鐘)</label>
                <input
                  type="number"
                  min={1}
                  className="form-input"
                  value={newExam.timeLimit}
                  onChange={(e) => setNewExam({ ...newExam, timeLimit: Number(e.target.value) })}
                />
              </div>
              <div className="flex flex-col gap-md">
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">開放時間</label>
                  <input
                    type="datetime-local"
                    className="form-input"
                    value={newExam.startTime}
                    onChange={(e) => setNewExam({ ...newExam, startTime: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">截止時間</label>
                  <input type="datetime-local" className="form-input" value={newExam.endTime} onChange={e => setNewExam({ ...newExam, endTime: e.target.value })} required />
                </div>
              </div>
              <div className="modal-actions mt-lg">
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)} disabled={saveSubmitting}>取消</button>
                <button type="submit" className="btn btn-primary" disabled={saveSubmitting}>
                  {saveSubmitting ? '處理中…' : editingExamId ? '儲存變更' : '確認'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExamManagement;
