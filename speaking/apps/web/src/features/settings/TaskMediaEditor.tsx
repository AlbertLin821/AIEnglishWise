import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, ConfirmDialog, ErrorState, LoadingState } from '@speakingwise/ui';
import { api } from '../../lib/api';
import { TaskImage } from '../speaking/TaskImage';
import { QuestionAudioBar } from '../speaking/QuestionAudioBar';

const labels = {
  'zh-TW': { title: '題目圖片與音檔', hint: '圖片限 PNG、JPG、WebP，12 MB。音檔限 20 MB、10 分鐘。上傳後自動套用到題目。示範解答音檔請在下方另行上傳。移出素材庫不會刪除已發布試卷的素材。', file: '選擇素材檔案', upload: '上傳素材', none: '不使用', image: '題目圖片', audio: '題目音檔', question: '第幾題', private: '教師評分參考', privateHint: '僅用於伺服器評分，不會傳送給學生。這裡與交卷後開放的範例／解析分開。', groundTruth: '標準答案／Ground Truth', factSheet: '事實資料／Fact Sheet', checks: '檢核點（每行一項）', points: '參考要點（每行一項）', strategy: '動態討論策略', remove: '移出素材庫' },
  en: { title: 'Question images and audio', hint: 'PNG, JPG or WebP images: 12 MB. Audio: 20 MB and 10 minutes. Uploads are selected automatically. Add model audio below. Removing a library item preserves published copies.', file: 'Choose media file', upload: 'Upload media', none: 'None', image: 'Question image', audio: 'Question audio', question: 'Question number', private: 'Teacher grading references', privateHint: 'Used for server grading only. Students do not receive these references. Post-submission examples are edited separately.', groundTruth: 'Ground truth', factSheet: 'Fact sheet', checks: 'Checkpoints (one per line)', points: 'Reference points (one per line)', strategy: 'Discussion strategy', remove: 'Remove from library' },
  vi: { title: 'Ảnh và âm thanh câu hỏi', hint: 'Ảnh PNG, JPG, WebP: 12 MB. Âm thanh: 20 MB, 10 phút. Tự chọn sau khi tải lên. Thêm âm thanh bài mẫu bên dưới. Xóa khỏi thư viện vẫn giữ bản đã phát hành.', file: 'Chọn tệp tư liệu', upload: 'Tải tư liệu', none: 'Không dùng', image: 'Ảnh câu hỏi', audio: 'Âm thanh câu hỏi', question: 'Số câu hỏi', private: 'Tài liệu chấm điểm của giáo viên', privateHint: 'Chỉ dùng để chấm điểm trên máy chủ, không gửi cho học sinh. Ví dụ sau khi nộp bài được chỉnh sửa riêng.', groundTruth: 'Đáp án chuẩn', factSheet: 'Dữ kiện', checks: 'Điểm kiểm tra (mỗi dòng một ý)', points: 'Ý tham khảo (mỗi dòng một ý)', strategy: 'Chiến lược thảo luận', remove: 'Bỏ khỏi thư viện' },
};
export type TeacherReference = { groundTruth: string; factSheet: string; referencePoints: string[]; checkpoints: string[]; discussionStrategy: string };
export const emptyReference: TeacherReference = { groundTruth: '', factSheet: '', referencePoints: [], checkpoints: [], discussionStrategy: '' };
type Content = { imageUrl?: string; audio?: Array<{ index: number; url: string; segments: Array<{ text: string; url: string }> }> };
type Asset = { id: string; name: string; kind: string; url: string; sizeBytes: number; durationSeconds: number | null };
export function TaskMediaEditor({ examId, content, onChange, questionCount, allowImage, onUploading }: { onUploading: (value: boolean) => void; examId: string; content: Content; onChange: (value: Content) => void; questionCount: number; allowImage: boolean }) {
  const { t, i18n } = useTranslation();
  const copy = labels[i18n.language as keyof typeof labels] ?? labels.en;
  const query = useQuery({ queryKey: ['task-assets', examId], queryFn: () => api.get<Asset[]>(`/task-assets/exam/${examId}`) });
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [index, setIndex] = useState(0);
  const [removing, setRemoving] = useState<Asset | null>(null);
  const [chosen, setChosen] = useState(false);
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
  async function archive() {
    if (!removing) return;
    setBusy(true); setError('');
    try { await api.delete(`/task-assets/${removing.id}`); setRemoving(null); await query.refetch(); }
    catch (caught) { setError(caught instanceof Error ? caught.message : t('common.error')); }
    finally { setBusy(false); }
  }
  const selected = content.audio?.find(audio => audio.index === index)?.url ?? '';
  const selectClass = 'h-11 min-w-0 rounded-md border border-line bg-white px-3 text-ink';
  return <fieldset className="flex min-w-0 flex-col gap-4 rounded-lg border border-line p-4"><legend className="px-2 font-medium">{copy.title}</legend><p className="text-sm leading-relaxed text-ink-soft">{copy.hint}</p>
    <label className="flex min-w-0 flex-col gap-2 text-sm">{copy.file}<input ref={input} type="file" onChange={event => setChosen(Boolean(event.target.files?.length))} accept="image/png,image/jpeg,image/webp,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/ogg,audio/webm" className="min-h-11 min-w-0 max-w-full" disabled={busy} /></label>
    {!chosen && <p className="text-sm text-ink-soft">{i18n.language === 'vi' ? 'Chọn tệp để bật nút tải lên.' : i18n.language === 'en' ? 'Choose a file to enable upload.' : '選擇檔案後即可上傳。'}</p>}
    <Button type="button" variant="outline" disabled={busy || !chosen} onClick={() => void upload()}>{busy ? t('common.loading') : copy.upload}</Button>
    {query.isPending && <LoadingState label={t('common.loading')} />}{query.isError && <ErrorState title={t('common.error')} retryLabel={t('common.retry')} onRetry={() => void query.refetch()} />}
    {error && <p role="alert" className="break-words text-sm text-danger">{error}</p>}
    {allowImage && <label className="flex flex-col gap-2 text-sm">{copy.image}<select className={selectClass} value={content.imageUrl ?? ''} onChange={event => onChange({ ...content, imageUrl: event.target.value })}><option value="">{copy.none}</option>{content.imageUrl && !query.data?.some(asset => asset.url === content.imageUrl) && <option value={content.imageUrl}>{content.imageUrl}</option>}{query.data?.filter(asset => asset.kind === 'image').map(asset => <option key={asset.id} value={asset.url}>{asset.name}</option>)}</select></label>}
    {allowImage && content.imageUrl && <TaskImage src={content.imageUrl} alt="" />}
    <div className="grid gap-4 md:grid-cols-2"><label className="flex flex-col gap-2 text-sm">{copy.question}<select className={selectClass} value={index} onChange={event => setIndex(Number(event.target.value))}>{Array.from({ length: Math.max(1, questionCount) }, (_, number) => <option key={number} value={number}>{number + 1}</option>)}</select></label><label className="flex flex-col gap-2 text-sm">{copy.audio}<select className={selectClass} value={selected} onChange={event => onChange({ ...content, audio: [...(content.audio ?? []).filter(audio => audio.index !== index), ...(event.target.value ? [{ index, url: event.target.value, segments: [] }] : [])] })}><option value="">{copy.none}</option>{selected && !query.data?.some(asset => asset.url === selected) && <option value={selected}>{selected}</option>}{query.data?.filter(asset => asset.kind === 'audio').map(asset => <option key={asset.id} value={asset.url}>{asset.name} · {Math.ceil(asset.durationSeconds ?? 0)}s</option>)}</select></label></div>
    {selected && <QuestionAudioBar text={copy.audio} audioUrl={selected} playCount={null} />}
    {Boolean(query.data?.length) && <details><summary className="min-h-11 cursor-pointer py-3 text-sm">{copy.title} ({query.data?.length})</summary><ul className="divide-y divide-line">{query.data?.map(asset => <li key={asset.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span className="min-w-0 break-all text-sm">{asset.name}</span><Button type="button" variant="outline" disabled={busy} onClick={() => setRemoving(asset)}>{copy.remove}</Button></li>)}</ul></details>}
    <ConfirmDialog open={Boolean(removing)} title={copy.remove} confirmLabel={copy.remove} cancelLabel={t('common.cancel')} busy={busy} onConfirm={() => void archive()} onCancel={() => setRemoving(null)}><p>{removing?.name}</p><p className="mt-3">{copy.hint}</p></ConfirmDialog>
  </fieldset>;
}

export function TeacherReferenceEditor({ value, onChange }: { value?: TeacherReference | null; onChange: (value: TeacherReference) => void }) {
  const { i18n } = useTranslation(); const copy = labels[i18n.language as keyof typeof labels] ?? labels.en; const reference = { ...emptyReference, ...value };
  return <details><summary className="min-h-11 cursor-pointer py-3 font-medium">{copy.private}</summary><p className="mb-4 text-sm text-ink-soft">{copy.privateHint}</p><div className="grid gap-4 md:grid-cols-2">{(['groundTruth', 'factSheet', 'points', 'checks', 'strategy'] as const).map(key => <label key={key} className="flex flex-col gap-2 text-sm">{copy[key]}<textarea aria-label={copy[key]} className="min-h-28 rounded-md border border-line bg-white p-3 text-ink" value={key === 'points' ? reference.referencePoints.join('\n') : key === 'checks' ? reference.checkpoints.join('\n') : key === 'strategy' ? reference.discussionStrategy : reference[key]} onChange={event => onChange({ ...reference, ...(key === 'points' ? { referencePoints: event.target.value.split('\n') } : key === 'checks' ? { checkpoints: event.target.value.split('\n') } : key === 'strategy' ? { discussionStrategy: event.target.value } : { [key]: event.target.value }) })} /></label>)}</div></details>;
}
