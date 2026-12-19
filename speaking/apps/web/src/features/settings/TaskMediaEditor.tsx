import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, ConfirmDialog, ErrorState, LoadingState } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { TaskImage } from '../speaking/TaskImage';
import { QuestionAudioBar } from '../speaking/QuestionAudioBar';

const labels = {
  'zh-TW': { title: '題目圖片與音檔', hint: '圖片限 PNG、JPG、WebP，12 MB。音檔限 20 MB、10 分鐘。上傳後自動套用到題目。示範解答音檔請在下方另行上傳。移出素材庫不會刪除已發布試卷的素材。', library: '素材庫', chooseFirst: '選擇檔案後即可上傳。', currentImage: '目前的圖片', currentAudio: '目前的音檔', file: '選擇素材檔案', upload: '上傳素材', none: '不使用', image: '題目圖片', audio: '題目音檔', question: '第幾題', private: '教師評分參考', privateHint: '僅用於伺服器評分，不會傳送給學生。這裡與交卷後開放的範例／解析分開。', groundTruth: '標準答案／Ground Truth', factSheet: '事實資料／Fact Sheet', checks: '檢核點（每行一項）', points: '參考要點（每行一項）', strategy: '動態討論策略', remove: '移出素材庫', tts: '用文字產生音檔', ttsHint: '貼上英文文字，由 Fish Audio 產生真人感語音，完成後自動套用到目前選的題號。最多 5000 字元。', ttsText: '英文文字', ttsName: '音檔名稱（選填）', ttsGenerate: '產生音檔', ttsOff: '伺服器尚未設定 Fish Audio API key，暫時無法用文字產生音檔。', ttsVoice: '聲音', voices: { 'us-female': '美式女聲', 'us-male': '美式男聲', 'uk-female': '英式女聲', 'uk-male': '英式男聲' } },
  en: { title: 'Question images and audio', hint: 'PNG, JPG or WebP images: 12 MB. Audio: 20 MB and 10 minutes. Uploads are selected automatically. Add model audio below. Removing a library item preserves published copies.', library: 'Media library', chooseFirst: 'Choose a file to enable upload.', currentImage: 'Current image', currentAudio: 'Current audio', file: 'Choose media file', upload: 'Upload media', none: 'None', image: 'Question image', audio: 'Question audio', question: 'Question number', private: 'Teacher grading references', privateHint: 'Used for server grading only. Students do not receive these references. Post-submission examples are edited separately.', groundTruth: 'Ground truth', factSheet: 'Fact sheet', checks: 'Checkpoints (one per line)', points: 'Reference points (one per line)', strategy: 'Discussion strategy', remove: 'Remove from library', tts: 'Generate audio from text', ttsHint: 'Paste English text and Fish Audio creates natural speech. The audio is applied to the selected question. Up to 5000 characters.', ttsText: 'English text', ttsName: 'Audio name (optional)', ttsGenerate: 'Generate audio', ttsOff: 'The server has no Fish Audio API key yet, so text to audio is unavailable.', ttsVoice: 'Voice', voices: { 'us-female': 'American female', 'us-male': 'American male', 'uk-female': 'British female', 'uk-male': 'British male' } },
  vi: { title: 'Ảnh và âm thanh câu hỏi', hint: 'Ảnh PNG, JPG, WebP: 12 MB. Âm thanh: 20 MB, 10 phút. Tự chọn sau khi tải lên. Thêm âm thanh bài mẫu bên dưới. Xóa khỏi thư viện vẫn giữ bản đã phát hành.', library: 'Thư viện tư liệu', chooseFirst: 'Chọn tệp để bật nút tải lên.', currentImage: 'Ảnh hiện tại', currentAudio: 'Âm thanh hiện tại', file: 'Chọn tệp tư liệu', upload: 'Tải tư liệu', none: 'Không dùng', image: 'Ảnh câu hỏi', audio: 'Âm thanh câu hỏi', question: 'Số câu hỏi', private: 'Tài liệu chấm điểm của giáo viên', privateHint: 'Chỉ dùng để chấm điểm trên máy chủ, không gửi cho học sinh. Ví dụ sau khi nộp bài được chỉnh sửa riêng.', groundTruth: 'Đáp án chuẩn', factSheet: 'Dữ kiện', checks: 'Điểm kiểm tra (mỗi dòng một ý)', points: 'Ý tham khảo (mỗi dòng một ý)', strategy: 'Chiến lược thảo luận', remove: 'Bỏ khỏi thư viện', tts: 'Tạo âm thanh từ văn bản', ttsHint: 'Dán văn bản tiếng Anh, Fish Audio sẽ tạo giọng đọc tự nhiên và gán cho câu hỏi đang chọn. Tối đa 5000 ký tự.', ttsText: 'Văn bản tiếng Anh', ttsName: 'Tên tệp (không bắt buộc)', ttsGenerate: 'Tạo âm thanh', ttsOff: 'Máy chủ chưa cấu hình khóa API Fish Audio nên chưa thể tạo âm thanh từ văn bản.', ttsVoice: 'Giọng đọc', voices: { 'us-female': 'Nữ giọng Mỹ', 'us-male': 'Nam giọng Mỹ', 'uk-female': 'Nữ giọng Anh', 'uk-male': 'Nam giọng Anh' } },
};
export type TeacherReference = { groundTruth: string; factSheet: string; referencePoints: string[]; checkpoints: string[]; discussionStrategy: string };
export const emptyReference: TeacherReference = { groundTruth: '', factSheet: '', referencePoints: [], checkpoints: [], discussionStrategy: '' };
type Content = { imageUrl?: string; audio?: Array<{ index: number; url: string; segments: Array<{ text: string; url: string }> }> };
type VoiceKey = 'us-female' | 'us-male' | 'uk-female' | 'uk-male';
type Asset = { id: string; name: string; kind: string; url: string; sizeBytes: number; durationSeconds: number | null };
export function TaskMediaEditor({ examId, content, onChange, questionCount, allowImage, onUploading }: { onUploading: (value: boolean) => void; examId: string; content: Content; onChange: (value: Content) => void; questionCount: number; allowImage: boolean }) {
  const { t, i18n } = useTranslation();
  const copy = labels[i18n.language as keyof typeof labels] ?? labels.en;
  const query = useQuery({ queryKey: ['task-assets', examId], queryFn: () => api.get<Asset[]>(`/task-assets/exam/${examId}`) });
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [index, setIndex] = useState(0);
  const [removing, setRemoving] = useState<Asset | null>(null);
  const [chosen, setChosen] = useState(false);
  const [ttsText, setTtsText] = useState(''), [ttsName, setTtsName] = useState(''), [ttsVoice, setTtsVoice] = useState<VoiceKey>('us-female');
  const ttsStatus = useQuery({ queryKey: ['task-assets-tts'], queryFn: () => api.get<{ enabled: boolean; voices: VoiceKey[] }>('/task-assets/tts/status'), staleTime: 300000 });
  useEffect(() => { if (index >= Math.max(1, questionCount)) setIndex(Math.max(0, questionCount - 1)); }, [index, questionCount]);
  const input = useRef<HTMLInputElement>(null);
  async function upload() {
    const file = input.current?.files?.[0]; if (!file) return;
    onUploading(true); setBusy(true); setError('');
    try { const form = new FormData(); form.append('file', file); const asset = await api.form<Asset>(`/task-assets/exam/${examId}`, form);
      if (asset.kind === 'image') onChange({ imageUrl: asset.url });
      else onChange({ audio: [...(content.audio ?? []).filter(a => a.index !== index), { index, url: asset.url, segments: [] }] });
      if (input.current) input.current.value = ''; setChosen(false); await query.refetch(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : t('common.error')); }
    finally { onUploading(false); setBusy(false); }
  }
  async function generate() {
    const text = ttsText.trim(); if (!text) return;
    onUploading(true); setBusy(true); setError('');
    try { const asset = await api.post<Asset>(`/task-assets/exam/${examId}/tts`, { text, voice: ttsVoice, ...(ttsName.trim() ? { name: ttsName.trim() } : {}) });
      onChange({ ...content, audio: [...(content.audio ?? []).filter(a => a.index !== index), { index, url: asset.url, segments: [] }] });
      setTtsText(''); setTtsName(''); await query.refetch(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : t('common.error')); }
    finally { onUploading(false); setBusy(false); }
  }
  async function archive() {
    if (!removing) return;
    setBusy(true); setError('');
    try { await api.delete(`/task-assets/${removing.id}`); setRemoving(null); await query.refetch(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : t('common.error')); }
    finally { setBusy(false); }
  }
  const selected = content.audio?.find(audio => audio.index === index)?.url ?? '';
  const several = Math.max(1, questionCount) > 1;
  return (
    <section className="staff-form__section teaching-media">
      <h2 className="staff-form__title">{copy.title}</h2>
      <p className="staff-field__help">{copy.hint}</p>
      <div className="staff-field">
        <label className="staff-field__label" htmlFor="task-media-file">{copy.file}</label>
        <div className="teaching-media__upload">
          <input
            id="task-media-file"
            ref={input}
            type="file"
            onChange={event => setChosen(Boolean(event.target.files?.length))}
            accept="image/png,image/jpeg,image/webp,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/ogg,audio/webm"
            aria-describedby={chosen ? undefined : 'task-media-file-help'}
            disabled={busy}
          />
          <Button type="button" variant="outline" disabled={busy || !chosen} onClick={() => void upload()}>{busy ? t('common.loading') : copy.upload}</Button>
        </div>
        {!chosen && <p id="task-media-file-help" className="staff-field__help">{copy.chooseFirst}</p>}
      </div>
      {query.isPending && <LoadingState label={t('common.loading')} />}
      {query.isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />}
      {error && <p role="alert" className="staff-field__error teaching-media__error">{error}</p>}
      {allowImage && (
        <div className="staff-field">
          <label className="staff-field__label" htmlFor="task-media-image">{copy.image}</label>
          <select id="task-media-image" className="staff-input" value={content.imageUrl ?? ''} onChange={event => onChange({ ...content, imageUrl: event.target.value })}>
            <option value="">{copy.none}</option>
            {content.imageUrl && !query.data?.some(asset => asset.url === content.imageUrl) && <option value={content.imageUrl}>{copy.currentImage}</option>}
            {query.data?.filter(asset => asset.kind === 'image').map(asset => <option key={asset.id} value={asset.url}>{asset.name}</option>)}
          </select>
        </div>
      )}
      {allowImage && content.imageUrl && <TaskImage src={content.imageUrl} alt="" />}
      <div className={several ? 'teaching-media__audio' : undefined}>
        {several && (
          <div className="staff-field">
            <label className="staff-field__label" htmlFor="task-media-index">{copy.question}</label>
            <select id="task-media-index" className="staff-input" value={index} onChange={event => setIndex(Number(event.target.value))}>
              {Array.from({ length: Math.max(1, questionCount) }, (_, number) => <option key={number} value={number}>{number + 1}</option>)}
            </select>
          </div>
        )}
        <div className="staff-field">
          <label className="staff-field__label" htmlFor="task-media-audio">{copy.audio}</label>
          <select
            id="task-media-audio"
            className="staff-input"
            value={selected}
            onChange={event => onChange({ ...content, audio: [...(content.audio ?? []).filter(audio => audio.index !== index), ...(event.target.value ? [{ index, url: event.target.value, segments: [] }] : [])] })}
          >
            <option value="">{copy.none}</option>
            {selected && !query.data?.some(asset => asset.url === selected) && <option value={selected}>{copy.currentAudio}</option>}
            {query.data?.filter(asset => asset.kind === 'audio').map(asset => <option key={asset.id} value={asset.url}>{asset.name} · {Math.ceil(asset.durationSeconds ?? 0)}s</option>)}
          </select>
        </div>
      </div>
      {selected && <QuestionAudioBar text={copy.audio} audioUrl={selected} playCount={null} />}
      <div className="teaching-folds">
        <details className="staff-collapse">
          <summary>{copy.tts}</summary>
          <div className="staff-collapse__body teaching-fold__body">
            <p className="staff-field__help">{copy.ttsHint}</p>
            {ttsStatus.isPending && <LoadingState label={t('common.loading')} />}
            {ttsStatus.isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void ttsStatus.refetch()} />}
            {ttsStatus.data?.enabled === false && <p className="staff-field__help">{copy.ttsOff}</p>}
            {ttsStatus.data?.enabled && <>
              <div className="staff-field">
                <label className="staff-field__label" htmlFor="task-media-tts">{copy.ttsText}</label>
                <textarea id="task-media-tts" lang="en" maxLength={5000} className="staff-input teaching-textarea" aria-describedby="task-media-tts-count" value={ttsText} disabled={busy} onChange={event => setTtsText(event.target.value)} />
                <p id="task-media-tts-count" className="staff-field__help teaching-media__count">{ttsText.length} / 5000</p>
              </div>
              <div className="staff-form__row">
                <div className="staff-field">
                  <label className="staff-field__label" htmlFor="task-media-voice">{copy.ttsVoice}</label>
                  <select id="task-media-voice" className="staff-input" value={ttsVoice} disabled={busy} onChange={event => setTtsVoice(event.target.value as VoiceKey)}>
                    {(ttsStatus.data.voices ?? []).map(voice => <option key={voice} value={voice}>{copy.voices[voice]}</option>)}
                  </select>
                </div>
                <div className="staff-field">
                  <label className="staff-field__label" htmlFor="task-media-name">{copy.ttsName}</label>
                  <input id="task-media-name" maxLength={120} className="staff-input" value={ttsName} disabled={busy} onChange={event => setTtsName(event.target.value)} />
                </div>
              </div>
              <div className="teaching-media__run">
                <Button type="button" variant="outline" disabled={busy || !ttsText.trim()} onClick={() => void generate()}>{busy ? t('common.loading') : copy.ttsGenerate}</Button>
                {several && <span className="staff-field__help">{copy.question}: {index + 1}</span>}
              </div>
            </>}
          </div>
        </details>
        {Boolean(query.data?.length) && (
          <details className="staff-collapse">
            <summary>{copy.library} ({query.data?.length})</summary>
            <div className="staff-collapse__body">
              <ul className="staff-list teaching-media__assets">
                {query.data?.map(asset => (
                  <li key={asset.id}>
                    <span className="teaching-media__name">{asset.name}</span>
                    <span className="staff-list__actions">
                      <button type="button" className="staff-btn staff-btn--quiet staff-btn--compact" disabled={busy} onClick={() => setRemoving(asset)}>{copy.remove}</button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </details>
        )}
      </div>
      <ConfirmDialog open={Boolean(removing)} title={copy.remove} confirmLabel={copy.remove} cancelLabel={t('common.cancel')} busy={busy} onConfirm={() => void archive()} onCancel={() => setRemoving(null)}><p>{removing?.name}</p><p className="mt-3">{copy.hint}</p></ConfirmDialog>
    </section>
  );
}

export function TeacherReferenceEditor({ value, onChange }: { value?: TeacherReference | null; onChange: (value: TeacherReference) => void }) {
  const { i18n } = useTranslation(); const copy = labels[i18n.language as keyof typeof labels] ?? labels.en; const reference = { ...emptyReference, ...value };
  return (
    <details className="staff-collapse teaching-reference">
      <summary>{copy.private}</summary>
      <div className="staff-collapse__body teaching-fold__body">
        <p className="staff-field__help">{copy.privateHint}</p>
        <div className="staff-form__row">
          {(['groundTruth', 'factSheet', 'points', 'checks', 'strategy'] as const).map(key => (
            <label key={key} className="staff-field">
              <span className="staff-field__label">{copy[key]}</span>
              <textarea
                aria-label={copy[key]}
                className="staff-input teaching-textarea"
                value={key === 'points' ? reference.referencePoints.join('\n') : key === 'checks' ? reference.checkpoints.join('\n') : key === 'strategy' ? reference.discussionStrategy : reference[key]}
                onChange={event => onChange({ ...reference, ...(key === 'points' ? { referencePoints: event.target.value.split('\n') } : key === 'checks' ? { checkpoints: event.target.value.split('\n') } : key === 'strategy' ? { discussionStrategy: event.target.value } : { [key]: event.target.value }) })}
              />
            </label>
          ))}
        </div>
      </div>
    </details>
  );
}
