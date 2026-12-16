import { useEffect, useRef, useState } from 'react';
import { Button, ConfirmDialog } from '@speakingwise/ui';
import type { TaskType } from '@speakingwise/shared';
import { api, ApiError } from '../../lib/api';

export type SpeakingTaskDraft = {
  title: string;
  prompt: string;
  content: Record<string, unknown>;
  modelAnswer: string[];
  model: string;
  promptVersion: string;
};

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

/** Lets a teacher describe a topic and have AI fill in the question form, like the writing question editor. */
export function SpeakingTaskGenerator({ examId, taskType, hasDraft, locale, onBusyChange, onDraft }: {
  examId: string;
  taskType: TaskType;
  hasDraft: boolean;
  locale: string;
  onBusyChange: (busy: boolean) => void;
  onDraft: (draft: SpeakingTaskDraft) => void;
}) {
  const t = (zh: string, en: string, vi: string) => (locale === 'vi' ? vi : locale === 'en' ? en : zh);
  const [assisted, setAssisted] = useState(false);
  const [level, setLevel] = useState('B1');
  const [keywords, setKeywords] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; onBusyChange(false); }; }, [onBusyChange]);

  async function generate() {
    setConfirming(false);
    setBusy(true); onBusyChange(true); setError(''); setDone(false);
    try {
      const draft = await api.post<SpeakingTaskDraft>('/teaching/task-drafts', { examId, taskType, level, keywords: keywords.trim() });
      if (!alive.current) return;
      onDraft(draft);
      setDone(true);
    } catch (caught) {
      if (!alive.current) return;
      setError(caught instanceof ApiError && caught.status === 503
        ? t('AI 暫時無法出題，請稍後再試，或改用自行輸入。', 'AI could not write a question right now. Try again later or enter it yourself.', 'AI chưa tạo được đề. Hãy thử lại sau hoặc tự nhập.')
        : t('這次未能生成題目，請再試一次。', 'Could not generate a question. Try again.', 'Chưa tạo được đề. Hãy thử lại.'));
    } finally {
      if (alive.current) { setBusy(false); onBusyChange(false); }
    }
  }

  return <section className="flex min-w-0 flex-col gap-3 rounded-lg border border-line p-4" aria-label={t('出題方式', 'Question authoring', 'Cách tạo đề')}>
    <div className="flex flex-wrap gap-2" role="group" aria-label={t('出題方式', 'Question authoring', 'Cách tạo đề')}>
      <Button type="button" variant={assisted ? 'outline' : 'primary'} aria-pressed={!assisted} onClick={() => setAssisted(false)}>{t('自行輸入', 'Enter manually', 'Tự nhập')}</Button>
      <Button type="button" variant={assisted ? 'primary' : 'outline'} aria-pressed={assisted} onClick={() => setAssisted(true)}>{t('AI 一鍵出題', 'Generate with AI', 'Tạo bằng AI')}</Button>
    </div>
    {assisted && <fieldset disabled={busy} className="flex min-w-0 flex-col gap-3">
      <div className="grid gap-3 md:grid-cols-[10rem_1fr]">
        <label className="flex min-w-0 flex-col gap-2 text-sm">
          {t('程度（CEFR）', 'CEFR level', 'Trình độ CEFR')}
          <select className="h-11 w-full rounded-md border border-line bg-white px-3" value={level} onChange={e => { setLevel(e.target.value); setDone(false); }}>
            {LEVELS.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-2 text-sm">
          {t('主題或參考文字', 'Topic or reference text', 'Chủ đề hoặc văn bản tham khảo')}
          <textarea rows={3} maxLength={4000} className="w-full rounded-md border border-line bg-white px-3 py-2"
            placeholder={t('例如：校園生活、搭機旅行，也可以貼上一段課文。', 'For example: campus life, air travel, or paste a passage from class.', 'Ví dụ: đời sống học đường, đi máy bay, hoặc dán một đoạn bài học.')}
            value={keywords} onChange={e => { setKeywords(e.target.value); setDone(false); }} />
        </label>
      </div>
      <p className="text-sm text-ink-soft">{t(
        'AI 會依目前選的題型填好題目和逐句示範，你可以再修改，按「儲存題目」才會存進題庫。主題文字會送交 AI，請勿輸入個人資料。',
        'AI fills in the question and model sentences for the selected type. Edit them, then press Save question. Your text is sent to AI, so leave out personal information.',
        'AI sẽ điền đề và câu mẫu cho dạng đã chọn. Hãy chỉnh sửa rồi bấm Lưu câu hỏi. Văn bản được gửi cho AI, đừng nhập thông tin cá nhân.',
      )}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={busy || !keywords.trim()} onClick={() => hasDraft ? setConfirming(true) : void generate()}>
          {busy ? t('出題中…', 'Generating…', 'Đang tạo…') : t('生成題目', 'Generate question', 'Tạo câu hỏi')}
        </Button>
        <span role="status" className="text-sm">
          {done && t('已填入下方，請確認後再儲存。', 'Filled in below. Review it before saving.', 'Đã điền bên dưới. Hãy xem lại trước khi lưu.')}
        </span>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </fieldset>}
    <ConfirmDialog open={confirming} title={t('取代目前填寫的內容？', 'Replace what you have entered?', 'Thay nội dung đã nhập?')}
      confirmLabel={t('取代並生成', 'Replace and generate', 'Thay và tạo')} cancelLabel={t('取消', 'Cancel', 'Hủy')}
      onConfirm={() => void generate()} onCancel={() => setConfirming(false)}>
      <p>{t('會取代題目名稱、題目說明、題目內容和沒有音檔的逐句示範。已上傳音檔的句子會保留。',
        'This replaces the name, instructions, question content and model sentences without audio. Sentences with audio stay.',
        'Thao tác này thay tên, hướng dẫn, nội dung đề và các câu mẫu chưa có âm thanh. Câu đã có âm thanh được giữ lại.')}</p>
    </ConfirmDialog>
  </section>;
}
