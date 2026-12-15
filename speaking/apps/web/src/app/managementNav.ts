import type { Locale } from '@speakingwise/shared';

import { staffNavigation } from '@speakingwise/ui';

export function managementNav(locale: Locale, admin: boolean) {
  return staffNavigation(locale, admin ? 'admin' : 'teacher', 'speaking').flatMap((group) =>
    group.items
      .filter((item) => item.key !== 'materials')
      .map((item) => [item.key, item.label] as const),
  );
}

export function managementSection(params: URLSearchParams, hash: string) {
  return (
    (params.get('section')==='accounts'?'roles':params.get('section')) ??
    (hash === '#recording-review' ? 'review' : params.has('class') ? 'classes' : 'overview')
  );
}
