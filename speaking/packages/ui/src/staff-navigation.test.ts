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
            ...group.items.filter((i) => !['materials', 'review'].includes(i.key)).map((i) => i.label),
          ]);
        expect(labels(s)).toEqual(labels(w));
        expect(w.length).toBe(role === 'admin' ? 6 : 4);
        expect(w[1]?.items.map((i) => i.key)).toEqual(['classes']);
        expect(w[1]?.items[0]?.href).toBe('/speaking/roster');
        if (role === 'admin') expect(w[4]?.items[0]?.href).toBe('/speaking/roster/staff');
        expect(s[2]?.items.map((i) => i.key)).toEqual(['exams', 'tasks', 'publications', 'materials']);
        expect(s.flatMap((g) => g.items).some((i) => i.key === 'credits')).toBe(false);
      });
    }
});
