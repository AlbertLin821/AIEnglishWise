const OPEN_PAGES = /^\/(?:student|teacher)\/(?:login|forgot-password|reset-password)\/?$/;

/**
 * Sign-in address for a Writing page opened without a Writing session, or null when the page can open as it is.
 * Someone signed in only at Speaking has no Writing session yet. Sign in picks theirs up without asking
 * for a password and returns to `next`, so the link they opened is not replaced by the home page.
 */
export function signInDetour(pathname: string, search: string, storage: Pick<Storage, 'getItem'>): string | null {
  const area = /^\/(student|teacher)\//.exec(pathname)?.[1];
  if (!area || OPEN_PAGES.test(pathname)) return null;
  if (storage.getItem(area === 'student' ? 'studentToken' : 'token')) return null;
  return '/speaking/login?platform=writing&next=' + encodeURIComponent(pathname + search);
}
