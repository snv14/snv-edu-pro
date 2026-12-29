import type { LessonMemo } from '../types';

export const MEMO_OVERRIDES_KEY = 'snv_memo_content_overrides_v1';
const DB_NAME = 'snv-memo-edits';
const STORE = 'overrides';
type Overrides = Record<string, LessonMemo>;

export function memoOverrideKey(lesson: LessonMemo): string {
  return JSON.stringify([lesson.level, lesson.sourceLearningUnitId || '', lesson.maqta, lesson.mawrid, lesson.ta3alom]);
}
/** Read the previous localStorage format, also used as a fallback if IndexedDB is unavailable. */
export function readMemoOverrides(): Overrides {
  try {
    const value = JSON.parse(localStorage.getItem(MEMO_OVERRIDES_KEY) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
export function saveMemoOverrides(value: Overrides): void {
  localStorage.setItem(MEMO_OVERRIDES_KEY, JSON.stringify(value));
}
let database: Promise<IDBDatabase> | undefined;
function openMemoDatabase(): Promise<IDBDatabase> {
  if (database) return database;
  database = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB unavailable')); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Database blocked'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = undefined; };
      resolve(db);
    };
  });
  void database.catch(() => { database = undefined; });
  return database;
}
export async function loadMemoOverrides(): Promise<Overrides> {
  const legacy = readMemoOverrides();
  let db: IDBDatabase;
  try { db = await openMemoDatabase(); } catch { return legacy; }
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE);
    const keys = store.getAllKeys(), values = store.getAll();
    const result: Overrides = { ...legacy };
    let processed = false;
    const merge = () => {
      if (processed || keys.readyState !== 'done' || values.readyState !== 'done') return;
      processed = true;
      const existing = new Set(keys.result.map(String));
      keys.result.forEach((key, i) => { result[String(key)] = values.result[i] as LessonMemo; });
      for (const [key, lesson] of Object.entries(legacy)) if (!existing.has(key)) store.put(lesson, key);
    };
    keys.onsuccess = merge; values.onsuccess = merge;
    tx.oncomplete = () => {
      // Only remove the old copy after the migration has committed.
      try { localStorage.removeItem(MEMO_OVERRIDES_KEY); } catch {}
      resolve(result);
    };
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('تعذر تحميل تعديلات المذكرات.'));
  });
}
/** Save one memo at a time, including empty media arrays and explicit deletions. */
export async function saveMemoOverride(key: string, lesson: LessonMemo | null): Promise<void> {
  let db: IDBDatabase;
  try { db = await openMemoDatabase(); } catch {
    const fallback = readMemoOverrides();
    if (lesson) fallback[key] = lesson; else delete fallback[key];
    saveMemoOverrides(fallback);
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE);
    if (lesson) store.put(lesson, key); else store.delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('تعذر حفظ التعديل.'));
  });
}
