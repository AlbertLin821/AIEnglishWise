import { useEffect, useMemo, useState } from 'react';

/**
 * Class report of one practice set (or one activity of it), shared by Writing and Speaking.
 * The page prints to A4, so "下載 PDF" uses the browser's print dialog and its "Save as PDF".
 */
export type Criterion = 'task' | 'complexity' | 'accuracy' | 'pragmatics';
export type ReportData = {
  skill: 'writing' | 'speaking';
  exam: { id: number | string; title: string };
  class: { id: number | string; name: string };
  activity: Activity | null | undefined;
  activities: Activity[];
  generatedAt: string;
  students: { total: number; submitted: number; completedSet: number };
  criteria: { key: Criterion; zh: string; mean: number | null; min: number | null; max: number | null; n: number }[];
  ranking: { studentId: number | string; name: string; score: number; cefr: string | null }[];
  distribution: { label: string; count: number }[];
  cefr: Record<string, number>;
  growth: { n: number; pre: number | null; post: number | null; byCriterion: { key: Criterion; zh: string; pre: number | null; post: number | null }[] };
  errors: { categories: { category: string; count: number }[] };
};
type Activity = { questionId: number | string; index: number; preTest: boolean; prompt: string; n: number; mean: number | null; scaffolds: number | null };
export type Insights = {
  summary: string;
  criteria: { key: Criterion; pattern: string; teach: string; examples: { original: string; better: string; why: string }[] }[];
  commonErrors: { title: string; count: number; example: string; fix: string }[];
  model?: string;
};

const ZH: Record<Criterion, string> = { task: '內容發展', complexity: '語言複雜度', accuracy: '語言準確度', pragmatics: '語用適切性' };
const CATEGORY: Record<string, string> = {
  agreement: '主詞動詞一致', tense: '動詞時態', article: '冠詞', preposition: '介系詞', vocabulary: '用字選擇', syntax: '句子結構',
  organization: '組織連貫', register: '語氣得體', task: '切題程度', fluency: '流暢度', pronunciation: '發音', grammar: '文法', other: '其他',
};
const f1 = (v: number | null | undefined) => (v === null || v === undefined ? '–' : v.toFixed(1));

function Bars({ items, max, unit = '', accent }: { items: { label: string; value: number; sub?: string }[]; max: number; unit?: string; accent?: string }) {
  return (
    <div className="cr-bars">
      {items.map((item) => (
        <div className="cr-bar" key={item.label}>
          <span className="cr-bar-label">{item.label}</span>
          <span className="cr-bar-track"><span className="cr-bar-fill" style={{ width: `${max ? Math.max(2, (item.value / max) * 100) : 0}%`, background: accent }} /></span>
          <span className="cr-bar-value">{item.sub ?? item.value + unit}</span>
        </div>
      ))}
    </div>
  );
}

function PrePost({ rows }: { rows: { label: string; pre: number | null; post: number | null }[] }) {
  return (
    <div className="cr-prepost">
      {rows.map((row) => (
        <div className="cr-pp" key={row.label}>
          <span className="cr-bar-label">{row.label}</span>
          <span className="cr-pp-track">
            <span className="cr-pp-pre" style={{ width: `${((row.pre ?? 0) / 5) * 100}%` }} />
            <span className="cr-pp-post" style={{ width: `${((row.post ?? 0) / 5) * 100}%` }} />
          </span>
          <span className="cr-bar-value">{f1(row.pre)} → <b>{f1(row.post)}</b></span>
        </div>
      ))}
      <p className="cr-legend"><i className="cr-dot pre" />前測（活動 1）<i className="cr-dot post" />最後一次活動</p>
    </div>
  );
}

export function ClassReport({ load, loadInsights, onBack }: {
  load: (questionId?: string) => Promise<ReportData>;
  loadInsights: (questionId?: string) => Promise<Insights>;
  onBack?: () => void;
}) {
  const [questionId, setQuestionId] = useState<string | undefined>(undefined);
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState('');
  const [insights, setInsights] = useState<Insights | null>(null);
  const [insightError, setInsightError] = useState('');
  const [insightBusy, setInsightBusy] = useState(false);
  const [hideNames, setHideNames] = useState(false);

  useEffect(() => {
    let live = true;
    setData(null); setError(''); setInsights(null); setInsightError('');
    load(questionId).then((d) => live && setData(d)).catch((e) => live && setError(e?.response?.data?.message || '報告載入失敗，請重新整理。'));
    return () => { live = false; };
  }, [load, questionId]);

  useEffect(() => {
    if (!data || data.students.submitted === 0) return;
    let live = true;
    setInsightBusy(true);
    loadInsights(questionId).then((i) => live && setInsights(i)).catch((e) => live && setInsightError(e?.response?.data?.message || 'AI 講解重點暫時無法產生。'))
      .finally(() => live && setInsightBusy(false));
    return () => { live = false; };
  }, [data, loadInsights, questionId]);

  const skillZh = data?.skill === 'speaking' ? '口說' : '寫作';
  const overallMean = useMemo(() => {
    const values = (data?.ranking ?? []).map((r) => r.score);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  }, [data]);

  if (error) return <div className="class-report"><p className="cr-error" role="alert">{error}</p></div>;
  if (!data) return <div className="class-report"><p className="cr-loading" role="status">正在整理全班資料…</p></div>;

  const top = data.ranking.slice(0, 5);
  const bottom = data.ranking.length > 5 ? data.ranking.slice(-5).reverse() : [];
  const label = (name: string, index: number, from: 'top' | 'bottom') => (hideNames ? `${from === 'top' ? '前' : '後'}段學生 ${index + 1}` : name);
  const cefrRows = Object.entries(data.cefr).filter(([, n]) => n > 0).map(([band, value]) => ({ label: band, value }));
  const maxCefr = Math.max(1, ...cefrRows.map((r) => r.value));
  const maxDist = Math.max(1, ...data.distribution.map((d) => d.count));
  const whole = !data.activity;
  const scope = whole ? `整份練習（${data.activities.length} 個活動）` : `活動 ${data.activity!.index}${data.activity!.preTest ? '（前測）' : ''}`;

  return (
    <div className="class-report">
      <div className="cr-toolbar no-print">
        {onBack && <button type="button" className="cr-btn ghost" onClick={onBack}>← 返回學習成果</button>}
        <label>
          報告範圍
          <select value={questionId ?? ''} onChange={(e) => setQuestionId(e.target.value || undefined)}>
            <option value="">整份練習</option>
            {data.activities.map((a) => <option key={a.questionId} value={a.questionId}>活動 {a.index}{a.preTest ? '（前測）' : ''}</option>)}
          </select>
        </label>
        <label className="cr-check"><input type="checkbox" checked={hideNames} onChange={(e) => setHideNames(e.target.checked)} />隱藏學生姓名（投影用）</label>
        <button type="button" className="cr-btn" onClick={() => window.print()} disabled={insightBusy}>{insightBusy ? 'AI 整理中…' : '下載 PDF'}</button>
      </div>

      <article className="cr-page">
        <header className="cr-head">
          <div>
            <p className="cr-kicker">AIEnglishWise・{skillZh}全班活動報告</p>
            <h1>{data.exam.title}</h1>
            <p className="cr-meta">{data.class.name}・{scope}・產生於 {new Date(data.generatedAt).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })}</p>
          </div>
        </header>
        {!whole && data.activity?.prompt && <p className="cr-prompt"><b>題目</b>{data.activity.prompt}</p>}

        <section className="cr-kpis">
          <div><span>完成人數</span><b>{data.students.submitted}<small> / {data.students.total}</small></b></div>
          <div><span>全班平均（0–5）</span><b>{f1(overallMean)}</b></div>
          <div><span>最高分</span><b>{f1(data.ranking[0]?.score)}</b><em>{data.ranking[0] ? label(data.ranking[0].name, 0, 'top') : ''}</em></div>
          <div><span>最低分</span><b>{f1(data.ranking.at(-1)?.score)}</b><em>{data.ranking.length ? label(data.ranking.at(-1)!.name, 0, 'bottom') : ''}</em></div>
          {whole && data.growth.n > 0 && <div className="accent"><span>前測 → 最後活動（n = {data.growth.n}）</span><b>{f1(data.growth.pre)} → {f1(data.growth.post)}</b></div>}
        </section>

        {data.students.submitted === 0 ? <p className="cr-empty">這個範圍還沒有學生完成，完成後會自動產生圖表與講解重點。</p> : <>
          <section className="cr-grid">
            <div className="cr-card">
              <h2>分數分布</h2>
              <p className="cr-note">每位學生四項向度的平均分。</p>
              <Bars items={data.distribution.map((d) => ({ label: d.label + ' 分', value: d.count }))} max={maxDist} unit=" 人" />
            </div>
            <div className="cr-card">
              <h2>CEFR 等級分布</h2>
              <p className="cr-note">{whole ? '所有活動的評定等級（人次）' : '本活動的評定等級（人數）'}{data.skill === 'speaking' ? '，依四項平均換算。' : '。'}</p>
              <Bars items={cefrRows} max={maxCefr} unit={whole ? ' 人次' : ' 人'} accent="#2a9d8f" />
            </div>
          </section>

          <section className="cr-grid">
            <div className="cr-card">
              <h2>四項向度平均</h2>
              <p className="cr-note">0–5 分，括號內為全班最低～最高。</p>
              <Bars items={data.criteria.map((c) => ({ label: c.zh, value: c.mean ?? 0, sub: `${f1(c.mean)}（${f1(c.min)}～${f1(c.max)}）` }))} max={5} accent="#1E3A8A" />
            </div>
            {whole && data.growth.n > 0 ? (
              <div className="cr-card">
                <h2>前測 → 最後活動</h2>
                <p className="cr-note">完成整份練習的 {data.growth.n} 位學生。</p>
                <PrePost rows={data.growth.byCriterion.map((c) => ({ label: c.zh, pre: c.pre, post: c.post }))} />
              </div>
            ) : data.errors.categories.length > 0 ? (
              <div className="cr-card">
                <h2>常見錯誤類型</h2>
                <p className="cr-note">AI 批改時標出的錯誤次數。</p>
                <Bars items={data.errors.categories.slice(0, 6).map((c) => ({ label: CATEGORY[c.category] ?? c.category, value: c.count }))} max={Math.max(1, ...data.errors.categories.map((c) => c.count))} unit=" 次" accent="#e76f51" />
              </div>
            ) : null}
          </section>

          {whole && (
            <section className="cr-card">
              <h2>各活動表現</h2>
              <table className="cr-table">
                <thead><tr><th>活動</th><th>完成人數</th><th>平均分</th><th>平均提示數</th></tr></thead>
                <tbody>{data.activities.map((a) => <tr key={a.questionId}><td>活動 {a.index}{a.preTest ? '（前測）' : ''}</td><td>{a.n}</td><td>{f1(a.mean)}</td><td>{a.scaffolds === null ? '–（無提示）' : a.scaffolds.toFixed(1)}</td></tr>)}</tbody>
              </table>
            </section>
          )}

          <section className="cr-grid">
            <div className="cr-card">
              <h2>表現最好的同學</h2>
              <ol className="cr-rank">{top.map((r, i) => <li key={r.studentId}><span>{label(r.name, i, 'top')}</span><b>{f1(r.score)}</b><em>{r.cefr ?? ''}</em></li>)}</ol>
            </div>
            {bottom.length > 0 && (
              <div className="cr-card">
                <h2>需要多關心的同學</h2>
                <ol className="cr-rank">{bottom.map((r, i) => <li key={r.studentId}><span>{label(r.name, i, 'bottom')}</span><b>{f1(r.score)}</b><em>{r.cefr ?? ''}</em></li>)}</ol>
              </div>
            )}
          </section>

          <section className="cr-ai">
            <h2>AI 整理：全班講解重點</h2>
            {insightBusy && <p className="cr-loading" role="status">AI 正在閱讀全班的作答與批改紀錄，約需 30 秒…</p>}
            {insightError && <p className="cr-error" role="alert">{insightError}</p>}
            {insights && <>
              <p className="cr-summary">{insights.summary}</p>
              {insights.commonErrors.length > 0 && (
                <div className="cr-card">
                  <h3>全班常見錯誤</h3>
                  <table className="cr-table">
                    <thead><tr><th>類型</th><th>學生原句</th><th>建議改法</th></tr></thead>
                    <tbody>{insights.commonErrors.map((e, i) => <tr key={i}><td>{e.title}</td><td className="cr-wrong">{e.example}</td><td className="cr-right">{e.fix}</td></tr>)}</tbody>
                  </table>
                </div>
              )}
              <div className="cr-criteria">
                {insights.criteria.map((c) => (
                  <div className="cr-card cr-crit" key={c.key}>
                    <h3>{ZH[c.key]}</h3>
                    {c.pattern && <p>{c.pattern}</p>}
                    {c.examples.length > 0 && (
                      <ul className="cr-examples">
                        {c.examples.map((e, i) => (
                          <li key={i}>
                            <span className="cr-wrong">{e.original}</span>
                            <span className="cr-arrow">→</span>
                            <span className="cr-right">{e.better}</span>
                            {e.why && <small>{e.why}</small>}
                          </li>
                        ))}
                      </ul>
                    )}
                    {c.teach && <p className="cr-teach"><b>下節課可以教：</b>{c.teach}</p>}
                  </div>
                ))}
              </div>
            </>}
          </section>
        </>}

        <footer className="cr-foot">分數由 AIEnglishWise 的 AI 依四項向度評定（0–5）。例句取自本班學生作答，講解重點由 AI 整理，僅供教學參考。</footer>
      </article>
    </div>
  );
}
