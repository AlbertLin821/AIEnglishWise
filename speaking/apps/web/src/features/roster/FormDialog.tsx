import { useEffect, useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Field, StaffDialog } from '@speakingwise/ui';

export type FormField =
  | { name: string; label: string; type: 'text' | 'password' | 'email'; hint?: string; initial?: string; required?: boolean }
  | { name: string; label: string; type: 'select'; options: { value: string; label: string }[]; initial?: string }
  /** Free text with suggestions: pick one or type. May be left empty. */
  | { name: string; label: string; type: 'combo'; options: string[]; hint?: string; placeholder?: string; initial?: string }
  | { name: string; label: string; type: 'checkbox'; initial?: boolean; /** Shown when the pointer rests on the label. */ help?: string }
  /** Several tick boxes under one heading. Each box is its own value, under its own name. */
  | { name: string; label: string; type: 'checks'; options: { name: string; label: string; initial?: boolean }[] };

export type FormValues = Record<string, string | boolean>;

interface Props {
  open: boolean;
  title: string;
  description?: string;
  fields: FormField[];
  submitLabel: string;
  busy?: boolean;
  error?: string | null;
  onSubmit: (values: FormValues) => void;
  onCancel: () => void;
}

const initialValues = (fields: FormField[]): FormValues =>
  Object.fromEntries(fields.flatMap((f): [string, string | boolean][] => {
    if (f.type === 'checks') return f.options.map((o) => [o.name, Boolean(o.initial)]);
    if (f.type === 'checkbox') return [[f.name, Boolean(f.initial)]];
    if (f.type === 'select') return [[f.name, f.initial ?? f.options[0]?.value ?? '']];
    return [[f.name, f.initial ?? '']];
  }));

/**
 * A modal form for the short prompts (rename, add, reset). Fields reset every time it opens.
 * It is the shared staff dialog (StaffDialog): title and close button, body, footer with 取消 and
 * the action. The close button and Esc cancel, like 取消. Focus starts on the first field.
 */
export function FormDialog({ open, title, description, fields, submitLabel, busy = false, error, onSubmit, onCancel }: Props) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [values, setValues] = useState<FormValues>(() => initialValues(fields));

  useEffect(() => {
    if (open) setValues(initialValues(fields));
    // Fields are re-read only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (name: string, value: string | boolean) => setValues((prev) => ({ ...prev, [name]: value }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(values);
  };
  const tick = (name: string, label: string, help?: string) => (
    <label key={name} className="staff-field staff-field--inline">
      <input type="checkbox" className="staff-check" checked={Boolean(values[name])} onChange={(e) => set(name, e.target.checked)} />
      {help ? <span title={help} className="roster-help">{label}</span> : label}
      {help && <span className="staff-sr">{help}</span>}
    </label>
  );

  return (
    <StaffDialog
      open={open}
      title={title}
      busy={busy}
      locale={i18n.language}
      onClose={onCancel}
      onSubmit={submit}
      footer={<>
        <Button variant="outline" disabled={busy} onClick={onCancel}>{t('roster.cancel')}</Button>
        <Button type="submit" disabled={busy}>{submitLabel}</Button>
      </>}
    >
      <div className="roster-form">
        {description && <p className="roster-form__text">{description}</p>}
        {fields.map((field) => {
          const fieldId = `${id}-${field.name}`;
          if (field.type === 'select') {
            return (
              <div key={field.name} className="staff-field">
                <label className="staff-field__label" htmlFor={fieldId}>{field.label}</label>
                <select id={fieldId} className="staff-input" value={String(values[field.name] ?? '')} onChange={(e) => set(field.name, e.target.value)}>
                  {field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            );
          }
          if (field.type === 'combo') {
            return (
              <div key={field.name} className="staff-field">
                <label className="staff-field__label" htmlFor={fieldId}>{field.label}</label>
                <input id={fieldId} className="staff-input" list={`${fieldId}-list`} autoComplete="off" placeholder={field.placeholder}
                  aria-describedby={field.hint ? `${fieldId}-help` : undefined}
                  value={String(values[field.name] ?? '')} onChange={(e) => set(field.name, e.target.value)} />
                <datalist id={`${fieldId}-list`}>{field.options.map((o) => <option key={o} value={o} />)}</datalist>
                {field.hint && <p className="staff-field__help" id={`${fieldId}-help`}>{field.hint}</p>}
              </div>
            );
          }
          if (field.type === 'checkbox') return tick(field.name, field.label, field.help);
          if (field.type === 'checks') {
            return (
              <fieldset key={field.name} className="roster-checks">
                <legend className="staff-field__label">{field.label}</legend>
                <div className="roster-checks__list">{field.options.map((o) => tick(o.name, o.label))}</div>
              </fieldset>
            );
          }
          return (
            <Field key={field.name} label={field.label} type={field.type} hint={field.hint} required={field.required ?? true} autoComplete="off"
              value={String(values[field.name] ?? '')} onChange={(e) => set(field.name, e.target.value)} />
          );
        })}
        {error && <p role="alert" className="staff-field__error">{error}</p>}
      </div>
    </StaffDialog>
  );
}
