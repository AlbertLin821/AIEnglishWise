import { portfolioDocument, PORTFOLIO_LABELS } from '@speakingwise/shared';
import { DelayedStatus } from './PlatformNavigation.js';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { AdaptiveWritingEditor } from './AdaptiveWritingEditor.js';
import {
  count,
  CurrentStage,
  HistorySummary,
  label,
  PreviousResult,
  progressStyles,
  score,
  targetStatus,
  usageLabel,
} from './AdaptiveProgress.js';
import {
  diagnosisText,
  legacyScaffolds,
  scaffoldLabel,
  scaffolds,
  taskDescription,
  usedHintLabels,
  type Assignment,
  type Diagnosis,
  type GeneratePrompt,
  type Scaffold,
  type Translate as T,
  type WritingSequence,
  type WritingStep,
} from './adaptiveWriting.js';

type Edit = {
  category?: string;
  original: string;
  fix: string;
  reason: string;
  examples: string[];
};
type Note = { corrections: Edit[]; answer: string };
type Row = {
  key: string;
  score: number | 'NA' | 'REVIEW';
  zh: string;
  en: string;
  focusZh: string;
  focusEn: string;
};
type Entry = Note &
  Assignment & {
    diagnosis?: Diagnosis;
    matchedVariant?: boolean;
    hints?: string[];
    level: string;
    rows: Row[];
    overall: number | null;
    advice: Note[];
    prompt: string;
    date: string;
    available: number;
    opened: number;
    start: string;
    next: string;
    model: string;
    promptVersion: string;
  };
type RecordData = {
  identifier?: string;
  name: string;
  learner: string;
  version: number;
  history: Entry[];
  advice: Note[];
  opened: number;
  currentPractice?: Assignment & {
    index: number;
    prompt: string;
    available: number;
    matchedVariant: boolean;
  };
};
type Plan = Assignment & {
  title: string;
  threshold?: number;
  revision?: string;
  room: string;
  count: number;
  id: string;
  records: RecordData[];
  index: number;
  practice: boolean;
  start: string;
  available: number;
  prompt?: string;
  steps?: WritingStep[];
  openedHints?: Array<{ index: number; kind?: Scaffold; text: string }>;
};
type Data = { rooms: { id: string; name: string }[]; plans: Plan[] };
type Props = {
  staff?: boolean;
  speaking?: boolean;
  locale: string;
  load: () => Promise<Data>;
  send: (body: object) => Promise<{ hint?: string; id?: string }>;
  generatePrompt?: GeneratePrompt;
};
const pad: CSSProperties = {
  padding: '1rem',
  border: '1px solid var(--color-border, currentColor)',
  borderRadius: 'var(--radius-container, 8px)',
  marginBlock: '1rem',
  overflowWrap: 'anywhere',
  minWidth: 0,
};
const field: CSSProperties = {
  display: 'block',
  width: '100%',
  padding: 10,
  border: '1px solid currentColor',
  borderRadius: 6,
  font: 'inherit',
  marginBlock: 6,
  background: 'transparent',
  color: 'inherit',
};
const btn: CSSProperties = {
  border: '1px solid currentColor',
  borderRadius: 8,
  padding: '8px 14px',
  minHeight: 44,
  margin: '6px 8px 6px 0',
  fontWeight: 600,
  cursor: 'pointer',
};
const blue = { color: 'var(--ww-blue-600, #1e3a8a)' };
const sourceLabel = (variant: boolean | undefined, t: T, focus?: Scaffold) =>
  variant
    ? t('教師替代題', 'Teacher alternative', 'Đề thay thế của giáo viên')
    : focus
      ? t('原題加寫作要求', 'Main prompt with writing instructions', 'Đề chính kèm yêu cầu viết')
      : t('主要題目', 'Main prompt', 'Đề chính');
const dimensionNames = (t: T): Record<string, string> => ({
  ...Object.fromEntries(scaffolds.map((key) => [key, scaffoldLabel(key, t)])),
  complexity: t('複雜度', 'Complexity', 'Độ phức tạp'),
  accuracy: t('準確度', 'Accuracy', 'Độ chính xác'),
  fluency: t('流暢度', 'Fluency', 'Độ trôi chảy'),
  task: t('任務完成度', 'Task completion', 'Hoàn thành yêu cầu'),
  pragmatics: t('語用適切性', 'Pragmatic appropriateness', 'Mức độ phù hợp ngữ cảnh'),
});
function TeacherQuestion({
  question,
  name,
  typed,
  t,
}: {
  question: WritingStep;
  name: string;
  typed: boolean;
  t: T;
}) {
  const kinds = question.hints.length === scaffolds.length ? scaffolds : legacyScaffolds;
  return (
    <div style={{ marginBlock: '0.75rem' }}>
      <strong>{name}</strong>
      <p lang="en" style={{ whiteSpace: 'pre-wrap' }}>
        {question.prompt}
      </p>
      {question.hints.map((hint, i) => (
        <p key={i} style={{ whiteSpace: 'pre-wrap' }}>
          {typed && kinds[i] ? scaffoldLabel(kinds[i], t) + ' · ' : '💡 '}
          {hint}
        </p>
      ))}
    </div>
  );
}
function categoryLabel(key: string, t: T) {
  const categories: Record<string, string> = {
    agreement: t('主詞動詞一致', 'Subject-verb agreement', 'Sự hòa hợp giữa chủ ngữ và động từ'),
    tense: t('時態', 'Tense', 'Thì'),
    article: t('冠詞', 'Articles', 'Mạo từ'),
    preposition: t('介系詞', 'Prepositions', 'Giới từ'),
    vocabulary: t('用詞', 'Word choice', 'Cách dùng từ'),
    syntax: t('句型', 'Sentence structure', 'Cấu trúc câu'),
    organization: t('組織', 'Organization', 'Bố cục'),
    register: t('語氣', 'Tone', 'Giọng điệu'),
    task: t('任務完成', 'Task completion', 'Hoàn thành yêu cầu'),
    optional: t('延伸建議', 'Further suggestions', 'Gợi ý thêm'),
  };
  return categories[key] ?? key;
}
function Edits({ note, t }: { note: Note; t: T }) {
  return (
    <ul style={{ paddingInlineStart: 22, listStyle: 'disc' }}>
      {note.corrections.map((c, i) => (
        <li key={i} style={{ marginBlock: 12 }}>
          {c.category && <small>{categoryLabel(c.category, t)} · </small>}
          <strong
            style={
              c.category === 'optional' ? blue : { color: 'var(--color-danger-strong, #b42318)' }
            }
          >
            {c.original}
          </strong>{' '}
          → <b>{c.fix}</b>
          <p>{c.reason}</p>
          {c.examples.map((e, j) => (
            <p key={j} lang="en">
              {j + 1}. {e}
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}
function Advice({ notes, t }: { notes: Note[]; t: T }) {
  return (
    <>
      {notes.map((a, i) => (
        <details key={i} open={i === notes.length - 1}>
          <summary>{t('AI 建議', 'AI suggestions', 'Gợi ý AI')} {i + 1}</summary>
          <p style={{ whiteSpace: 'pre-wrap' }}>{a.answer}</p>
          <Edits note={a} t={t} />
        </details>
      ))}
    </>
  );
}
function Report({
  r,
  p,
  t,
  speaking,
  locale,
  answering,
}: {
  speaking?: boolean;
  locale: string;
  answering: boolean;
  r: RecordData;
  p: Plan;
  t: T;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [preview, setPreview] = useState(false);
  const rows = r.history;
  const current = r.currentPractice;
  const last = rows.at(-1);
  if (!last) return null;
  const target = p.threshold ?? 3;
  const names = dimensionNames(t);
  const trends = Object.keys(names).flatMap((key) => {
    const values = rows.map((e) => e.rows.find((x) => x.key === key)?.score);
    const first = values[0],
      end = values.at(-1);
    return typeof first === 'number' && typeof end === 'number'
      ? [
          {
            key,
            end,
            gain: end - first,
            low: values.filter((n) => typeof n === 'number' && n < target).length,
          },
        ]
      : [];
  });
  const best = [...trends].sort((a, b) => b.gain - a.gain)[0];
  const weak = [...trends].sort((a, b) => a.end - b.end)[0];
  const frequent = trends.filter((v) => v.low >= 2);
  const mistakes = new Map<string, Set<number>>();
  rows.forEach((e, i) =>
    e.corrections.forEach((c) => {
      if (c.category === 'optional') return;
      const k = c.category
        ? categoryLabel(c.category, t)
        : c.original.toLowerCase().trim() + ' → ' + c.fix.trim().toLowerCase();
      if (!mistakes.has(k)) mistakes.set(k, new Set());
      mistakes.get(k)!.add(i);
    }),
  );
  const repeated = [...mistakes].filter(([, s]) => s.size > 1);
  const title = p.title + ' · ' + r.name;
  const lang = locale === 'en' || locale === 'vi' ? locale : 'zh-TW';
  const edits = (note: Note) =>
    note.corrections
      .map((c) => [c.original + ' → ' + c.fix, c.reason, ...(c.examples ?? [])].join('\n'))
      .join('\n\n');
  const task =
    last.rows.find((d) => (d.key === 'task' || d.key === 'taskCompletion') && typeof d.score === 'number') ??
    last.rows.find((d) => typeof d.score === 'number');
  const focus = last.rows.find((d) => d.key === weak?.key);
  const makeReport = () =>
    portfolioDocument(
      {
        name: r.name,
        identifier: r.identifier,
        platform: speaking ? 'Speaking' : 'Writing',
        generatedAt: new Date().toISOString(),
        adaptive: p.title,
        summary:
          'CEFR ' +
          rows[0]!.level +
          ' → ' +
          last.level +
          ' · ' +
          ((lang === 'zh-TW' ? task?.zh : task?.en) || score(last.overall, t))
            .split(/(?<=[。！？.!?])\s*/u)
            .slice(0, 2)
            .join(' '),
        next: [
          last.diagnosis
            ? diagnosisText(last.diagnosis, t)
            : locale === 'zh-TW'
              ? focus?.focusZh
              : focus?.focusEn,
          last.next.replace(/^下一步[：:]\s*/, ''),
        ]
          .filter(Boolean)
          .join(' '),
        items: rows.map((e, i) => ({
          id: String(i),
          title: label(i, p.count, t) + ' · ' + e.level,
          mode: 'practice',
          startedAt: null,
          submittedAt: e.date,
          sections: [
            {
              title: [
                'CEFR ' + e.level,
                taskDescription(e, t),
                usageLabel(t) + ' ' + count(e.opened) + ' / ' + e.available,
              ]
                .filter(Boolean)
                .join(' · '),
              prompt: e.prompt,
              response: e.answer,
              score:
                e.overall == null ? t('需複核', 'Review', 'Cần kiểm tra') : e.overall + ' / 100',
              dimensions: e.rows.flatMap((d) =>
                typeof d.score === 'number'
                  ? [{ label: names[d.key] || d.key, score: d.score, max: 5 }]
                  : [],
              ),
              feedback: [
                e.diagnosis && diagnosisText(e.diagnosis, t),
                ...e.rows.map((d) =>
                  [names[d.key] || d.key, score(d.score, t), d.focusZh, d.zh, d.focusEn, d.en]
                    .filter(Boolean)
                    .join(' · '),
                ),
                edits(e),
                e.next,
                ...usedHintLabels(e, t),
              ]
                .filter(Boolean)
                .join('\n\n'),
              versions: e.advice.map((a, k) => ({
                at: '',
                source: t('建議', 'Advice', 'Gợi ý') + ' ' + (k + 1),
                text: a.answer + '\n' + edits(a),
              })),
            },
          ],
        })),
      },
      lang,
    );
  return (
    <section className="ap-report">
      <div>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 12 }}>
          <h3 style={{ minWidth: 0, margin: 0, paddingTop: 8 }}>{title}</h3>
          <button
            type="button"
            style={{ ...btn, margin: 0, marginInlineStart: 'auto', flexShrink: 0, maxWidth: '50%', paddingInline: 10 }}
            aria-expanded={preview}
            onClick={() => setPreview(!preview)}
          >
            {PORTFOLIO_LABELS[lang].load}
          </button>
        </div>
        {preview && (
          <div>
            <button type="button" style={btn} onClick={() => frame.current?.contentWindow?.print()}>
              {PORTFOLIO_LABELS[lang].print}
            </button>
            <iframe
              ref={frame}
              sandbox="allow-same-origin allow-modals"
              title={title}
              srcDoc={makeReport()}
              style={{ width: '100%', height: '65vh', border: 0 }}
            />
          </div>
        )}
        <HistorySummary rows={rows} total={p.count} threshold={p.threshold} t={t} />
        {current && current.difficulty && (
          <details style={{ marginBlock: '0.75rem' }}>
            <summary style={{ cursor: 'pointer', ...blue }}>
              {t('目前配題', 'Current assignment', 'Bài hiện tại')} ·{' '}
              {label(current.index, p.count, t)}
              {' · '}
              {taskDescription(current, t)}
            </summary>
            <p>
              {sourceLabel(current.matchedVariant, t, current.focus)} · {usageLabel(t)} · {count(r.opened)} /{' '}
              {current.available}
            </p>
            {!!current.hintKinds?.length && (
              <p>
                {t('提示順序', 'Hint order', 'Thứ tự gợi ý')} ·{' '}
                {current.hintKinds.map((k) => scaffoldLabel(k, t)).join(t('、', ', ', ', '))}
              </p>
            )}
            <p lang="en" style={{ whiteSpace: 'pre-wrap', marginBlock: '0.5rem' }}>
              {current.prompt}
            </p>
          </details>
        )}
        {rows.length > 1 && (
          <div className="ap-trends">
            <dl>
              <dt>{t('進步最多', 'Largest gain', 'Tiến bộ nhiều nhất')}</dt>
              <dd>
                {best && best.gain > 0
                  ? names[best.key] + ' +' + best.gain + '/5'
                  : t('尚無可比較的正向變化', 'No measurable gain yet', 'Chưa ghi nhận tiến bộ')}
              </dd>
              <dt>{t('重複修正', 'Repeated corrections', 'Lỗi lặp lại')}</dt>
              <dd>
                {repeated.map(([k, s]) => k + ' ×' + s.size).join(t('；', ', ', ', ')) ||
                  t('未見重複類型', 'No recurring issues', 'Không có lỗi lặp lại')}
              </dd>
              <dt>
                {t(`多次低於 ${target} 分`, `Repeatedly below ${target}`, `Nhiều lần dưới ${target} điểm`)}
              </dt>
              <dd>
                {frequent.map((v) => names[v.key]).join(t('、', ', ', ', ')) ||
                  t('無', 'None', 'Không có')}
              </dd>
              {weak && !last.diagnosis && (
                <>
                  <dt>{t('優先練習', 'Priority', 'Ưu tiên luyện tập')}</dt>
                  <dd>
                    {[names[weak.key], lang === 'zh-TW' ? focus?.focusZh : focus?.focusEn]
                      .filter(Boolean)
                      .join(' · ')}
                  </dd>
                </>
              )}
            </dl>
            {last.next && <p className="ap-next">{last.next}</p>}
          </div>
        )}
        {rows.map((e, i) => (
          <details key={i} open={!answering && i === rows.length - 1} className="ap-answer">
            <summary>
              {label(i, p.count, t)} · {new Date(e.date).toLocaleString(lang)} · {e.level} ·{' '}
              {score(e.overall, t)}
              {e.overall != null ? ' / 100' : ''}
            </summary>
            {e.difficulty && (
              <p style={blue}>
                {taskDescription(e, t)} · {sourceLabel(e.matchedVariant, t, e.focus)}
              </p>
            )}
            <h4 lang="en" style={{ whiteSpace: 'pre-wrap', fontWeight: 400 }}>
              {e.prompt}
            </h4>
            {!!e.hintKinds?.length && (
              <p>
                {t('可用輔助', 'Available support', 'Hỗ trợ có sẵn')} ·{' '}
                {e.hintKinds.map((k) => scaffoldLabel(k, t)).join(t('、', ', ', ', '))}
              </p>
            )}
            {e.available > 0 && !e.hintKinds && (
              <p>
                {t('已開啟的提示', 'Hints opened', 'Gợi ý đã mở')} ·{' '}
                {[1, 2, 3, 4].filter((i) => e.opened & (1 << (i - 1))).join(', ') || '0'}
              </p>
            )}
            {usedHintLabels(e, t).map((h, j) => (
              <p key={j}>💡 {h}</p>
            ))}
            <p style={{ whiteSpace: 'pre-wrap' }}>{e.answer}</p>
            {e.diagnosis && (
              <p style={{ ...blue, whiteSpace: 'pre-line', marginBlock: '0.75rem' }}>
                {diagnosisText(e.diagnosis, t)}
              </p>
            )}
            <table className="ap-table ap-feedback">
              <thead>
                <tr>
                  <th scope="col">{t('向度', 'Dimension', 'Tiêu chí')}</th>
                  <th scope="col" className="ap-number">{t('分數', 'Score', 'Điểm')} / 5</th>
                  <th scope="col">{t('改善建議', 'Feedback', 'Nhận xét')}</th>
                </tr>
              </thead>
              <tbody>
                {e.rows.map((d) => (
                  <tr key={d.key}>
                    <th scope="row">{names[d.key] ?? d.key}</th>
                    <td className="ap-number">
                      {score(d.score, t)}
                      {p.threshold !== undefined && <div>{targetStatus(d.score, p.threshold, t)}</div>}
                    </td>
                    <td>
                      {lang === 'zh-TW' ? <>
                        <strong style={blue}>{d.focusZh}</strong>
                        <p>{d.zh}</p>
                        <details><summary>English</summary><strong lang="en" style={blue}>{d.focusEn}</strong><p lang="en">{d.en}</p></details>
                      </> : <>
                        <strong lang="en" style={blue}>{d.focusEn}</strong>
                        <p lang="en">{d.en}</p>
                        <details><summary>繁體中文</summary><strong lang="zh-TW" style={blue}>{d.focusZh}</strong><p lang="zh-TW">{d.zh}</p></details>
                      </>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Edits note={e} t={t} />
            <p style={blue}>{e.next}</p>
            <Advice notes={e.advice} t={t} />
          </details>
        ))}
      </div>
    </section>
  );
}
function Recorder({ set, t }: { set: (b: Blob | null) => void; t: T }) {
  const rec = useRef<MediaRecorder | null>(null);
  const active = useRef(false);
  const [waiting, request] = useState(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      rec.current?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);
  const [recording, record] = useState(false),
    [url, show] = useState(''),
    [error, fail] = useState(false);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  async function start() {
    let stream: MediaStream | undefined;
    try {
      request(true);
      fail(false);
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const m = new MediaRecorder(stream);
      rec.current = m;
      const chunks: Blob[] = [];
      m.ondataavailable = (e) => chunks.push(e.data);
      m.onstop = () => {
        m.stream.getTracks().forEach((track) => track.stop());
        if (!active.current) return;
        record(false);
        const b = new Blob(chunks, { type: m.mimeType });
        if (!b.size || b.size > 10485760) {
          fail(true);
          return;
        }
        set(b);
        show(URL.createObjectURL(b));
      };
      m.start();
      set(null);
      record(true);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      fail(true);
    } finally {
      request(false);
    }
  }
  return (
    <div>
      <button
        type="button"
        style={{ ...btn, display: 'inline-flex', alignItems: 'center', gap: 8, background: recording ? 'var(--sw-red-600)' : 'var(--ww-blue-600)', color: 'white' }}
        disabled={waiting}
        onClick={() => (recording ? rec.current?.stop() : void start())}
      >
        <svg width="16" height="16" aria-hidden="true" viewBox="0 0 16 16" fill="currentColor">
          {recording ? <rect x="2" y="2" width="12" height="12" rx="2" /> : <circle cx="8" cy="8" r="6" />}
        </svg>
        {recording ? t('停止錄音', 'Stop', 'Dừng') : t('開始錄音', 'Record', 'Ghi âm')}
      </button>
      {url && !recording && <audio controls src={url} style={{ maxWidth: '100%' }} />}
      {error && (
        <p role="alert">
          {t(
            '請確認麥克風權限，錄音須小於 10 MB。',
            'Check microphone permissions and record under 10 MB.',
            'Kiểm tra quyền micrô và ghi dưới 10 MB.',
          )}
        </p>
      )}
    </div>
  );
}
export function AdaptivePractice({ staff, speaking, locale, load, send, generatePrompt }: Props) {
  const t: T = (zh, en, vi) => (locale === 'en' ? en : locale === 'vi' ? vi : zh);
  const [data, setData] = useState<Data>(),
    [busy, wait] = useState(false),
    [error, fail] = useState('');
  const [answer, write] = useState(''),
    [audio, setAudio] = useState<Blob | null>(null),
    [id, choose] = useState(''),
    [hint, show] = useState(''),
    [n, setN] = useState(1);
  const [draft, reset] = useState(0);
  const [authoring, setAuthoring] = useState<{
    initial: WritingSequence;
    id?: string;
    revision?: string;
  }>();
  const [notice, setNotice] = useState('');
  const dirty = useRef(false);
  const currentTask = useRef<HTMLHeadingElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const activity = useRef<HTMLSelectElement>(null);
  const p = data?.plans.find((x) => x.id === id) ?? data?.plans[0];
  const r = p?.records[0];
  const previous = r?.history.at(-1);
  const clear = () => {
    write('');
    setAudio(null);
    show('');
  };
  function changeDraft(next?: typeof authoring) {
    dirty.current = false;
    setAuthoring(next);
    setNotice('');
    fail('');
    reset((v) => v + 1);
  }
  function startDraft(edit: boolean) {
    if (!p?.steps) return;
    if (
      dirty.current &&
      !window.confirm(
        t('要放棄尚未儲存的變更嗎？', 'Discard unsaved changes?', 'Bỏ các thay đổi chưa lưu?'),
      )
    )
      return;
    const suffix = t('（複本）', ' (copy)', ' (bản sao)');
    changeDraft({
      ...(edit ? { id: p.id, revision: p.revision } : {}),
      initial: {
        room: p.room,
        threshold: p.threshold,
        title: edit ? p.title : p.title.slice(0, 120 - suffix.length) + suffix,
        steps: p.steps,
      },
    });
  }
  function publish(values: WritingSequence) {
    const operation = authoring?.id
      ? { action: 'edit', id: authoring.id, revision: authoring.revision }
      : { action: 'create' };
    void run({ ...values, ...operation }, (res) => {
      changeDraft();
      choose(res.id ?? '');
      setNotice(
        authoring?.id
          ? t('已儲存變更', 'Changes saved', 'Đã lưu thay đổi')
          : t('已發布給全班', 'Published to the class', 'Đã giao cho cả lớp'),
      );
    });
  }
  async function run(body?: object, done?: (x: { hint?: string; id?: string }) => void) {
    wait(true);
    fail('');
    setNotice('');
    try {
      const res = body ? await send(body) : {};
      // Once published, clear the submitted form even if refreshing the list fails.
      if (staff) done?.(res);
      const fresh = await load();
      if (p && !staff) {
        const next = fresh.plans.find((v) => v.id === p.id);
        if (next && next.index !== p.index) clear();
        choose(p.id);
      }
      setData(fresh);
      if (!staff) done?.(res);
      if (staff && res.id) requestAnimationFrame(() => activity.current?.focus());
    } catch (e) {
      const x = e as {
        response?: { status?: number; data?: { message?: string } };
        message?: string;
      };
      const message = x.response?.data?.message;
      if (!speaking && x.response?.status === 409) {
        if (staff && authoring?.id) {
          // Keep all edits in the mounted form. A conflict must never overwrite the original.
          setAuthoring({ initial: authoring.initial });
          fail(
            t(
              '原活動已變更或已有學生作答。已保留草稿，可改名發布為新活動，或取消後重新載入。',
              'The sequence changed or students started. Rename and publish your draft as a new sequence, or cancel and reload.',
              'Bài đã thay đổi hoặc đã có học sinh làm bài. Đổi tên và giao bản nháp thành bài mới hoặc hủy và tải lại.',
            ),
          );
        } else {
          fail(
            t(
              '題目或進度已更新，請重新載入並核對內容。',
              'The task or progress has changed. Reload and check the content.',
              'Đề bài hoặc tiến độ đã thay đổi. Hãy tải lại và kiểm tra.',
            ),
          );
        }
      } else {
        fail(String(message || x.message || 'Error'));
      }
      requestAnimationFrame(() => alert.current?.focus());
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void run();
  }, []);
  function act(action: string, number?: number) {
    if (!p) return;
    const body = {
      action,
      id: p.id,
      ...(!speaking && p.revision ? { revision: p.revision } : {}),
      index: p.index,
      version: r?.version ?? 0,
      answer: number == null ? answer : String(number),
    };
    const form = new FormData();
    if (speaking && audio && action !== 'hint') {
      Object.entries(body).forEach(([k, v]) => form.set(k, String(v)));
      form.set('audio', audio, 'answer');
    }
    void run(form.has('audio') ? form : body, (x) => {
      if (x.hint && !p.openedHints) show(x.hint);
      if (action === 'submit') {
        clear();
        requestAnimationFrame(() => currentTask.current?.focus());
      }
    });
  }
  return (
    <section
      className="ap-root"
      style={{ ...pad, textAlign: 'start', padding: staff ? '1rem' : 'clamp(0.5rem, 2.5vw, 1rem)' }}
    >
      <style>{progressStyles}</style>
      {(!staff || speaking) && (
        <h2 style={{ fontSize: '1.2rem', fontWeight: 700 }}>
          {speaking
            ? t('適性練習', 'Adaptive practice', 'Luyện tập thích ứng')
            : t('寫作適性練習', 'Adaptive writing practice', 'Luyện viết thích ứng')}
        </h2>
      )}
      {busy && (
        <DelayedStatus>
          <p role="status">{t('處理中，請稍候…', 'Processing…', 'Đang xử lý…')}</p>
        </DelayedStatus>
      )}
      {error && (
        <div role="alert" ref={alert} tabIndex={-1}>
          {error}{' '}
          <button style={btn} onClick={() => void run()}>
            {t('重新載入', 'Reload', 'Tải lại')}
          </button>
        </div>
      )}
      {data && (
        <fieldset disabled={busy} style={{ minWidth: 0, border: 0, padding: 0 }}>
          {staff && data.rooms.length === 0 && (
            <p>
              {t(
                '請先建立班級，再發布適性練習。',
                'Create a class before publishing a sequence.',
                'Hãy tạo lớp trước khi giao bài.',
              )}
            </p>
          )}
          {staff && !speaking && data.rooms.length > 0 && (
            <AdaptiveWritingEditor
              key={draft}
              rooms={data.rooms}
              t={t}
              publish={publish}
              generatePrompt={generatePrompt}
              initial={authoring?.initial}
              editing={!!authoring?.id}
              onDirtyChange={(changed) => {
                dirty.current = changed;
              }}
              onCancel={authoring ? () => changeDraft() : undefined}
            />
          )}
          {staff && speaking && data.rooms.length > 0 && (
            <details key={draft}>
              <summary style={{ cursor: 'pointer', paddingBlock: 12 }}>
                {t('建立前測、練習與後測', 'Create a learning sequence', 'Tạo chuỗi bài học')}
              </summary>
              <form
                onSubmit={(ev) => {
                  ev.preventDefault();
                  const f = new FormData(ev.currentTarget);
                  const steps = Array.from({ length: n + 2 }, (_, i) => ({
                    prompt: f.get('p' + i),
                    hints: [1, 2, 3].map((j) => f.get(i + 'h' + j)),
                  }));
                  void run(
                    { action: 'create', room: f.get('room'), title: f.get('title'), steps },
                    () => {
                      reset((v) => v + 1);
                      choose('');
                      setN(1);
                    },
                  );
                }}
              >
                <label>
                  {t('班級', 'Class', 'Lớp')}
                  <select name="room" style={field}>
                    {data.rooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t('活動名稱', 'Title', 'Tiêu đề')}
                  <input required name="title" maxLength={120} style={field} />
                </label>
                <label>
                  {t('練習次數', 'Practice activities', 'Số bài luyện tập')}
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={n}
                    onChange={(e) =>
                      setN(Math.max(1, Math.min(50, Math.floor(Number(e.target.value)))))
                    }
                    style={field}
                  />
                </label>
                {Array.from({ length: n + 2 }, (_, i) => (
                  <div style={pad} key={i === n + 1 ? 'post' : i}>
                    <label>
                      {label(i, n + 2, t)} · {t('英文題目', 'English prompt', 'Đề tiếng Anh')}
                      <textarea required name={'p' + i} maxLength={3000} style={field} />
                    </label>
                    {i > 0 &&
                      i <= n &&
                      [1, 2, 3].map((j) => (
                        <label key={j}>
                          {t('提示', 'Hint', 'Gợi ý')} {j}
                          <input required maxLength={1000} style={field} name={i + 'h' + j} />
                        </label>
                      ))}
                  </div>
                ))}
                <button type="submit" style={{ ...btn, background: 'var(--color-brand)', color: 'white' }}>
                  {t('發布給全班', 'Publish to class', 'Giao cho cả lớp')}
                </button>
              </form>
            </details>
          )}
          {!p ? (
            <p>{t('目前沒有已發布的適性活動。', 'No sequences published.', 'Chưa có bài tập.')}</p>
          ) : (
            <>
              {notice && <p role="status">{notice}</p>}
              {staff && !speaking && <h2>{t('已發布的適性練習', 'Published sequences', 'Bài luyện tập đã giao')}</h2>}
              <select
                ref={activity}
                disabled={!!authoring?.id}
                aria-label={t('活動', 'Sequence', 'Bài tập')}
                style={field}
                value={p.id}
                onChange={(e) => {
                  if (
                    !speaking &&
                    answer.trim() &&
                    !window.confirm(
                      t(
                        '切換活動會清除尚未送出的答案，仍要切換嗎？',
                        'Switching will discard your answer. Continue?',
                        'Chuyển bài sẽ xóa câu trả lời chưa nộp. Tiếp tục?',
                      ),
                    )
                  )
                    return;
                  clear();
                  setNotice('');
                  choose(e.target.value);
                }}
              >
                {data.plans.map((x) => (
                  <option key={x.id} value={x.id}>
                    {data.rooms.find((c) => c.id === x.room)?.name} · {x.title}
                  </option>
                ))}
              </select>
              {staff && !speaking && p.steps && (
                <div className="staff-actions">
                  {p.threshold !== undefined && (
                    <p>{t('達標門檻', 'Target', 'Ngưỡng đạt')} · {p.threshold}/5</p>
                  )}
                  {!p.records.length && p.revision && (
                    <button type="button" className="btn btn-secondary" onClick={() => startDraft(true)}>
                      {t('編輯題目', 'Edit tasks', 'Chỉnh sửa đề')}
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary" onClick={() => startDraft(false)}>
                    {t('複製並修改', 'Copy and edit', 'Sao chép và chỉnh sửa')}
                  </button>
                  {!!p.records.length && (
                    <p>
                      {t(
                        '學生已開始作答。若要調整題目，請複製為新活動。',
                        'Students have started. Copy the sequence to change tasks.',
                        'Học sinh đã bắt đầu. Sao chép bài để chỉnh sửa đề.',
                      )}
                    </p>
                  )}
                </div>
              )}
              {staff && (
                <details>
                  <summary>
                    {t('查看題目與提示', 'View tasks and hints', 'Xem đề và gợi ý')}
                  </summary>
                  {p.steps?.map((s, i) => (
                    <div key={i}>
                      <TeacherQuestion
                        question={s}
                        name={label(i, p.count, t)}
                        typed={!!s.variants}
                        t={t}
                      />
                      {s.variants?.map((v) => (
                        <TeacherQuestion
                          key={v.focus + v.difficulty}
                          question={v}
                          typed
                          t={t}
                          name={
                            t('替代題', 'Alternative', 'Đề thay thế') +
                            ' · ' +
                            taskDescription(v, t)
                          }
                        />
                      ))}
                    </div>
                  ))}
                </details>
              )}
              {!staff && p.prompt && (
                <div className="ap-task" key={p.id + p.index}>
                  <h3
                    ref={currentTask}
                    tabIndex={-1}
                    className="ap-heading"
                  >
                    <CurrentStage plan={p} t={t} />
                  </h3>
                  {!p.practice && (
                    <p className="ap-note">
                      {t(
                        '獨立作答，交卷後顯示批改。',
                        'Work independently. Feedback follows submission.',
                        'Tự làm bài. Xem nhận xét sau khi nộp.',
                      )}
                    </p>
                  )}
                  <p className="ap-prompt" lang="en">{p.prompt}</p>
                  {p.practice && (
                    <p className="ap-note">
                      {p.openedHints && p.available > 0
                        ? t('已開啟提示', 'Hints opened', 'Gợi ý đã mở') + ' · ' + p.openedHints.length + ' / ' + p.available
                        : t('本次可用提示', 'Available hints', 'Gợi ý có sẵn') +
                          ' · ' +
                          p.available}
                    </p>
                  )}
                  {Array.from({ length: p.available }, (_, i) => {
                    const kind = p.hintKinds?.[i];
                    const opened = p.openedHints?.some((h) => h.index === i);
                    return (
                      <button
                        type="button"
                        key={i}
                        className="ap-hint-button"
                        style={{ ...btn, padding: undefined }}
                        disabled={opened}
                        onClick={() => act('hint', i)}
                      >
                        💡 {kind ? scaffoldLabel(kind, t) : i + 1}
                        {opened && ' · ' + t('已開啟', 'Opened', 'Đã mở')}
                      </button>
                    );
                  })}
                  {!!p.openedHints?.length && (
                    <div role="status" className="ap-hints">
                      {p.openedHints.map((h) => (
                        <p key={h.index} style={{ whiteSpace: 'pre-wrap' }}>
                          <strong>{h.kind ? scaffoldLabel(h.kind, t) : h.index + 1}</strong> ·{' '}
                          {h.text}
                        </p>
                      ))}
                    </div>
                  )}
                  {hint && (
                    <p role="status" className="ap-hints">
                      {hint}
                    </p>
                  )}
                  {speaking ? (
                    <Recorder set={setAudio} t={t} />
                  ) : (
                    <textarea
                      aria-label={t('英文作答', 'Your answer', 'Bài làm')}
                      style={field}
                      rows={8}
                      maxLength={12000}
                      value={answer}
                      onChange={(e) => write(e.target.value)}
                    />
                  )}
                  {speaking && !audio && <p className="ap-note">
                    {t('完成錄音後即可交卷。', 'Finish recording to submit your answer.', 'Ghi âm xong để nộp bài.')}
                  </p>}
                  <Advice notes={r?.advice ?? []} t={t} />
                  {p.practice && (
                    <p className="ap-note">
                      {t(
                        '可使用 AI 建議，交卷後批改。',
                        'AI suggestions available before submission.',
                        'Có gợi ý AI trước khi nộp.',
                      )}
                    </p>
                  )}
                  {p.practice && (
                    <button
                      style={btn}
                      disabled={
                        (speaking ? !audio : !answer.trim()) || (r?.advice.length ?? 0) >= 3
                      }
                      onClick={() => act('advice')}
                    >
                      {t('AI 建議', 'AI suggestions', 'Gợi ý AI')} {r?.advice.length ?? 0}/3
                    </button>
                  )}
                  <button
                    style={speaking && audio ? { ...btn, background: 'var(--ww-blue-600)', color: 'white' } : { ...btn, ...blue }}
                    disabled={speaking ? !audio : !answer.trim()}
                    onClick={() => act('submit')}
                  >
                    {t('交卷並批改', 'Submit for feedback', 'Nộp bài để chấm')}
                  </button>
                  {p.practice && previous && <PreviousResult plan={p} previous={previous} t={t} />}
                </div>
              )}
              {!staff && !speaking && p.index >= p.count && (
                <h3 ref={currentTask} tabIndex={-1} role="status">
                  {t(
                    '已完成後測，可在下方查看批改與學習歷程。',
                    'Post-test complete. Review your feedback and progress below.',
                    'Đã hoàn thành bài kiểm tra cuối kỳ. Xem nhận xét và tiến độ bên dưới.',
                  )}
                </h3>
              )}
              {p.records.map((v) => (
                <Report
                  speaking={speaking}
                  locale={locale}
                  key={v.learner}
                  p={p}
                  r={v}
                  t={t}
                  answering={!staff && !!p.prompt}
                />
              ))}
            </>
          )}
        </fieldset>
      )}
    </section>
  );
}
