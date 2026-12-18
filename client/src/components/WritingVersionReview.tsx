import { useEffect, useMemo, useState } from 'react';
import { WritingSemanticAnalysis } from './WritingSemanticAnalysis';
import api from '../api';
import { paragraphMoves, writingVersionDiff, type DiffLevel } from '../utils/writingVersionDiff';
import './WritingVersionReview.css';

type Version = { key: string; at: string | null; source: string; content: string; feedback: string | null; score: number | null; model: string | null };
type Page = { current: Version; items: Version[]; nextCursor: string | null };
const messages = {
  'zh-TW': { title: '保存版次與前後稿比對', help: '伺服器會在儲存、交卷、索取建議、採用建議與評分時保存版次；相同內容重送不增加儲存版次。較早的瀏覽器回報快照另行標示，時間由瀏覽器提供。這不是每次按鍵的紀錄。', load: '載入版次', more: '載入較早版次', retry: '重新載入', loading: '載入中…', before: '比對前稿', after: '比對後稿', current: '目前作答', snapshot: '保存快照', revision: 'AI 建議送出稿', scoreUse: '評分使用紀錄', missing: '未保存', empty: '尚無已保存的歷史版次。', download: '下載此稿 TXT', feedback: '該筆紀錄的回饋', score: '目前分數', word: '詞', sentence: '句', paragraph: '段落', level: '比對層級', large: '文字較長，已停止細部比對。可改用段落模式；兩稿全文及下載仍保留。', added: '新增', removed: '刪除', ratio: '字詞改動比例', formula: '比例＝（新增＋刪除詞元）÷兩稿詞元總數。英文以字詞、中文每字一個詞元，空白與標點不計；段落移動的字詞可能也計入增刪。這不是文法錯誤率或內容品質分數。', moves: '相同段落的順序調整', moveHelp: '比對相同整段文字的相對順序，單純插入新段造成的順移不列為移動。', moved: '段落', noChanges: '兩稿內容相同。', error: '無法載入版次，請重試。' },
  en: { title: 'Saved versions and draft comparison', help: 'The server saves versions on saves, submission, advice requests, acceptance and scoring. Identical save retries do not add versions. Earlier browser-reported snapshots are labeled separately and use browser-supplied times. These are not keystroke records.', load: 'Load versions', more: 'Load earlier versions', retry: 'Reload', loading: 'Loading…', before: 'Earlier draft', after: 'Later draft', current: 'Current response', snapshot: 'Saved snapshot', revision: 'Draft sent for AI advice', scoreUse: 'Scoring usage record', missing: 'Not saved', empty: 'No historical versions have been saved.', download: 'Download this draft TXT', feedback: 'Feedback saved with this record', score: 'Current score', word: 'Words', sentence: 'Sentences', paragraph: 'Paragraphs', level: 'Comparison level', large: 'Detailed comparison stopped for a long text. Try paragraph mode. Both full drafts and downloads remain available.', added: 'Added', removed: 'Removed', ratio: 'Word change ratio', formula: 'Ratio = (added + removed tokens) / total tokens in both drafts. English words and individual Chinese characters count as tokens; whitespace and punctuation do not. Moved text may also count as additions and deletions. This is not a grammar error rate or a quality score.', moves: 'Reordered identical paragraphs', moveHelp: 'Matches identical paragraphs by relative order. Position shifts caused only by inserted paragraphs are not moves.', moved: 'Paragraph', noChanges: 'The drafts are identical.', error: 'Versions could not load. Try again.' },
};
export function WritingVersionReview({ sessionId, questionId, locale }: { sessionId: number; questionId: number; locale: 'zh-TW' | 'en' }) {
  const t = messages[locale], [open, setOpen] = useState(false), [items, setItems] = useState<Version[]>([]), [current, setCurrent] = useState<Version | null>(null), [cursor, setCursor] = useState<string | null>(null);
  const savedLabels: Record<string, string> = locale === 'zh-TW'
    ? { 'server:save': '伺服器儲存', 'server:submit': '交卷保存', 'server:ai_request': '索取建議時的稿件', 'server:ai_feedback': '建議回覆與原稿', 'server:adopt': '採用建議時的已存稿', 'server:score': '評分保存', 'server:score_unavailable': '評分未完成' }
    : { 'server:save': 'Server save', 'server:submit': 'Submission', 'server:ai_request': 'Draft sent for advice', 'server:ai_feedback': 'Advice and original draft', 'server:adopt': 'Saved draft when advice was accepted', 'server:score': 'Scoring result', 'server:score_unavailable': 'Scoring unavailable' };
  const [busy, setBusy] = useState(false), [error, setError] = useState(false), [before, setBefore] = useState(''), [after, setAfter] = useState('current'), [level, setLevel] = useState<DiffLevel>('word');
  useEffect(() => { setOpen(false); setItems([]); setCurrent(null); setCursor(null); setError(false); setBefore(''); setAfter('current'); }, [sessionId, questionId]);
  async function load(earlier = false) {
    setBusy(true); setError(false);
    try {
      const { data } = await api.get<Page>(`/writing/sessions/${sessionId}/questions/${questionId}/versions`, { params: earlier && cursor ? { cursor } : {} });
      setCurrent(data.current); setItems(previous => earlier ? [...previous, ...data.items.filter(item => !previous.some(old => old.key === item.key))] : data.items); setCursor(data.nextCursor);
      if (!earlier) { setBefore(data.items.at(-1)?.key ?? 'current'); setAfter('current'); }
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  const versions = current ? [current, ...items] : [], a = versions.find(item => item.key === before), b = versions.find(item => item.key === after);
  const diff = useMemo(() => a && b ? writingVersionDiff(a.content, b.content, level) : null, [a, b, level]);
  const wordDiff = useMemo(() => a && b ? writingVersionDiff(a.content, b.content) : null, [a, b]);
  const moves = useMemo(() => a && b ? paragraphMoves(a.content, b.content) : [], [a, b]);
  const source = (value: Version) => savedLabels[value.source] ?? (value.source === 'current' ? t.current : value.source.startsWith('snapshot:') ? (locale === 'zh-TW' ? '瀏覽器回報快照' : 'Browser-reported snapshot') : value.source.startsWith('revision:') ? t.revision : t.scoreUse);
  const label = (value: Version) => `${value.at ? new Date(value.at).toLocaleString(locale, { timeZone: 'Asia/Taipei' }) + ' / ' : ''}${source(value)} / ${value.key}`;
  function download(value: Version) { const url = URL.createObjectURL(new Blob([value.content], { type: 'text/plain;charset=utf-8' })); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `AIEnglishWise-${sessionId}-Q${questionId}-${value.key.replace(':', '-')}.txt`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  return <details className="writing-version-review" open={open} onToggle={event => { const next = event.currentTarget.open; setOpen(next); if (next && !current && !busy && !error) void load(); }}><summary>{t.title}</summary><p>{t.help}</p>
    {busy && <p role="status">{t.loading}</p>}{error && <p role="alert">{t.error}</p>}
    <div className="writing-version-actions"><button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void load()}>{current ? t.retry : t.load}</button>{cursor && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void load(true)}>{t.more}</button>}</div>
    {current && <>{!items.length && <p role="status">{t.empty}</p>}<div className="writing-version-grid">{([['before', before, setBefore], ['after', after, setAfter]] as const).map(([key, selected, setter]) => <label key={key}>{t[key]}<select className="form-input" aria-label={t[key]} value={selected} onChange={event => setter(event.target.value)}>{versions.map(value => <option key={value.key} value={value.key}>{label(value)}</option>)}</select></label>)}</div>
      <label>{t.level}<select className="form-input" aria-label={t.level} value={level} onChange={event => setLevel(event.target.value as DiffLevel)}>{(['word', 'sentence', 'paragraph'] as const).map(value => <option key={value} value={value}>{t[value]}</option>)}</select></label>
      <p>{t.added}: <ins>＋</ins> / {t.removed}: <del>−</del></p>
      <div className="writing-version-grid">{[a, b].map((value, index) => value && <section key={index}><h5>{index === 0 ? t.before : t.after}</h5><p className="writing-version-meta">{label(value)}</p><pre className="writing-version-diff" lang="en">{diff ? diff.parts.filter(part => part.kind !== (index === 0 ? 'added' : 'removed')).map((part, partIndex) => part.kind === 'added' ? <ins key={partIndex} title={t.added}>{part.text}</ins> : part.kind === 'removed' ? <del key={partIndex} title={t.removed}>{part.text}</del> : part.text) : value.content}</pre><button type="button" className="btn btn-secondary" onClick={() => download(value)}>{t.download}</button>{value.score !== null && <p>{value.source === 'current' ? t.score : locale === 'zh-TW' ? '此版分數' : 'Score at this version'}: {value.score} / 100</p>}{value.model && <p className="writing-version-meta">{locale === 'zh-TW' ? '模型' : 'Model'}: {value.model}</p>}{value.feedback && <details><summary>{t.feedback}</summary><pre>{value.feedback}</pre></details>}</section>)}</div>
      {wordDiff && <p role="status">{t.ratio}: {wordDiff.ratio}% / {t.added}: {wordDiff.added} / {t.removed}: {wordDiff.removed}</p>}<p className="writing-version-meta">{t.formula}</p>
      {!diff ? <p role="status">{t.large}</p> : a?.content === b?.content ? <p>{t.noChanges}</p> : null}
      <WritingSemanticAnalysis sessionId={sessionId} questionId={questionId} before={a} after={b} locale={locale} />
      {moves.length > 0 && <section><h5>{t.moves}</h5><p className="writing-version-meta">{t.moveHelp}</p><ul>{moves.map(move => <li key={`${move.from}-${move.to}`}>{t.moved} {move.from} → {move.to}: {move.text.length > 160 ? move.text.slice(0, 160) + '…' : move.text}</li>)}</ul></section>}
    </>}
  </details>;
}
