import { useEffect, useRef, useState, type ReactNode } from 'react';

export function DelayedStatus({ children }: { children: ReactNode }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 350);
    return () => window.clearTimeout(timer);
  }, []);
  return visible ? <>{children}</> : null;
}

type SwitchProps = {
  destination: 'Writing' | 'Speaking';
  locale: string;
  getToken: () => string | null;
  refresh?: () => Promise<unknown>;
};

export function PlatformButton({ destination, getToken, refresh, locale }: SwitchProps) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  const writing = destination === 'Writing';
  useEffect(() => {
    const reset = () => {
      request.current?.abort();
      request.current = null;
      setBusy(false);
    };
    window.addEventListener('pageshow', reset);
    return () => {
      window.removeEventListener('pageshow', reset);
      request.current?.abort();
    };
  }, []);

  async function switchPlatform() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setFailed(false);
    const timer = window.setTimeout(() => controller.abort(), 15000);
    async function exchange() {
      const token = getToken();
      if (!token) throw new Error();
      return fetch(writing ? '/api/auth/admin-switch' : '/speaking/api/auth/admin-switch', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        signal: controller.signal,
      });
    }
    try {
      let response = await exchange();
      if (response.status === 401 && refresh && await refresh()) response = await exchange();
      if (!response.ok) throw new Error();
      const session = await response.json();
      if (!session.accessToken || controller.signal.aborted || !getToken()) throw new Error();
      if (writing) {
        if (session.teacher?.role !== 'admin') throw new Error();
        localStorage.removeItem('studentToken');
        localStorage.removeItem('student');
        localStorage.setItem('teacher', JSON.stringify(session.teacher));
        localStorage.setItem('token', session.accessToken);
      }
      localStorage.setItem('outwise-admin-linked', '1');
      window.location.assign(writing ? '/teacher/overview' : '/speaking/teaching');
    } catch {
      request.current = null;
      setFailed(true);
    } finally {
      window.clearTimeout(timer);
      request.current = null;
      setBusy(false);
    }
  }

  return <>
    <button type="button" aria-pressed="false" aria-busy={busy} disabled={busy} onClick={() => void switchPlatform()}>
      {destination}{busy && <DelayedStatus>…</DelayedStatus>}
    </button>
    {failed && <span role="alert"><a href={writing ? '/speaking/writing/login' : '/speaking/login'}>
      {locale === 'en' ? 'Switch failed. Sign in' : locale === 'vi' ? 'Không thể chuyển. Đăng nhập' : '切換失敗，請重新登入'}
    </a></span>}
  </>;
}
