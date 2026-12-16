import {
  diagnosisText,
  difficultyLabel,
  scaffoldLabel,
  scaffolds,
  taskLabel,
  type Assignment,
  type Diagnosis,
  type Translate,
} from './adaptiveWriting.js';

type Rating = number | 'NA' | 'REVIEW';
type Result = Assignment & {
  level: string;
  start: string;
  overall: number | null;
  opened: number;
  available: number;
};
type Activity = Assignment & {
  index: number;
  count: number;
  threshold?: number;
  available: number;
  start: string;
};

export const progressStyles = `
  .ap-root {
    --ap-line: 1px solid var(--color-border, #cbd5e1);
    --ap-muted: var(--color-text-secondary, #475569);
    --ap-blue: var(--ww-blue-600, #1e3a8a);
    container-type: inline-size;
  }
  .ap-root :is(.ap-task, .ap-report) summary { cursor: pointer; min-height: 44px; padding-block: 10px; }
  .ap-root :is(.ap-task, .ap-report) summary:focus-visible {
    outline: 2px solid var(--ap-blue); outline-offset: 2px;
  }
  .ap-root .ap-task button { max-width: calc(100% - 8px); white-space: normal; }
  .ap-root .ap-task .ap-hint-button { padding: .5rem .625rem; color: var(--ap-blue); }
  .ap-root .ap-hint-button:disabled {
    background: var(--color-primary-light, #eef4fb); border-color: transparent;
    opacity: 1; cursor: default;
  }
  .ap-root .ap-heading {
    display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .75rem;
    font-size: 1.125rem; font-weight: 600; margin-block: 1rem .5rem;
    scroll-margin-top: 6rem;
  }
  .ap-root .ap-stage { display: inline-flex; align-items: center; flex-wrap: wrap; gap: .25rem .5rem; }
  .ap-root .ap-difficulty {
    font-weight: 500; font-size: .8125rem; color: var(--ap-blue);
    background: var(--color-primary-light, #eef4fb); border-radius: 4px; padding: .0625rem .375rem;
  }
  .ap-root .ap-focus { font-size: 1rem; font-weight: 500; color: var(--ap-blue); }
  .ap-root .ap-prompt {
    white-space: pre-wrap; line-height: 1.6; font-weight: 600; margin-block: .5rem .75rem; max-width: 76ch;
  }
  .ap-root .ap-note { color: var(--ap-muted); font-size: .875rem; font-weight: 400; line-height: 1.5; }
  .ap-root p.ap-note { margin-block: .5rem; }
  .ap-root .ap-hints, .ap-root .ap-next {
    border-inline-start: 3px solid var(--ap-blue); padding-inline-start: .75rem; margin-block: .75rem;
  }
  .ap-root .ap-hints p + p { margin-block-start: .5rem; }
  .ap-root .ap-previous { margin-top: .5rem; border-top: var(--ap-line); }
  .ap-root .ap-previous summary, .ap-root .ap-answer > summary { color: var(--ap-blue); font-weight: 600; }
  .ap-root .ap-ratings { display: flex; gap: .75rem 1.5rem; flex-wrap: wrap; margin-block: .75rem; }
  .ap-root .ap-ratings > div { flex: 0 1 9rem; min-width: 0; }
  .ap-root .ap-ratings dd { margin: 0; font-weight: 600; }
  .ap-root .ap-report {
    margin-block: 1rem; padding: 1rem; min-width: 0; border: var(--ap-line);
    border-radius: var(--radius-container, 8px); background: var(--color-surface, #fff);
  }
  .ap-root .ap-report h3 { font-size: 1.125rem; font-weight: 600; }
  .ap-root .ap-caption {
    display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap;
    gap: .25rem 1rem; margin-block: .25rem .75rem; text-align: start;
  }
  .ap-root .ap-table {
    width: 100%; border-collapse: collapse; text-align: start; font-variant-numeric: tabular-nums;
    line-height: 1.5;
  }
  .ap-root .ap-table :is(th, td) {
    border-bottom: var(--ap-line); padding: .625rem .75rem; text-align: start; vertical-align: middle;
  }
  .ap-root .ap-table thead th {
    border-top: var(--ap-line); font-size: .875rem; color: var(--ap-muted);
    font-weight: 600; background: var(--color-surface-alt, #f8fafc);
  }
  .ap-root .ap-table .ap-number { text-align: right; }
  .ap-root .ap-table .ap-start { color: var(--ap-muted); }
  .ap-root .ap-table th[scope=row] { font-weight: 600; }
  .ap-root .ap-progress { overflow-wrap: normal; line-height: 1.6; }
  .ap-root .ap-progress :is(th, td):not(:first-child) { text-align: center; }
  .ap-root .ap-progress thead th, .ap-root .ap-report .ap-note { font-size: .9375rem; line-height: 1.6; }
  .ap-root .ap-progress th:nth-child(2) { width: 18%; }
  .ap-root .ap-progress :is(th,td):nth-child(3) { width: 29%; }
  .ap-root .ap-progress th:last-child { width: 22%; }
  .ap-root .ap-trends { margin-block: 1rem; }
  .ap-root .ap-trends dl {
    display: grid; grid-template-columns: fit-content(38%) minmax(0, 1fr);
    gap: .375rem 1.25rem; margin: 0;
  }
  .ap-root .ap-trends dt { color: var(--ap-muted); }
  .ap-root .ap-trends dd { margin: 0; }
  .ap-root .ap-answer { border-top: var(--ap-line); }
  .ap-root .ap-answer[open] { padding-bottom: .75rem; }
  .ap-root .ap-feedback { table-layout: fixed; margin-block: .75rem; }
  .ap-root .ap-feedback :is(th, td) { vertical-align: top; }
  .ap-root .ap-feedback th:where(:first-child) { width: 25%; }
  .ap-root .ap-feedback th:where(:nth-child(2)) { width: 18%; }
  @container (max-width: 35rem) {
    .ap-root .ap-task .ap-hint-button { font-size: .875rem; padding-inline: .5rem; }
    .ap-root .ap-report {
      padding-inline: 0; border-inline: 0; border-bottom: 0; border-radius: 0; padding-bottom: 0;
      background: transparent;
    }
    .ap-root .ap-ratings { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: .5rem; }
    .ap-root .ap-table :is(th, td) { padding: .5rem .25rem; font-size: .875rem; }
    .ap-root .ap-progress thead th { font-size: .875rem; }
    .ap-root .ap-progress thead th span { display: none; }
    .ap-root .ap-progress tbody td:nth-child(3) { overflow-wrap: anywhere; }
    .ap-root .ap-stage { gap: .125rem .25rem; }
    .ap-root .ap-difficulty { padding-inline: .25rem; }
    .ap-root .ap-trends dl { gap: .375rem .75rem; }
    .ap-root .ap-feedback tr { display: grid; grid-template-columns: minmax(0,1fr) minmax(5rem, 38%); }
    .ap-root .ap-feedback tr > :is(th,td) { width: auto; border: 0; }
    .ap-root .ap-feedback tr > :last-child { grid-column: 1 / -1; padding-top: 0; border-bottom: var(--ap-line); }
    .ap-root .ap-feedback thead tr > :last-child {
      position: absolute; padding: 0; clip-path: inset(50%); height: 1px; width: 1px;
    }
  }
`;

export const count = (n: number) => [1, 2, 4, 8].filter((bit) => n & bit).length;
export const usageLabel = (t: Translate) =>
  t('輔助使用 / 可用', 'Support used / available', 'Hỗ trợ đã dùng / có sẵn');
export const label = (i: number, total: number, t: Translate) =>
  i === 0
    ? t('前測', 'Pre-test', 'Kiểm tra đầu vào')
    : i === total - 1
      ? t('後測', 'Post-test', 'Kiểm tra cuối kỳ')
      : t('練習', 'Practice', 'Luyện tập') + ' ' + i;

export function score(n: Rating | null, t: Translate) {
  if (n === 'REVIEW' || n == null) return t('需複核', 'Needs review', 'Cần kiểm tra');
  return n === 'NA' ? t('不適用', 'N/A', 'Không áp dụng') : String(n);
}

export function targetStatus(value: Rating, threshold: number, t: Translate) {
  if (typeof value !== 'number') return '';
  return value >= threshold ? t('達標', 'Met', 'Đạt') : t('未達標', 'Below target', 'Chưa đạt');
}

function Stage({
  index,
  total,
  difficulty,
  t,
}: Pick<Assignment, 'difficulty'> & {
  index: number;
  total: number;
  t: Translate;
}) {
  return (
    <span className="ap-stage">
      <span>{label(index, total, t)}</span>
      {difficulty && <span className="ap-difficulty">{difficultyLabel(difficulty, t)}</span>}
    </span>
  );
}

export function CurrentStage({ plan, t }: { plan: Activity; t: Translate }) {
  return (
    <>
      <Stage index={plan.index} total={plan.count} difficulty={plan.difficulty} t={t} />
      {plan.focus && <span className="ap-focus">{taskLabel(plan.focus, t)}</span>}
      {!plan.difficulty && plan.start && <span className="ap-focus">CEFR {plan.start}</span>}
    </>
  );
}

export function PreviousResult({
  plan,
  previous,
  t,
}: {
  plan: Activity;
  previous: Result & {
    rows: { key: string; score: Rating }[];
    diagnosis?: Diagnosis;
  };
  t: Translate;
}) {
  const threshold = plan.threshold ?? previous.diagnosis?.threshold;
  return (
    <details className="ap-previous">
      <summary>{t('查看上次結果', 'View previous result', 'Xem kết quả lần trước')}</summary>
      <p className="ap-note">
        {t(
          '整體進度（含前後測）',
          'Progress including both tests',
          'Tiến độ gồm cả hai bài kiểm tra',
        )}
        {' · '}
        {plan.index + 1}/{plan.count}
      </p>
      <p>
        <strong>
          {label(plan.index - 1, plan.count, t)} · {score(previous.overall, t)}
          {previous.overall != null && ' / 100'}
        </strong>{' '}
        · CEFR {previous.level}
      </p>
      {threshold !== undefined && (
        <dl className="ap-ratings">
          {scaffolds.map((key) => {
            const row = previous.rows.find((d) => d.key === key);
            if (!row) return null;
            return (
              <div key={key}>
                <dt>{scaffoldLabel(key, t)}</dt>
                <dd>
                  {score(row.score, t)} {targetStatus(row.score, threshold, t)}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {previous.diagnosis && (
        <p style={{ whiteSpace: 'pre-line' }}>{diagnosisText(previous.diagnosis, t)}</p>
      )}
      {previous.difficulty && plan.difficulty && (
        <p className="ap-note">
          {t('難度', 'Difficulty', 'Độ khó')} · {difficultyLabel(previous.difficulty, t)} →{' '}
          {difficultyLabel(plan.difficulty, t)} · {t('可用提示', 'Available hints', 'Gợi ý có sẵn')}
          {' · '}
          {previous.available} → {plan.available}
        </p>
      )}
    </details>
  );
}

export function HistorySummary({
  rows,
  total,
  threshold,
  t,
}: {
  rows: Result[];
  total: number;
  threshold?: number;
  t: Translate;
}) {
  return (
    <>
      <table className="ap-table ap-progress">
        <caption>
          <span className="ap-caption">
            <strong>
              {t('學習歷程', 'Learning history', 'Quá trình học')} · {rows.length}/{total}
            </strong>
            {threshold !== undefined && (
              <span className="ap-note">
                {t('達標門檻', 'Target', 'Ngưỡng đạt')} {threshold}/5
              </span>
            )}
          </span>
        </caption>
        <thead>
          <tr>
            <th scope="col">{t('階段', 'Stage', 'Giai đoạn')}</th>
            <th scope="col" className="ap-number">
              {t('分數', 'Score', 'Điểm')} <span>/ 100</span>
            </th>
            <th scope="col">CEFR</th>
            <th scope="col" className="ap-number" title={usageLabel(t)}>
              {t('提示使用', 'Hints used', 'Gợi ý')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((entry, i) => (
            <tr key={i}>
              <th scope="row">
                <Stage index={i} total={total} difficulty={entry.difficulty} t={t} />
              </th>
              <td className="ap-number">
                <strong>{score(entry.overall, t)}</strong>
              </td>
              <td>
                {entry.start?.trim() && entry.start.trim() !== entry.level && (
                  <span className="ap-start">{entry.start} → </span>
                )}
                {entry.level}
              </td>
              <td className="ap-number">
                {entry.available || entry.opened
                  ? count(entry.opened) + ' / ' + entry.available
                  : t('無提示', 'None', 'Không có')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ap-note">
        {t(
          'CEFR 為 AI 估計的程度。各適用向度等權換算百分制，需複核時暫不計總分。',
          'AI estimates the CEFR level. Scores out of 100 give equal weight to applicable criteria. No total is shown during review.',
          'CEFR do AI ước tính. Các tiêu chí áp dụng có trọng số bằng nhau trên thang 100. Chưa tính tổng khi cần kiểm tra.',
        )}
      </p>
    </>
  );
}
