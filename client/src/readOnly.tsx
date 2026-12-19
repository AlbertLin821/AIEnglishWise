import { readOnlyMessage } from './readOnlyAccess';

/** Persistent notice on Writing pages while Writing is read-only. */
export function ReadOnlyBanner({ readOnly, locale }: { readOnly: boolean; locale: string }) {
  if (!readOnly) return null;
  return <div className="alert alert-info mb-lg" role="status" data-read-only>{readOnlyMessage(locale)}</div>;
}
