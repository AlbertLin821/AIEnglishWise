import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AdaptivePromptImport, type PromptImport } from './AdaptivePromptImport.js';
import {
  difficultyLabel,
  scaffoldLabel,
  scaffolds,
  taskDescription,
  type Difficulty,
  type GeneratePrompt,
  type Translate,
  type WritingSequence,
  type WritingStage,
  type WritingStep,
} from './adaptiveWriting.js';

type Props = {
  rooms: { id: string; name: string }[];
  t: Translate;
  publish: (data: WritingSequence) => void;
  initial?: WritingSequence;
  editing?: boolean;
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  generatePrompt?: GeneratePrompt;
};

const difficulties: Difficulty[] = ['guided', 'standard', 'challenge'];
const choices = scaffolds.flatMap((focus) =>
  difficulties.map((difficulty) => ({ focus, difficulty })),
);
type Choice = (typeof choices)[number];
type Alternative = { id: number; choice: Choice; initial?: WritingStep };

function initialRounds(initial?: WritingSequence): Alternative[][] {
  if (!initial) return [[], []];
  let id = 0;
  return initial.steps.slice(1, -1).map((step) =>
    (step.variants ?? []).map((variant) => ({
      id: id++,
      choice: choices.find(
        (c) => c.focus === variant.focus && c.difficulty === variant.difficulty,
      )!,
      initial: variant,
    })),
  );
}

type PromptProps = {
  t: Translate;
  name: string;
  title: string;
  stage: WritingStage;
  choice?: Choice;
  initial?: WritingStep;
  allowAI: boolean;
  open: (tool: PromptImport) => void;
};

function PromptFields({ t, name, title, stage, choice, initial, allowAI, open }: PromptProps) {
  const [prompt, setPrompt] = useState(initial?.prompt ?? '');
  const [hints, setHints] = useState(() => scaffolds.map((_, i) => initial?.hints[i] ?? ''));
  const [status, setStatus] = useState('');
  const practice = stage === 'practice';
  const label = !practice
    ? t('英文題目', 'English prompt', 'Đề tiếng Anh')
    : choice
      ? t('替代題（英文）', 'Alternative prompt (English)', 'Đề thay thế (tiếng Anh)')
      : t('主要題目（英文）', 'Main prompt (English)', 'Đề chính (tiếng Anh)');
  const examples = {
    understanding: t(
      '讀者是誰？題目要你回應什麼？',
      'Who will read this? What do they need?',
      'Ai sẽ đọc bài? Họ cần biết gì?',
    ),
    content: t(
      '哪個例子能支持你的想法？',
      'Which example supports your idea?',
      'Ví dụ nào giúp làm rõ ý của em?',
    ),
    organization: t(
      '先說明主張，再用例子支持它。',
      'State your point, then give an example.',
      'Nêu ý chính rồi đưa ra ví dụ.',
    ),
  };
  const choose = (mode: PromptImport['mode']) =>
    open({
      mode,
      title,
      stage,
      ...choice,
      hasPrompt: Boolean(prompt.trim()),
      hasHints: hints.some((h) => h.trim()),
      apply: (draft) => {
        setPrompt(draft.content);
        if (practice && draft.hints) setHints(draft.hints);
        setStatus(draft.source);
      },
    });
  return (
    <div className="aw-prompt" data-prompt={name}>
      <div className="aw-line">
        <label className="form-label" htmlFor={'aw-' + name}>
          {label}
        </label>
        <div className="staff-actions">
          <button
            type="button"
            className="btn btn-secondary"
            aria-haspopup="dialog"
            onClick={() => choose('text')}
          >
            {t('匯入 TXT', 'Import TXT', 'Nhập TXT')}
          </button>
          {allowAI && (
            <button
              type="button"
              className="btn btn-secondary"
              aria-haspopup="dialog"
              onClick={() => choose('ai')}
            >
              {t('AI 協助出題', 'Draft with AI', 'Tạo đề bằng AI')}
            </button>
          )}
        </div>
      </div>
      <textarea
        className="form-input"
        id={'aw-' + name}
        name={name}
        lang="en"
        required
        rows={3}
        maxLength={3000}
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder={t(
          '直接輸入或貼上英文題目',
          'Type or paste an English prompt',
          'Nhập hoặc dán đề tiếng Anh',
        )}
      />
      <div className="aw-line aw-caption">
        <span role="status">
          {status ||
            (allowAI &&
              stage === 'pre' &&
              t(
                '要用關鍵字、圖片或 PDF 出題，請選「AI 協助出題」。',
                'Choose “Draft with AI” to use keywords, an image or a PDF.',
                'Chọn “Tạo đề bằng AI” để dùng từ khóa, ảnh hoặc PDF.',
              ))}
        </span>
        <span>{prompt.length} / 3000</span>
      </div>
      {practice && (
        <div className="aw-hints">
          {scaffolds.map((key, i) => (
            <label key={key}>
              <span className="form-label">
                {scaffoldLabel(key, t)} · {t('提示', 'Hint', 'Gợi ý')}
              </span>
              <textarea
                className="form-input"
                name={name + '-' + key}
                required
                maxLength={1000}
                rows={2}
                value={hints[i] ?? ''}
                onChange={(e) => setHints(hints.map((v, j) => (i === j ? e.target.value : v)))}
                placeholder={examples[key]}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdaptiveWritingEditor({
  rooms,
  t,
  publish,
  initial,
  editing,
  onCancel,
  onDirtyChange,
  generatePrompt,
}: Props) {
  const [rounds, setRounds] = useState(() => initialRounds(initial));
  const [count, setCount] = useState(rounds.length);
  const [room, setRoom] = useState(initial?.room ?? rooms[0]?.id ?? '');
  const [tool, open] = useState<PromptImport>();
  const nextId = useRef(rounds.reduce((n, items) => n + items.length, 0));
  const dirty = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const summary = useRef<HTMLElement>(null);
  const pre = t('前測', 'Pre-test', 'Kiểm tra đầu vào');
  const post = t('後測', 'Post-test', 'Kiểm tra cuối kỳ');
  const roundName = (i: number) => t('練習', 'Practice', 'Luyện tập') + ' ' + (i + 1);
  const tools = { t, allowAI: Boolean(generatePrompt), open };

  useEffect(() => {
    if (initial) summary.current?.focus();
  }, []);

  function markChanged() {
    if (dirty.current) return;
    dirty.current = true;
    onDirtyChange?.(true);
  }

  function resize(n: number) {
    setCount(n);
    if (n > rounds.length)
      setRounds([...rounds, ...Array.from({ length: n - rounds.length }, () => [])]);
  }

  function jump(name: string) {
    const target = form.current?.elements.namedItem(name);
    if (!(target instanceof HTMLElement)) return;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center' });
  }

  function cancel() {
    if (
      dirty.current &&
      !window.confirm(
        t('要放棄尚未儲存的變更嗎？', 'Discard unsaved changes?', 'Bỏ các thay đổi chưa lưu?'),
      )
    )
      return;
    onDirtyChange?.(false);
    onCancel?.();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (tool) return;
    for (const input of event.currentTarget.querySelectorAll<
      HTMLInputElement | HTMLTextAreaElement
    >('input[name=title], textarea:enabled')) {
      if (!input.value.trim()) {
        input.setCustomValidity(t('請填寫內容。', 'Enter some text.', 'Vui lòng nhập nội dung.'));
        input.reportValidity();
        input.setCustomValidity('');
        return;
      }
    }
    const data = new FormData(event.currentTarget);
    const read = (key: string) => String(data.get(key) ?? '').trim();
    const question = (name: string) => ({
      prompt: read(name),
      hints: scaffolds.map((key) => read(name + '-' + key)),
    });
    publish({
      room,
      title: read('title'),
      steps: [
        { prompt: read('pre'), hints: [] },
        ...rounds.slice(0, count).map((alternatives, i) => ({
          ...question('practice-' + (i + 1)),
          variants: alternatives.map(({ id, choice }) => ({
            ...choice,
            ...question('variant-' + id),
          })),
        })),
        { prompt: read('post'), hints: [] },
      ],
    });
  }

  return (
    <details className="staff-fold adaptive-writing-editor" open={initial ? true : undefined}>
      <summary ref={summary}>
        {editing
          ? t('編輯適性練習', 'Edit adaptive practice', 'Chỉnh sửa bài luyện tập')
          : initial
            ? t('複製為新活動', 'Copy to a new sequence', 'Sao chép thành bài mới')
            : t('建立前測、練習與後測', 'Create a learning sequence', 'Tạo chuỗi bài học')}
      </summary>
      <form ref={form} onSubmit={submit} onChange={markChanged}>
        <div className="staff-filters">
          <label>
            {t('班級', 'Class', 'Lớp')}
            <select
              className="form-input"
              name="room"
              required
              value={room}
              disabled={editing}
              onChange={(e) => setRoom(e.target.value)}
            >
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('活動名稱', 'Title', 'Tiêu đề')}
            <input
              className="form-input"
              required
              name="title"
              maxLength={120}
              defaultValue={initial?.title}
            />
          </label>
          <label>
            {t(
              '練習次數（1 到 50 次）',
              'Practice rounds (1 to 50)',
              'Số bài luyện tập (1 đến 50)',
            )}
            <input
              className="form-input"
              name="round-count"
              type="number"
              min={1}
              max={50}
              required
              defaultValue={rounds.length}
              onChange={({ currentTarget }) => {
                if (currentTarget.validity.valid) resize(currentTarget.valueAsNumber);
              }}
            />
          </label>
        </div>
        <div className="aw-setup">
          <nav
            className="staff-actions"
            aria-label={t('跳至題目', 'Jump to a prompt', 'Chuyển đến đề')}
          >
            <strong>{t('作答順序', 'Sequence', 'Trình tự')}</strong>
            <button type="button" className="btn btn-secondary" onClick={() => jump('pre')}>
              {pre}
            </button>
            {count <= 4 ? (
              rounds.slice(0, count).map((_, i) => (
                <button
                  key={i}
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => jump('practice-' + (i + 1))}
                >
                  {roundName(i)}
                </button>
              ))
            ) : (
              <select
                className="form-input"
                aria-label={t('跳至練習', 'Jump to practice', 'Chọn bài luyện tập')}
                value=""
                onChange={(e) => {
                  e.stopPropagation();
                  jump(e.target.value);
                }}
              >
                <option value="" disabled>
                  {t('選擇練習', 'Choose practice', 'Chọn bài luyện tập')} ({count})
                </option>
                {rounds.slice(0, count).map((_, i) => (
                  <option key={i} value={'practice-' + (i + 1)}>
                    {roundName(i)}
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => jump('post')}>
              {post}
            </button>
          </nav>
          {count < rounds.length && (
            <p role="status">
              {t(
                '已隱藏的練習不會發布。增加次數可還原內容。',
                'Hidden rounds will be omitted. Increase the count to restore them.',
                'Bài đã ẩn sẽ không được giao. Tăng số bài để khôi phục.',
              )}
            </p>
          )}
          {initial?.steps[1]?.variants === undefined && initial && (
            <p>
              {t(
                '原活動的提示依編號排列。請確認內容符合下方三種輔助。',
                'The original hints were numbered. Check that they match the three support labels below.',
                'Gợi ý cũ được đánh số. Hãy kiểm tra nội dung theo ba mục hỗ trợ bên dưới.',
              )}
            </p>
          )}
          <p>
            {t(
              '學生獨立完成前測與後測。AI 批改前測和每次練習後，會依學生需要安排下次練習的重點和提示順序。系統會依成績調整難度，提供 0 到 3 個提示。',
              'Students take both tests independently. After the pre-test and each practice round, AI prioritizes the skills and hints each student needs next. Scores determine the difficulty and how many hints are available (0 to 3).',
              'Học sinh tự làm bài kiểm tra đầu vào và cuối kỳ. Sau bài đầu vào và mỗi lần luyện tập, AI chọn kỹ năng cần ưu tiên và sắp xếp gợi ý cho từng em. Hệ thống điều chỉnh độ khó và số gợi ý từ 0 đến 3 theo điểm số.',
            )}
          </p>
          <details>
            <summary>
              {t('練習難度怎麼調整？', 'How does difficulty change?', 'Độ khó thay đổi thế nào?')}
            </summary>
            <p>
              {t(
                '前測分數和 CEFR 決定起點。練習達 80 分，下一題提高一級並減少一個提示。低於 60 分則降低一級並增加一個提示。其餘分數或待複核時，維持難度與提示數。難度分為基礎、標準、進階。使用提示不扣分。',
                'The pre-test score and CEFR set the starting level. A practice score of 80 or more raises difficulty one level and removes one hint. Below 60, difficulty drops one level and one hint is added. Other scores and pending reviews keep both settings. Hints do not cost points.',
                'Điểm đầu vào và CEFR quyết định mức ban đầu. Từ 80 điểm, bài tiếp theo tăng một mức và bớt một gợi ý. Dưới 60 điểm, bài giảm một mức và thêm một gợi ý. Các điểm khác hoặc bài chờ kiểm tra giữ nguyên cả hai. Dùng gợi ý không bị trừ điểm.',
              )}
            </p>
          </details>
        </div>
        <fieldset>
          <legend>{pre}</legend>
          <PromptFields {...tools} name="pre" title={pre} stage="pre" initial={initial?.steps[0]} />
        </fieldset>
        {rounds.map((alternatives, i) => {
          const unused = choices.find((choice) => !alternatives.some((a) => a.choice === choice));
          const update = (items: Alternative[]) => {
            markChanged();
            setRounds(rounds.map((row, j) => (j === i ? items : row)));
          };
          const round = roundName(i);
          return (
            <fieldset key={i} hidden={i >= count} disabled={i >= count}>
              <legend>{round}</legend>
              {i === 0 && (
                <p className="aw-caption">
                  {t(
                    '填寫主要題目和三種提示。可另加替代題，練習重點與難度都符合時才會使用。若沒有符合的替代題，系統會依重點與難度為原題加上寫作要求。',
                    'Provide one prompt and three hints. An alternative is used when both the skill and difficulty match. Otherwise the system adds writing instructions to the main prompt for that skill and level.',
                    'Nhập đề chính và ba gợi ý. Học sinh nhận đề thay thế khi kỹ năng và độ khó đều khớp. Nếu không, hệ thống bổ sung yêu cầu viết theo kỹ năng và độ khó vào đề chính.',
                  )}
                </p>
              )}
              <PromptFields
                {...tools}
                name={'practice-' + (i + 1)}
                title={round}
                stage="practice"
                initial={
                  initial && i + 1 < initial.steps.length - 1 ? initial.steps[i + 1] : undefined
                }
              />
              {alternatives.map(({ id, choice, initial: previous }, j) => {
                const alternative = t('替代題', 'Alternative', 'Đề thay thế') + ' ' + (j + 1);
                return (
                  <fieldset key={id} className="aw-alternative">
                    <legend>{alternative}</legend>
                    <div className="staff-actions aw-choice">
                      <label>
                        <span className="form-label">
                          {t('練習重點與難度', 'Skill and difficulty', 'Kỹ năng và độ khó')}
                        </span>
                        <select
                          className="form-input"
                          autoFocus={!previous}
                          value={choices.indexOf(choice)}
                          onChange={({ currentTarget }) => {
                            const selected = choices[Number(currentTarget.value)]!;
                            update(
                              alternatives.map((a) =>
                                a.id === id ? { ...a, choice: selected } : a,
                              ),
                            );
                          }}
                        >
                          {choices.map((option, k) => (
                            <option
                              key={k}
                              value={k}
                              disabled={alternatives.some(
                                (a) => a.id !== id && a.choice === option,
                              )}
                            >
                              {scaffoldLabel(option.focus, t)} ·{' '}
                              {difficultyLabel(option.difficulty, t)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <span aria-live="polite">
                        {t('題型', 'Task', 'Dạng bài')} · {taskDescription(choice, t)}
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-ghost-danger"
                        aria-label={
                          t('移除替代題', 'Remove alternative', 'Xóa đề thay thế') +
                          ' ' +
                          (j + 1) +
                          ' · ' +
                          round
                        }
                        onClick={(event) => {
                          const fields =
                            event.currentTarget.closest('fieldset')?.querySelectorAll('textarea') ??
                            [];
                          if (
                            Array.from(fields).some((field) => field.value.trim()) &&
                            !window.confirm(
                              t(
                                '要移除這份替代題和提示嗎？',
                                'Remove this alternative and its hints?',
                                'Xóa đề thay thế và các gợi ý này?',
                              ),
                            )
                          )
                            return;
                          update(alternatives.filter((a) => a.id !== id));
                        }}
                      >
                        {t('移除替代題', 'Remove alternative', 'Xóa đề thay thế')}
                      </button>
                    </div>
                    <PromptFields
                      {...tools}
                      name={'variant-' + id}
                      title={round + ' · ' + alternative}
                      stage="practice"
                      choice={choice}
                      initial={previous}
                    />
                  </fieldset>
                );
              })}
              <div className="staff-actions">
                {unused && (
                  <button
                    className="btn btn-secondary"
                    type="button"
                    onClick={() =>
                      update([...alternatives, { id: nextId.current++, choice: unused }])
                    }
                  >
                    {t('新增替代題', 'Add alternative', 'Thêm đề thay thế')}
                  </button>
                )}
                <span className="aw-caption">
                  {t('替代題（選填）', 'Optional alternatives', 'Đề thay thế tùy chọn')} ·{' '}
                  {alternatives.length} / {choices.length}
                </span>
              </div>
            </fieldset>
          );
        })}
        <fieldset>
          <legend>{post}</legend>
          <PromptFields
            {...tools}
            name="post"
            title={post}
            stage="post"
            initial={initial?.steps.at(-1)}
          />
        </fieldset>
        <div className="aw-line">
          <button type="button" className="btn btn-secondary" onClick={() => jump('title')}>
            {t('回到活動設定', 'Back to settings', 'Về phần cài đặt')}
          </button>
          <div className="staff-actions">
            {onCancel && (
              <button type="button" className="btn btn-secondary" onClick={cancel}>
                {t('取消', 'Cancel', 'Hủy')}
              </button>
            )}
            <button className="btn btn-primary" type="submit">
              {editing
                ? t('儲存變更', 'Save changes', 'Lưu thay đổi')
                : t('發布給全班', 'Publish to class', 'Giao cho cả lớp')}
            </button>
          </div>
        </div>
      </form>
      {tool && (
        <AdaptivePromptImport
          t={t}
          room={room}
          target={tool}
          generate={generatePrompt}
          applied={markChanged}
          dismiss={() => open(undefined)}
        />
      )}
    </details>
  );
}
