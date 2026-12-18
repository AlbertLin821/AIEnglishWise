import { useTranslation } from 'react-i18next';

import { Button } from '@speakingwise/ui';

import type { TreeSchool } from './roster-api';
import { TreeBox, type TreeNode } from './TreeBox';

export type RosterSelection = { kind: 'school'; schoolId: string; key: string } | { kind: 'class'; schoolId: string; classId: string; key: string };

interface Props {
  schools: TreeSchool[];
  selectedKey: string | null;
  /** Only admins create schools. */
  canCreateSchool: boolean;
  onSelect: (selection: RosterSelection) => void;
  onCreateSchool: () => void;
}

/** school > teacher > class, plus an admin-only group of classes without a teacher. A class taught by several teachers appears under each of them. */
export function RosterTree({ schools, selectedKey, canCreateSchool, onSelect, onCreateSchool }: Props) {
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
        label: teacher.name,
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
  return (
    <div className="flex flex-col gap-3">
      {canCreateSchool && (
        <Button variant="outline" size="sm" onClick={onCreateSchool}>
          {t('roster.addSchool')}
        </Button>
      )}
      <TreeBox label={t('roster.treeLabel')} nodes={nodes} selectedKey={selectedKey} onSelect={pick} />
    </div>
  );
}
