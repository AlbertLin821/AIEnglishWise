import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Field } from '@speakingwise/ui';

import { rosterApi, rosterErrorKey, type ImportResult } from './roster-api';

export interface ParsedRows {
  rows: { studentNumber: string; name: string }[];
  /** 1-based line numbers that have a student number but no name. */
  invalidLines: number[];
}

/** One `學號,姓名` per line. A comma, a full-width comma or a tab separates the two. A header line is skipped. */
export function parseImportRows(text: string): ParsedRows {
  const rows: ParsedRows['rows'] = [];
  const invalidLines: number[] = [];
  text
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .forEach((line, index) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      const [first = '', ...rest] = trimmed.split(/[,，\t]/);
      const studentNumber = first.trim();
      const name = rest.join(' ').trim();
      if (index === 0 && /^(學號|student\s*number|studentnumber|mã\s*số)$/i.test(studentNumber)) return;
      if (!name) invalidLines.push(index + 1);
      else rows.push({ studentNumber, name });
    });
  return { rows, invalidLines };
}

export function ImportSummary({ result }: { result: ImportResult }) {
  const { t } = useTranslation();
  return (
    <div role="status" className="flex flex-col gap-2 rounded-md border border-line bg-brand-lighter p-4 text-sm text-ink">
      <p className="font-semibold">{t('roster.import.summary', { created: result.created, updated: result.updated, rejected: result.rejected.length })}</p>
      {result.rejected.length > 0 && (
        <ul className="m-0 list-disc ps-5">
          {result.rejected.map((item) => (
            <li key={`${item.row}-${item.code}`}>{t('roster.import.rejectedRow', { row: item.row, reason: t(`roster.error.${item.code}`) })}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

interface Props {
  classId: string;
  onImported: () => void;
  onClose: () => void;
}

export function ImportStudents({ classId, onImported, onClose }: Props) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  const load = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setText(await file.text());
    setResult(null);
    event.target.value = '';
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseImportRows(text);
    if (parsed.invalidLines.length) {
      setError(t('roster.import.missingName', { lines: parsed.invalidLines.join(', ') }));
      return;
    }
    if (!parsed.rows.length) {
      setError(t('roster.import.noRows'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setResult(await rosterApi.importStudents(classId, { rows: parsed.rows, initialPassword: password }));
      setText('');
      onImported();
    } catch (failure) {
      setError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-lg border border-line p-4">
      <h3 className="text-base font-semibold text-ink">{t('roster.import.title')}</h3>
      <p className="text-sm text-ink-soft">{t('roster.import.format')}</p>
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
        {t('roster.import.rows')}
        <textarea
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'1301,王小明\n1302,李小華'}
          className="rounded-md border border-line bg-white p-3 font-mono text-sm font-normal text-ink focus-visible:outline-2 focus-visible:outline-brand"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
        {t('roster.import.upload')}
        <input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={(e) => void load(e)} className="min-h-11 text-sm font-normal" />
      </label>
      <Field label={t('roster.import.password')} hint={t('roster.import.passwordHint')} type="text" required autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {result && <ImportSummary result={result} />}
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="outline" onClick={onClose}>{t('roster.close')}</Button>
        <Button type="submit" disabled={busy}>{busy ? t('roster.working') : t('roster.import.submit')}</Button>
      </div>
    </form>
  );
}
