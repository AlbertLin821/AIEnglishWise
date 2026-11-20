import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';

export default function HomeProductPreview({ t }: { t: (text: string) => string }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (paused || hovered || focused || reducedMotion) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setIndex(current => 1 - current);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [paused, hovered, focused, reducedMotion]);

  const titles = [t('口說畫面'), t('寫作畫面')];
  return <section className="ow-product ow-wrap" aria-labelledby="ow-product-title"
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocusCapture={() => setFocused(true)}
    onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <div className="ow-product-top">
      <h2 id="ow-product-title">{t('兩種練習，同一個方向。')}</h2>
      <h3 className="ow-product-current" aria-live="off">{titles[index]}</h3>
      <div className="ow-carousel-controls">
        <button type="button" onClick={() => setIndex(current => 1 - current)} aria-label={t('上一個畫面')}><ChevronLeft size={18} aria-hidden="true" /></button>
        {!reducedMotion && <button type="button" onClick={() => setPaused(current => !current)} aria-label={t(paused ? '播放輪播' : '暫停輪播')}>
          {paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
        </button>}
        <button type="button" onClick={() => setIndex(current => 1 - current)} aria-label={t('下一個畫面')}><ChevronRight size={18} aria-hidden="true" /></button>
      </div>
    </div>
    <div className="ow-carousel-viewport" role="group" aria-label={t('預覽練習畫面')}>
      <div className="ow-carousel-track" style={{ transform: `translateX(-${index * 50}%)` }}>
        {(['speaking', 'writing'] as const).map((mode, slideIndex) => <figure key={mode} aria-hidden={index !== slideIndex}>
          <img src={`/home/${mode}.png`} alt={mode === 'speaking' ? t('口說練習的題目、錄音與學習輔助介面') : t('寫作練習的題目、文章編輯與回饋介面')} />
        </figure>)}
      </div>
    </div>
  </section>;
}
