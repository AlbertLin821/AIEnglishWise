import { useState } from 'react';
import { teachersApi } from '../../api';
import PasswordInput from '../../components/PasswordInput';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';

type Platform = 'writing' | 'speaking';
type Account = { name: string; email: string; role: 'teacher' | 'admin' };
type Result = 'success' | 'duplicate' | 'failed' | 'pendingRole';

export function PlatformTeacherProvisioning({ existing, onCreated, onClose }: {
  existing?: Account;
  onCreated: () => void;
  onClose: () => void;
}) {
  const { locale, t } = useTeacherLocale();
  const en = locale === 'en';
  const title = existing ? (en ? 'Enable Speaking' : '開通口說') : t('accounts.createAccount');
  const labels = { writing: en ? 'Writing' : '寫作', speaking: en ? 'Speaking' : '口說' };
  const status = {
    success: en ? 'Enabled' : '已開通',
    duplicate: en ? 'Email already in use. Existing account unchanged.' : '此 Email 已使用，未變更既有帳號。',
    failed: en ? 'Could not confirm creation. Check the details and retry.' : '未能確認開通結果，請檢查資料後重試。',
    pendingRole: en ? 'Account created. Retry to confirm administrator access.' : '帳號已建立，管理員權限尚未確認，請重試。',
  };
  const [name, setName] = useState(existing?.name ?? '');
  const [email, setEmail] = useState(existing?.email ?? '');
  const [role, setRole] = useState<Account['role']>(existing?.role ?? 'teacher');
  const [password, setPassword] = useState('');
  const [platforms, setPlatforms] = useState<Platform[]>(existing ? ['speaking'] : ['writing']);
  const [requestId] = useState(() => crypto.randomUUID());
  const [results, setResults] = useState<Partial<Record<Platform, Result>>>({});
  const [busy, setBusy] = useState(false);
  const [loginRequired, setLoginRequired] = useState(false);
  const locked = Object.values(results).some(result => result === 'success' || result === 'pendingRole');
  const finished = platforms.length > 0 && platforms.every(platform => results[platform] === 'success');

  const tooLong = platforms.includes('speaking') && new TextEncoder().encode(password).length > 72;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || tooLong || finished || !platforms.length) return;
    setBusy(true);
    setLoginRequired(false);
    const body = { name: name.trim(), email: email.trim().toLowerCase(), password, provisionRequestId: requestId };
    try {
      let token = '';
      if (platforms.includes('speaking') && results.speaking !== 'success') {
        // The Writing admin token is the account center token, which Speaking accepts too.
        const saved = localStorage.getItem('token');
        let admin: { role?: string } | null = null;
        try { admin = JSON.parse(localStorage.getItem('teacher') ?? 'null'); } catch { /* treated as signed out */ }
        if (!saved || admin?.role !== 'admin') {
          setLoginRequired(true);
          return;
        }
        token = saved;
      }
      const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
      for (const platform of platforms) {
        if (results[platform] === 'success') continue;
        let result: Result = 'failed';
        try {
          if (platform === 'writing') {
            await teachersApi.create({ ...body, role });
            result = 'success';
            onCreated();
          } else {
            const response = await fetch('/speaking/api/account-security/accounts', {
              method: 'POST', headers, body: JSON.stringify({ ...body, role: 'TEACHER' }),
            });
            if (response.status === 409) result = 'duplicate';
            if (response.ok) {
              const created = await response.json();
              // Only promote a newly created or idempotently replayed account.
              if (created.id && created.email === body.email && created.role === 'TEACHER') {
                if (role === 'admin') {
                  result = 'pendingRole';
                  const update = await fetch('/speaking/api/teaching/roles', {
                    method: 'PATCH', headers, body: JSON.stringify({ email: body.email, role: 'ADMIN' }),
                  });
                  const updated = update.ok && await update.json();
                  if (updated.id === created.id && updated.role === 'ADMIN') result = 'success';
                } else result = 'success';
              }
            }
          }
        } catch (error) {
          if ((error as { response?: { status?: number } }).response?.status === 409) result = 'duplicate';
        }
        setResults(previous => ({ ...previous, [platform]: result }));
      }
    } catch {
      setLoginRequired(true);
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="platform-provision-title">
    <div className="card modal-card modal-card--sm">
      <h3 className="mb-lg" id="platform-provision-title">{title}</h3>
      <form onSubmit={submit} className="flex flex-col gap-md">
        <fieldset disabled={busy || locked} className="flex flex-col gap-md" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          {existing ? <p style={{ overflowWrap: 'anywhere' }}>{name} · {email}<br />{labels.writing} · {status.success}</p> : <>
            <label className="form-group flex flex-col gap-xs">{en ? 'Name' : '姓名'}
              <input className="form-input" required maxLength={80} value={name} onChange={e => setName(e.target.value)} />
            </label>
            <label className="form-group flex flex-col gap-xs">Email
              <input className="form-input" type="email" autoComplete="off" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} />
            </label>
          </>}
          <label className="form-group flex flex-col gap-xs">{t('accounts.role')}
            <select className="form-input" value={role} disabled={!!existing} onChange={e => setRole(e.target.value === 'admin' ? 'admin' : 'teacher')}>
              <option value="teacher">{en ? 'Teacher' : '老師'}</option>
              <option value="admin">{t('accounts.roles.admin')}</option>
            </select>
          </label>
          {!existing && <div className="action-group">
            <span>{en ? 'Platforms' : '開通平台'}</span>
            {(['writing', 'speaking'] as const).map(platform => <label key={platform}>
              <input type="checkbox" checked={platforms.includes(platform)} onChange={e => {
                setPlatforms(e.target.checked ? [...platforms, platform] : platforms.filter(p => p !== platform));
                setLoginRequired(false);
                setResults({});
              }} /> {labels[platform]}
            </label>)}
          </div>}
          <label className="form-group flex flex-col gap-xs">{en ? 'Initial password' : '初始密碼'}
            <PasswordInput autoComplete="new-password" required minLength={8} maxLength={64} placeholder={en ? 'At least 8 characters' : '至少 8 個字元'} value={password} onChange={e => setPassword(e.target.value)} />
          </label>
        </fieldset>
        {platforms.includes('speaking') && <small>{en ? 'Manage Speaking accounts in Speaking. Existing passwords and roles are preserved.' : '口說帳號請在口說平台管理。既有帳號的密碼與角色會保留。'}</small>}
        {tooLong && <p role="alert">{en ? 'Speaking passwords must be at most 72 bytes.' : '口說密碼不可超過 72 位元組，請縮短密碼。'}</p>}
        {loginRequired && <p role="alert"><a href="/speaking/login" target="_blank" rel="noopener noreferrer">{en ? 'Sign in as a Speaking administrator' : '登入口說管理員帳號'}</a>{en ? ', then retry here.' : '後，請回來重試。'}</p>}
        <div role="status">{platforms.map(p => results[p] && <p key={p}>{labels[p]} · {status[results[p]!]}</p>)}</div>
        <div className="action-group" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>{finished ? (en ? 'Done' : '完成') : t('accounts.cancel')}</button>
          {!finished && <button className="btn btn-primary" type="submit" disabled={busy || tooLong || !platforms.length || !name.trim()}>
            {busy ? (en ? 'Working…' : '處理中…') : locked ? (en ? 'Retry' : '重試未完成的平台') : existing ? (en ? 'Enable' : '開通') : t('accounts.create')}
          </button>}
        </div>
      </form>
    </div>
  </div>;
}
