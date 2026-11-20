import { useEffect, useState, type FormEvent } from 'react';

import { useTranslation } from 'react-i18next';

import { Button, Field, Panel } from '@speakingwise/ui';

import { ApiError, authApi } from '../../lib/api';
import { useSession } from '../../lib/session';
import type { Locale } from '@speakingwise/shared';

export function SettingsPage() {
  const { t } = useTranslation();
  const user = useSession((state) => state.user);
  const setUser = useSession((state) => state.setUser);

  const [name, setName] = useState(user?.name ?? '');
  const [feedbackLocale, setFeedbackLocale] = useState<Locale>(user?.locale === 'EN' || user?.locale === 'en' ? 'en' : user?.locale === 'VI' || user?.locale === 'vi' ? 'vi' : 'zh-TW');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(user?.name ?? '');
    setFeedbackLocale(user?.locale === 'EN' || user?.locale === 'en' ? 'en' : user?.locale === 'VI' || user?.locale === 'vi' ? 'vi' : 'zh-TW');
  }, [user?.name, user?.locale]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;

    setSaving(true);
    setError(null);
    setMessage(null);

    try {
      const profile = await authApi.updateProfile({ name: name.trim(), locale: feedbackLocale });
      setUser(profile);
      setMessage(t('settings.saved'));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t('common.error'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-ink">{t('settings.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('settings.subtitle')}</p>
      </div>

      <Panel headerVariant="band" title={t('settings.profile')}>
        <form className="flex max-w-md flex-col gap-4" onSubmit={handleSave} noValidate>
          <Field
            label={t('auth.name')}
            name="name"
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">{t('auth.email')}</span>
            <p className="rounded-md border border-line bg-slate-050 px-3 py-2.5 text-sm text-ink-soft">
              {user?.email}
            </p>
          </div>

          <label className="flex flex-col gap-2 text-sm">{t('publication.feedbackLocale')}
            <select aria-label={t('publication.feedbackLocale')} className="h-11 rounded-md border border-line bg-white px-3" value={feedbackLocale} onChange={event => setFeedbackLocale(event.target.value as Locale)}>
              <option value="zh-TW">繁體中文</option><option value="en">English</option><option value="vi">Tiếng Việt</option>
            </select><span className="text-xs text-ink-soft">{t('publication.preferenceHelp')}</span>
          </label>

          {message && (
            <p role="status" className="rounded-md bg-brand-lighter px-3 py-2 text-sm text-brand">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-md bg-danger-light px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}

          <Button type="submit" disabled={saving || !user}>
            {saving ? t('auth.submitting') : t('common.save')}
          </Button>
        </form>
      </Panel>
    </div>
  );
}
