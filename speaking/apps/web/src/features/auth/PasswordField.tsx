import { forwardRef, useId, useState, type ComponentPropsWithoutRef } from 'react';
import { useTranslation } from 'react-i18next';

type Props = Omit<ComponentPropsWithoutRef<'input'>, 'type'> & { label: string; error?: string };

export const PasswordField = forwardRef<HTMLInputElement, Props>(function PasswordField(
  { label, error, disabled, id, ...props }, ref,
) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const action = t(visible ? 'auth.hidePassword' : 'auth.showPassword');
  return <div className="flex flex-col gap-1.5">
    <label htmlFor={inputId} className="text-sm font-semibold text-ink">{label}</label>
    <div className="relative">
      <input {...props} id={inputId} ref={ref} type={visible ? 'text' : 'password'} disabled={disabled}
        autoCapitalize="none" spellCheck={false} aria-invalid={error ? true : undefined}
        aria-describedby={error ? inputId + '-error' : undefined}
        className="h-11 w-full rounded-md border border-line bg-white pl-3 pr-12 text-base text-ink focus-visible:outline-2 focus-visible:outline-brand [&::-ms-reveal]:hidden" />
      <button type="button" aria-label={action} title={action} aria-controls={inputId} disabled={disabled}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-ink-soft hover:text-brand focus-visible:outline-2 focus-visible:outline-brand"
        onMouseDown={event => event.preventDefault()} onClick={() => setVisible(value => !value)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {visible && <path d="m3 3 18 18" />}
        </svg>
      </button>
    </div>
    {error && <p id={inputId + '-error'} role="alert" className="text-sm text-danger">{error}</p>}
  </div>;
});
