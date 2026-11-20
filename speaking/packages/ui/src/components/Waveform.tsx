import { useEffect, useRef } from 'react';

import { cn } from '../lib/cn.js';

export interface WaveformProps {
  /** 錄音中的即時音量來源；沒有時顯示靜態波形。 */
  analyser?: AnalyserNode | null;
  /** 已錄好的音訊，用來畫靜態波形。 */
  audioBuffer?: AudioBuffer | null;
  height?: number;
  /** 波形主要色調，沿用 teal 識別色。 */
  className?: string;
  /** 尚未錄音時的靜態態態。 */
  idle?: boolean;
}

const BAR_WIDTH = 3;
const BAR_GAP = 3;

/**
 * 錄音波形。
 * 錄音中直接從 AnalyserNode 取樣逐幀重繪；停止後改用解碼出的 AudioBuffer 畫完整波形。
 */
export function Waveform({
  analyser,
  audioBuffer,
  height = 72,
  className,
  idle = false,
}: WaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const context = canvas.getContext('2d');
    if (!context) return;

    // 這兩個值在巢狀函式裡會用到，先取出來讓型別收窄有效
    const ctx = context;
    const source = analyser;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    const style = getComputedStyle(canvas);
    const color = style.getPropertyValue('--sw-teal-500').trim() || '#0fb5c9';
    const idleColor = style.getPropertyValue('--ww-slate-200').trim() || '#ced4da';

    let frame = 0;
    let cancelled = false;

    const barCount = Math.max(1, Math.floor(width / (BAR_WIDTH + BAR_GAP)));
    const levels = new Float32Array(barCount);

    const drawBars = () => {
      ctx.clearRect(0, 0, width, height);

      const middle = height / 2;
      const maxHalf = middle - 2;

      for (let index = 0; index < barCount; index += 1) {
        const level = levels[index] ?? 0;
        const barHeight = Math.max(2, level * maxHalf * 2);
        const x = index * (BAR_WIDTH + BAR_GAP);

        ctx.fillStyle = level > 0.001 ? color : idleColor;
        ctx.beginPath();
        ctx.roundRect(x, middle - barHeight / 2, BAR_WIDTH, barHeight, BAR_WIDTH / 2);
        ctx.fill();
      }
    };

    const drawIdle = () => {
      levels.fill(0);
      drawBars();
    };

    if (source) {
      const data = new Uint8Array(source.fftSize);

      const sample = () => {
        if (cancelled) return;

        source.getByteTimeDomainData(data);

        // 每個 bar 取樣一段，用該段的峰值當高度，讀起來像真實語音起伏
        const samplesPerBar = Math.floor(data.length / barCount);
        for (let index = 0; index < barCount; index += 1) {
          let peak = 0;
          const start = index * samplesPerBar;
          for (let offset = 0; offset < samplesPerBar; offset += 1) {
            const value = Math.abs((data[start + offset] ?? 128) - 128) / 128;
            if (value > peak) peak = value;
          }
          levels[index] = peak;
        }

        drawBars();
        frame = requestAnimationFrame(sample);
      };

      sample();
    } else if (audioBuffer) {
      const channel = audioBuffer.getChannelData(0);
      const samplesPerBar = Math.floor(channel.length / barCount);

      for (let index = 0; index < barCount; index += 1) {
        let peak = 0;
        const start = index * samplesPerBar;
        for (let offset = 0; offset < samplesPerBar; offset += 1) {
          const value = Math.abs(channel[start + offset] ?? 0);
          if (value > peak) peak = value;
        }
        levels[index] = Math.min(1, peak * 1.6);
      }

      drawBars();
    } else {
      drawIdle();
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [analyser, audioBuffer, height]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label="錄音波形"
      className={cn('block w-full', idle && 'opacity-60', className)}
      style={{ height: `${height}px` }}
    />
  );
}
