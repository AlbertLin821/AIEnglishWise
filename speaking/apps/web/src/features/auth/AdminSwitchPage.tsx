import { useEffect, useState } from 'react';
import { getAccessToken } from '../../lib/api';
import { useLocale } from '../../lib/locale';
import { useSession } from '../../lib/session';
import { PublicAuthLayout } from './PublicAuthLayout';

export function AdminSwitchPage({ writing }: { writing: boolean }) {
  const status = useSession(state => state.status);
  const locale = useLocale(state => state.locale);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (status === 'loading') return;
    const controller = new AbortController();
    async function exchange() {
      const token = writing ? getAccessToken() : localStorage.getItem('token');
      if (!token) throw new Error();
      const response = await fetch(writing ? '/api/auth/admin-switch' : '/speaking/api/auth/admin-switch', {
        method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      const session = await response.json();
      if (controller.signal.aborted) return;
      if (writing) {
        localStorage.removeItem('studentToken');
        localStorage.removeItem('student');
        localStorage.setItem('teacher', JSON.stringify(session.teacher));
        localStorage.setItem('token', session.accessToken);
      }
      localStorage.setItem('outwise-admin-linked', '1');
      window.location.replace(writing ? '/teacher/overview' : '/speaking/teaching');
    }
    void exchange().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [status, writing]);
  const copy = locale === 'en' ? ['Switching platforms', 'Unable to switch. Check that both accounts have administrator access.', 'Sign in']
    : locale === 'vi' ? ['Chuyển nền tảng', 'Không thể chuyển. Hãy kiểm tra quyền quản trị ở cả hai nền tảng.', 'Đăng nhập']
    : ['切換管理平台', '無法切換，請確認兩站都有對應的管理員帳號，或重新登入。', '前往登入'];
  return <PublicAuthLayout section={writing ? 'Writing' : 'Speaking'}><h1>{copy[0]}</h1>
    {failed && <><p role="alert">{copy[1]}</p><a className="text-brand underline" href={writing ? '/speaking/writing/login' : '/speaking/login'}>{copy[2]}</a></>}
  </PublicAuthLayout>;
}
