import { useState, useRef, useEffect, type ReactNode } from 'react';

import { StudentPasswordFields, StudentPasswords, newStudentPassword, validPassword, type StudentCredential } from './StudentPasswords.js';

export type StudentData = { account: string; schoolName: string; name: string };
type Student = StudentData & { id: string };
type Action = 'add' | 'edit' | 'import' | 'reset' | 'remove' | 'disable' | 'clear';
type Props = {
  locale: string;
  admin: boolean;
  speaking?: boolean;
  className: string;
  students: Student[];
  resetId?: string;
  focusId?: string;
  advancedImport?: () => void;
  onCloseReset?: () => void;
  save: (row: StudentData, id?: string, password?: string) => Promise<unknown>;
  reset: (ids: string[], passwords: string[]) => Promise<unknown>;
  remove: (id: string, permanent: boolean) => Promise<unknown>;
  clear: () => Promise<unknown>;
  importBatch: (students: (StudentData & { initialPassword: string })[]) => Promise<string[]>;
  readExcel: (file: File) => Promise<string[][]>;
  reload: () => void;
  history: (id: string) => ReactNode;
};

export function parseRoster(rows: string[][], speaking: boolean) {
  const seen = new Set<string>();
  const data: StudentData[] = [];
  for (const [i, raw] of rows.entries()) {
    const cells = raw.map((v) => v.trim());
    if (!cells.some(Boolean)) continue;
    if (
      !data.length &&
      /^(學號|student[ _-]?id|email|e-mail)$/i.test(cells[1] ?? '') &&
      /^(姓名|name)$/i.test(cells[2] ?? '')
    )
      continue;
    const schoolName = cells[0] ?? '';
    const account = speaking ? (cells[1] ?? '').toLowerCase() : (cells[1] ?? '');
    const name = cells[2] ?? '';
    if (
      !schoolName ||
      !name ||
      !account ||
      cells.slice(3).some(Boolean) ||
      seen.has(account) ||
      schoolName.length > 200 ||
      name.length > (speaking ? 80 : 128) ||
      (speaking
        ? account.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account)
        : account.length > 64 || /\s/.test(account))
    )
      throw new Error(String(i + 1));
    seen.add(account);
    data.push({ schoolName, account, name });
  }
  if (!data.length) throw new Error('1');
  return data;
}

export function StudentManager(p: Props) {
  const t = (zh: string, en: string, vi: string) => (p.locale === 'en' ? en : p.locale === 'vi' ? vi : zh);
  const empty = { name: '', schoolName: '', account: '' };
  const deepLink = p.students.find((s) => s.id === p.resetId);
  const [action, setAction] = useState<Action | null>(deepLink ? 'reset' : null);
  const [target, setTarget] = useState<Student | undefined>(deepLink);
  const [row, setRow] = useState<StudentData>(empty);
  const [selected, setSelected] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [issued, setIssued] = useState<StudentCredential[]>([]);
  const [acknowledged, setAcknowledged] = useState(false);
  const [preview, setPreview] = useState<StudentData[]>([]);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [filter, setFilter] = useState(() => p.students.find((s) => s.id === p.focusId)?.account ?? '');
  const [expanded, setExpanded] = useState<string>();
  const [settings, setSettings] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const labels = {
    add: t('新增學生', 'Add student', 'Thêm học sinh'),
    edit: t('編輯', 'Edit', 'Sửa'),
    import: t('匯入學生', 'Import students', 'Nhập học sinh'),
    reset: t('重設密碼', 'Reset password', 'Đặt lại mật khẩu'),
    remove: t('移出班級', 'Remove from class', 'Xóa khỏi lớp'),
    disable: t('停用帳號', 'Disable account', 'Vô hiệu hóa tài khoản'),
    clear: t('清空班級學生', 'Clear roster', 'Xóa danh sách lớp'),
  };
  const account = p.speaking ? 'Email' : t('學號', 'Student ID', 'Mã học sinh');
  const school = t('校名', 'School', 'Trường');
  const name = t('姓名', 'Name', 'Họ tên');
  const visible = p.students.filter((s) =>
    [s.account, s.name, s.schoolName].join(' ').toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const targets = target ? [target] : visible.filter((s) => selected.includes(s.id));
  const bulkReset = action === 'reset' && targets.length > 1;
  const isPassword = action === 'add' || (action === 'reset' && !bulkReset);
  const needsConfirmation = bulkReset || action === 'disable' || action === 'clear';
  const invalid = (isPassword && !validPassword(password, confirm)) || (needsConfirmation && !acknowledged);
  const destructive = action === 'disable' || action === 'clear' || action === 'remove';
  useEffect(() => {
    if (action) dialog.current?.showModal();
    else dialog.current?.close();
  }, [action]);
  function open(next: Action | null, student?: Student) {
    if (!next && p.resetId) p.onCloseReset?.();
    setPassword('');
    setAcknowledged(false);
    setConfirm('');
    setError('');
    setText('');
    setPreview([]);
    setTarget(student);
    setRow(student ? { name: student.name, account: student.account, schoolName: student.schoolName } : empty);
    if (next) setNotice('');
    setAction(next);
  }
  function parse(rows: string[][]) {
    setError('');
    try {
      setPreview(parseRoster(rows, !!p.speaking));
    } catch (e) {
      setError(
        t(
          '請檢查欄位或重複帳號，行號 ',
          'Check columns or duplicate account on row ',
          'Kiểm tra cột hoặc tài khoản trùng ở dòng ',
        ) + (e as Error).message,
      );
    }
  }
  async function read(file: File) {
    setError('');
    setBusy(true);
    setText('');
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error();
      if (/\.txt$/i.test(file.name))
        setText(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
      else if (/\.xlsx?$/i.test(file.name)) parse(await p.readExcel(file));
      else throw new Error();
    } catch {
      setError(
        t(
          '請選取 5 MB 以內的 UTF-8 TXT 或 Excel。',
          'Select a UTF-8 TXT or Excel file up to 5 MB.',
          'Chọn TXT UTF-8 hoặc Excel tối đa 5 MB.',
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (busy || !action || invalid) return;
    if (action === 'import' && !preview.length) {
      parse(text.split(/\r?\n/).map((line) => (line.includes('\t') ? line.split('\t') : line.trim().split(/\s+/))));
      return;
    }
    setBusy(true);
    setError('');
    let imported = 0;
    const credentials: StudentCredential[] = [];
    try {
      if (action === 'add' || action === 'edit')
        await p.save(
          { name: row.name.trim(), schoolName: row.schoolName.trim(), account: row.account.trim() },
          target?.id,
          password || undefined,
        );
      else if (action === 'reset' && !targets.length) return;
      else if (action === 'reset') {
        const passwords = targets.map(() => bulkReset ? newStudentPassword() : password);
        await p.reset(targets.map((s) => s.id), passwords);
        if (bulkReset) {
          targets.forEach((student, i) => credentials.push({ account: student.account, password: passwords[i]! }));
        }
      } else if (action === 'clear') await p.clear();
      else if (action === 'import') {
        for (let i = 0; i < preview.length; i += 20) {
          const batch = preview.slice(i, i + 20).map((student) => ({
            ...student, initialPassword: newStudentPassword(),
          }));
          const created = new Set(await p.importBatch(batch));
          for (const { account, initialPassword } of batch) {
            if (created.has(account)) credentials.push({ account, password: initialPassword });
          }
          imported += batch.length;
        }
      } else await p.remove(target!.id, action === 'disable');
      setNotice(labels[action] + t('完成', ' completed', ' thành công') + (imported ? ' · ' + imported : ''));
      open(null);
      setSelected([]);
      setFilter('');
      if (!credentials.length) p.reload();
    } catch {
      if (imported) {
        setPreview(preview.slice(imported));
        if (!credentials.length) p.reload();
      }
      setError(
        (imported ? t('已匯入 ', 'Imported ', 'Đã nhập ') + imported + ' · ' : '') +
          t(
            '未完成，請檢查帳號、班級和權限後重試。',
            'Check the account, class and permissions, then retry.',
            'Kiểm tra tài khoản, lớp và quyền rồi thử lại.',
          ),
      );
    } finally {
      if (credentials.length) setIssued(credentials);
      setBusy(false);
    }
  }
  return (
    <div className="student-manager">
      {issued.length > 0 && (
        <StudentPasswords locale={p.locale} issued={issued} onClose={() => {
          setIssued([]);
          if (!action) p.reload();
        }} />
      )}
      <div className="sm-tools">
        <button className="sm-primary" onClick={() => open('add')}>
          {labels.add}
        </button>
        {p.admin && <button onClick={() => open('import')}>{labels.import}</button>}
        <button type="button" aria-expanded={settings} onClick={() => setSettings(!settings)}>
          {t('名單設定', 'Roster settings', 'Cài đặt danh sách')}
        </button>
      </div>
      {settings && (
        <div className="sm-tools sm-settings">
          <button disabled={!p.students.length} className="sm-danger" onClick={() => open('clear')}>
            {labels.clear}
          </button>
          <span>
            {t(
              '僅移出本班，保留帳號與歷程。',
              'Unenroll only. Accounts and history are kept.',
              'Chỉ xóa khỏi lớp này. Giữ tài khoản và lịch sử.',
            )}
          </span>
        </div>
      )}
      <label>
        {t('搜尋學生', 'Find students', 'Tìm học sinh')}
        <input
          type="search"
          placeholder={[account, name, school].join(' / ')}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setSelected([]);
            setExpanded(undefined);
          }}
        />
      </label>
      {!!selected.length && (
        <div className="sm-tools sm-batch">
          <button disabled={!targets.length} onClick={() => open('reset')}>
            {t('批次重設密碼', 'Reset passwords', 'Đặt lại hàng loạt')} ({selected.length}/50)
          </button>
          <button onClick={() => setSelected([])}>{t('取消選取', 'Clear selection', 'Bỏ chọn')}</button>
          <small>
            {t('變更搜尋會清除勾選', 'Changing search clears the selection', 'Tìm kiếm mới sẽ bỏ chọn')}
          </small>
        </div>
      )}
      <div role="status">{notice}</div>
      {!visible.length ? (
        <p>
          {t(
            '沒有符合的學生，請新增學生或調整搜尋條件。',
            'No students found. Add a student or change the search.',
            'Không tìm thấy. Thêm học sinh hoặc đổi tìm kiếm.',
          )}
        </p>
      ) : (
        <div className="sm-roster">
          <table>
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label={t('選取前 50 位', 'Select first 50', 'Chọn 50 học sinh đầu')}
                    checked={visible.slice(0, 50).every((s) => selected.includes(s.id))}
                    onChange={(e) => setSelected(e.target.checked ? visible.slice(0, 50).map((s) => s.id) : [])}
                  />
                </th>
                <th>
                  {name} / {account}
                </th>
                <th>{school}</th>
                <th>{t('操作', 'Actions', 'Thao tác')}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((s) => (
                <tr key={s.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={s.account}
                      checked={selected.includes(s.id)}
                      disabled={selected.length >= 50 && !selected.includes(s.id)}
                      onChange={(e) =>
                        setSelected(e.target.checked ? [...selected, s.id] : selected.filter((id) => id !== s.id))
                      }
                    />
                  </td>
                  <td>
                    <strong>{s.name}</strong>
                    <small>{s.account}</small>
                  </td>
                  <td>{s.schoolName}</td>
                  <td>
                    <div className="sm-tools">
                      <button onClick={() => open('reset', s)}>{labels.reset}</button>
                      <button
                        type="button"
                        aria-expanded={expanded === s.id}
                        onClick={() => setExpanded(expanded === s.id ? undefined : s.id)}
                      >
                        {t('更多', 'More', 'Thêm')}
                      </button>
                    </div>
                    {expanded === s.id && (
                      <div className="sm-tools sm-secondary">
                        <button onClick={() => open('edit', s)}>{labels.edit}</button>
                        {p.history(s.id)}
                        <button className="sm-danger" onClick={() => open('remove', s)}>
                          {labels.remove}
                        </button>
                        {p.admin && (
                          <button className="sm-danger" onClick={() => open('disable', s)}>
                            {labels.disable}
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="sm-title"
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) open(null);
        }}
      >
        {action && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <h2 id="sm-title">
              {labels[action]} · {p.className}
            </h2>
            <fieldset disabled={busy}>
              {(action === 'add' || action === 'edit') && (
                <>
                  <label>
                    {account} *
                    <input
                      placeholder={p.speaking ? 'student@example.org' : 'S001'}
                      pattern={p.speaking ? undefined : '\\S+'}
                      type={p.speaking ? 'email' : 'text'}
                      required
                      autoComplete="off"
                      maxLength={p.speaking ? 254 : 64}
                      disabled={!!target}
                      value={row.account}
                      onChange={(e) => setRow({ ...row, account: e.target.value })}
                    />
                  </label>
                  <label>
                    {name} *
                    <input
                      required
                      maxLength={p.speaking ? 80 : 128}
                      value={row.name}
                      onChange={(e) => setRow({ ...row, name: e.target.value })}
                    />
                  </label>
                  <label>
                    {school} *
                    <input
                      required
                      maxLength={200}
                      value={row.schoolName}
                      onChange={(e) => setRow({ ...row, schoolName: e.target.value })}
                    />
                  </label>
                </>
              )}
              {action === 'import' &&
                (!preview.length ? (
                  <>
                    {p.advancedImport && (
                      <button
                        type="button"
                        onClick={() => {
                          open(null);
                          p.advancedImport?.();
                        }}
                      >
                        {t(
                          '進階匯入與工作表選擇',
                          'Advanced import and sheet selection',
                          'Nhập nâng cao và chọn trang tính',
                        )}
                      </button>
                    )}
                    <p>{[school, account, name].join(' → ')}</p>
                    <p><strong>{t('範例', 'Example', 'Ví dụ')}</strong> <code>School {p.speaking ? 'student@example.org' : 'S001'} Alex</code></p>
                    <p>
                      {t(
                        '每行一位，以空格或 Tab 分隔。含空格的名稱請用 Tab。Excel 讀取第一張工作表。',
                        'One per line. Use tabs for names with spaces. Excel reads the first sheet.',
                        'Mỗi dòng một học sinh. Dùng Tab nếu tên có khoảng trắng. Excel đọc trang đầu.',
                      )}
                    </p>
                    <label>
                      Excel / TXT (UTF-8)
                      <input
                        type="file"
                        accept=".xlsx,.xls,.txt"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void read(f);
                        }}
                      />
                    </label>
                    <label>
                      {t('貼上名單', 'Paste roster', 'Dán danh sách')}
                      <textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} />
                    </label>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setPreview([]);
                        setError('');
                      }}
                    >
                      {t('返回編輯', 'Back to edit', 'Quay lại')}
                    </button>
                    <div className="sm-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>{school}</th>
                            <th>{account}</th>
                            <th>{name}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {preview.map((s) => (
                            <tr key={s.account}>
                              <td>{s.schoolName}</td>
                              <td>{s.account}</td>
                              <td>{s.name}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ))}
              {(action === 'reset' || destructive) && (
                <p>
                  {action === 'clear'
                    ? t(
                        '將移出 ' + p.students.length + ' 位學生',
                        'Unenroll ' + p.students.length + ' students',
                        'Xóa ' + p.students.length + ' học sinh khỏi lớp',
                      )
                    : targets.map((s) => s.name + ' (' + s.account + ')').join('、')}
                </p>
              )}
              {action === 'reset' && (
                <p>
                  {t(
                    '會變更這些學生在本平台所有班級的密碼，舊登入將失效。',
                    'This changes passwords across all classes on this platform and ends previous sessions.',
                    'Đổi mật khẩu cho tất cả lớp trên nền tảng này và kết thúc phiên cũ.',
                  )}
                </p>
              )}
              {isPassword && (
                <StudentPasswordFields locale={p.locale} initial={action === 'add'}
                  password={password} confirm={confirm} setPassword={setPassword} setConfirm={setConfirm} />
              )}
              {(action === 'add' || (action === 'import' && !!preview.length)) && (
                <p>{t('既有帳號保留原密碼。', 'Existing passwords stay unchanged.', 'Tài khoản hiện có giữ nguyên mật khẩu.')}</p>
              )}
              {((action === 'import' && !!preview.length) || bulkReset) && (
                <p>{t(
                  '系統會為每個新建或重設的帳號產生不同密碼。完成後請逐一查看，私下交給學生本人。',
                  'Each new or reset account gets a different password. View them individually and give each student theirs privately.',
                  'Mỗi tài khoản mới hoặc được đặt lại sẽ có mật khẩu riêng. Xem và gửi riêng cho từng học sinh.',
                )}</p>
              )}
              {destructive && (
                <p>
                  {action === 'disable'
                    ? t(
                        '將停用所有班級登入資格，保留學習歷程。',
                        'Access to all classes will end. History is retained.',
                        'Ngừng truy cập mọi lớp. Giữ lịch sử.',
                      )
                    : t(
                        '僅移出本班，保留帳號及學習歷程。',
                        'Only this enrollment is removed. Accounts and history are retained.',
                        'Chỉ xóa khỏi lớp này. Giữ tài khoản và lịch sử.',
                      )}
                </p>
              )}
              {needsConfirmation && (
                <label>
                  <input type="checkbox" required checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
                  {t('已確認受影響的學生和操作結果', 'I checked the affected students and consequences', 'Tôi đã kiểm tra học sinh bị ảnh hưởng và hậu quả')}
                </label>
              )}
              {error && <p role="alert">{error}</p>}
              <div className="sm-tools">
                <button type="button" onClick={() => open(null)}>
                  {t('取消', 'Cancel', 'Hủy')}
                </button>
                <button
                  className={destructive || bulkReset ? 'sm-danger' : 'sm-primary'}
                  type="submit"
                  disabled={invalid || busy || (action === 'reset' && !targets.length)}
                >
                  {busy
                    ? t('處理中…', 'Working…', 'Đang xử lý…')
                    : action === 'import'
                      ? preview.length
                        ? t('確認匯入', 'Confirm import', 'Xác nhận nhập') + ' (' + preview.length + ')'
                        : t('檢視資料', 'Preview', 'Xem trước')
                      : destructive || bulkReset
                        ? labels[action]
                        : t('儲存', 'Save', 'Lưu')}
                </button>
              </div>
            </fieldset>
          </form>
        )}
      </dialog>
    </div>
  );
}
