import { useEffect, useRef, useState } from 'react';

/**
 * Hosts the outcome dashboard (public/outcomes) in a frame, so its own styles never touch the app.
 * The host fetches the data with the signed-in account and hands it over by postMessage.
 */
export function OutcomesFrame({ load, onReport, src = '/outcomes/index.html' }: {
  load: () => Promise<unknown>;
  onReport: (classId: string, examId: string) => void;
  src?: string;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [data, setData] = useState<unknown>(null);
  const [error, setError] = useState('');
  const ready = useRef(false);

  useEffect(() => {
    let live = true;
    load().then((d) => live && setData(d)).catch((e) => live && setError(e?.response?.data?.message || '學習成果載入失敗，請重新整理。'));
    return () => { live = false; };
  }, [load]);

  useEffect(() => {
    const send = () => { if (ready.current && data) frame.current?.contentWindow?.postMessage({ type: 'aew-data', data }, location.origin); };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
      if (event.data?.type === 'aew-ready') { ready.current = true; send(); }
      if (event.data?.type === 'aew-report') onReport(String(event.data.classId), String(event.data.examId));
    };
    window.addEventListener('message', onMessage);
    send();
    return () => window.removeEventListener('message', onMessage);
  }, [data, onReport]);

  if (error) return <p role="alert" style={{ color: '#b42318', padding: 24 }}>{error}</p>;
  return (
    <div style={{ position: 'relative' }}>
      {!data && <p role="status" style={{ padding: 24, color: '#45526b' }}>正在整理學習成果…</p>}
      <iframe
        ref={frame}
        src={src}
        title="學習成果儀表板"
        style={{ width: '100%', height: 'calc(100vh - 140px)', minHeight: 640, border: 0, borderRadius: 16, background: '#fff', display: data ? 'block' : 'none' }}
      />
    </div>
  );
}
