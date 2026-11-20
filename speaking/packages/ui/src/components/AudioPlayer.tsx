import { useEffect, useRef, useState } from 'react';

import { formatDuration } from '@speakingwise/shared';

import { cn } from '../lib/cn.js';
import { PauseIcon, PlayIcon, SpeakerIcon } from './icons.js';

export interface AudioPlayerProps {
  /** 左側標籤，例如「第 8 題」「題目音訊」。 */
  label: string;
  src?: string | null;
  /** 右側標籤，例如「題目播放一次」。 */
  badge?: string;
  className?: string;
  onEnded?: () => void;
}

/**
 * 題目音訊播放器。稿面上是「喇叭圖示 + 標籤 + 圓形播放鈕 + 進度條 + 時間 + 音量」。
 */
export function AudioPlayer({ label, src, badge, className, onEnded }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setCurrent(0);
    setDuration(0);
  }, [src]);

  function toggle() {
    const audio = audioRef.current;
    if (!audio || !src) return;

    if (audio.paused) {
      void audio.play();
    } else {
      audio.pause();
    }
  }

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white px-4 py-3',
        className,
      )}
    >
      <SpeakerIcon size={18} className="shrink-0 text-ink-soft" />
      <span className="shrink-0 text-sm font-medium text-brand">{label}</span>

      <button
        type="button"
        onClick={toggle}
        disabled={!src}
        aria-label={playing ? '暫停' : '播放'}
        className={cn(
          'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
          src ? 'bg-brand text-white hover:bg-brand-hover' : 'bg-slate-200 text-ink-light',
        )}
      >
        {playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
      </button>

      <input
        type="range"
        min={0}
        max={duration || 0}
        step={0.1}
        value={current}
        disabled={!src}
        onChange={(event) => {
          const next = Number(event.target.value);
          if (audioRef.current) audioRef.current.currentTime = next;
          setCurrent(next);
        }}
        aria-label="播放進度"
        className="h-1 min-w-24 flex-1 accent-brand disabled:opacity-40"
      />

      <span className="tabular shrink-0 text-sm text-ink-soft">
        {formatDuration(current)} / {formatDuration(duration)}
      </span>

      <button
        type="button"
        onClick={() => setMuted((value) => !value)}
        aria-label={muted ? '取消靜音' : '靜音'}
        className="shrink-0 rounded p-1 text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <SpeakerIcon size={18} />
      </button>

      {badge && (
        <span className="shrink-0 rounded border border-line px-2 py-1 text-xs text-ink-soft">
          {badge}
        </span>
      )}

      <audio
        ref={audioRef}
        src={src ?? undefined}
        muted={muted}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
        onEnded={() => {
          setPlaying(false);
          onEnded?.();
        }}
      />
    </div>
  );
}
