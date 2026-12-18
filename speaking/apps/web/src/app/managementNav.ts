import type { Locale } from '@speakingwise/shared';

import { staffNavigation } from '@speakingwise/ui';

export function managementNav(locale: Locale, admin: boolean) {
  return staffNavigation(locale, admin ? 'admin' : 'teacher', 'speaking').flatMap((group) =>
    group.items
      .filter((item) => item.key !== 'materials')
      .map((item) => [item.key, item.label] as const),
  );
}

/**
 * The roster pages belong to both platforms but are served here. Opened from Writing (`?from=writing`),
 * the menu and platform switch around them stay Writing's, so the next click does not land in Speaking.
 */
export function hostPlatform(pathname: string, search: string, platforms: readonly string[]): 'speaking' | 'writing' {
  const roster = pathname === '/roster' || pathname === '/roster/staff';
  return roster && new URLSearchParams(search).get('from') === 'writing' && platforms.includes('writing') ? 'writing' : 'speaking';
}

/** Where an item of the Writing staff menu leads from a roster page. `internal` ones are routes of this app. */
export function writingMenuTarget(key: string): { to: string; internal: boolean } {
  if (key === 'classes' || key === 'credits') return { to: '/roster?from=writing', internal: true };
  if (key === 'teachers') return { to: '/roster/staff?from=writing', internal: true };
  return { to: '/teacher/' + key, internal: false };
}

export function managementSection(params: URLSearchParams, hash: string) {
  return (
    (params.get('section')==='accounts'?'roles':params.get('section')) ??
    (hash === '#recording-review' ? 'review' : params.has('class') ? 'classes' : 'overview')
  );
}
