const classNameCollator = new Intl.Collator(['zh-Hant-u-co-stroke', 'zh-Hant', 'en'], {
  numeric: true,
  sensitivity: 'base',
});

export type ClassSortMode = 'nameAsc' | 'nameDesc' | 'createdDesc' | 'createdAsc' | 'countDesc';

export const CLASS_SORT_MODES: ClassSortMode[] = ['nameAsc', 'nameDesc', 'createdDesc', 'createdAsc'];

export function compareClassNames(a: string | undefined | null, b: string | undefined | null): number {
  return classNameCollator.compare(String(a ?? '').trim(), String(b ?? '').trim());
}

function classTimestamp(value: unknown): number {
  if (!value) return 0;
  const time = new Date(String(value)).getTime();
  return Number.isFinite(time) ? time : 0;
}

export function sortClassesByName<T extends { name?: string | null; id?: number | string }>(
  classes: T[],
  mode: ClassSortMode = 'nameAsc',
): T[] {
  return [...classes].sort((a, b) => {
    if (mode === 'countDesc') {
      const count = (item: T) => Number((item as T & { _count?: { students?: number }; studentCount?: number; students?: unknown[] })._count?.students ?? (item as T & { studentCount?: number }).studentCount ?? (item as T & { students?: unknown[] }).students?.length ?? 0);
      const difference = count(b) - count(a);
      if (difference) return difference;
    }
    if (mode === 'createdDesc' || mode === 'createdAsc') {
      const aTime = classTimestamp((a as { createdAt?: unknown }).createdAt);
      const bTime = classTimestamp((b as { createdAt?: unknown }).createdAt);
      const byTime = mode === 'createdDesc' ? bTime - aTime : aTime - bTime;
      if (byTime !== 0) return byTime;
    }

    const byName = compareClassNames(a.name, b.name);
    if (byName !== 0) return mode === 'nameDesc' ? -byName : byName;
    return Number(a.id ?? 0) - Number(b.id ?? 0);
  });
}
