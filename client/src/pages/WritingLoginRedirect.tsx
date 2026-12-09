import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export default function WritingLoginRedirect() {
  const { search } = useLocation();
  useEffect(() => {
    window.location.replace(`/speaking/writing/login${search}`);
  }, [search]);
  return <p role="status">正在開啟登入頁 / Opening sign in…</p>;
}
