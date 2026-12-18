import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Field } from '@speakingwise/ui';

export type FormField =
  | { name: string; label: string; type: 'text' | 'password' | 'email'; hint?: string; initial?: string; required?: boolean }
  | { name: string; label: string; type: 'select'; options: { value: string; label: string }[]; initial?: string }
  /** Free text with suggestions: pick one or type. May be left empty. */
  | { name: string; label: string; type: 'combo'; options: string[]; hint?: string; placeholder?: string; initial?: string }
  | { name: string; label: string; type: 'checkbox'; initial?: boolean; /** Shown when the pointer rests on the label. */ help?: string };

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
  Object.fromEntries(fields.map((f) => [f.name, f.type === 'checkbox' ? Boolean(f.initial) : f.type === 'select' ? (f.initial ?? f.options[0]?.value ?? '') : (f.initial ?? '')]));

/** A modal form for the short prompts (rename, add, reset). Fields reset every time it opens. */
export function FormDialog({ open, title, description, fields, submitLabel, busy = false, error, onSubmit, onCancel }: Props) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [values, setValues] = useState<FormValues>(() => initialValues(fields));

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    setValues(initialValues(fields));
    dialog.showModal();
    return () => dialog.close();
    // Fields are re-read only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const set = (name: string, value: string | boolean) => setValues((prev) => ({ ...prev, [name]: value }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(values);
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      className="m-auto w-[calc(100vw-2rem)] max-w-md rounded-lg border border-line bg-white p-6 text-ink backdrop:bg-ink/40"
    >
      <form onSubmit={submit} className="flex flex-col gap-4">
        <h2 id={`${id}-title`} className="text-xl font-semibold">{title}</h2>
        {description && <p className="text-sm text-ink-soft">{description}</p>}
        {fields.map((field) => {
          if (field.type === 'select') {
            return (
              <label key={field.name} className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
                {field.label}
                <select className="h-11 rounded-md border border-line bg-white px-3 text-base font-normal text-ink" value={String(values[field.name] ?? '')} onChange={(e) => set(field.name, e.target.value)}>
                  {field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </label>
            );
          }
          if (field.type === 'combo') {
            return (
              <label key={field.name} className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
                {field.label}
                <input list={`${id}-${field.name}`} autoComplete="off" placeholder={field.placeholder} className="h-11 rounded-md border border-line bg-white px-3 text-base font-normal text-ink"
                  value={String(values[field.name] ?? '')} onChange={(e) => set(field.name, e.target.value)} />
                <datalist id={`${id}-${field.name}`}>{field.options.map((o) => <option key={o} value={o} />)}</datalist>
                {field.hint && <span className="text-xs font-normal text-ink-soft">{field.hint}</span>}
              </label>
            );
          }
          if (field.type === 'checkbox') {
            return (
              <label key={field.name} className="flex min-h-11 items-center gap-2 text-sm text-ink">
                <input type="checkbox" className="h-5 w-5" checked={Boolean(values[field.name])} onChange={(e) => set(field.name, e.target.checked)} />
                {field.help ? <span title={field.help} className="cursor-help underline decoration-dotted underline-offset-4">{field.label}</span> : field.label}
                {field.help && <span className="sr-only">{field.help}</span>}
              </label>
            );
          }
          return (
            <Field key={field.name} label={field.label} type={field.type} hint={field.hint} required={field.required ?? true} autoComplete="off"
              value={String(values[field.name] ?? '')} onChange={(e) => set(field.name, e.target.value)} />
          );
        })}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="outline" disabled={busy} onClick={onCancel}>{t('roster.cancel')}</Button>
          <Button type="submit" disabled={busy}>{submitLabel}</Button>
        </div>
      </form>
    </dialog>
  );
}
