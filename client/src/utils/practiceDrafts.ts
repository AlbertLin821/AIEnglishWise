export interface PracticeDraft {
  questionId: number;
  content: string;
  revision: string;
  updatedAt: number;
}

export function practiceDraftScope(studentId: number, sessionId: number) {
  return `outwise-practice-draft:${studentId}:${sessionId}`;
}

export function createPracticeDraft(questionId: number, content: string): PracticeDraft {
  return { questionId, content, revision: crypto.randomUUID(), updatedAt: Date.now() };
}

export function writePracticeDraft(scope: string, draft: PracticeDraft): boolean {
  try {
    localStorage.setItem(`${scope}:${draft.questionId}`, JSON.stringify(draft));
    return true;
  } catch {
    // Previous versions used this tab-scoped slot; it also survives a reload when quota is exhausted.
    try {
      const supersedes = readLocal(scope, draft.questionId)?.revision;
      sessionStorage.setItem(scope, JSON.stringify({ ...draft, supersedes }));
    } catch { /* The editor still holds the draft. */ }
    return false;
  }
}

function readLocal(scope: string, questionId: number): PracticeDraft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(`${scope}:${questionId}`) ?? 'null');
    if (draft?.questionId === questionId && typeof draft.content === 'string' &&
        typeof draft.revision === 'string' && Number.isFinite(draft.updatedAt)) return draft;
  } catch { /* Local storage may be blocked. */ }
  return null;
}

export function readPracticeDrafts(scope: string, questionIds: number[]) {
  const drafts = new Map<number, PracticeDraft>();
  for (const id of questionIds) {
    const draft = readLocal(scope, id);
    if (draft) drafts.set(id, draft);
  }
  try {
    const old = JSON.parse(sessionStorage.getItem(scope) ?? 'null');
    if (old && questionIds.includes(old.questionId) && typeof old.content === 'string') {
      const stored = drafts.get(old.questionId);
      if (!stored || (Number.isFinite(old.updatedAt) && old.updatedAt >= stored.updatedAt)) {
        const migrated = typeof old.revision === 'string' && Number.isFinite(old.updatedAt)
          ? old as PracticeDraft : createPracticeDraft(old.questionId, old.content);
        drafts.set(old.questionId, migrated);
        if (!writePracticeDraft(scope, migrated)) return drafts;
      }
      sessionStorage.removeItem(scope);
    }
  } catch { /* A damaged or unavailable tab backup should not block the server answer. */ }
  return drafts;
}

export function clearSyncedPracticeDraft(scope: string, draft: PracticeDraft) {
  // An older acknowledgement must not delete a newer edit made in another tab.
  let supersededRevision: string | undefined;
  try {
    const fallback = JSON.parse(sessionStorage.getItem(scope) ?? 'null');
    if (fallback?.revision === draft.revision) {
      supersededRevision = fallback.supersedes;
      sessionStorage.removeItem(scope);
    }
  } catch { /* Tab storage is optional. */ }
  try {
    const saved = readLocal(scope, draft.questionId);
    if (saved && (saved.revision === draft.revision || saved.revision === supersededRevision)) {
      localStorage.removeItem(`${scope}:${draft.questionId}`);
    }
  } catch { /* The next load also reconciles drafts with the server answer. */ }
}
