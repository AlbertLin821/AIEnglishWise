/** Classes, students, accounts and class credits now live in the Speaking web (unified account center). */
export const ROSTER_URL = '/speaking/roster?from=writing';
export const STAFF_URL = '/speaking/roster/staff?from=writing';

/** Menu keys that leave Writing for the roster pages; null keeps the item inside Writing. */
export const externalLink = (key: string) =>
  key === 'classes' || key === 'credits' ? ROSTER_URL : key === 'teachers' ? STAFF_URL : null;
