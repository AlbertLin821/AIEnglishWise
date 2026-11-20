/**
 * 錄音草稿的瀏覽器端暫存。
 * 保存已錄資料供補傳；活動錄音中斷後仍須核對伺服器帳本。
 */

const DB_NAME = 'speakingwise';
const STORE_NAME = 'recording-drafts';
const DB_VERSION = 1;
export const MAX_PENDING_AUDIO_BYTES = 100 * 1024 * 1024;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('無法開啟 IndexedDB'));
  });
}

export async function saveDraft(key: string, blob: Blob): Promise<boolean> {
  if (blob.size > MAX_PENDING_AUDIO_BYTES) return false;
  let db: IDBDatabase | undefined;
  try {
    db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      let total = blob.size;
      const request = store.openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (cursor) { if (cursor.primaryKey !== key && cursor.value instanceof Blob) total += cursor.value.size; cursor.continue(); }
        else if (total > MAX_PENDING_AUDIO_BYTES) tx.abort();
        else store.put(blob, key);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('寫入草稿失敗'));
      tx.onabort = () => reject(tx.error ?? new Error('待同步錄音已達容量上限'));
    });
    return true;
  } catch { return false; }
  finally { db?.close(); }
}

export async function loadDraft(key: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const request = tx.objectStore(STORE_NAME).get(key);
      request.onsuccess = () => resolve((request.result as Blob | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error('讀取草稿失敗'));
    });
    db.close();
    return blob;
  } catch {
    return null;
  }
}

export async function clearDraft(key: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // 清除失敗不影響後續流程
  }
}
