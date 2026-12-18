import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, FormLayout } from '@speakingwise/ui';
import { AccountsError } from '../../lib/accounts';
import { useSession } from '../../lib/session';
import { PasswordField } from './PasswordField';

interface Props {
  account: string;
  /** The default password the visitor just signed in with. */
  current: string;
  /** The default password stopped working (someone reset or changed it meanwhile): start over. */
  onRejected: () => void;
  onCancel: () => void;
}

// Students are the only ones who start with the default password; the account center checks the real minimum.
const MIN_LENGTH = 6;

/** Shown instead of the sign-in form when the password is still the shared default. Saving it signs the visitor in. */
export function NewPasswordForm({ account, current, onRejected, onCancel }: Props) {
  const { t } = useTranslation();
  const signInWithNewPassword = useSession((state) => state.signInWithNewPassword);
  const [next, setNext] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (next.length < MIN_LENGTH) return setError(t('auth.newPasswordTooShort', { min: MIN_LENGTH }));
    if (next === current) return setError(t('auth.newPasswordIsDefault'));
    if (next !== confirmation) return setError(t('security.mismatch'));
    if (new TextEncoder().encode(next).length > 72) return setError(t('security.passwordTooLong'));
    setBusy(true);
    try {
      await signInWithNewPassword(account, current, next);
    } catch (caught) {
      const code = caught instanceof AccountsError ? caught.code : undefined;
      if (code === 'PASSWORD_TOO_SHORT') setError(t('auth.newPasswordTooShort', { min: Number((caught as AccountsError).details.min) || MIN_LENGTH }));
      else if (code === 'PASSWORD_IS_DEFAULT') setError(t('auth.newPasswordIsDefault'));
      else if (caught instanceof AccountsError && [401, 403, 409].includes(caught.status)) onRejected();
      else setError(t('common.error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="min-w-0 wrap-anywhere text-2xl leading-tight font-semibold text-ink sm:text-[1.75rem]">{t('auth.newPasswordTitle')}</h1>
      <p className="mt-3 text-sm text-ink">{t('auth.newPasswordIntro', { account })}</p>
      <p className="mt-2 text-sm text-ink-soft">{t('auth.newPasswordRule', { min: MIN_LENGTH })}</p>
      <form noValidate className="mt-6 flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
        <FormLayout defaultOptionality="required">
          <PasswordField
            id="new-password" label={t('security.newPassword')}
            autoComplete="new-password" autoFocus required maxLength={72}
            value={next} onChange={(event) => { setNext(event.target.value); setError(''); }}
          />
          <PasswordField
            id="new-password-confirm" label={t('security.confirmPassword')}
            autoComplete="new-password" required maxLength={72}
            value={confirmation} onChange={(event) => { setConfirmation(event.target.value); setError(''); }}
          />
        </FormLayout>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <Button type="submit" size="lg" fullWidth disabled={busy}>{busy ? t('auth.submitting') : t('auth.saveNewPassword')}</Button>
        <Button variant="outline" fullWidth disabled={busy} onClick={onCancel}>{t('auth.backToLogin')}</Button>
      </form>
    </>
  );
}
