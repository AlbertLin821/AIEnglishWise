import { useCallback, useEffect, useRef, useState } from 'react';

import { useTranslation } from 'react-i18next';

import { cn } from '@speakingwise/ui';
import { taskMediaSource } from '../../lib/task-media';

export interface UseQuestionAudioOptions {
  /** 要朗讀的英文文字。 */
  text: string | null;
  audioUrl?: string;
  /** 題目可播放次數，null 代表不限次數。 */
  playCount?: number | null;
}

export interface QuestionAudio {
  failed: boolean;
  speaking: boolean;
  /** 已播放次數。 */
  played: number;
  /** 題目可播放次數，null 代表不限。 */
  playCount: number | null;
  /** 剩下的可播放次數，null 代表不限。 */
  remaining: number | null;
  speak: () => void;
  reset: () => void;
  stop: () => void;
}

/**
 * 題目音訊。
 * 優先播放題庫音檔；未附音檔的自編題目使用瀏覽器語音。
 */
export function useQuestionAudio({ text, playCount, audioUrl }: UseQuestionAudioOptions): QuestionAudio {
  const [speaking, setSpeaking] = useState(false);
  const [played, setPlayed] = useState(0);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const release = useRef<(() => void) | null>(null);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    generation.current++;
    release.current?.(); release.current = null;
    setFailed(false);
    setPlayed(0);
    audioRef.current?.pause();
    setSpeaking(false);
  }, [text, audioUrl]);

  useEffect(
    () => () => {
      generation.current++;
      release.current?.();
      audioRef.current?.pause();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    },
    [],
  );

  const speak = useCallback(() => {
    if (!text && !audioUrl) return;
    setFailed(false);
    if (audioUrl) {
      if (playCount != null && played >= playCount) return;
      audioRef.current?.pause();
      release.current?.(); release.current = null;
      const current = ++generation.current;
      setSpeaking(true);
      void taskMediaSource(audioUrl).then(async source => {
        if (current !== generation.current) { source.release(); return; }
        release.current = source.release;
        const audio = new Audio(source.url); audioRef.current = audio;
        let refunded = false;
        const fail = () => { if (!refunded && current === generation.current) { refunded = true; setSpeaking(false); setFailed(true); setPlayed(count => Math.max(0, count - 1)); } };
        audio.onended = () => { if (current === generation.current) setSpeaking(false); };
        audio.onerror = fail;
        setPlayed(count => count + 1);
        await audio.play().catch(fail);
      }).catch(() => { if (current === generation.current) { setSpeaking(false); setFailed(true); } });
      return;
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const limit = playCount ?? null;
    if (limit !== null && played >= limit) return;

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text ?? '');
    utterance.lang = 'en-US';
    utterance.rate = 0.95;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);

    utteranceRef.current = utterance;
    setSpeaking(true);
    setPlayed((count) => count + 1);
    window.speechSynthesis.speak(utterance);
  }, [text, playCount, played, audioUrl]);

  const reset = useCallback(() => {
    generation.current++; release.current?.(); release.current = null;
    setFailed(false);
    audioRef.current?.pause();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
    setPlayed(0);
  }, []);

  const remaining = playCount === null || playCount === undefined ? null : playCount - played;
  const stop = useCallback(() => { generation.current++; audioRef.current?.pause(); release.current?.(); release.current = null; window.speechSynthesis?.cancel(); setSpeaking(false); }, []);

  return {
    failed,
    speaking,
    played,
    playCount: playCount ?? null,
    remaining,
    speak,
    reset,
    stop,
  };
}

/** 題目音訊的說明文字，說明目前用的是瀏覽器語音。 */
export function useTtsNotice(): string {
  const { t } = useTranslation();
  return t('speak.ttsNotice');
}

export interface OptionChipProps {
  label: string;
  active?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}

/** 主題、輪次這類資訊小標籤。 */
export function OptionChip({ label, active, onClick, disabled, className }: OptionChipProps) {
  return (
    <span
      className={cn(
        'inline-flex h-8 items-center gap-2 rounded-md border px-3 text-sm',
        active ? 'border-brand bg-brand-light text-brand' : 'border-line bg-white text-ink',
        onClick && !disabled && 'cursor-pointer hover:border-brand',
        disabled && 'opacity-60',
        className,
      )}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick && !disabled ? 0 : undefined}
      onKeyDown={(event) => {
        if (onClick && !disabled && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onClick();
        }
      }}
    >
      {label}
    </span>
  );
}
