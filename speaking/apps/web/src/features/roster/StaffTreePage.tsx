import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate } from 'react-router-dom';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, ErrorState, LoadingState, StaffEmpty } from '@speakingwise/ui';

import { useSession } from '../../lib/session';
import { FormDialog, type FormValues } from './FormDialog';
import { rosterApi, rosterErrorKey, type Staff, type StaffTree } from './roster-api';
import { StaffPanel } from './StaffPanel';
import { TreeBox, type TreeNode } from './TreeBox';

import './roster.css';

interface ViewProps {
  tree: StaffTree;
  selectedKey: string | null;
  onSelect: (key: string, staff: Staff) => void;
  /** Only the people whose name or account contains this text. */
  filter?: string;
  /** Offered when the text matches nobody. */
  onClearFilter?: () => void;
}

/** 管理員, 尚未加入學校的老師, then school > teacher. */
export function StaffTreeView({ tree, selectedKey, onSelect, filter = '', onClearFilter }: ViewProps) {
  const { t } = useTranslation();
  const needle = filter.trim().toLowerCase();
  const byKey = new Map<string, Staff>();
  const leaf = (parent: string, person: Staff): TreeNode => {
    const key = `staff:${parent}:${person.id}`;
    byKey.set(key, person);
    return { key, selectable: true, label: person.name, meta: person.disabledAt ? t('roster.staff.disabledTag') : undefined };
  };
  const group = (key: string, parent: string, label: string, people: Staff[]): TreeNode => {
    const kept = needle ? people.filter((p) => p.name.toLowerCase().includes(needle) || p.account.toLowerCase().includes(needle)) : people;
    return { key, selectable: false, label, meta: String(kept.length), children: kept.map((p) => leaf(parent, p)) };
  };
  const groups: TreeNode[] = [
    group('group:admins', 'admins', t('roster.staff.admins'), tree.admins),
    group('group:unassigned', 'unassigned', t('roster.staff.unassigned'), tree.unassigned),
    ...tree.schools.map((school) => group(`school:${school.id}`, school.id, school.name, school.teachers)),
  ];
  // A search leaves out the groups it found nobody in.
  const nodes = needle ? groups.filter((node) => node.children?.length) : groups;
  if (!nodes.length) {
    return (
      <StaffEmpty
        plain
        title={t('roster.staff.searchEmpty')}
        description={t('roster.searchEmptyHint')}
        action={onClearFilter ? <button type="button" className="staff-btn" onClick={onClearFilter}>{t('roster.searchClear')}</button> : undefined}
      />
    );
  }
  return <TreeBox label={t('roster.staff.treeLabel')} nodes={nodes} selectedKey={selectedKey} onSelect={(node) => { const person = byKey.get(node.key); if (person) onSelect(node.key, person); }} />;
}

export function StaffTreePage() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const identity = useSession((state) => state.identity);
  const [selected, setSelected] = useState<{ key: string; id: string } | null>(null);
  const [filter, setFilter] = useState('');
  const detail = useRef<HTMLElement>(null);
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
  else {
    content = (
      <StaffTreeView
        tree={tree.data}
        selectedKey={selected?.key ?? null}
        filter={filter}
        onClearFilter={() => setFilter('')}
        onSelect={(key, person) => {
          setSelected({ key, id: person.id });
          // Under 1024px the account opens below the list: bring it into view.
          if (window.matchMedia('(max-width: 1023.98px)').matches) requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'start' }));
        }}
      />
    );
  }

  return (
    <>
      <div className="staff-heading">
        <h1>{t('roster.staff.title')}</h1>
        <div className="staff-heading__actions">
          <Button disabled={!tree.data} onClick={() => setCreating(true)}>{t('roster.staff.add')}</Button>
        </div>
      </div>
      <div className="roster-staff">
        <section aria-label={t('roster.staff.treeLabel')} className="staff-panel roster-staff__list">
          {tree.data && (
            <div className="staff-toolbar">
              <label className="staff-toolbar__field staff-toolbar__field--search">
                {t('roster.staff.search')}
                <input type="search" className="staff-input staff-input--full" value={filter} placeholder={t('roster.staff.searchHint')} autoComplete="off" onChange={(event) => setFilter(event.target.value)} />
              </label>
            </div>
          )}
          {content}
        </section>
        <section ref={detail} aria-label={t('roster.detail')} className="staff-panel staff-panel--flush roster-staff__detail">
          {current && tree.data ? (
            <StaffPanel key={current.id} staff={current} schools={tree.data.schools} selfId={identity?.id ?? ''} />
          ) : (
            <StaffEmpty plain title={t('roster.staff.selectPrompt')} description={t('roster.staff.selectHint')} />
          )}
        </section>
      </div>
      <FormDialog
        open={creating}
        title={t('roster.staff.add')}
        fields={[
          { name: 'name', label: t('roster.staff.name'), type: 'text' },
          { name: 'email', label: t('roster.staff.email'), type: 'email' },
          { name: 'password', label: t('roster.staff.password'), type: 'password', hint: t('roster.staff.passwordHint') },
          { name: 'role', label: t('roster.staff.role'), type: 'select', options: [{ value: 'TEACHER', label: t('roster.staff.teacher') }, { value: 'ADMIN', label: t('roster.staff.admin') }] },
          // Two groups with their own headings, so the platforms and the schools are not one run of tick boxes.
          { name: 'platforms', label: t('roster.staff.platforms'), type: 'checks', options: [
            { name: 'speakingEnabled', label: t('platform.speaking'), initial: true },
            { name: 'writingEnabled', label: t('platform.writing'), initial: true },
          ] },
          ...(tree.data?.schools.length ? [{ name: 'schools', label: t('roster.staff.schools'), type: 'checks' as const, options: tree.data.schools.map((s) => ({ name: `school:${s.id}`, label: s.name })) }] : []),
        ]}
        submitLabel={t('roster.staff.add')}
        busy={busy}
        error={error}
        onCancel={() => { setCreating(false); setError(null); }}
        onSubmit={(v) => void create(v)}
      />
    </>
  );
}
