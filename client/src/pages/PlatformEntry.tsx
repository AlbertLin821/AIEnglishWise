import { useEffect, useState } from 'react';
import '../styles/outwise-home.css';
import '../styles/qa-corrections.css';
import { homeTranslations, type HomeLocale } from '../i18n/homeMessages';
import { useStudentLocale } from '../i18n/StudentLocaleContext';

export default function PlatformEntry({ writing = false }: { writing?: boolean }) {
  const [mode, setMode] = useState<'speaking' | 'writing'>('speaking');
  const [locale, setHomeLocale] = useState<HomeLocale>(() => {
    try { const value = localStorage.getItem('outwise-home-locale') ?? localStorage.getItem('writewise-global-locale'); if (value === 'en' || value === 'vi') return value; } catch { /* Use the default when storage is unavailable. */ }
    return 'zh-TW';
  });
  const { setLocale } = useStudentLocale();
  const t = (text: string) => locale === 'zh-TW' ? text : homeTranslations[text]?.[locale === 'en' ? 0 : 1] ?? text;
  const title = t('英語口說與寫作');
  function changeLanguage(value: HomeLocale) {
    setHomeLocale(value);
    if (value !== 'vi') setLocale(value);
    try { localStorage.setItem('outwise-home-locale', value); localStorage.setItem('sw.locale', value); } catch { /* Selection remains available without persistence. */ }
  }
  useEffect(() => {
    if (writing) window.location.replace('/speaking/writing/login');
    document.title = `OutWise AI | ${title}`;
    document.documentElement.lang = locale === 'zh-TW' ? 'zh-Hant' : locale;
  }, [writing, locale, title]);
  if (writing) return <div role="status">{t('載入寫作平台…')}</div>;
  return <div className="ow-home" lang={locale === 'zh-TW' ? 'zh-Hant' : locale}>
    <header className="ow-nav ow-wrap"><a className="ow-brand" href="/" aria-label={`OutWise AI ${t('首頁')}`}>OutWise AI</a><nav aria-label={t('首頁導覽')}><select className="ow-language" aria-label={t('介面語言')} value={locale} onChange={event => changeLanguage(event.target.value as HomeLocale)}><option value="zh-TW" lang="zh-Hant">繁體中文</option><option value="en" lang="en">English</option><option value="vi" lang="vi">Tiếng Việt</option></select><a href="#speaking">{t('口說')}</a><a href="#writing">{t('寫作')}</a><a className="ow-enter" href="#start">{t('登入平台')}</a></nav></header>
    <main>
      <section className="ow-hero ow-wrap"><div><h1>{t('讓英文，')}<br />{t('成為你的表達。')}</h1><p>{t('從一段錄音到一篇文章，留下練習、回饋與修改的軌跡。')}</p><div className="ow-hero-actions"><a className="ow-action" href="/speaking/">{t('進入口說區')}</a><a className="ow-action" href="/writing">{t('進入寫作區')}</a></div></div><div className="ow-words" aria-label="Speak. Write. Make it yours."><span>Speak.</span><span>Write.</span><span>Make it yours.</span></div></section>
      <section className="ow-product ow-wrap" aria-labelledby="ow-product-title"><div className="ow-product-top"><h2 id="ow-product-title">{t('兩種練習，同一個方向。')}</h2><div className="ow-switch" role="group" aria-label={t('預覽練習畫面')}><button aria-pressed={mode === 'speaking'} onClick={() => setMode('speaking')}>{t('口說畫面')}</button><button aria-pressed={mode === 'writing'} onClick={() => setMode('writing')}>{t('寫作畫面')}</button></div></div><figure><img src={`/home/${mode}.png`} alt={mode === 'speaking' ? t('口說練習的題目、錄音與學習輔助介面') : t('寫作練習的題目、文章編輯與回饋介面')} /><figcaption>{t('產品測試畫面，內容與分數為示範資料。')}</figcaption></figure></section>
      <section id="speaking" className="ow-feature ow-wrap"><h2>{t('先開口。')}<br />{t('再聽見自己。')}</h2><div><h3>Speaking</h3><p>{t('讀一段文字、描述一張圖片，或回答一個問題。錄下你的表達，回放、查看逐字稿，再找到下一次練習的方向。')}</p><ul><li>{t('題目音訊與分段重聽')}</li><li>{t('錄音、回放與逐字稿')}</li><li>{t('評分回饋與練習歷程')}</li></ul><a className="ow-text-link" href="/speaking/">{t('進入口說區')}</a></div></section>
      <section id="writing" className="ow-writing"><div className="ow-feature ow-wrap"><h2>{t('把想法寫下。')}<br />{t('讓修改看得見。')}</h2><div><h3>Writing</h3><p>{t('從句子、段落到完整文章，在題目中整理想法。對照 AI 建議調整內容，透過評分與回饋重新閱讀自己的作品。')}</p><ul><li>{t('多種寫作題型與作答空間')}</li><li>{t('依教學設定提供 AI 建議')}</li><li>{t('成績、回饋與作答紀錄')}</li></ul><a className="ow-text-link" href="/writing">{t('進入寫作區')}</a></div></div></section>
      <section className="ow-teaching ow-wrap"><h2>{t('練習的另一端，')}<br />{t('有老師的引導。')}</h2><p>{t('班級、題目與成績集中管理。讓回饋回到每一份作答，也讓教學有紀錄可以參照。')}</p></section>
      <section id="start" className="ow-start ow-wrap"><h2>{t('今天，從哪裡開始？')}</h2><div><a href="/speaking/"><span>Speaking</span><strong>{t('口說區')}</strong><small>{t('使用你的口說帳號登入')}</small></a><a href="/writing"><span>Writing</span><strong>{t('寫作區')}</strong><small>{t('使用你的寫作帳號登入')}</small></a></div><p>{t('Speaking 與 Writing 的帳號分開管理，請使用對應區塊的帳號。')}</p></section>
    </main><footer className="ow-footer ow-wrap"><a className="ow-brand" href="/">OutWise AI</a><p>{t('把練習，變成自己的表達。')}</p><a href="#start">{t('登入平台')}</a></footer>
  </div>;
}
