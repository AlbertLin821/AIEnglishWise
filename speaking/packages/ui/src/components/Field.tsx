import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';

import { cn } from '../lib/cn.js';
import { TextInput } from '@astryxdesign/core/TextInput';

export interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label: ReactNode;
  /** 輸入框下方的說明文字。 */
  hint?: ReactNode;
  /** 驗證錯誤訊息，會取代 hint。 */
  error?: ReactNode;
}

/*
 * Both render paths look the same inside the staff workspace: staff-patterns.css styles the Astryx
 * wrapper (.sw-astryx-input, .astryx-field-label), the native input and the sw-field__* hooks.
 * On student and sign-in pages only the Tailwind classes apply.
 */
export const Field = forwardRef<HTMLInputElement, FieldProps>(function Field(
  { label, hint, error, className, id, type = 'text', required, disabled, onChange, value, defaultValue, autoCapitalize, ...rest },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;

  if (typeof label === 'string' && ['text', 'email', 'password', 'search', 'tel', 'url'].includes(type)) {
    return <div className="sw-astryx-field">
      <TextInput {...rest} ref={ref} id={inputId} label={label}
        autoCapitalize={autoCapitalize === 'words' ? 'words' : autoCapitalize === 'characters' ? 'characters' : autoCapitalize === 'sentences' ? 'sentences' : 'none'}
        type={type as 'text' | 'email' | 'password' | 'search' | 'tel' | 'url'}
        isRequired={required} isDisabled={disabled} size="lg" width="100%"
        value={String(value ?? defaultValue ?? '')}
        onChange={(_value, event) => onChange?.(event)}
        controlClassName={cn('sw-astryx-input', className)} status={error ? { type: 'error' } : undefined} aria-describedby={describedBy} />
      {error ? <p id={`${inputId}-error`} role="alert" className="sw-field__error mt-1 text-sm text-danger">{error}</p> : hint ? <p id={`${inputId}-hint`} className="sw-field__hint mt-1 text-sm text-ink-soft">{hint}</p> : null}
    </div>;
  }

  return (
    <div className="sw-field flex flex-col gap-1.5">
      <label htmlFor={inputId} className="sw-field__label text-sm font-semibold text-ink">
        {label}
      </label>
      <input
        ref={ref}
        id={inputId}
        type={type} required={required} disabled={disabled} onChange={onChange} value={value} defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          'h-11 rounded-md border border-line bg-white px-3 text-base text-ink',
          'placeholder:text-ink-soft/60',
          'focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand',
          error && 'border-danger focus-visible:outline-danger',
          className,
        )}
        {...rest}
      />
      {error ? (
        <p id={`${inputId}-error`} role="alert" className="sw-field__error text-sm text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="sw-field__hint text-sm text-ink-soft">
          {hint}
        </p>
      ) : null}
    </div>
  );
});
