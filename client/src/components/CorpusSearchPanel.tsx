import { useRef, useState, type FormEvent } from 'react';
import { CORPUS_LIMITS, cleanCorpusQuery, collocateQuery } from '../utils/corpus';
import type { Collocate, CorpusLabels, CorpusPanelState, CorpusSearchResult } from '../utils/corpus';
import './CorpusSearchPanel.css';

function CollocateColumn({ title, items, side, query, labels, onPick }: {
  title: string; items: Collocate[]; side: 'before' | 'after'; query: string; labels: CorpusLabels; onPick?: (query: string) => void;
}) {
  return (
    <div className="corpus-panel__column">
      <h4 className="corpus-panel__column-title">{title}</h4>
      {items.length === 0 ? <p className="corpus-panel__muted">{labels.noNeighbours}</p> : (
        <ul className="corpus-panel__collocates">
          {items.map((item) => {
            const next = collocateQuery(query, item.word, side);
            return (
              <li key={item.word}>
                <button type="button" className="corpus-panel__chip" disabled={next === null || !onPick} onClick={() => { if (next !== null) onPick?.(next); }}>{item.word}</button>
                <span className="corpus-panel__count">{item.count}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function CorpusResultView({ state, labels, onPick, onRetry }: {
  state: CorpusPanelState; labels: CorpusLabels; onPick?: (query: string) => void; onRetry?: () => void;
}) {
  if (state.status === 'idle') return <p className="corpus-panel__muted">{labels.idle}</p>;
  if (state.status === 'loading') return <p className="corpus-panel__muted" role="status">{labels.loading}</p>;
  if (state.status === 'invalid') return <p className="corpus-panel__notice" role="alert">{labels.invalid}</p>;
  // A 403 is permanent for this attempt (no text left, or the attempt ended elsewhere), so no retry is offered.
  if (state.status === 'unavailable') return <p className="corpus-panel__notice" role="alert">{labels.unavailable}</p>;
  if (state.status === 'error') {
    return (
      <div className="corpus-panel__notice" role="alert">
        <p>{labels.error}</p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onRetry?.()}>{labels.retry}</button>
      </div>
    );
  }
  const { result } = state;
  if (result.total === 0 || result.lines.length === 0) return <p className="corpus-panel__muted">{labels.empty}</p>;
  return (
    <div className="corpus-panel__result">
      <h3 className="corpus-panel__section-title">{labels.collocates}</h3>
      <div className="corpus-panel__columns">
        <CollocateColumn title={labels.before} items={result.before} side="before" query={result.query} labels={labels} onPick={onPick} />
        <CollocateColumn title={labels.after} items={result.after} side="after" query={result.query} labels={labels} onPick={onPick} />
      </div>
      <h3 className="corpus-panel__section-title">{labels.examples(result.lines.length, result.total, result.capped)}</h3>
      <ul className="corpus-panel__lines">
        {result.lines.map((line, index) => (
          <li key={index} className="corpus-panel__line">
            <div className="corpus-panel__kwic">
              <span className="corpus-panel__left">{line.left}</span>
              <mark className="corpus-panel__match">{line.match}</mark>
              <span className="corpus-panel__right">{line.right}</span>
            </div>
            <small className="corpus-panel__source">{line.title}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function CorpusSearchPanel({ search, labels, onClose, initialState, initialQuery }: {
  search: (query: string) => Promise<CorpusSearchResult>; labels: CorpusLabels;
  onClose?: () => void; initialState?: CorpusPanelState; initialQuery?: string;
}) {
  const [input, setInput] = useState(initialQuery ?? '');
  const [state, setState] = useState<CorpusPanelState>(initialState ?? { status: 'idle' });
  const latest = useRef(0);

  const run = (raw: string) => {
    const query = cleanCorpusQuery(raw);
    latest.current += 1;
    const ticket = latest.current;
    if (query === null) { setState({ status: 'invalid' }); return; }
    setInput(query);
    setState({ status: 'loading', query });
    search(query).then(
      (result) => { if (ticket === latest.current) setState({ status: 'done', result }); },
      (err: unknown) => {
        if (ticket !== latest.current) return;
        const status = (err as { response?: { status?: number } } | null)?.response?.status;
        setState(status === 400 ? { status: 'invalid' } : status === 403 ? { status: 'unavailable' } : { status: 'error', query });
      },
    );
  };

  const onSubmit = (event: FormEvent) => { event.preventDefault(); run(input); };
  const retry = () => { if (state.status === 'error') run(state.query); };

  return (
    <section className="corpus-panel" aria-label={labels.title}>
      <header className="corpus-panel__header">
        <h2 className="corpus-panel__title">{labels.title}</h2>
        {onClose && <button type="button" className="corpus-panel__close" aria-label={labels.close} onClick={onClose}>×</button>}
      </header>
      <form className="corpus-panel__form" onSubmit={onSubmit}>
        <input className="form-input corpus-panel__input" type="text" value={input} maxLength={CORPUS_LIMITS.queryChars}
          aria-label={labels.placeholder} placeholder={labels.placeholder} onChange={(e) => setInput(e.target.value)} />
        <button type="submit" className="btn btn-primary">{labels.search}</button>
      </form>
      <div className="corpus-panel__body" aria-live="polite">
        <CorpusResultView state={state} labels={labels} onPick={run} onRetry={retry} />
      </div>
    </section>
  );
}
