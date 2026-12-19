import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@speakingwise/ui';

import { matchesStaff, rosterHref } from './folders';
import { FormDialog, type FormValues } from './FormDialog';
import { rosterApi, rosterErrorKey, type Staff, type StaffTree } from './roster-api';
import { TreeBox, type TreeNode } from './TreeBox';

/** School folders already list their teachers. At the root, include them only in searches. */
export function staffResults(tree: StaffTree, text: string): StaffTree | null {
  const keep = (person: Staff) => matchesStaff(person, text);
  const admins = tree.admins.filter(keep);
  const unassigned = tree.unassigned.filter(keep);
  const schools = text.trim() ? tree.schools
    .map((school) => ({ ...school, teachers: school.teachers.filter(keep) }))
    .filter((school) => school.teachers.length) : [];
  return admins.length || unassigned.length || schools.length ? { admins, unassigned, schools } : null;
}

interface ViewProps {
  tree: StaffTree;
  selectedKey: string | null;
  onSelect: (schoolId: string | undefined, staff: Staff) => void;
}

/** 管理員, 尚未加入學校的老師, then school > teacher. */
export function StaffTreeView({ tree, selectedKey, onSelect }: ViewProps) {
  const { t } = useTranslation();
  const byKey = new Map<string, () => void>();
  const leaf = (parent: string, person: Staff): TreeNode => {
    const key = `staff:${parent}:${person.id}`;
    byKey.set(key, () => onSelect(parent === 'admins' || parent === 'unassigned' ? undefined : parent, person));
    return { key, selectable: true, label: <span title={person.account}>{person.name} ({person.account})</span>, meta: person.disabledAt ? t('roster.staff.disabledTag') : undefined };
  };
  const group = (key: string, parent: string, label: string, people: Staff[]): TreeNode => {
    return { key, selectable: false, label, meta: String(people.length), children: people.map((p) => leaf(parent, p)) };
  };
  const groups: TreeNode[] = [
    group('group:admins', 'admins', t('roster.staff.admins'), tree.admins),
    group('group:unassigned', 'unassigned', t('roster.staff.unassigned'), tree.unassigned),
    ...tree.schools.map((school) => group(`school:${school.id}`, school.id, school.name, school.teachers)),
  ];
  return <TreeBox label={t('roster.staff.treeLabel')} nodes={groups.filter((group) => group.children?.length)} selectedKey={selectedKey} onSelect={(node) => byKey.get(node.key)?.()} />;
}

export function CreateStaffButton({ schools, schoolId }: { schools: StaffTree['schools']; schoolId?: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
        schoolIds: schools.filter((s) => v[`school:${s.id}`]).map((s) => s.id),
      });
      await client.invalidateQueries({ queryKey: ['roster'] });
      setCreating(false);
      navigate(rosterHref(params, schoolId && v['school:' + schoolId] && created.role === 'TEACHER' ? schoolId : undefined, undefined, created.id));
    } catch (failure) {
      setError(t(rosterErrorKey(failure)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="outline" onClick={() => setCreating(true)}>{t('roster.staff.add')}</Button>
      <FormDialog
        open={creating}
        title={t('roster.staff.add')}
        fields={[
          { name: 'name', label: t('roster.staff.name'), type: 'text' },
          { name: 'email', label: t('roster.staff.email'), type: 'email' },
          { name: 'password', label: t('roster.staff.password'), type: 'password', hint: t('roster.staff.passwordHint') },
          ...(!schoolId ? [{ name: 'role', label: t('roster.staff.role'), type: 'select' as const, options: [{ value: 'TEACHER', label: t('roster.staff.teacher') }, { value: 'ADMIN', label: t('roster.staff.admin') }] }] : []),
          // Two groups with their own headings, so the platforms and the schools are not one run of tick boxes.
          { name: 'platforms', label: t('roster.staff.platforms'), type: 'checks', options: [
            { name: 'speakingEnabled', label: t('platform.speaking'), initial: true },
            { name: 'writingEnabled', label: t('platform.writing'), initial: true },
          ] },
          ...(schools.length ? [{ name: 'schools', label: t('roster.staff.schools'), type: 'checks' as const, options: schools.map((s) => ({ name: `school:${s.id}`, label: s.name, initial: s.id === schoolId })) }] : []),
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
