import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export default function WritingLoginRedirect() {
  const { search } = useLocation();
  useEffect(() => {
    const params = new URLSearchParams(search);
    params.set('platform', 'writing');
    window.location.replace(`/speaking/login?${params.toString()}`);
  }, [search]);
  return <p role="status">正在開啟登入頁 / Opening sign in…</p>;
}
