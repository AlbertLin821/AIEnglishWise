import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StaffEmpty } from '../StaffPatterns.js';

/**
 * Hosts the outcome dashboard (public/outcomes) in a frame, so its own scripts never touch the app.
 * The host fetches the data with the signed-in account and hands it over by postMessage.
 *
 * The frame has no scroll bar of its own: the page inside reports the height of its content
 * ("aew-height") and the frame takes it, so only the staff page scrolls. Styles: class-report.css.
 */
const STORE = 'aew-outcomes-path:';
const TOP_BAR = 56;

function practiceCount(data: unknown): number {
  const schools = (data as { schools?: { teachers?: { classes?: { practices?: unknown[] }[] }[] }[] } | null)?.schools ?? [];
  let count = 0;
  for (const school of schools) for (const teacher of school.teachers ?? []) for (const room of teacher.classes ?? []) count += room.practices?.length ?? 0;
  return count;
}

export function OutcomesFrame({ load, onReport, src = '/outcomes/index.html', emptyAction }: {
  load: () => Promise<unknown>;
  onReport: (classId: string, examId: string) => void;
  src?: string;
  /** The button of the empty state, for example a link to the exam list. */
  emptyAction?: ReactNode;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [data, setData] = useState<unknown>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [height, setHeight] = useState(0);
  const ready = useRef(false);
  const path = useRef('');
  const store = STORE + (typeof window === 'undefined' ? '' : window.location.pathname);
  // Coming back from a class report, open the practice the report was started from.
  const [start] = useState(() => {
    try {
      const saved = window.sessionStorage.getItem(store) ?? '';
      return /^#[stcp=&\d]+$/.test(saved) ? saved : '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    // Used once: a later visit from the menu starts at the overview again.
    try { window.sessionStorage.removeItem(store); } catch { /* nothing stored */ }
  }, [store]);

  useEffect(() => {
    let live = true;
    setError('');
    load().then((d) => live && setData(d)).catch((e) => live && setError(e?.response?.data?.message || e?.message || '請檢查網路後再試一次。'));
    return () => { live = false; };
  }, [load, attempt]);

  useEffect(() => {
    path.current = start;
  }, [start]);

  useEffect(() => {
    const send = () => { if (ready.current && data) frame.current?.contentWindow?.postMessage({ type: 'aew-data', data }, location.origin); };
    const onMessage = (event: MessageEvent) => {
      const element = frame.current;
      if (event.origin !== location.origin || !element || event.source !== element.contentWindow) return;
      const message = event.data ?? {};
      if (message.type === 'aew-ready') { ready.current = true; send(); }
      if (message.type === 'aew-height' && Number(message.height) > 0) setHeight(Math.ceil(Number(message.height)));
      if (message.type === 'aew-path') path.current = String(message.hash ?? '');
      if (message.type === 'aew-scroll') {
        // The frame cannot scroll the page it sits in: after a drill-down (top 0) go back to the top
        // of the page, after a page change of the student list bring the list back into view.
        const top = Number(message.top) || 0;
        const box = element.getBoundingClientRect();
        if (!top) { if (box.top < TOP_BAR) window.scrollTo({ top: 0 }); return; }
        const delta = box.top + top - TOP_BAR - 16;
        if (delta < 0) window.scrollBy({ top: delta });
      }
      if (message.type === 'aew-report') {
        try { if (path.current) window.sessionStorage.setItem(store, path.current); } catch { /* private mode: the dashboard opens at its start */ }
        onReport(String(message.classId), String(message.examId));
      }
    };
    window.addEventListener('message', onMessage);
    send();
    return () => window.removeEventListener('message', onMessage);
  }, [data, onReport, store]);

  if (error) {
    return (
      <div className="staff-error" role="alert">
        <p className="staff-error__title">學習成果讀取失敗</p>
        <p className="staff-error__text">{error}</p>
        <button type="button" className="staff-btn" onClick={() => setAttempt((n) => n + 1)}>重新載入</button>
      </div>
    );
  }
  if (data && practiceCount(data) === 0) {
    return (
      <StaffEmpty
        title="還沒有學習成果"
        description="發布練習卷並有學生完成後，這裡會顯示前後測進步、CEFR 等級變化與四項向度。"
        action={emptyAction}
      />
    );
  }
  return (
    <div className="outcomes-host">
      {!data && <div className="staff-loading" role="status"><span className="staff-spinner" />正在整理學習成果</div>}
      <iframe
        ref={frame}
        src={src + start}
        title="學習成果"
        className="outcomes-frame"
        scrolling="no"
        hidden={!data}
        style={height ? { height } : undefined}
      />
    </div>
  );
}
