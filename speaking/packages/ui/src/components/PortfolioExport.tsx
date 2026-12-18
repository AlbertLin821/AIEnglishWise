import { useId, useRef, useState } from 'react';
import { portfolioDocument, PORTFOLIO_LABELS, type PortfolioData } from '@speakingwise/shared';

export function PortfolioExport({ locale, load, assetBase, identifier }: { identifier?: string; assetBase?: string; locale: keyof typeof PORTFOLIO_LABELS; load: (query: string) => Promise<PortfolioData> }) {
  const t = PORTFOLIO_LABELS[locale], id = useId(), frame = useRef<HTMLIFrameElement>(null);
  const [from, setFrom] = useState(''), [to, setTo] = useState(''), [mode, setMode] = useState('all'), [examId, setExamId] = useState('');
  const [data, setData] = useState<PortfolioData | null>(null), [busy, setBusy] = useState(false), [ready, setReady] = useState(false), [error, setError] = useState('');
  const [assessments, setAssessments] = useState<Array<{ id: string; title: string }>>([]);
  function change(setter: (value: string) => void, value: string) { setter(value); setData(null); setReady(false); setError(''); }
  async function preview() {
    if (busy) return;
    setBusy(true); setError(''); setData(null); setReady(false);
    try {
      const result = await load(new URLSearchParams({ mode, ...(from ? { from } : {}), ...(to ? { to } : {}), ...(examId ? { examId } : {}) }).toString());
      setData(result);
      if (!examId) setAssessments([...new Map(result.items.filter(item => item.assessmentId).map(item => [item.assessmentId!, { id: item.assessmentId!, title: item.assessmentTitle ?? item.title }])).values()]);
    } catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)); }
    finally { setBusy(false); }
  }
  return <details className="outwise-portfolio">
    <style>{`
      .outwise-portfolio { min-width: 0; color: var(--color-text-primary,var(--color-text)); border: 1px solid var(--color-border); border-radius: var(--radius-element,6px); padding: 16px; }
      .outwise-portfolio summary { cursor: pointer; min-height: 44px; padding: 10px 0; font-weight: 600; }
      .outwise-portfolio[open] > summary { float: inline-start; margin-inline-end: 12px; max-width: calc(50% - 6px); }
      .outwise-portfolio .portfolio-fields { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%, 10rem),1fr)); gap: 16px; align-items: end; margin-block: 16px; }
      .outwise-portfolio label { display: flex; flex-direction: column; gap: 6px; font-size: 14px; min-width: 0; }
      .outwise-portfolio :is(input,select,button) { font: inherit; min-width: 0; min-height: 44px; padding: 8px 12px; border: 1px solid var(--color-border); border-radius: var(--radius-element,6px); color: inherit; background: var(--color-bg,var(--color-surface)); }
      .outwise-portfolio :is(input,select) { width: 100%; height: 44px; }
      .outwise-portfolio button { cursor: pointer; max-width: 100%; }
      .outwise-portfolio button[type=submit] { display: block; margin-inline-start: auto; max-width: calc(50% - 6px); font-size: 14px; font-weight: 600; }
      .outwise-portfolio button:disabled { opacity: .5; cursor: default; }
      .outwise-portfolio :is(input,select,button,summary):focus-visible { outline: 3px solid var(--color-accent,var(--color-primary)); outline-offset: 3px; }
      .outwise-portfolio iframe { width: 100%; height: 600px; border: 1px solid var(--color-border); margin-top: 16px; background: white; }
      .outwise-portfolio .portfolio-help { clear: both; font-size: 14px; margin: 12px 0; line-height: 1.6; }
      .outwise-portfolio [role=alert] { overflow-wrap: anywhere; }
      .outwise-portfolio [role=status] { display: inline-block; margin: 0 16px 12px 0; font-weight: 600; }
      .outwise-portfolio button[type=button] { margin-block: 8px; }
    `}</style>
    <summary>{t.title}</summary>
    <form onSubmit={event => { event.preventDefault(); void preview(); }}>
      <button type="submit" disabled={busy}>{busy ? '…' : t.load}</button>
      <p className="portfolio-help">{t.hint}</p>
      <div className="portfolio-fields">
        <label htmlFor={`${id}-from`}>{t.from}<input id={`${id}-from`} type="date" value={from} max={to || undefined} onChange={event => change(setFrom, event.target.value)} /></label>
        <label htmlFor={`${id}-to`}>{t.to}<input id={`${id}-to`} type="date" value={to} min={from || undefined} onChange={event => change(setTo, event.target.value)} /></label>
        <label htmlFor={`${id}-scope`}>{t.scope}<select aria-label={t.scope} id={`${id}-scope`} value={mode} onChange={event => change(setMode, event.target.value)}><option value="all">{t.all}</option><option value="practice">{t.practice}</option><option value="assessment">{t.exam}</option></select></label>
        <label htmlFor={`${id}-exam`}>{locale === 'zh-TW' ? '試卷' : locale === 'vi' ? 'Đề thi' : 'Assessment'}<select aria-label={locale === 'zh-TW' ? '試卷' : locale === 'vi' ? 'Đề thi' : 'Assessment'} id={`${id}-exam`} value={examId} onChange={event => change(setExamId, event.target.value)}><option value="">{t.all}</option>{assessments.map(item => <option key={item.id} value={item.id}>{item.title}</option>)} </select></label>
      </div>
    </form>
    {error && <p role="alert">{error}</p>}
    {data && !data.items.length && <p role="status">{t.empty}</p>}
    {data && data.items.length > 0 && <><p role="status">{data.items.length} · {t.title}</p><button type="button" disabled={!ready || busy} onClick={() => { frame.current?.contentWindow?.focus(); frame.current?.contentWindow?.print(); }}>{t.print}</button><iframe ref={frame} title={t.title} sandbox="allow-same-origin allow-modals" srcDoc={portfolioDocument({...data, identifier:identifier??data.identifier}, locale, assetBase)} onLoad={() => {
      const imagesReady = [...(frame.current?.contentDocument?.images ?? [])].every(image => image.complete && image.naturalWidth > 0);
      setReady(imagesReady);
      if (!imagesReady) setError(locale === 'zh-TW' ? '題目圖片未能載入，請重新預覽後再列印。' : locale === 'vi' ? 'Không tải được ảnh đề bài. Hãy xem trước lại trước khi in.' : 'A question image could not load. Preview again before printing.');
    }} /></>}
  </details>;
}
