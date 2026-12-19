import { describe, expect, it } from 'vitest';
import { staffNavigation } from './staff-navigation';

describe('staff workspace', () => {
  for (const locale of ['zh-TW', 'en', 'vi'])
    for (const role of ['admin', 'teacher']) {
      it('aligns the ' + role + ' navigation in ' + locale, () => {
        const w = staffNavigation(locale, role, 'writing');
        const s = staffNavigation(locale, role.toUpperCase(), 'speaking');
        const labels = (groups: typeof w) =>
          groups.map((group) => [
            group.title,
            ...group.items.filter((i) => !['materials', 'review', 'corpus'].includes(i.key)).map((i) => i.label),
          ]);
        expect(labels(s)).toEqual(labels(w));
        expect(w.length).toBe(role === 'admin' ? 6 : 4);
        expect(w[1]?.items.map((i) => i.key)).toEqual(['classes']);
        expect(w[1]?.items[0]?.href).toBe('/speaking/roster');
        for (const groups of [w, s]) {
          const rows = groups.flatMap((group) => group.items);
          expect(rows.filter((row) => row.href)).toEqual([expect.objectContaining({ key: 'classes' })]);
          expect(rows.some((row) => row.key === 'system')).toBe(role === 'admin');
          expect(rows.some((row) => ['teachers', 'roles'].includes(row.key))).toBe(false);
        }
        expect(s[2]?.items.map((i) => i.key)).toEqual(['exams', 'tasks', 'publications', 'materials']);
        expect(w[2]?.items.map((i) => i.key)).toEqual(['exams', 'questions', 'publications', 'corpus']);
        expect(w[2]?.items[3]?.label).toBe(locale === 'en' ? 'Corpus' : locale === 'vi' ? 'Kho ngữ liệu' : '語料庫');
        expect(s.flatMap((g) => g.items).some((i) => i.key === 'credits')).toBe(false);
      });
    }

  it('keeps the corpus away from viewers and from Speaking', () => {
    expect(staffNavigation('zh-TW', 'viewer', 'writing').flatMap((g) => g.items).some((i) => i.key === 'corpus')).toBe(false);
    expect(staffNavigation('zh-TW', 'ADMIN', 'speaking').flatMap((g) => g.items).some((i) => i.key === 'corpus')).toBe(false);
  });
});
