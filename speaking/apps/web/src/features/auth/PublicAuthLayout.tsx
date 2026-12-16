import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo, Panel } from '@speakingwise/ui';
import { LOCALES, LOCALE_LABELS } from '@speakingwise/i18n';
import { useLocale } from '../../lib/locale';

export function PublicAuthLayout({ children, section = 'Speaking' }: { children: ReactNode; section?: 'Speaking' | 'Writing' }) {
  const { t } = useTranslation();
  const locale = useLocale(state => state.locale);
  const setLocale = useLocale(state => state.setLocale);
  useEffect(() => { document.title = `AIEnglishWise | ${section}`; }, [section]);
  return <div className="flex min-h-screen flex-col bg-canvas">
    <header className="border-b border-line bg-white text-ink"><div className="mx-auto flex min-h-18 w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-2">
      <a href="/" className="inline-flex min-h-11 items-center rounded text-brand [&_span]:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" aria-label={`AIEnglishWise · ${section}`}><Logo label={section} /></a>
      <label><span className="sr-only">{t('settings.language')}</span><select value={locale} onChange={event => setLocale(event.target.value as typeof locale)} className="min-h-11 pointer-coarse:min-h-12 rounded-lg border border-line bg-white px-3 text-ink focus-visible:outline-2 focus-visible:outline-brand">
        {LOCALES.map(value => <option key={value} value={value}>{LOCALE_LABELS[value]}</option>)}
      </select></label>
    </div></header>
    <main className="mx-auto flex w-full max-w-[30.625rem] min-w-0 flex-1 flex-col sm:justify-center px-[min(4vw,1rem)] py-5 sm:py-10"><Panel className="rounded-xl" bodyClassName="p-[clamp(16px,5vw,2.25rem)]">{children}</Panel></main>
  </div>;
}
