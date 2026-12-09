import { useState } from 'react';
import { teachersApi } from '../../api';
import PasswordInput from '../../components/PasswordInput';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';

const messages = {
  'zh-TW': {
    title: '開通老師平台資格', help: '選擇口說、寫作或兩者。兩個平台各自建立帳號與權限，登入仍然分開。',
    name: '老師姓名', email: 'Email 帳號', password: '初始密碼', writing: 'Writing 寫作', speaking: 'Speaking 口說',
    check: '檢查口說管理員登入', login: '開啟口說登入', ready: '口說管理員已驗證', required: '請先在口說端登入管理員，再回來檢查登入狀態。',
    choose: '請至少選擇一個平台。', create: '建立選取的平台帳號', retry: '重試未完成的平台', success: '已建立', failed: '未完成', pending: '尚未建立', next: '建立另一位老師',
    error: '建立失敗，請確認帳號是否已存在或稍後重試。', checking: '處理中…',
  },
  en: {
    title: 'Provision teacher access', help: 'Choose Writing, Speaking or both. Each platform creates an independent account and keeps its own sign-in and permissions.',
    name: 'Teacher name', email: 'Account email', password: 'Initial password', writing: 'Writing', speaking: 'Speaking',
    check: 'Check Speaking administrator session', login: 'Open Speaking sign-in', ready: 'Speaking administrator verified', required: 'Sign in as a Speaking administrator, then return here and check the session.',
    choose: 'Select at least one platform.', create: 'Create selected platform accounts', retry: 'Retry incomplete platforms', success: 'Created', failed: 'Incomplete', pending: 'Not created', next: 'Create another teacher',
    error: 'Creation failed. Check whether the account already exists or try again later.', checking: 'Working…',
  },
};
type Platform = 'writing' | 'speaking';
export function PlatformTeacherProvisioning({ onCreated }: { onCreated: () => void }) {
  const { locale } = useTeacherLocale();
  const m = messages[locale];
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [platforms, setPlatforms] = useState<Platform[]>(['writing']);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [results, setResults] = useState<Partial<Record<Platform, 'success' | 'failed'>>>({});
  const [speakingToken, setSpeakingToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [notice, setNotice] = useState('');
  const locked = Object.values(results).includes('success');
  const finished = platforms.length > 0 && platforms.every(platform => results[platform] === 'success');
  async function checkSpeaking() {
    const response = await fetch('/speaking/api/auth/refresh', { method: 'POST', credentials: 'include' });
    const session = response.ok && response.status !== 204 ? await response.json() : null;
    if (session?.user?.role !== 'ADMIN' || !session.accessToken) { setSpeakingToken(null); throw new Error(m.required); }
    setSpeakingToken(session.accessToken);
    return session.accessToken as string;
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (busy || !platforms.length) return;
    setBusy(true); setNotice('');
    try {
      // Verify each selected platform before starting so one login cannot grant access to the other.
      const token = platforms.includes('speaking') && results.speaking !== 'success' ? await checkSpeaking() : null;
      for (const platform of platforms) {
        if (results[platform] === 'success') continue;
        try {
          const body = { name: name.trim(), email: email.trim().toLowerCase(), password, provisionRequestId: requestId };
          if (platform === 'writing') await teachersApi.create({ ...body, role: 'teacher' });
          else {
            const response = await fetch('/speaking/api/account-security/accounts', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ ...body, role: 'TEACHER' }) });
            if (!response.ok) throw new Error(m.error);
          }
          setResults(previous => ({ ...previous, [platform]: 'success' }));
        } catch { setResults(previous => ({ ...previous, [platform]: 'failed' })); setNotice(m.error); }
      }
      onCreated();
    } catch (error) { setNotice(error instanceof Error ? error.message : m.error); }
    finally { setBusy(false); }
  }
  return <section className="card mb-lg" aria-labelledby="platform-provision-title">
    <h2 id="platform-provision-title">{m.title}</h2><p className="text-muted mb-md">{m.help}</p>
    <form onSubmit={submit} className="flex flex-col gap-md">
      <fieldset disabled={busy || locked} className="flex flex-wrap gap-md" style={{ border: 0, padding: 0, margin: 0 }}>
        <label className="form-group flex flex-col gap-xs">{m.name}<input className="form-input" autoComplete="name" required maxLength={100} value={name} onChange={event => setName(event.target.value)} /></label>
        <label className="form-group flex flex-col gap-xs">{m.email}<input className="form-input" type="email" autoComplete="off" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} /></label>
        <label className="form-group flex flex-col gap-xs">{m.password}<PasswordInput autoComplete="new-password" required minLength={8} maxLength={64} value={password} onChange={event => setPassword(event.target.value)} /></label>
        <div className="action-group">{(['writing', 'speaking'] as const).map(platform => <label key={platform}><input type="checkbox" checked={platforms.includes(platform)} onChange={event => setPlatforms(previous => event.target.checked ? [...previous, platform] : previous.filter(value => value !== platform))} /> {m[platform]}</label>)}</div>
      </fieldset>
      {platforms.includes('speaking') && <div className="action-group"><a href="/speaking/login" target="_blank" rel="noopener noreferrer">{m.login}</a><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setBusy(true); setNotice(''); void checkSpeaking().then(() => setNotice(m.ready)).catch(() => setNotice(m.required)).finally(() => setBusy(false)); }}>{m.check}</button>{speakingToken && <span>{m.ready}</span>}</div>}
      <ul>{platforms.map(platform => <li key={platform}>{m[platform]}: {results[platform] === 'success' ? m.success : results[platform] === 'failed' ? m.failed : m.pending}</li>)}</ul>
      {!platforms.length && <p role="status">{m.choose}</p>}
      {notice && <p role="status">{notice}</p>}
      <div className="action-group"><button className="btn btn-primary" type="submit" disabled={busy || !platforms.length || finished}>{busy ? m.checking : finished ? m.success : locked ? m.retry : m.create}</button>
        {finished && <button type="button" className="btn btn-secondary" onClick={() => { setName(''); setEmail(''); setPassword(''); setResults({}); setNotice(''); setRequestId(crypto.randomUUID()); }}>{m.next}</button>}</div>
    </form>
  </section>;
}
