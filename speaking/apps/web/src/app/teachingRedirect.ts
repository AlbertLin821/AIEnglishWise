/** Class, student, password request and account sections moved to the roster pages; old URLs land there. */
const MOVED_SECTIONS: Record<string, string> = {
  classes: '/roster',
  students: '/roster',
  'password-requests': '/roster',
  roles: '/roster/staff',
  accounts: '/roster/staff',
};

/**
 * Where a legacy /teaching URL should go instead, or undefined to stay. Without a section,
 * `?class=` used to open the old class editor, so it lands on the roster too; with a
 * section that still lives here (results, publications) the class filter stays.
 */
export function teachingRedirect(search: string): string | undefined {
  const params = new URLSearchParams(search);
  const section = params.get('section');
  if (section === 'credits') return params.get('tab') === 'staff' || params.has('teacher') ? '/roster/staff' : '/roster';
  if (section) return MOVED_SECTIONS[section];
  return params.has('class') ? '/roster' : undefined;
}
