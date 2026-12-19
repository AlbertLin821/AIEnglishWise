import { useEffect, useState, type FormEvent } from 'react';

import { useTranslation } from 'react-i18next';

import { Button, StaffField } from '@speakingwise/ui';

import { ApiError, authApi } from '../../lib/api';
import { useSession } from '../../lib/session';
import type { Locale } from '@speakingwise/shared';
import '../../../../../packages/ui/src/staff-account.css';

type StoredLocale = string | null | undefined;
const feedbackOf = (locale: StoredLocale): Locale =>
  locale === 'EN' || locale === 'en' ? 'en' : locale === 'VI' || locale === 'vi' ? 'vi' : 'zh-TW';

/*
 * 個人資料與偏好: the same form layout as 帳號安全 (packages/ui/src/staff-account.css): one column,
 * help under the field, 取消 and 儲存 in the bar at the bottom. Students open this page too.
 */
export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const user = useSession((state) => state.user);
  const staff = user?.role === 'TEACHER' || user?.role === 'ADMIN';
  const say = (zh: string, en: string, vi: string) => (i18n.language === 'vi' ? vi : i18n.language === 'en' ? en : zh);
  const setUser = useSession((state) => state.setUser);

  const [name, setName] = useState(user?.name ?? '');
  const [feedbackLocale, setFeedbackLocale] = useState<Locale>(feedbackOf(user?.locale));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(user?.name ?? '');
    setFeedbackLocale(feedbackOf(user?.locale));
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

  const changed = name !== (user?.name ?? '') || feedbackLocale !== feedbackOf(user?.locale);

  return (
    <div className="flex flex-col gap-4">
      <div className="staff-heading staff-acct__head">
        <div className="staff-heading__text">
          <h1 className="text-2xl font-semibold text-ink">{t('settings.title')}</h1>
          <p className="staff-heading__desc mt-1 text-sm text-ink-soft">{t('settings.subtitle')}</p>
        </div>
      </div>

      <div className="staff-acct" data-shell={staff ? 'staff' : 'student'}>
        <section className="staff-panel" aria-labelledby="settings-profile-title">
          <div className="staff-panel__header">
            <h2 className="staff-panel__title" id="settings-profile-title">{t('settings.profile')}</h2>
          </div>
          <form className="staff-form" onSubmit={handleSave} noValidate>
            <StaffField label={t('auth.name')} htmlFor="settings-name" required locale={i18n.language}>
              <input
                id="settings-name" className="staff-input" name="name" type="text" autoComplete="name" required
                value={name} onChange={(event) => { setName(event.target.value); setMessage(null); }}
              />
            </StaffField>

            <StaffField
              label={t('auth.email')} htmlFor="settings-email" locale={i18n.language}
              help={say('電子郵件由管理員設定，無法在這裡修改。', 'Your email is set by an administrator and cannot be changed here.', 'Email do quản trị viên thiết lập và không thể đổi tại đây.')}
            >
              <input
                id="settings-email" className="staff-input" type="text" readOnly aria-describedby="settings-email-help"
                value={user?.email ?? ''}
              />
            </StaffField>

            <StaffField
              label={t('publication.feedbackLocale')} htmlFor="settings-feedback-locale" locale={i18n.language}
              help={staff
                ? say(
                    '發布測驗時指定的語言優先，未指定時才用此設定。這項偏好不影響介面語言或已開始的測驗。',
                    'A language set when publishing overrides this preference. This setting leaves the interface and tests in progress unchanged.',
                    'Ngôn ngữ đã chọn khi giao bài được ưu tiên. Thay đổi này không ảnh hưởng giao diện hoặc bài thi đang làm.',
                  )
                : t('publication.preferenceHelp')}
            >
              <select
                id="settings-feedback-locale" className="staff-input" aria-describedby="settings-feedback-locale-help"
                value={feedbackLocale} onChange={(event) => { setFeedbackLocale(event.target.value as Locale); setMessage(null); }}
              >
                <option value="zh-TW">繁體中文</option><option value="en">English</option><option value="vi">Tiếng Việt</option>
              </select>
            </StaffField>

            <div className="staff-formbar">
              {error ? (
                <span role="alert" className="staff-acct__msg" data-kind="alert">{error}</span>
              ) : message ? (
                <span role="status" className="staff-acct__msg" data-kind="status">{message}</span>
              ) : null}
              <Button
                type="button" variant="outline" disabled={saving || !changed}
                onClick={() => { setName(user?.name ?? ''); setFeedbackLocale(feedbackOf(user?.locale)); setError(null); setMessage(null); }}
              >
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={saving || !user}>
                {saving ? t('auth.submitting') : t('common.save')}
              </Button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
