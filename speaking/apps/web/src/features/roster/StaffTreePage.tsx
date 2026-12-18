import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useSearchParams } from 'react-router-dom';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, EmptyState, ErrorState, LoadingState, Panel } from '@speakingwise/ui';

import { writingHome } from '../../lib/accounts';
import { useSession } from '../../lib/session';
import { FormDialog, type FormValues } from './FormDialog';
import { rosterApi, rosterErrorKey, type Staff, type StaffTree } from './roster-api';
import { StaffPanel } from './StaffPanel';
import { TreeBox, type TreeNode } from './TreeBox';

interface ViewProps {
  tree: StaffTree;
  selectedKey: string | null;
  onSelect: (key: string, staff: Staff) => void;
}

/** 管理員, 尚未加入學校的老師, then school > teacher. */
export function StaffTreeView({ tree, selectedKey, onSelect }: ViewProps) {
  const { t } = useTranslation();
  const byKey = new Map<string, Staff>();
  const leaf = (parent: string, person: Staff): TreeNode => {
    const key = `staff:${parent}:${person.id}`;
    byKey.set(key, person);
    return { key, selectable: true, label: person.name, meta: person.disabledAt ? t('roster.staff.disabledTag') : undefined };
  };
  const nodes: TreeNode[] = [
    { key: 'group:admins', selectable: false, label: t('roster.staff.admins'), meta: String(tree.admins.length), children: tree.admins.map((p) => leaf('admins', p)) },
    { key: 'group:unassigned', selectable: false, label: t('roster.staff.unassigned'), meta: String(tree.unassigned.length), children: tree.unassigned.map((p) => leaf('unassigned', p)) },
    ...tree.schools.map((school) => ({
      key: `school:${school.id}`,
      selectable: false,
      label: school.name,
      meta: String(school.teachers.length),
      children: school.teachers.map((p) => leaf(school.id, p)),
    })),
  ];
  return <TreeBox label={t('roster.staff.treeLabel')} nodes={nodes} selectedKey={selectedKey} onSelect={(node) => { const person = byKey.get(node.key); if (person) onSelect(node.key, person); }} />;
}

export function StaffTreePage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [params] = useSearchParams();
  const identity = useSession((state) => state.identity);
  const [selected, setSelected] = useState<{ key: string; id: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const admin = identity?.role === 'ADMIN';
  const tree = useQuery({ queryKey: ['roster', 'staff-tree'], queryFn: rosterApi.staffTree, enabled: admin });

  if (identity && !admin) return <Navigate to="/roster" replace />;

  const everyone = tree.data ? [...tree.data.admins, ...tree.data.unassigned, ...tree.data.schools.flatMap((s) => s.teachers)] : [];
  const current = selected ? everyone.find((x) => x.id === selected.id) : undefined;

  const create = async (v: FormValues) => {
    setBusy(true);
    setError(null);
    try {
      const created = await rosterApi.createStaff({
        name: String(v.name ?? '').trim(),
        email: String(v.email ?? '').trim(),
        password: String(v.password ?? ''),
        role: v.role === 'ADMIN' ? 'ADMIN' : 'TEACHER',
        speakingEnabled: Boolean(v.speakingEnabled),
        writingEnabled: Boolean(v.writingEnabled),
        schoolIds: (tree.data?.schools ?? []).filter((s) => v[`school:${s.id}`]).map((s) => s.id),
      });
      await client.invalidateQueries({ queryKey: ['roster'] });
      setCreating(false);
      setSelected({ key: '', id: created.id });
    } catch (failure) {
      setError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  let content;
  if (tree.isPending) content = <LoadingState label={t('roster.loading')} />;
  else if (tree.isError) content = <ErrorState title={t('roster.loadFailed')} description={t(rosterErrorKey(tree.error))} retryLabel={t('roster.retry')} onRetry={() => void tree.refetch()} />;
  else content = <StaffTreeView tree={tree.data} selectedKey={selected?.key ?? null} onSelect={(key, person) => setSelected({ key, id: person.id })} />;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-ink">{t('roster.staff.title')}</h1>
        <span className="flex flex-wrap items-center gap-3">
          {params.get('from') === 'writing' && (
            <a href={writingHome('teacher')} className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline">{t('roster.backToWriting')}</a>
          )}
          <Button size="sm" disabled={!tree.data} onClick={() => setCreating(true)}>{t('roster.staff.add')}</Button>
        </span>
      </header>
      <div className="grid gap-6 lg:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]">
        <Panel title={t('roster.staff.treeLabel')} headerVariant="band" bodyClassName="p-3">{content}</Panel>
        <Panel title={t('roster.detail')} headerVariant="band" bodyClassName="p-4">
          {current && tree.data ? (
            <StaffPanel key={current.id} staff={current} schools={tree.data.schools} selfId={identity?.id ?? ''} />
          ) : (
            <EmptyState title={t('roster.staff.selectPrompt')} />
          )}
        </Panel>
      </div>
      <FormDialog
        open={creating}
        title={t('roster.staff.add')}
        fields={[
          { name: 'name', label: t('roster.staff.name'), type: 'text' },
          { name: 'email', label: t('roster.staff.email'), type: 'email' },
          { name: 'password', label: t('roster.staff.password'), type: 'password', hint: t('roster.staff.passwordHint') },
          { name: 'role', label: t('roster.staff.role'), type: 'select', options: [{ value: 'TEACHER', label: t('roster.staff.teacher') }, { value: 'ADMIN', label: t('roster.staff.admin') }] },
          { name: 'speakingEnabled', label: t('platform.speaking'), type: 'checkbox', initial: true },
          { name: 'writingEnabled', label: t('platform.writing'), type: 'checkbox', initial: true },
          ...(tree.data?.schools ?? []).map((s) => ({ name: `school:${s.id}`, label: s.name, type: 'checkbox' as const })),
        ]}
        submitLabel={t('roster.staff.add')}
        busy={busy}
        error={error}
        onCancel={() => { setCreating(false); setError(null); }}
        onSubmit={(v) => void create(v)}
      />
    </div>
  );
}
