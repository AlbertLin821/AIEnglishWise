/** Classes, students, accounts and class credits now live in the Speaking web (unified account center). */
export const ROSTER_URL = '/speaking/roster?from=writing';

/** Menu keys that leave Writing for the roster pages; null keeps the item inside Writing. */
export const externalLink = (key: string) =>
  ['classes', 'students', 'teachers', 'credits', 'password-requests'].includes(key) ? ROSTER_URL : null;
