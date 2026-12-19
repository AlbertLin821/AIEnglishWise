import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { StaffEmpty } from '../StaffPatterns.js';

/**
 * Class report of one practice set (or one activity of it), shared by Writing and Speaking.
 * The page prints to A4, so "下載 PDF" uses the browser's print dialog and its "Save as PDF".
 * On screen it is a staff page (shared header, toolbar, stat tiles, panels and tables); the
 * printed sheet gets its own heading (class-report.css, @media print).
 */
export type Criterion = 'task' | 'organization' | 'complexity' | 'accuracy' | 'pragmatics';
export type ReportData = {
  skill: 'writing' | 'speaking';
  scoreScale?: { min: number; max: number; convertedLegacy?: boolean };
  dynamicAssessment?: { key: string; label: string; mean: number | null; n: number; needsSupport: number }[];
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

const ZH: Record<Criterion, string> = { task: '內容發展', organization: '組織與連貫性', complexity: '語言複雜度', accuracy: '語言準確度', pragmatics: '語用適切性' };
const CATEGORY: Record<string, string> = {
  agreement: '主詞動詞一致', tense: '動詞時態', article: '冠詞', preposition: '介系詞', vocabulary: '用字選擇', syntax: '句子結構',
  organization: '組織連貫', register: '語氣得體', task: '切題程度', fluency: '流暢度', pronunciation: '發音', grammar: '文法', other: '其他',
};
const f1 = (v: number | null | undefined) => (v === null || v === undefined ? '–' : v.toFixed(1));
const two = (n: number) => String(n).padStart(2, '0');
/** YYYY/MM/DD HH:mm, the date form of the staff pages. */
const stamp = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}/${two(d.getMonth() + 1)}/${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
};

/** Bar colours come from the tokens: deep (default), teal, or danger for error counts. */
type BarTone = 'deep' | 'teal' | 'danger';

function Bars({ items, max, unit = '', tone = 'deep' }: { items: { label: string; value: number; sub?: string }[]; max: number; unit?: string; tone?: BarTone }) {
  return (
    <div className="cr-bars">
      {items.map((item) => (
        <div className="cr-bar" key={item.label}>
          <span className="cr-bar-label">{item.label}</span>
          <span className="cr-bar-track"><span className="cr-bar-fill" data-tone={tone} style={{ width: `${max ? Math.max(item.value > 0 ? 2 : 0, (item.value / max) * 100) : 0}%` }} /></span>
          <span className="cr-bar-value">{item.sub ?? item.value + unit}</span>
        </div>
      ))}
    </div>
  );
}

function PrePost({ rows, max }: { max: number; rows: { label: string; pre: number | null; post: number | null }[] }) {
  return (
    <div className="cr-prepost">
      <div className="cr-bars">
        {rows.map((row) => (
          <div className="cr-bar" key={row.label}>
            <span className="cr-bar-label">{row.label}</span>
            <span className="cr-pp-track">
              <span className="cr-pp-pre" style={{ width: `${((row.pre ?? 0) / max) * 100}%` }} />
              <span className="cr-pp-post" style={{ width: `${((row.post ?? 0) / max) * 100}%` }} />
            </span>
            <span className="cr-bar-value">{f1(row.pre)} → <b>{f1(row.post)}</b></span>
          </div>
        ))}
      </div>
      <p className="cr-legend"><i className="cr-dot pre" />前測（活動 1）<i className="cr-dot post" />最後一次活動</p>
    </div>
  );
}

export function ClassReport({ load, loadInsights, onBack, backHref = '#', titled = false }: {
  load: (questionId?: string) => Promise<ReportData>;
  loadInsights: (questionId?: string) => Promise<Insights>;
  onBack?: () => void;
  /** Address of the outcomes page, for the link in the path above the title. */
  backHref?: string;
  /** True when this report is the whole page (Writing): its title is the h1. Inside a page that
   *  already has its h1 (Speaking) leave it false and the title is a section heading. */
  titled?: boolean;
}) {
  const [questionId, setQuestionId] = useState<string | undefined>(undefined);
  // The data is kept with the scope it belongs to, so the header and the scope picker stay on
  // screen while another scope loads, and the AI request is made once, for the scope shown.
  const [loaded, setLoaded] = useState<{ key: string; data: ReportData } | null>(null);
  const [error, setError] = useState('');
  const [insights, setInsights] = useState<Insights | null>(null);
  const [insightError, setInsightError] = useState('');
  const [insightBusy, setInsightBusy] = useState(false);
  const [hideNames, setHideNames] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const key = questionId ?? '';
  const data = loaded?.data ?? null;
  const fresh = loaded?.key === key;

  useEffect(() => {
    let live = true;
    setError(''); setInsights(null); setInsightError('');
    load(questionId).then((d) => live && setLoaded({ key: questionId ?? '', data: d })).catch((e) => live && setError(e?.response?.data?.message || '報告載入失敗，請重新整理。'));
    return () => { live = false; };
  }, [load, questionId, attempt]);

  useEffect(() => {
    if (!loaded || loaded.key !== key || loaded.data.students.submitted === 0) return;
    let live = true;
    setInsightBusy(true);
    loadInsights(questionId).then((i) => live && setInsights(i)).catch((e) => live && setInsightError(e?.response?.data?.message || 'AI 講解重點暫時無法產生。'))
      .finally(() => live && setInsightBusy(false));
    // Leaving this scope ends the wait too, or the PDF button would stay on "AI 整理中".
    return () => { live = false; setInsightBusy(false); };
  }, [loaded, key, loadInsights, questionId]);

  const skillZh = data?.skill === 'speaking' ? '口說' : '寫作';
  const overallMean = useMemo(() => {
    const values = (data?.ranking ?? []).map((r) => r.score);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  }, [data]);

  const Title = titled ? 'h1' : 'h2';
  const back = (event: MouseEvent) => { if (onBack) { event.preventDefault(); onBack(); } };
  const whole = !data?.activity;
  const scope = !data ? '' : whole ? `整份練習（${data.activities.length} 個活動）` : `活動 ${data.activity!.index}${data.activity!.preTest ? '（前測）' : ''}`;
  const title = data?.exam.title ?? '全班活動報告';

  const header = (
    <div className="staff-heading cr-header no-print">
      <div className="staff-heading__text">
        <nav className="staff-crumbs" aria-label="所在位置">
          <a href={backHref} onClick={back}>學習成果</a>
          <span aria-hidden="true">›</span>
          <span aria-current="page">{title}</span>
        </nav>
        <Title className={titled ? undefined : 'staff-section-title cr-title'}>{title}</Title>
        {data && <p className="staff-heading__desc">{data.class.name}・{skillZh}全班活動報告・{scope}</p>}
      </div>
      {data && (
        <div className="staff-heading__actions">
          <button type="button" className="staff-btn staff-btn--primary" onClick={() => window.print()} disabled={insightBusy || !fresh}>{insightBusy ? 'AI 整理中…' : '下載 PDF'}</button>
        </div>
      )}
    </div>
  );

  if (!data) {
    return (
      <div className="class-report">
        {header}
        {error
          ? <div className="staff-error" role="alert"><p className="staff-error__title">報告讀取失敗</p><p className="staff-error__text">{error}</p><button type="button" className="staff-btn" onClick={() => setAttempt((n) => n + 1)}>重新載入</button></div>
          : <div className="staff-loading cr-loading" role="status"><span className="staff-spinner" />正在整理全班資料</div>}
      </div>
    );
  }

  const scale = data.scoreScale ?? { min: 0, max: 5 };
  const range = `${scale.min} 到 ${scale.max} 分`;
  const top = data.ranking.slice(0, 5);
  const bottom = data.ranking.length > 5 ? data.ranking.slice(-5).reverse() : [];
  const label = (name: string, index: number, from: 'top' | 'bottom') => (hideNames ? `${from === 'top' ? '前' : '後'}段學生 ${index + 1}` : name);
  const cefrRows = Object.entries(data.cefr).filter(([, n]) => n > 0).map(([band, value]) => ({ label: band, value }));
  const maxCefr = Math.max(1, ...cefrRows.map((r) => r.value));
  const maxDist = Math.max(1, ...data.distribution.map((d) => d.count));
  const growth = data.growth.pre !== null && data.growth.post !== null ? data.growth.post - data.growth.pre : null;

  return (
    <div className="class-report">
      {header}
      <div className="staff-toolbar no-print">
        <label className="staff-toolbar__field">
          報告範圍
          <select className="staff-input" value={questionId ?? ''} onChange={(e) => setQuestionId(e.target.value || undefined)}>
            <option value="">整份練習</option>
            {data.activities.map((a) => <option key={a.questionId} value={a.questionId}>活動 {a.index}{a.preTest ? '（前測）' : ''}</option>)}
          </select>
        </label>
        <label className="staff-field staff-field--inline cr-check"><input type="checkbox" className="staff-check" checked={hideNames} onChange={(e) => setHideNames(e.target.checked)} />隱藏學生姓名（投影用）</label>
      </div>

      {error && <div className="staff-error" role="alert"><p className="staff-error__title">報告讀取失敗</p><p className="staff-error__text">{error}</p><button type="button" className="staff-btn" onClick={() => setAttempt((n) => n + 1)}>重新載入</button></div>}
      {!error && !fresh && <div className="staff-loading cr-loading" role="status"><span className="staff-spinner" />正在整理全班資料</div>}

      {!error && fresh && (
      <article className="cr-page">
        {/* The heading of the printed sheet; on screen the page header above says the same. */}
        <header className="cr-head">
          <p className="cr-kicker">AIEnglishWise・{skillZh}全班活動報告</p>
          <p className="cr-print-title">{data.exam.title}</p>
          <p className="cr-meta">{data.class.name}・{scope}・產生於 {stamp(data.generatedAt)}</p>
        </header>
        {!whole && data.activity?.prompt && <p className="cr-prompt"><b>題目</b>{data.activity.prompt}</p>}

        <section className="staff-stats cr-kpis" aria-label="重點數字">
          <div className="staff-stat"><span className="staff-stat__label">完成人數</span><span className="staff-stat__value">{data.students.submitted}<small> / {data.students.total}</small></span></div>
          <div className="staff-stat"><span className="staff-stat__label">全班平均（{range}）</span><span className="staff-stat__value">{f1(overallMean)}</span></div>
          <div className="staff-stat"><span className="staff-stat__label">最高分</span><span className="staff-stat__value">{f1(data.ranking[0]?.score)}</span><span className="staff-stat__note">{data.ranking[0] ? label(data.ranking[0].name, 0, 'top') : ''}</span></div>
          <div className="staff-stat"><span className="staff-stat__label">最低分</span><span className="staff-stat__value">{f1(data.ranking.at(-1)?.score)}</span><span className="staff-stat__note">{data.ranking.length ? label(data.ranking.at(-1)!.name, 0, 'bottom') : ''}</span></div>
          {whole && data.growth.n > 0 && (
            <div className="staff-stat" data-tone={growth !== null && growth > 0.049 ? 'success' : growth !== null && growth < -0.049 ? 'danger' : undefined}>
              <span className="staff-stat__label">前測到最後活動</span>
              <span className="staff-stat__value">{f1(data.growth.pre)} → {f1(data.growth.post)}</span>
              <span className="staff-stat__note">完成整份練習的 {data.growth.n} 位學生</span>
            </div>
          )}
        </section>

        {data.students.submitted === 0 ? <StaffEmpty title="這個範圍還沒有學生完成" description="學生完成後，這裡會自動產生圖表與講解重點。" /> : <>
          <section className="cr-grid">
            <div className="staff-panel cr-card">
              <h2 className="staff-panel__title">分數分布</h2>
              <p className="cr-note">每位學生各向度的平均分。</p>
              <Bars items={data.distribution.map((d) => ({ label: d.label + ' 分', value: d.count }))} max={maxDist} unit=" 人" />
            </div>
            <div className="staff-panel cr-card">
              <h2 className="staff-panel__title">CEFR 等級分布</h2>
              <p className="cr-note">{whole ? '所有活動的評定等級（人次）' : '本活動的評定等級（人數）'}{data.skill === 'speaking' ? '，依四項平均換算。' : '。'}</p>
              <Bars items={cefrRows} max={maxCefr} unit={whole ? ' 人次' : ' 人'} tone="teal" />
            </div>
          </section>

          <section className="cr-grid">
            <div className="staff-panel cr-card">
              <h2 className="staff-panel__title">各向度平均</h2>
              <p className="cr-note">{range}，括號內為全班最低到最高。</p>
              <Bars items={data.criteria.map((c) => ({ label: c.zh, value: c.mean ?? 0, sub: `${f1(c.mean)}（${f1(c.min)}～${f1(c.max)}）` }))} max={scale.max} />
            </div>
            {whole && data.growth.n > 0 ? (
              <div className="staff-panel cr-card">
                <h2 className="staff-panel__title">前測到最後活動</h2>
                <p className="cr-note">完成整份練習的 {data.growth.n} 位學生。</p>
                <PrePost max={scale.max} rows={data.growth.byCriterion.map((c) => ({ label: c.zh, pre: c.pre, post: c.post }))} />
              </div>
            ) : data.errors.categories.length > 0 ? (
              <div className="staff-panel cr-card">
                <h2 className="staff-panel__title">常見錯誤類型</h2>
                <p className="cr-note">AI 批改時標出的錯誤次數。</p>
                <Bars items={data.errors.categories.slice(0, 6).map((c) => ({ label: CATEGORY[c.category] ?? c.category, value: c.count }))} max={Math.max(1, ...data.errors.categories.map((c) => c.count))} unit=" 次" tone="danger" />
              </div>
            ) : null}
          </section>

          {whole && (
            <section className="cr-block">
              <h2 className="staff-section-title">各活動表現</h2>
              <div className="staff-table-wrap">
                <table className="staff-table cr-table">
                  <thead><tr><th>活動</th><th className="staff-table__num">完成人數</th><th className="staff-table__num">平均分</th><th className="staff-table__num">平均提示數</th></tr></thead>
                  <tbody>{data.activities.map((a) => (
                    <tr key={a.questionId}>
                      <td data-cell="name">活動 {a.index}{a.preTest ? '（前測）' : ''}</td>
                      <td className="staff-table__num">{a.n}</td>
                      <td className="staff-table__num">{f1(a.mean)}</td>
                      <td className="staff-table__num">{a.scaffolds === null ? <span className="staff-muted">無提示</span> : a.scaffolds.toFixed(1)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </section>
          )}

          <section className="cr-grid">
            <div className="staff-panel cr-card">
              <h2 className="staff-panel__title">表現最好的同學</h2>
              <ol className="cr-rank">{top.map((r, i) => <li key={r.studentId}><span>{label(r.name, i, 'top')}</span><b>{f1(r.score)}</b><em>{r.cefr ?? ''}</em></li>)}</ol>
            </div>
            {bottom.length > 0 && (
              <div className="staff-panel cr-card">
                <h2 className="staff-panel__title">需要多關心的同學</h2>
                <ol className="cr-rank">{bottom.map((r, i) => <li key={r.studentId}><span>{label(r.name, i, 'bottom')}</span><b>{f1(r.score)}</b><em>{r.cefr ?? ''}</em></li>)}</ol>
              </div>
            )}
          </section>

          {!!data.dynamicAssessment?.length && (
            <section className="staff-panel cr-card">
              <h2 className="staff-panel__title">口說動態評量</h2>
              <p className="cr-note">各向度 1 至 3 分需要輔助，4 分為獨立完成。僅統計有動態評量紀錄的作答。</p>
              <div className="staff-table-wrap staff-table-wrap--scroll">
                <table className="staff-table cr-table">
                  <thead><tr><th scope="col">向度</th><th scope="col">平均分</th><th scope="col">需要輔助</th><th scope="col">獨立完成</th></tr></thead>
                  <tbody>{data.dynamicAssessment.map(row => (
                    <tr key={row.key}>
                      <th scope="row">{row.label}</th>
                      <td>{f1(row.mean)}</td><td>{row.needsSupport} 次</td><td>{row.n - row.needsSupport} 次</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </section>
          )}
          <section className="cr-ai">
            <h2 className="staff-section-title">AI 整理：全班講解重點</h2>
            {insightBusy && <div className="staff-loading" role="status"><span className="staff-spinner" />AI 正在閱讀全班的作答與批改紀錄，約需 30 秒</div>}
            {insightError && <div className="staff-error" role="alert"><p className="staff-error__text">{insightError}</p></div>}
            {insights && <>
              <p className="staff-panel cr-summary">{insights.summary}</p>
              {insights.commonErrors.length > 0 && (
                <div className="cr-block">
                  <h3 className="cr-subtitle">全班常見錯誤</h3>
                  <div className="staff-table-wrap">
                    <table className="staff-table cr-table cr-errors">
                      <thead><tr><th>類型</th><th>學生原句</th><th>建議改法</th></tr></thead>
                      <tbody>{insights.commonErrors.map((e, i) => <tr key={i}><td data-cell="name">{e.title}</td><td data-label="學生原句"><span className="cr-wrong">{e.example}</span></td><td data-label="建議改法"><span className="cr-right">{e.fix}</span></td></tr>)}</tbody>
                    </table>
                  </div>
                </div>
              )}
              <div className="cr-criteria">
                {insights.criteria.map((c) => (
                  <div className="staff-panel cr-card cr-crit" key={c.key}>
                    <h3 className="staff-panel__title">{data.criteria.find(row => row.key === c.key)?.zh ?? ZH[c.key]}</h3>
                    {c.pattern && <p className="cr-text">{c.pattern}</p>}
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
                    {c.teach && <p className="cr-text cr-teach"><b>下節課可以教：</b>{c.teach}</p>}
                  </div>
                ))}
              </div>
            </>}
          </section>
        </>}

        <p className="cr-foot">分數由 AIEnglishWise 的 AI 依各向度評定（{range}）。{scale.convertedLegacy && '舊制分數已按比例換算為 4 分制。'}例句取自本班學生作答，講解重點由 AI 整理，僅供教學參考。產生於 {stamp(data.generatedAt)}。</p>
      </article>
      )}
    </div>
  );
}
