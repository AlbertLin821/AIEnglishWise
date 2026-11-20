import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo, Panel } from '@speakingwise/ui';
import { LOCALES, LOCALE_LABELS } from '@speakingwise/i18n';
import { useLocale } from '../../lib/locale';

export function PublicAuthLayout({ children, section = 'Speaking' }: { children: ReactNode; section?: 'Speaking' | 'Writing' }) {
  const { t } = useTranslation();
  const locale = useLocale(state => state.locale);
  const setLocale = useLocale(state => state.setLocale);
  useEffect(() => { document.title = `OutWise AI | ${section}`; }, [section]);
  return <div className="flex min-h-screen flex-col bg-canvas">
    <header className="surface-header"><div className="mx-auto flex min-h-14 w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-2">
      <a href="/" className="rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" aria-label={`OutWise AI · ${section}`}><Logo label={section} /></a>
      <label><span className="sr-only">{t('settings.language')}</span><select value={locale} onChange={event => setLocale(event.target.value as typeof locale)} className="min-h-11 rounded-md border border-line bg-white px-3 text-ink focus-visible:outline-2 focus-visible:outline-brand">
        {LOCALES.map(value => <option key={value} value={value}>{LOCALE_LABELS[value]}</option>)}
      </select></label>
    </div></header>
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10"><Panel>{children}</Panel></main>
  </div>;
}
