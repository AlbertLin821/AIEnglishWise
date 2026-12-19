import { useId, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, DEFAULT_STUDENT_PASSWORD, StaffDialog } from '@speakingwise/ui';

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
    <div role="status" className="roster-import__summary">
      <p>{t('roster.import.summary', { created: result.created, updated: result.updated, rejected: result.rejected.length })}</p>
      {result.rejected.length > 0 && (
        <ul>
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

/** The import dialog: paste the list or load a file, then import. It stays open to show what happened. */
export function ImportStudents({ classId, onImported, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [text, setText] = useState('');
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
      setResult(await rosterApi.importStudents(classId, { rows: parsed.rows }));
      setText('');
      onImported();
    } catch (failure) {
      setError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <StaffDialog
      open
      title={t('roster.import.title')}
      busy={busy}
      locale={i18n.language}
      onClose={onClose}
      onSubmit={(event) => void submit(event)}
      footer={<>
        <Button variant="outline" disabled={busy} onClick={onClose}>{t('roster.close')}</Button>
        <Button type="submit" disabled={busy}>{busy ? t('roster.working') : t('roster.import.submit')}</Button>
      </>}
    >
      <div className="roster-form">
        <p className="roster-form__text">{t('roster.import.format')}</p>
        <div className="staff-field">
          <label className="staff-field__label" htmlFor={`${id}-rows`}>{t('roster.import.rows')}</label>
          <textarea id={`${id}-rows`} className="staff-input" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={'1301,王小明\n1302,李小華'} />
        </div>
        <div className="staff-field">
          <label className="staff-field__label" htmlFor={`${id}-file`}>{t('roster.import.upload')}</label>
          <input id={`${id}-file`} type="file" accept=".csv,.txt,text/csv,text/plain" onChange={(e) => void load(e)} />
          <p className="staff-field__help">{t('roster.import.passwordHint', { password: DEFAULT_STUDENT_PASSWORD })}</p>
        </div>
        {error && <p role="alert" className="staff-field__error">{error}</p>}
        {result && <ImportSummary result={result} />}
      </div>
    </StaffDialog>
  );
}
