import { useEffect, useId, useRef, useState } from 'react';
import {
  readPromptText,
  scaffoldLabel,
  scaffolds,
  taskDescription,
  validPracticeHints,
  type GeneratePrompt,
  type Translate,
  type WritingStage,
} from './adaptiveWriting.js';

type Draft = { content: string; hints?: string[]; source: string };
export type PromptImport = Pick<Parameters<GeneratePrompt>[0], 'focus' | 'difficulty'> & {
  mode: 'text' | 'ai';
  title: string;
  stage: WritingStage;
  hasPrompt: boolean;
  hasHints: boolean;
  apply: (draft: Draft) => void;
};

type Props = {
  target: PromptImport;
  t: Translate;
  room: string;
  generate?: GeneratePrompt;
  applied: () => void;
  dismiss: () => void;
};

function message(code: string, ai: boolean, t: Translate) {
  switch (code) {
    case 'notText':
    case 'invalidText':
      return t(
        '請選擇有內容的 UTF-8 純文字檔（.txt）。',
        'Choose a nonempty UTF-8 text file (.txt).',
        'Chọn tệp văn bản UTF-8 (.txt) có nội dung.',
      );
    case 'promptLength':
      return t(
        '題目超過 3,000 字元，請縮短內容。',
        'Shorten the prompt to 3,000 characters.',
        'Rút ngắn đề xuống 3.000 ký tự.',
      );
    case 'fileType':
      return t(
        '請選擇 JPG、PNG、WebP 或 PDF。',
        'Choose a JPG, PNG, WebP or PDF.',
        'Chọn tệp JPG, PNG, WebP hoặc PDF.',
      );
    case 'fileSize':
      return t('請選擇 10 MB 以內的檔案。', 'Choose a file up to 10 MB.', 'Chọn tệp tối đa 10 MB.');
    case 'pdfPages':
      return t(
        '請選擇 6 頁以內的 PDF。',
        'Choose a PDF with up to 6 pages.',
        'Chọn tệp PDF tối đa 6 trang.',
      );
    case 'pdfProtected':
      return t(
        '請改用不需密碼的 PDF。',
        'Choose a PDF without a password.',
        'Chọn tệp PDF không có mật khẩu.',
      );
    case 'readFailed':
      return t(
        '無法讀取檔案，請重新選擇。',
        'Could not read this file. Choose another.',
        'Không đọc được tệp. Hãy chọn tệp khác.',
      );
    case 'materialSize':
      return t(
        '素材內容過多，請減少頁數或縮小圖片。',
        'Use fewer pages or a smaller image.',
        'Hãy giảm số trang hoặc kích thước ảnh.',
      );
    case 'DRAFT_IMAGES':
    case 'DRAFT_IMAGE_UNAVAILABLE':
      return t(
        '目前無法處理圖片，請更換素材或改用文字。',
        'Try another image or use text.',
        'Hãy đổi ảnh hoặc dùng văn bản.',
      );
    case 'DRAFT_INPUT':
      return t(
        '請檢查程度與參考素材，再試一次。',
        'Check the level and reference material, then try again.',
        'Kiểm tra trình độ và tài liệu, rồi thử lại.',
      );
    case 'DRAFT_HINTS':
      return t(
        '草稿需要四種提示，每則最多 1,000 字元。請重新生成或自行填寫。',
        'A practice draft needs four hints of up to 1,000 characters each. Regenerate or enter them manually.',
        'Bản nháp cần bốn gợi ý, mỗi gợi ý tối đa 1.000 ký tự. Hãy tạo lại hoặc tự nhập.',
      );
    case 'DRAFT_BUSY':
    case 'DRAFT_RATE_LIMIT':
      return t(
        '出題服務忙碌中，請稍後再試。',
        'The service is busy. Try again shortly.',
        'Dịch vụ đang bận. Vui lòng thử lại sau.',
      );
    case 'DRAFT_NOT_CONFIGURED':
      return t(
        '尚未設定 AI 出題，請聯絡管理員或直接輸入題目。',
        'AI generation is not configured. Contact an administrator or enter the question manually.',
        'Chưa cấu hình AI. Hãy liên hệ quản trị viên hoặc tự nhập đề.',
      );
    default:
      return ai
        ? t(
            '無法生成草稿，請調整素材或稍後重試。',
            'Could not generate a draft. Change the material or retry later.',
            'Chưa tạo được bản nháp. Hãy đổi tài liệu hoặc thử lại sau.',
          )
        : t(
            '讀取失敗。請檢查文字檔是否為 UTF-8 編碼。',
            'Check that the file uses UTF-8 encoding.',
            'Kiểm tra xem tệp có dùng mã hóa UTF-8 không.',
          );
  }
}

export function AdaptivePromptImport({ target, room, t, generate, applied, dismiss }: Props) {
  const ai = target.mode === 'ai';
  const practice = target.stage === 'practice';
  const dialog = useRef<HTMLDialogElement>(null);
  const review = useRef<HTMLHeadingElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const titleId = useId();
  const [level, setLevel] = useState(
    target.difficulty === 'guided' ? 'A2' : target.difficulty === 'challenge' ? 'B2' : 'B1',
  );
  const [hintLevel, setHintLevel] = useState('');
  const [type, setType] = useState('');
  const [keywords, setKeywords] = useState('');
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<Draft>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const replace = target.hasPrompt || Boolean(target.hasHints && preview?.hints);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    return () => request.current?.abort();
  }, []);

  useEffect(() => {
    if (preview) review.current?.focus();
  }, [preview]);

  function close() {
    request.current?.abort();
    dialog.current?.close();
  }

  function resetPreview() {
    setPreview(undefined);
    setError('');
  }

  async function prepare(textFile?: File) {
    if (busy) return;
    resetPreview();
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setBusy(true);
    try {
      if (textFile) {
        const content = await readPromptText(textFile);
        if (!signal.aborted) setPreview({ content, source: textFile.name });
      } else if (ai && generate) {
        const draft = await generate({
          room,
          stage: target.stage,
          focus: target.focus,
          difficulty: target.difficulty,
          level,
          ...(practice && { hintLevel: hintLevel || level }),
          type: type || undefined,
          keywords: keywords.trim(),
          file,
          signal,
        });
        if (signal.aborted) return;
        const content = draft.content.trim();
        if (!content) throw new Error('DRAFT_UNAVAILABLE');
        if (content.length > 3000) throw new Error('promptLength');
        const hints = practice ? draft.hints : undefined;
        if (practice && !validPracticeHints(hints)) throw new Error('DRAFT_HINTS');
        setPreview({
          content,
          hints,
          source: [draft.model, draft.promptVersion].filter(Boolean).join(' · '),
        });
      }
    } catch (e) {
      const data = (e as { response?: { data?: { code?: string; message?: string } } })?.response
        ?.data;
      if (!signal.aborted)
        setError(data?.code ?? data?.message ?? (e instanceof Error ? e.message : 'readFailed'));
    } finally {
      if (!signal.aborted) {
        setBusy(false);
        request.current = null;
      }
    }
  }

  return (
    <dialog
      className="aw-import"
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={close}
      onClose={dismiss}
    >
      <div className="aw-line">
        <h3 id={titleId}>
          {target.title} ·{' '}
          {ai
            ? t('AI 協助出題', 'Draft with AI', 'Tạo đề bằng AI')
            : t('匯入 TXT', 'Import TXT', 'Nhập TXT')}
        </h3>
        <button type="button" className="btn btn-secondary" onClick={close}>
          {t('關閉', 'Close', 'Đóng')}
        </button>
      </div>
      {target.focus && (
        <p>
          {scaffoldLabel(target.focus, t)} · {taskDescription(target, t)}
        </p>
      )}
      <fieldset disabled={busy}>
        {ai && (
          <>
            <div className="staff-filters">
              <label>
                {t('出題程度（CEFR）', 'Draft level (CEFR)', 'Trình độ ra đề (CEFR)')}
                <select
                  className="form-input"
                  name="draft-level"
                  value={level}
                  onChange={(e) => {
                    setLevel(e.target.value);
                    resetPreview();
                  }}
                >
                  {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              {practice && (
                <label>
                  {t('英文提示難度（CEFR）', 'Hint level (CEFR)', 'Trình độ gợi ý (CEFR)')}
                  <select
                    className="form-input"
                    name="hint-level"
                    value={hintLevel}
                    onChange={(e) => {
                      setHintLevel(e.target.value);
                      resetPreview();
                    }}
                  >
                    <option value="">{t('跟隨出題程度', 'Match task level', 'Theo trình độ đề')} ({level})</option>
                    {['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                  <small>{t('每則約 50–70 個英文單字', 'About 50–70 words each', 'Khoảng 50–70 từ mỗi gợi ý')}</small>
                </label>
              )}
              <label>
                {t('寫作題型', 'Writing task', 'Dạng bài viết')}
                <select
                  className="form-input"
                  name="draft-type"
                  value={type}
                  onChange={(e) => {
                    setType(e.target.value);
                    resetPreview();
                  }}
                >
                  <option value="">{t('自動選擇', 'Automatic', 'Tự chọn')}</option>
                  <option value="general_paragraph_writing">
                    {t('段落寫作', 'Paragraph', 'Đoạn văn')}
                  </option>
                  <option value="essay_writing">{t('英文作文', 'Essay', 'Bài luận')}</option>
                  <option value="paragraph_writing">
                    {t('圖表描述', 'Chart description', 'Mô tả biểu đồ')}
                  </option>
                  <option value="email_writing">{t('Email 撰寫', 'Email', 'Thư điện tử')}</option>
                  <option value="academic_discussion">
                    {t('學術討論', 'Academic discussion', 'Thảo luận học thuật')}
                  </option>
                </select>
              </label>
            </div>
            <label>
              <span className="form-label">
                {t(
                  '關鍵字或參考文字',
                  'Keywords or reference text',
                  'Từ khóa hoặc văn bản tham khảo',
                )}
              </span>
              <textarea
                className="form-input"
                rows={3}
                maxLength={4000}
                name="draft-keywords"
                value={keywords}
                placeholder={t(
                  '輸入主題或貼上文字，也可以只提供檔案。',
                  'Enter a topic, paste text or choose a file.',
                  'Nhập chủ đề, dán văn bản hoặc chọn tệp.',
                )}
                onChange={(e) => {
                  setKeywords(e.target.value);
                  resetPreview();
                }}
              />
            </label>
          </>
        )}
        <div className="staff-actions">
          <input
            type="file"
            ref={fileInput}
            hidden
            accept={ai ? 'image/jpeg,image/png,image/webp,application/pdf' : '.txt,text/plain'}
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = '';
              if (!picked) return;
              resetPreview();
              setFile(picked);
              if (!ai) void prepare(picked);
              else if (picked.size > 10 * 1024 * 1024) {
                setFile(undefined);
                setError('fileSize');
              }
            }}
          />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => fileInput.current?.click()}
          >
            {ai
              ? t('選擇圖片或 PDF', 'Choose image or PDF', 'Chọn ảnh hoặc PDF')
              : t('選擇 TXT 檔案', 'Choose TXT file', 'Chọn tệp TXT')}
          </button>
          {file && (
            <>
              <span>{file.name}</span>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setFile(undefined);
                  resetPreview();
                }}
              >
                {t('移除檔案', 'Remove file', 'Xóa tệp')}
              </button>
            </>
          )}
        </div>
        <p className="aw-caption">
          {ai &&
            practice &&
            t(
              'AI 會草擬題目和四種提示，套用後可逐項修改。',
              'AI drafts the prompt and four hints. You can edit each one after applying the draft.',
              'AI sẽ soạn đề và bốn gợi ý. Bạn có thể sửa từng mục sau khi áp dụng.',
            )}{' '}
          {ai
            ? t(
                '支援 JPG、PNG、WebP 或 PDF，最多 10 MB，PDF 限 6 頁。生成時會將素材送交 AI，請先移除個人資料。學生只會看到文字題目。',
                'Use a JPG, PNG, WebP or PDF up to 10 MB and 6 pages. Generating sends your material to AI. Remove personal information first. Students see the prompt as text only.',
                'Dùng JPG, PNG, WebP hoặc PDF tối đa 10 MB và 6 trang. Hãy bỏ thông tin cá nhân trước khi gửi tài liệu cho AI. Học sinh chỉ thấy đề dạng văn bản.',
              )
            : t(
                '選擇 UTF-8 純文字檔，每份檔案匯入一道英文題，最多 3,000 字元。原有提示會保留。',
                'Choose a UTF-8 .txt file with one English prompt, up to 3,000 characters. Existing hints stay unchanged.',
                'Chọn tệp .txt UTF-8 chứa một đề tiếng Anh, tối đa 3.000 ký tự. Các gợi ý cũ sẽ được giữ lại.',
              )}
        </p>
        {ai && !preview && (
          <button
            className="btn btn-primary"
            type="button"
            disabled={!file && !keywords.trim()}
            onClick={() => void prepare()}
          >
            {t('生成草稿', 'Generate draft', 'Tạo bản nháp')}
          </button>
        )}
      </fieldset>
      {busy && (
        <p role="status">
          {ai
            ? t('正在生成草稿…', 'Generating draft…', 'Đang tạo bản nháp…')
            : t('正在讀取檔案…', 'Reading file…', 'Đang đọc tệp…')}
        </p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {message(error, ai, t)}
        </p>
      )}
      {preview && (
        <div className="aw-preview">
          <h4 tabIndex={-1} ref={review}>
            {t('題目預覽', 'Preview prompt', 'Xem trước đề')}
          </h4>
          <p lang="en">{preview.content}</p>
          {preview.hints?.map((hint, i) => (
            <p key={i}>
              <strong>{scaffoldLabel(scaffolds[i]!, t)}</strong> · {hint}
            </p>
          ))}
          {ai ? (
            <details>
              <summary>{t('AI 生成資訊', 'AI generation details', 'Thông tin tạo bằng AI')}</summary>
              <small>{preview.source}</small>
            </details>
          ) : <small>{preview.source}</small>}
          <p className="aw-caption">
            {replace
              ? t(
                  '套用後會取代上方預覽所列的欄位。發布前仍可修改。',
                  'Applying replaces the fields shown in this preview. You can edit them before publishing.',
                  'Áp dụng sẽ thay các mục trong bản xem trước. Bạn có thể sửa trước khi giao bài.',
                )
              : t(
                  '套用後可繼續編輯。',
                  'You can edit the draft after applying it.',
                  'Bạn có thể sửa sau khi áp dụng.',
                )}
          </p>
          <div className="staff-actions">
            {ai && (
              <button type="button" className="btn btn-secondary" onClick={() => void prepare()}>
                {t('重新生成', 'Regenerate', 'Tạo lại')}
              </button>
            )}
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                target.apply(preview);
                applied();
                close();
              }}
            >
              {replace
                ? t('取代原稿', 'Replace draft', 'Thay bản nháp')
                : t('套用草稿', 'Apply draft', 'Áp dụng bản nháp')}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
