import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearSyncedPracticeDraft, createPracticeDraft, practiceDraftScope, readPracticeDrafts, writePracticeDraft,
} from './practiceDrafts';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

const scope = practiceDraftScope(101, 201);

describe('寫作練習草稿', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('sessionStorage', memoryStorage());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('升級舊分頁的草稿後，新分頁仍能讀到原文', () => {
    sessionStorage.setItem(scope, JSON.stringify({ questionId: 1, content: 'previous answer' }));
    const migrated = readPracticeDrafts(scope, [1]).get(1);
    expect(migrated).toMatchObject({ questionId: 1, content: 'previous answer' });
    expect(sessionStorage.getItem(scope)).toBeNull();

    vi.stubGlobal('sessionStorage', memoryStorage());
    expect(readPracticeDrafts(scope, [1]).get(1)).toEqual(migrated);
  });

  it('同題不同學生、場次與同一場次不同題均獨立保存', () => {
    const otherStudent = practiceDraftScope(102, 201);
    const otherSession = practiceDraftScope(101, 202);
    const first = createPracticeDraft(1, 'first answer');
    const second = createPracticeDraft(2, 'second answer');
    const other = createPracticeDraft(1, 'another student');
    writePracticeDraft(scope, first);
    writePracticeDraft(scope, second);
    writePracticeDraft(otherStudent, other);

    expect(readPracticeDrafts(scope, [1, 2])).toEqual(new Map([[1, first], [2, second]]));
    expect(readPracticeDrafts(otherSession, [1, 2]).size).toBe(0);
    expect(readPracticeDrafts(otherStudent, [1, 2])).toEqual(new Map([[1, other]]));

    clearSyncedPracticeDraft(scope, first);
    expect(readPracticeDrafts(scope, [1, 2])).toEqual(new Map([[2, second]]));
    expect(readPracticeDrafts(otherStudent, [1]).get(1)).toEqual(other);
  });

  it('較早的儲存回應只能清除原版本，即使另一分頁輸入相同內容', () => {
    const first = createPracticeDraft(1, 'same answer');
    const latest = createPracticeDraft(1, 'same answer');
    writePracticeDraft(scope, first);
    vi.stubGlobal('sessionStorage', memoryStorage());
    writePracticeDraft(scope, latest);

    clearSyncedPracticeDraft(scope, first);
    expect(readPracticeDrafts(scope, [1]).get(1)).toEqual(latest);
    clearSyncedPracticeDraft(scope, latest);
    expect(readPracticeDrafts(scope, [1]).size).toBe(0);
  });
});
