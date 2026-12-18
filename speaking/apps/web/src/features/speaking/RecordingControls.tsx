import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Recorder } from './useRecorder';

export function RecordingControls({ recorder, discussion = false }: { recorder: Recorder; discussion?: boolean }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(Date.now());
  const receivedAt = useRef(Date.now());
  useEffect(() => { receivedAt.current = Date.now(); }, [recorder.run]);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(timer); }, []);
  const run = recorder.run;
  const delta = Math.max(0, now - receivedAt.current);
  const extra = (role: string) => run?.role === role && run.status === 'RECORDING' ? delta : 0;
  const reason = run?.reason;
  return <div className="flex flex-col gap-2 border-t border-line pt-3 text-sm text-ink-soft">
    {recorder.quota && <strong className="text-base font-semibold text-brand">{t('recording.quota', recorder.quota)}</strong>}
    {recorder.quota?.used === 0 && <ul className="list-disc space-y-1 pl-5 text-base leading-7 text-ink">
      {t('recording.rules').split(/(?<=[。；])|(?<=\.)\s+/).filter(Boolean).map((rule, index) => <li key={index}>{rule}</li>)}
    </ul>}
    <details><summary className="cursor-pointer py-2">{t('history.storageTitle')}</summary><p className="pb-2">{t('history.storagePolicy')}</p></details>
    {recorder.syncing && <p role="status">{t('recording.saving')}</p>}
    {recorder.status === 'suspended' && <p role="status">{t('recording.resumeNotice')}</p>}
    {reason && ['BLANK', 'TOO_SHORT', 'DEVICE_INTERRUPTED', 'INTERRUPTION_UNVERIFIED'].includes(reason) && <p role="status" className="font-medium text-ink">{t(`recording.${reason}`)}</p>}
    {run?.status === 'RECEIVED' && <p>{t('recording.received')}</p>}
    {discussion && <>
      <dl className="flex flex-wrap gap-x-6 gap-y-2 rounded-md bg-slate-050 p-3 tabular">
        <div><dt className="sr-only">{t('speak.answerTime')}</dt><dd className="font-medium text-brand">{t('recording.student', { seconds: Math.min(180, Math.floor(recorder.elapsed)) })}</dd></div>
        <div><dt className="sr-only">{t('speak.questionAudio')}</dt><dd>{t('recording.examiner', { seconds: Math.floor(((run?.examinerMs ?? 0) + extra('EXAMINER')) / 1000) })}</dd></div>
        <div><dt className="sr-only">{t('common.loading')}</dt><dd>{t('recording.waiting', { seconds: Math.floor(((run?.waitingMs ?? 0) + extra('WAITING')) / 1000) })}</dd></div>
      </dl>
    </>}
  </div>;
}
