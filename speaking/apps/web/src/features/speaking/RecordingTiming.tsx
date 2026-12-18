import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@speakingwise/ui';
import { decodeAudio } from './audioSegments';
import { speechTiming } from './speechTiming';

export function RecordingTiming({ source, transcript, buffer }: {
  source: string; transcript?: string; buffer?: AudioBuffer | null;
}) {
  const { t } = useTranslation();
  const [decoded, setDecoded] = useState<AudioBuffer | null>(null);
  const [failed, setFailed] = useState(false);
  const [playbackFailed, setPlaybackFailed] = useState(false);
  const player = useRef<HTMLAudioElement>(null);
  const audio = buffer ?? decoded;
  const timing = useMemo(() => audio && speechTiming(audio.getChannelData(0), audio.sampleRate, transcript ?? ''), [audio, transcript]);

  useEffect(() => {
    if (buffer || !source.startsWith('blob:')) return;
    let active = true;
    void fetch(source).then(response => response.blob()).then(decodeAudio)
      .then(result => { if (active) setDecoded(result); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [buffer, source]);

  return <div className="flex min-w-0 flex-col gap-2">
    <audio ref={player} controls className="h-11 w-full" src={source} onError={() => setPlaybackFailed(true)} />
    {playbackFailed && <p role="alert" className="text-sm text-ink-soft">{t('progress.audioError')}</p>}
    {failed && !audio && <p role="status" className="text-sm text-ink-soft">{t('sw.audioUnavailable')}</p>}
    {audio && !timing && <p role="status" className="text-sm text-ink-soft">{t('sw.weak')}</p>}
    {timing && <details>
      <summary className="min-h-11 cursor-pointer py-2 font-medium text-brand">
        {t('sw.timing')} · {timing.duration.toFixed(2)} s{timing.wpm !== null ? ' · ' + timing.wpm + ' WPM' : ''}
      </summary>
      <dl className="my-3 grid grid-cols-2 gap-3 text-sm lg:grid-cols-4">
        <div><dt>{t('sw.window')}</dt><dd className="tabular-nums">{timing.duration.toFixed(2)} s</dd></div>
        <div><dt>{t('sw.pauses')}</dt><dd>{timing.pauses.length} ({t('sw.duration', { seconds: timing.pauseTime.toFixed(2) })})</dd></div>
        <div><dt>{t('sw.ratio')}</dt><dd>{(timing.ratio * 100).toFixed(1)}%</dd></div>
        {timing.wpm !== null && <div><dt>{t('sw.wpm')}</dt><dd>{timing.wpm}</dd></div>}
      </dl>
      {timing.longest && <Button variant="outline" onClick={() => {
        if (!player.current || !timing.longest) return;
        setPlaybackFailed(false);
        player.current.currentTime = Math.max(0, timing.longest.start - 1.5);
        void player.current.play().catch(() => setPlaybackFailed(true));
      }}>{t('sw.longest', { seconds: timing.longest.duration.toFixed(2) })}</Button>}
      {timing.continuous && <p className="mt-2 text-sm">{t('sw.noise')}</p>}
      <p className="mt-2 text-sm text-ink-soft">{t('sw.timingNote')}</p>
    </details>}
  </div>;
}
