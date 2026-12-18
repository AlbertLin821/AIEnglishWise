import { useTranslation } from 'react-i18next';

import type { TreeClass, TreeSchool, TreeTeacher } from './roster-api';
import { TreeBox, type TreeDrag, type TreeMenuItem, type TreeNode } from './TreeBox';

export type RosterSelection = { kind: 'school'; schoolId: string; key: string } | { kind: 'class'; schoolId: string; classId: string; key: string };

/** A drop the admin made in the tree, resolved to the rows involved. */
export type RosterMove =
  | { kind: 'class'; cls: TreeClass; from: TreeSchool; to: TreeSchool; teacher: TreeTeacher | null; unassigned: boolean }
  | { kind: 'teacher'; teacher: TreeTeacher; from: TreeSchool; to: TreeSchool };

/** What a context-menu choice on a school or teacher row asks for. */
export type RosterAction =
  | { kind: 'addClass'; school: TreeSchool; teacher: TreeTeacher | null }
  | { kind: 'addTeacher'; school: TreeSchool }
  | { kind: 'removeTeacher'; school: TreeSchool; teacher: TreeTeacher }
  | { kind: 'deleteSchool'; school: TreeSchool }
  /** `key` is the class row, so the page can select it before opening its dialog. */
  | { kind: 'addStudent' | 'deleteClass'; school: TreeSchool; cls: TreeClass; key: string };

interface Props {
  schools: TreeSchool[];
  selectedKey: string | null;
  /** Admins also add and remove teachers and delete schools. Teachers only add classes. */
  canManage: boolean;
  onSelect: (selection: RosterSelection) => void;
  /** Enables the right-click menu on school and teacher rows. */
  onAction?: (action: RosterAction) => void;
  /** Admins only: enables dragging classes onto teachers or schools, and teachers onto schools. */
  onMove?: (move: RosterMove) => void;
}

/** Turns a dragged node key and a target node key into a move, or null when the drop means nothing. */
export function resolveMove(schools: TreeSchool[], sourceKey: string, targetKey: string): RosterMove | null {
  const [kind, fromId, ownerId, classId] = sourceKey.split(':');
  const [targetKind, toId, targetTeacherId] = targetKey.split(':');
  const from = schools.find((s) => s.id === fromId);
  const to = schools.find((s) => s.id === toId);
  if (!from || !to) return null;
  if (kind === 'teacher') {
    const teacher = from.teachers.find((x) => x.id === ownerId);
    return teacher && targetKind === 'school' && to.id !== from.id ? { kind: 'teacher', teacher, from, to } : null;
  }
  if (kind !== 'class') return null;
  const unassigned = ownerId === 'unassigned';
  const cls = unassigned ? from.unassignedClasses?.find((c) => c.id === classId) : from.teachers.find((x) => x.id === ownerId)?.classes.find((c) => c.id === classId);
  if (!cls) return null;
  if (targetKind === 'school') return to.id !== from.id ? { kind: 'class', cls, from, to, teacher: null, unassigned } : null;
  if (targetKind !== 'teacher') return null;
  const teacher = to.teachers.find((x) => x.id === targetTeacherId);
  if (!teacher || teacher.classes.some((c) => c.id === cls.id)) return null;
  return { kind: 'class', cls, from, to, teacher, unassigned };
}

/** The right-click choices for a row. The 尚未指派老師 group has none. */
export function menuActions(schools: TreeSchool[], key: string, canManage: boolean): RosterAction[] {
  const [kind, schoolId, teacherId, classId] = key.split(':');
  const school = schools.find((s) => s.id === schoolId);
  if (!school) return [];
  if (kind === 'class') {
    const cls = [...school.teachers.flatMap((x) => x.classes), ...(school.unassignedClasses ?? [])].find((c) => c.id === classId);
    // Deleting is for an admin or a lead teacher; the class panel checks which the viewer is.
    return cls ? [{ kind: 'addStudent', school, cls, key }, { kind: 'deleteClass', school, cls, key }] : [];
  }
  if (kind === 'school') {
    return [{ kind: 'addClass', school, teacher: null }, ...(canManage ? [{ kind: 'addTeacher', school } as const, { kind: 'deleteSchool', school } as const] : [])];
  }
  const teacher = kind === 'teacher' ? school.teachers.find((x) => x.id === teacherId) : undefined;
  if (!teacher) return [];
  return [{ kind: 'addClass', school, teacher }, ...(canManage ? [{ kind: 'removeTeacher', school, teacher } as const] : [])];
}

/**
 * Who the dragged teacher meets in the target school. The same account is the same person, so
 * the classes land under the row already there. A different account with the same name is
 * someone else, and nothing merges.
 */
export function teacherMatch(teacher: TreeTeacher, to: TreeSchool): { same: boolean; namesakes: TreeTeacher[] } {
  return {
    same: to.teachers.some((x) => x.id === teacher.id),
    namesakes: to.teachers.filter((x) => x.id !== teacher.id && x.name.trim() === teacher.name.trim()),
  };
}

/** school > teacher > class, plus an admin-only group of classes without a teacher. A class taught by several teachers appears under each of them. */
export function RosterTree({ schools, selectedKey, canManage, onSelect, onAction, onMove }: Props) {
  const { t } = useTranslation();
  const nodes: TreeNode[] = schools.map((school) => ({
    key: `school:${school.id}`,
    selectable: true,
    label: school.name,
    meta: t('roster.node.school', { classes: school.classCount, students: school.studentCount }),
    children: [
      ...school.teachers.map((teacher): TreeNode => ({
        key: `teacher:${school.id}:${teacher.id}`,
        selectable: false,
        // Namesakes in one school are different accounts: show the account so they can be told apart.
        label: school.teachers.some((x) => x.id !== teacher.id && x.name.trim() === teacher.name.trim()) ? `${teacher.name} (${teacher.account})` : teacher.name,
        meta: t('roster.node.teacher', { classes: teacher.classes.length }),
        children: teacher.classes.map((cls) => ({
          key: `class:${school.id}:${teacher.id}:${cls.id}`,
          selectable: true,
          label: cls.name,
          meta: t('roster.node.class', { students: cls.studentCount }),
        })),
      })),
      ...(school.unassignedClasses?.length
        ? [{
            key: `unassigned:${school.id}`,
            selectable: false,
            label: t('roster.node.unassigned'),
            meta: t('roster.node.teacher', { classes: school.unassignedClasses.length }),
            children: school.unassignedClasses.map((cls) => ({
              key: `class:${school.id}:unassigned:${cls.id}`,
              selectable: true,
              label: cls.name,
              meta: t('roster.node.class', { students: cls.studentCount }),
            })),
          } satisfies TreeNode]
        : []),
    ],
  }));
  const pick = (node: TreeNode) => {
    const [kind, schoolId, ...rest] = node.key.split(':');
    if (kind === 'school') onSelect({ kind: 'school', schoolId: schoolId!, key: node.key });
    else if (kind === 'class') onSelect({ kind: 'class', schoolId: schoolId!, classId: rest[1]!, key: node.key });
  };

  const drag: TreeDrag | undefined = onMove
    ? {
        canDrag: (node) => node.key.startsWith('class:') || node.key.startsWith('teacher:'),
        canDrop: (sourceKey, target) => resolveMove(schools, sourceKey, target.key) !== null,
        onDrop: (sourceKey, target) => {
          const move = resolveMove(schools, sourceKey, target.key);
          if (move) onMove(move);
        },
      }
    : undefined;

  const labels: Record<RosterAction['kind'], string> = {
    addClass: t('roster.school.addClass'),
    addTeacher: t('roster.school.addTeacher'),
    removeTeacher: t('roster.menu.removeTeacher'),
    deleteSchool: t('roster.menu.deleteSchool'),
    addStudent: t('roster.student.add'),
    deleteClass: t('roster.class.delete'),
  };
  const menu = onAction
    ? (node: TreeNode): TreeMenuItem[] =>
        menuActions(schools, node.key, canManage).map((action) => ({
          key: action.kind,
          label: labels[action.kind],
          danger: action.kind === 'removeTeacher' || action.kind === 'deleteSchool' || action.kind === 'deleteClass',
          onSelect: () => onAction(action),
        }))
    : undefined;

  return <TreeBox label={t('roster.treeLabel')} nodes={nodes} selectedKey={selectedKey} onSelect={pick} drag={drag} menu={menu} menuLabel={t('roster.menu.label')} />;
}
