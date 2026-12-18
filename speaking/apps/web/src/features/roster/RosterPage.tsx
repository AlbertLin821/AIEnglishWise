import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useSearchParams } from 'react-router-dom';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { EmptyState, ErrorState, LoadingState, Panel } from '@speakingwise/ui';

import { writingHome } from '../../lib/accounts';
import { useSession } from '../../lib/session';
import { ClassPanel } from './ClassPanel';
import { FormDialog } from './FormDialog';
import { rosterApi, rosterErrorKey } from './roster-api';
import { RosterTree, type RosterSelection } from './RosterTree';
import { SchoolPanel } from './SchoolPanel';

/** 「班級與學生」: schools, teachers and classes on the left, the selected school or class on the right. */
export function RosterPage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [params] = useSearchParams();
  const identity = useSession((state) => state.identity);
  const [selection, setSelection] = useState<RosterSelection | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tree = useQuery({ queryKey: ['roster', 'tree'], queryFn: rosterApi.tree, enabled: identity?.role !== 'STUDENT' });

  if (identity?.role === 'STUDENT') return <Navigate to="/" replace />;
  const admin = identity?.role === 'ADMIN';
  const schools = tree.data ?? [];
  const school = selection ? schools.find((s) => s.id === selection.schoolId) : undefined;
  const select = (next: RosterSelection) => setSelection(next);

  const createSchool = async (v: Record<string, string | boolean>) => {
    setBusy(true);
    setError(null);
    try {
      const created = await rosterApi.createSchool({
        name: String(v.name ?? '').trim(),
        code: String(v.code ?? '').trim(),
        speakingDefault: Boolean(v.speakingDefault),
        writingDefault: Boolean(v.writingDefault),
      });
      await client.invalidateQueries({ queryKey: ['roster'] });
      setCreating(false);
      setSelection({ kind: 'school', schoolId: created.id, key: `school:${created.id}` });
    } catch (failure) {
      setError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  let content;
  if (tree.isPending) content = <LoadingState label={t('roster.loading')} />;
  else if (tree.isError) content = <ErrorState title={t('roster.loadFailed')} description={t(rosterErrorKey(tree.error))} retryLabel={t('roster.retry')} onRetry={() => void tree.refetch()} />;
  else if (!schools.length) {
    content = <EmptyState title={t('roster.empty')} description={admin ? t('roster.emptyAdmin') : t('roster.emptyTeacher')} />;
  } else {
    content = (
      <RosterTree schools={schools} selectedKey={selection?.key ?? null} canCreateSchool={Boolean(admin)} onSelect={select} onCreateSchool={() => setCreating(true)} />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-ink">{t('roster.title')}</h1>
        {params.get('from') === 'writing' && (
          <a href={writingHome('teacher')} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline">{t('roster.backToWriting')}</a>
        )}
      </header>
      <div className="grid gap-6 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
        <Panel title={t('roster.treeLabel')} headerVariant="band" bodyClassName="p-3">
          {content}
          {/* Admins can always start a school, even when none exists yet. */}
          {admin && !tree.isPending && !tree.isError && !schools.length && (
            <button type="button" className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-brand underline" onClick={() => setCreating(true)}>{t('roster.addSchool')}</button>
          )}
        </Panel>
        <Panel headerVariant="band" title={selection?.kind === 'class' ? t('roster.class.panel') : selection ? t('roster.school.panel') : t('roster.detail')} bodyClassName="p-4">
          {selection?.kind === 'class' ? (
            <ClassPanel key={selection.classId} classId={selection.classId} admin={Boolean(admin)} onDeleted={() => setSelection(null)} />
          ) : school ? (
            <SchoolPanel
              key={school.id}
              school={school}
              admin={Boolean(admin)}
              actorId={identity?.id ?? ''}
              onClassCreated={(classId, leadId) => setSelection({ kind: 'class', schoolId: school.id, classId, key: `class:${school.id}:${leadId || 'unassigned'}:${classId}` })}
            />
          ) : (
            <EmptyState title={t('roster.selectPrompt')} />
          )}
        </Panel>
      </div>
      <FormDialog
        open={creating}
        title={t('roster.addSchool')}
        fields={[
          { name: 'name', label: t('roster.school.name'), type: 'text' },
          { name: 'code', label: t('roster.school.codeLabel'), type: 'text', hint: t('roster.school.codeHint') },
          { name: 'speakingDefault', label: t('roster.school.defaultOn', { platform: t('platform.speaking') }), type: 'checkbox', initial: true },
          { name: 'writingDefault', label: t('roster.school.defaultOn', { platform: t('platform.writing') }), type: 'checkbox', initial: true },
        ]}
        submitLabel={t('roster.addSchool')}
        busy={busy}
        error={error}
        onCancel={() => { setCreating(false); setError(null); }}
        onSubmit={(v) => void createSchool(v)}
      />
    </div>
  );
}
