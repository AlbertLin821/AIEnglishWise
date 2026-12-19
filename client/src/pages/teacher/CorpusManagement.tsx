import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './CorpusManagement.css';
import { corpusApi } from '../../api';
import CorpusSearchPanel from '../../components/CorpusSearchPanel';
import { useConfirm } from '../../components/ConfirmProvider';
import { useToast } from '../../components/ToastProvider';
import { useTeacherLocale } from '../../i18n/TeacherLocaleContext';
import { CORPUS_LIMITS, type CorpusDocumentSummary, type CorpusLabels, type CorpusSearchResult } from '../../utils/corpus';
import { corpusFileKind, readCorpusFile } from '../../utils/corpusFile';

type Text = (key: string, vars?: Record<string, string | number>) => string;

export type CorpusListState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; documents: CorpusDocumentSummary[]; totals: { documents: number; words: number }; categories: string[] };

const formatNumber = (value: number) => value.toLocaleString('en-US');
const formatDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });

export function CorpusList({ state, text, formOpen = false, onAdd, onEdit, onDelete, onRetry }: {
  state: CorpusListState; text: Text; formOpen?: boolean;
  onAdd: () => void; onEdit: (id: number) => void; onDelete: (doc: CorpusDocumentSummary) => void; onRetry: () => void;
}) {
  if (state.status === 'loading') return <div className="spinner" role="status" aria-label={text('loading')} />;
  if (state.status === 'error') {
    return <div className="alert alert-danger" role="alert">
      <p>{text('loadError')}</p>
      <button type="button" className="staff-btn staff-btn--secondary" onClick={onRetry}>{text('retry')}</button>
    </div>;
  }
  if (!state.documents.length) {
    return <div className="staff-panel staff-form">
      <h2 className="staff-panel__title">{text('emptyTitle')}</h2>
      <p className="text-secondary">{text('emptyBody')}</p>
      {/* Hidden while a form is open, so a second click cannot wipe what was typed. */}
      {!formOpen && <div><button type="button" className="staff-btn staff-btn--primary" onClick={onAdd}>{text('add')}</button></div>}
    </div>;
  }
  return <div className="card corpus-library">
    <p className="text-secondary">{text('totals', { count: formatNumber(state.totals.documents), words: formatNumber(state.totals.words) })}</p>
    <div className="table-container">
      <table className="table">
        <thead>
          <tr>
            <th>{text('colTitle')}</th><th>{text('colCategory')}</th><th>{text('colWords')}</th>
            <th>{text('colSentences')}</th><th>{text('colUpdated')}</th><th>{text('colActions')}</th>
          </tr>
        </thead>
        <tbody>
          {state.documents.map((doc) => <tr key={doc.id}>
            <td>{doc.title}</td>
            <td>{doc.category}</td>
            <td>{formatNumber(doc.wordCount)}</td>
            <td>{formatNumber(doc.sentenceCount)}</td>
            <td>{formatDay(doc.updatedAt)}</td>
            <td className="action-cell">
              <button type="button" className="staff-btn staff-btn--secondary" onClick={() => onEdit(doc.id)}>{text('edit')}</button>{' '}
              <button type="button" className="staff-btn staff-btn--secondary" onClick={() => onDelete(doc)}>{text('delete')}</button>
            </td>
          </tr>)}
        </tbody>
      </table>
    </div>
  </div>;
}

type FormState = { id: number | null; title: string; category: string; content: string; loading: boolean };

function isBadRequest(error: unknown): boolean {
  return (error as { response?: { status?: number } } | null)?.response?.status === 400;
}

export default function CorpusManagement() {
  const { t } = useTeacherLocale();
  const { notify } = useToast();
  const confirm = useConfirm();
  const text = useCallback<Text>((key, vars) => t(`corpus.${key}`, vars), [t]);
  const [state, setState] = useState<CorpusListState>({ status: 'loading' });
  const [form, setForm] = useState<FormState | null>(null);
  // The committed form, read by a late edit-loader reply to decide whether its error still matters.
  const formRef = useRef<FormState | null>(null);
  useEffect(() => { formRef.current = form; }, [form]);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setState({ status: 'loading' });
    corpusApi.list().then(
      (res) => setState({
        status: 'ready',
        documents: res.data?.documents ?? [],
        totals: res.data?.totals ?? { documents: 0, words: 0 },
        categories: res.data?.categories ?? [],
      }),
      () => setState({ status: 'error' }),
    );
  }, []);
  useEffect(load, [load]);

  const openAdd = () => { setFormError(''); setForm({ id: null, title: '', category: '', content: '', loading: false }); };
  const openEdit = async (id: number) => {
    setFormError('');
    setForm({ id, title: '', category: '', content: '', loading: true });
    try {
      const { data } = await corpusApi.get(id);
      // A late reply is applied only if the form is still loading this text (not cancelled, not another Edit since).
      setForm((current) => current?.id === id && current.loading
        ? { id, title: data.title ?? '', category: data.category ?? '', content: data.content ?? '', loading: false }
        : current);
    } catch {
      const latest = formRef.current;
      if (!(latest?.id === id && latest.loading)) return;
      setForm((current) => (current?.id === id && current.loading ? null : current));
      notify(text('loadError'), 'error');
    }
  };

  const chooseFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!corpusFileKind(file.name)) { setFormError(text('fileUnsupported')); return; }
    try {
      const content = await readCorpusFile(file);
      setFormError('');
      setForm((current) => current && { ...current, content });
    } catch {
      setFormError(text('fileReadError'));
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form || saving) return;
    setSaving(true);
    setFormError('');
    const body = { title: form.title.trim(), category: form.category.trim(), content: form.content };
    try {
      const { data } = form.id === null ? await corpusApi.create(body) : await corpusApi.update(form.id, body);
      notify(text('saved', { sentences: data?.sentenceCount ?? 0 }), 'success');
      setForm(null);
      load();
    } catch (error) {
      // The only 400 this page can reach is "no English sentence", shown in the teacher's language.
      setFormError(isBadRequest(error) ? text('noSentences') : text('saveError'));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (doc: CorpusDocumentSummary) => {
    const ok = await confirm({
      title: text('deleteTitle'), message: text('deleteConfirm', { title: doc.title }),
      confirmLabel: text('deleteLabel'), tone: 'danger',
    });
    if (!ok) return;
    try {
      await corpusApi.remove(doc.id);
      notify(text('deleted'), 'success');
      if (form?.id === doc.id) setForm(null);
      load();
    } catch {
      notify(text('deleteError'), 'error');
    }
  };

  const labels = useMemo<CorpusLabels>(() => ({
    title: text('panel.title'), placeholder: text('panel.placeholder'), search: text('panel.search'), close: text('panel.close'),
    before: text('panel.before'), after: text('panel.after'), collocates: text('panel.collocates'),
    examples: (shown, total, capped) => text(capped ? 'panel.examplesCapped' : 'panel.examples', { shown, total }),
    empty: text('panel.empty'), invalid: text('panel.invalid'), error: text('panel.error'), retry: text('panel.retry'),
    loading: text('panel.loading'), idle: text('panel.idle'), noNeighbours: text('panel.noNeighbours'), unavailable: text('panel.unavailable'),
  }), [text]);
  const trial = useCallback(
    (query: string): Promise<CorpusSearchResult> => corpusApi.trial(query).then((res) => res.data),
    [],
  );

  const tooLong = !!form && form.content.length > CORPUS_LIMITS.documentChars;
  const canSave = !!form && !form.loading && !saving && !tooLong && form.title.trim() !== '' && form.content.trim() !== '';
  const categories = state.status === 'ready' ? state.categories : [];

  return <div className="fade-in">
    <div className="staff-heading">
      <div className="staff-heading__text">
        <h1>{text('title')}</h1>
        <p className="staff-heading__desc">{text('intro')}</p>
      </div>
      {!form && state.status === 'ready' && state.documents.length > 0 && (
        <button type="button" className="staff-btn staff-btn--primary" onClick={openAdd}>{text('add')}</button>
      )}
    </div>

    {form && <form className="staff-panel staff-form staff-form--wide" onSubmit={save}>
      <h2>{form.id === null ? text('addTitle') : text('editTitle')}</h2>
      {form.loading ? <div className="spinner" role="status" aria-label={text('loading')} /> : <>
        <div className="staff-field">
          <label className="staff-field__label" htmlFor="corpus-title">{text('fieldTitle')}</label>
          <input id="corpus-title" className="staff-input" maxLength={CORPUS_LIMITS.titleChars} value={form.title}
            onChange={(event) => setForm({ ...form, title: event.target.value })} required />
        </div>
        <div className="staff-field">
          <label className="staff-field__label" htmlFor="corpus-category">{text('fieldCategory')}</label>
          <input id="corpus-category" className="staff-input" maxLength={CORPUS_LIMITS.categoryChars} list="corpus-categories"
            value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} />
          <datalist id="corpus-categories">{categories.map((category) => <option key={category} value={category} />)}</datalist>
        </div>
        <div className="staff-field">
          <label className="staff-field__label" htmlFor="corpus-content">{text('fieldContent')}</label>
          <textarea id="corpus-content" className="staff-input" rows={12} lang="en" value={form.content}
            placeholder={text('contentPlaceholder')} onChange={(event) => setForm({ ...form, content: event.target.value })} />
          <p className={tooLong ? 'text-sm text-danger' : 'text-sm text-secondary'} role={tooLong ? 'alert' : undefined}>
            {tooLong
              ? text('tooLong', { limit: formatNumber(CORPUS_LIMITS.documentChars) })
              : text('charCount', { count: formatNumber(form.content.length), limit: formatNumber(CORPUS_LIMITS.documentChars) })}
          </p>
        </div>
        <div className="staff-field">
          <label className="staff-field__label" htmlFor="corpus-file">{text('chooseFile')}</label>
          <input id="corpus-file" type="file" accept=".txt,.docx" onChange={chooseFile} />
        </div>
        {formError && <div className="alert alert-danger" role="alert">{formError}</div>}
        <div className="staff-heading__actions">
          <button type="submit" className="staff-btn staff-btn--primary" disabled={!canSave}>{saving ? text('saving') : text('save')}</button>
          <button type="button" disabled={saving} className="staff-btn staff-btn--secondary" onClick={() => setForm(null)}>{text('cancel')}</button>
        </div>
      </>}
    </form>}

    {!form && <CorpusList state={state} text={text} formOpen={!!form} onAdd={openAdd} onEdit={openEdit} onDelete={remove} onRetry={load} />}

    {!form && state.status === 'ready' && state.documents.length > 0 && <section className="card mt-lg corpus-trial">
      <h2>{text('trialTitle')}</h2>
      <p className="text-secondary">{text('trialHelp')}</p>
      <CorpusSearchPanel search={trial} labels={labels} />
    </section>}
  </div>;
}
