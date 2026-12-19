import { useLayoutEffect, useRef, useState } from 'react';
import { questionsApi, type PracticeQuestionDraft } from '../api';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';
import { readPracticeSource } from '../utils/practiceQuestionSource';
import type { WritingQuestionType } from '../utils/writingQuestionMeta';
import { useConfirm } from './ConfirmProvider';
import './PracticeQuestionGenerator.css';

type Props = {
  examId: number;
  type: WritingQuestionType;
  hasDraft: boolean;
  hasImage: boolean;
  uploadingImage: boolean;
  busy: boolean;
  onBusyChange: (value: boolean) => void;
  onDraft: (draft: PracticeQuestionDraft, imageUrl?: string) => void;
};

type Source = {
  fileName: string;
  data: Omit<Awaited<ReturnType<typeof readPracticeSource>>, 'isPdf'>;
  isPhoto: boolean;
  uploadedUrl?: string;
};

const levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

function validDraft(draft: PracticeQuestionDraft) {
  if (typeof draft?.content !== 'string' || !draft.content.trim() || !Array.isArray(draft.hints)) return false;
  const { content: _content, hints, ...metadata } = draft;
  // The main editor escapes its prompt. Other text fields also support legacy HTML in student previews.
  const plain = (value: unknown) => typeof value === 'string' && !/<[a-z!/?][^>]*>/i.test(value);
  return hints.every(plain) && Object.values(metadata).every((value) => value == null || plain(value));
}

export default function PracticeQuestionGenerator({
  examId,
  type,
  hasDraft,
  hasImage,
  uploadingImage,
  busy,
  onBusyChange,
  onDraft,
}: Props) {
  const { interfaceLocale } = useTeacherLocale();
  const t = (zh: string, en: string, vi: string) =>
    interfaceLocale === 'vi' ? vi : interfaceLocale === 'en' ? en : zh;
  const confirm = useConfirm();
  const [assisted, setAssisted] = useState(false);
  const [level, setLevel] = useState('B1');
  const [keywords, setKeywords] = useState('');
  const [source, setSource] = useState<Source>();
  const [reading, setReading] = useState(false);
  const [attach, setAttach] = useState(false);
  const [error, setError] = useState('');
  const [generated, setGenerated] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const generateButton = useRef<HTMLButtonElement>(null);
  const fileRequest = useRef(0);
  const request = useRef<AbortController | null>(null);
  const visualTask = type === 'essay' || type === 'paragraph_writing';
  const canAttach = source?.isPhoto && type !== 'essay_writing' && type !== 'chinese_writing';
  const attachImage = Boolean(canAttach && attach);

  // A new file changes the preview height. Uploading that same file later must not scroll again.
  useLayoutEffect(() => {
    const button = generateButton.current;
    if (!source?.data || !button) return;
    const viewport = window.visualViewport;
    const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
    // The save bar of the form sticks to the bottom of the screen: stop above it, not under it.
    const bar = button.closest('form')?.querySelector('.staff-editor-actions, .staff-formbar');
    const barTop = bar && getComputedStyle(bar).position === 'sticky' ? bar.getBoundingClientRect().top : bottom;
    const limit = Math.min(bottom, barTop) - 8;
    const offset = button.getBoundingClientRect().bottom - limit;
    if (offset > 0) window.scrollBy({ top: Math.ceil(offset), behavior: 'instant' });
  }, [source?.data]);

  // Wait for Tiptap to paint the draft before positioning the prompt in a long form.
  useLayoutEffect(() => {
    if (!generated) return;
    const frame = requestAnimationFrame(() => {
      const form = generateButton.current?.closest('.question-editor-form');
      const prompt = form?.querySelector<HTMLElement>('.rich-editor__content');
      prompt?.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, [generated]);

  useLayoutEffect(
    () => () => {
      fileRequest.current++;
      if (request.current) {
        request.current.abort();
        request.current = null;
        onBusyChange(false);
      }
    },
    [onBusyChange],
  );

  function cancel() {
    request.current?.abort();
    request.current = null;
    onBusyChange(false);
  }

  function clearFeedback() {
    setError('');
    setGenerated(false);
  }

  async function pickSource(file?: File) {
    const id = ++fileRequest.current;
    setSource(undefined);
    setAttach(false);
    clearFeedback();
    setReading(Boolean(file));
    if (!file) return;
    try {
      const { isPdf, ...data } = await readPracticeSource(file);
      if (fileRequest.current !== id) return;
      const isPhoto = !isPdf && Boolean(data.images?.length);
      setSource({ fileName: file.name, data, isPhoto });
      setAttach(isPhoto && visualTask && !hasImage);
    } catch (e) {
      if (fileRequest.current === id) setError(e instanceof Error ? e.message : 'readFailed');
    } finally {
      if (fileRequest.current === id) setReading(false);
    }
  }

  async function generate() {
    if (request.current || busy || reading || uploadingImage || (!keywords.trim() && !source)) return;
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    let pendingAttachment: PracticeQuestionDraft | undefined;
    try {
      if (hasDraft || (attachImage && hasImage)) {
        const replace = await confirm({
          title: t('取代目前的草稿？', 'Replace the current draft?', 'Thay bản nháp hiện tại?'),
          message:
            t(
              '生成成功後會取代目前的題目和作答說明。你可以再編輯，儲存後才會更新題庫。',
              'A new draft will replace the prompt and instructions. You can edit it before saving to the question bank.',
              'Bản mới sẽ thay đề bài và hướng dẫn hiện tại. Bạn có thể chỉnh sửa trước khi lưu vào ngân hàng câu hỏi.',
            ) +
            (attachImage && hasImage
              ? t(' 目前的題目圖片也會更換。', ' The question image will also change.', ' Ảnh của đề cũng sẽ thay đổi.')
              : ''),
          confirmLabel: t('取代草稿', 'Replace draft', 'Thay bản nháp'),
          cancelLabel: t('保留草稿', 'Keep draft', 'Giữ bản nháp'),
          focusCancel: true,
        });
        if (!replace || signal.aborted) return;
      }
      clearFeedback();
      onBusyChange(true);
      const { data } = await questionsApi.generatePractice(
        examId,
        {
          type,
          level,
          ...(keywords.trim() && { keywords: keywords.trim() }),
          ...source?.data,
          ...(attachImage && { attachImage: true }),
        },
        signal,
      );
      if (signal.aborted) return;
      if (!validDraft(data.draft)) throw new Error('Invalid response');
      let imageUrl: string | undefined;
      if (source?.data.images?.[0] && attachImage) {
        pendingAttachment = data.draft;
        imageUrl =
          source.uploadedUrl ??
          (await questionsApi.attachPracticeImage(examId, source.data.images[0], signal)).data.imageUrl;
        if (signal.aborted) return;
        if (!imageUrl) throw new Error('Missing image');
        setSource({ ...source, uploadedUrl: imageUrl });
      }
      onDraft(data.draft, imageUrl);
      setGenerated(true);
    } catch (e) {
      if (signal.aborted) return;
      if (pendingAttachment) {
        onDraft(pendingAttachment);
        setError('attachFailed');
        return;
      }
      const response = (e as { response?: { status?: number; data?: { code?: string; message?: string } } }).response;
      setError(
        response?.status === 403 || response?.status === 404
          ? 'noAccess'
          : response?.data?.code ?? (response?.status === 429 ? 'DRAFT_BUSY' : 'DRAFT_UNAVAILABLE'),
      );
    } finally {
      if (request.current === controller) {
        request.current = null;
        onBusyChange(false);
      }
    }
  }

  function errorMessage(code: string) {
    switch (code) {
      case 'fileType':
        return t(
          '請選擇 JPG、PNG、WebP 或 PDF。',
          'Choose a JPG, PNG, WebP or PDF.',
          'Chọn tệp JPG, PNG, WebP hoặc PDF.',
        );
      case 'fileSize':
        return t(
          '請選擇 10 MB 以內的非空白檔案。',
          'Choose a non-empty file up to 10 MB.',
          'Chọn tệp có nội dung, tối đa 10 MB.',
        );
      case 'pdfPages':
        return t('請選擇 6 頁以內的 PDF。', 'Choose a PDF with up to 6 pages.', 'Chọn tệp PDF tối đa 6 trang.');
      case 'pdfProtected':
        return t('請改用不需密碼的 PDF。', 'Choose a PDF without a password.', 'Chọn tệp PDF không có mật khẩu.');
      case 'readFailed':
        return t(
          '無法讀取檔案，請換一份素材。',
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
        return t(
          '請檢查圖片格式和大小，或換一張圖片再試。',
          'Check the image format and size or try a different image.',
          'Hãy kiểm tra định dạng và kích thước ảnh hoặc thử ảnh khác.',
        );
      case 'DRAFT_IMAGE_UNAVAILABLE':
        return t(
          '無法辨識圖片內容，請換一張清晰的圖片或改用文字。',
          'Could not read the image. Try a clearer image or use text.',
          'Không nhận diện được nội dung ảnh. Hãy dùng ảnh rõ hơn hoặc nhập văn bản.',
        );
      case 'DRAFT_QUOTA_EXCEEDED':
        return t(
          'AI 服務額度不足，請聯絡管理員確認可用額度。你也可以自行輸入題目。',
          'The AI service has insufficient credits. Contact an administrator or enter the question manually.',
          'Dịch vụ AI không đủ hạn mức. Hãy liên hệ quản trị viên hoặc tự nhập đề.',
        );
      case 'DRAFT_OUTPUT_TRUNCATED':
        return t(
          'AI 已達單次輸出上限，題目不完整。請重新生成。',
          'The AI reached its output limit before finishing the question. Generate it again.',
          'AI đã đạt giới hạn đầu ra trước khi hoàn thành đề. Hãy tạo lại.',
        );
      case 'DRAFT_LEVEL_MISMATCH':
        return t(
          '題目未通過所選 CEFR 程度的檢查。請重新生成或調整素材。',
          'The draft did not meet the selected CEFR requirements. Generate it again or adjust the source.',
          'Đề chưa đạt yêu cầu của trình độ CEFR đã chọn. Hãy tạo lại hoặc điều chỉnh tài liệu.',
        );
      case 'DRAFT_TIMEOUT':
        return t(
          'AI 服務回應逾時，請稍後再試。',
          'The AI service timed out. Try again shortly.',
          'Dịch vụ AI phản hồi quá chậm. Vui lòng thử lại sau.',
        );
      case 'DRAFT_INPUT':
        return t(
          '請檢查程度與參考素材，再試一次。',
          'Check the level and reference material, then try again.',
          'Kiểm tra trình độ và tài liệu, rồi thử lại.',
        );
      case 'PRACTICE_ONLY':
      case 'noAccess':
        return t(
          '你無法在這份考卷生成題目，請確認練習卷與管理權限。',
          'Check that you can manage this practice set.',
          'Kiểm tra quyền quản lý bài luyện tập này.',
        );
      case 'DRAFT_NOT_CONFIGURED':
        return t(
          '尚未設定 AI 出題，請聯絡管理員或改用自行輸入。',
          'AI generation is not configured. Contact an administrator or enter the question manually.',
          'Chưa cấu hình AI. Hãy liên hệ quản trị viên hoặc tự nhập đề.',
        );
      case 'DRAFT_RATE_LIMIT':
        return t(
          '每分鐘最多生成六次題目，請稍後再試。',
          'You can generate up to six questions per minute. Please wait and try again.',
          'Bạn có thể tạo tối đa sáu đề mỗi phút. Vui lòng đợi rồi thử lại.',
        );
      case 'DRAFT_BUSY':
        return t(
          '出題服務忙碌中，請稍後再試。',
          'The service is busy. Try again shortly.',
          'Dịch vụ đang bận. Vui lòng thử lại sau.',
        );
      case 'attachFailed':
        return t(
          '題目已填入下方，但圖片未更新。請在「題目圖片」重新上傳並預覽，再儲存。',
          'The draft is ready, but the image did not update. Upload it under Question image and preview before saving.',
          'Đã điền đề bên dưới nhưng ảnh chưa được cập nhật. Hãy tải lại ảnh ở mục ảnh đề bài và xem trước khi lưu.',
        );
      default:
        return t(
          '這次未能生成題目。請稍後再試或改用自行輸入。',
          'Could not generate a question. Retry or enter it manually.',
          'Chưa tạo được đề. Hãy thử lại hoặc tự nhập.',
        );
    }
  }

  return (
    <section className="practice-question-generator">
      <div
        className="practice-question-generator__modes staff-segments"
        role="group"
        aria-label={t('出題方式', 'Question authoring', 'Cách tạo đề')}
      >
        <button
          type="button"
          aria-pressed={!assisted}
          onClick={() => {
            cancel();
            setAssisted(false);
          }}
        >
          {t('自行輸入', 'Enter manually', 'Tự nhập')}
        </button>
        <button type="button" aria-pressed={assisted} onClick={() => setAssisted(true)}>
          {t('AI 協助生成', 'Generate with AI', 'Tạo bằng AI')}
        </button>
      </div>
      {assisted && (
        <div className="practice-question-generator__panel">
          <fieldset disabled={busy}>
            <div className="practice-question-generator__fields">
              <label className="staff-field">
                <span className="staff-field__label">{t('程度（CEFR）', 'CEFR level', 'Trình độ CEFR')}</span>
                <select
                  name="practice-level"
                  className="staff-input"
                  value={level}
                  onChange={(e) => {
                    clearFeedback();
                    setLevel(e.target.value);
                  }}
                >
                  {levels.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
              <label className="staff-field">
                <span className="staff-field__label">
                  {t('關鍵字或參考文字', 'Keywords or reference text', 'Từ khóa hoặc văn bản tham khảo')}
                </span>
                <textarea
                  name="practice-keywords"
                  className="staff-input"
                  rows={3}
                  value={keywords}
                  maxLength={4000}
                  placeholder={t(
                    '輸入主題或貼上文字，也可以只提供下方的檔案。',
                    'Enter a topic, paste text or choose a file below.',
                    'Nhập chủ đề, dán văn bản hoặc chọn tệp bên dưới.',
                  )}
                  onChange={(e) => {
                    clearFeedback();
                    setKeywords(e.target.value);
                  }}
                />
              </label>
            </div>
            <div className="practice-question-generator__row">
              <input
                type="file"
                hidden
                ref={fileInput}
                name="practice-source"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void pickSource(file);
                }}
              />
              <button type="button" className="staff-btn" onClick={() => fileInput.current?.click()}>
                {t('選擇圖片或 PDF', 'Choose image or PDF', 'Chọn ảnh hoặc PDF')}
              </button>
              <span className="practice-question-generator__note">
                {t(
                  'JPG、PNG、WebP 或 PDF，最多 10 MB，PDF 限 6 頁。',
                  'JPG, PNG, WebP or PDF, up to 10 MB. Limit PDFs to 6 pages.',
                  'JPG, PNG, WebP hoặc PDF, tối đa 10 MB. PDF tối đa 6 trang.',
                )}
              </span>
            </div>
            <p className="practice-question-generator__note">
              {t(
                '按下「生成題目」後，文字和檔案內容會送交 AI。請先移除個人資料。',
                'Generating sends your text and file contents to AI. Remove personal information first.',
                'Khi tạo đề, văn bản và nội dung tệp sẽ được gửi cho AI. Hãy xóa thông tin cá nhân trước.',
              )}
            </p>
            {reading && <span role="status" className="practice-question-generator__note">{t('正在讀取檔案…', 'Reading file…', 'Đang đọc tệp…')}</span>}
            {source && (
              <div>
                <div className={source.isPhoto ? 'practice-question-generator__photo' : 'practice-question-generator__row'}>
                  {source.isPhoto && (
                    <img src={source.data.images?.[0]} alt={t('參考圖片', 'Source image', 'Ảnh tham khảo')} />
                  )}
                  <strong>{source.fileName}</strong>
                  <button type="button" className="staff-btn staff-btn--quiet staff-btn--compact" onClick={() => void pickSource()}>
                    {t('移除素材', 'Remove source', 'Bỏ tài liệu')}
                  </button>
                </div>
                {!source.isPhoto && (
                  <details>
                    <summary>{t('預覽 PDF 參考內容', 'Preview PDF source', 'Xem trước nội dung PDF')}</summary>
                    {source.data.documentText && <p className="text-pre-wrap">{source.data.documentText}</p>}
                    {source.data.images?.map((image, i) => (
                      <img key={i} src={image} alt={'PDF ' + (i + 1)} />
                    ))}
                  </details>
                )}
                {canAttach && (
                  <label className="practice-question-generator__row">
                    <input
                      type="checkbox"
                      className="staff-check"
                      name="practice-attach-image"
                      checked={attach}
                      onChange={(e) => {
                        clearFeedback();
                        setAttach(e.target.checked);
                      }}
                    />
                    {t(
                      '生成時將這張圖片附在題目中，學生可見',
                      'Include this image in the student’s question when generating',
                      'Đính kèm ảnh này vào đề cho học sinh khi tạo câu hỏi',
                    )}
                  </label>
                )}
              </div>
            )}
            {hasImage && !attachImage ? (
              <p className="practice-question-generator__note">
                {t(
                  '會保留目前的題目圖片，請確認圖片符合新題意。',
                  'The current question image will stay. Check that it fits the new prompt.',
                  'Ảnh của đề hiện tại sẽ được giữ lại. Hãy kiểm tra xem ảnh có phù hợp với đề mới không.',
                )}
              </p>
            ) : visualTask && !attachImage ? (
              <p className="practice-question-generator__note">
                {t(
                  '若要讓學生看到圖片，請自行在下方上傳題目圖片。',
                  'To show students an image, upload it in the question form below.',
                  'Để học sinh xem ảnh, hãy tải ảnh lên trong phần đề bên dưới.',
                )}
              </p>
            ) : null}
          </fieldset>
          <div className="practice-question-generator__row">
            <button
              ref={generateButton}
              type="button"
              className="staff-btn"
              disabled={busy || uploadingImage || reading || (!keywords.trim() && !source)}
              onClick={() => void generate()}
            >
              {t('生成題目', 'Generate question', 'Tạo câu hỏi')}
            </button>
            {busy && (
              <button type="button" className="staff-btn staff-btn--quiet" onClick={cancel}>
                {t('取消生成', 'Cancel generation', 'Hủy tạo')}
              </button>
            )}
            <span role="status" className="practice-question-generator__note">
              {busy && t('正在生成題目…', 'Generating a draft…', 'Đang tạo bản nháp…')}
              {generated && t(
                '草稿已填入下方，請確認題目和作答說明後再儲存。',
                'Review the question and instructions below before saving.',
                'Xem lại đề và hướng dẫn bên dưới trước khi lưu.',
              )}
            </span>
          </div>
          {error && (
            <p role="alert" className="staff-field__error">
              {errorMessage(error)}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
