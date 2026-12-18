import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, cn } from '@speakingwise/ui';

import { useQuestionAudio } from './useQuestionAudio.js';

export interface QuestionAudioBarProps {
  /** 要朗讀的英文題目。 */
  text: string | null;
  audioUrl?: string;
  /** 題目可播放次數，null 代表不限。 */
  playCount?: number | null;
  className?: string;
  beforePlay?: () => Promise<boolean>;
  onPlaybackEnd?: () => void;
  disabled?: boolean;
  playbackActive?: boolean;
}

/**
 * 題目音訊列。
 * 稿面上是「喇叭 + 標籤 + 圓形播放鈕 + 進度條 + 時間 + 播放次數標籤」。
 * 進度條顯示播放次數；可播放預生成音檔或瀏覽器語音。
 */
export function QuestionAudioBar({ text, audioUrl, playCount, className, beforePlay, onPlaybackEnd, disabled, playbackActive }: QuestionAudioBarProps) {
  const { t } = useTranslation();
  const audio = useQuestionAudio({ text, playCount, audioUrl });

  const exhausted = audio.remaining !== null && audio.remaining <= 0;
  const [starting, setStarting] = useState(false);
  const wasPlaying = useRef(false);
  useEffect(() => {
    if (wasPlaying.current && !audio.speaking) onPlaybackEnd?.();
    wasPlaying.current = audio.speaking;
  }, [audio.speaking, onPlaybackEnd]);
  async function play() {
    setStarting(true);
    try { if (!beforePlay || await beforePlay()) audio.speak(); }
    finally { setStarting(false); }
  }

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white px-4 py-3',
        className,
      )}
    >
      <span className="shrink-0 text-sm font-medium text-brand">{t('speak.questionAudio')}</span>

      <button
        type="button"
        onClick={() => void play()}
        disabled={(!text && !audioUrl) || exhausted || disabled || starting || audio.speaking}
        aria-label={t('speak.questionAudio')}
        className={cn(
          'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
          (text || audioUrl) && !exhausted
            ? 'bg-brand text-white hover:bg-brand-hover'
            : 'bg-slate-200 text-ink-light',
        )}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 5.5v13l11-6.5-11-6.5Z" fill="currentColor" />
        </svg>
      </button>
      {(playbackActive || audio.speaking) && <Button variant="outline" disabled={starting} onClick={() => { audio.stop(); wasPlaying.current = false; onPlaybackEnd?.(); }}>{t('recording.stopAudio')}</Button>}
      {audio.failed && <p role="alert" className="text-sm text-danger">{t('speak.audioRetry')}</p>}

      {/* Unlimited plays need no counter; repeating the "question audio" label here read as a duplicate. */}
      {audio.remaining !== null && (
        <span className="tabular shrink-0 text-sm text-ink-soft">
          {audio.remaining > 0 ? `${audio.played} / ${audio.playCount}` : t('speak.playOnce')}
        </span>
      )}

      <span className="h-1 min-w-16 flex-1 overflow-hidden rounded-full bg-line">
        <span
          className={cn(
            'block h-full rounded-full bg-brand origin-left motion-safe:transition-transform',
          )}
          style={{
            transform: 'scaleX(' + (
              audio.playCount && audio.playCount > 0
                ? Math.min(1, audio.played / audio.playCount)
                : audio.speaking
                  ? 0.45
                  : 0) + ')',
          }}
        />
      </span>

      {playCount !== null && playCount !== undefined && (
        <span className="shrink-0 rounded border border-line px-2 py-1 text-xs text-ink-soft">
          {playCount === 1 ? t('speak.playOnce') : t('speak.playTwice')}
        </span>
      )}
    </div>
  );
}
