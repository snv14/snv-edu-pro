import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import type { LessonMemo } from '../src/types';
import { loadMemoOverrides, MEMO_OVERRIDES_KEY, saveMemoOverride } from '../src/utils/memoOverrides';

test('migrates existing edits and keeps deleted media after reopening', async () => {
  const storage = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  } });
  const lesson: LessonMemo = { level: '2am', midan: '', maqta: '', mawrid: '', ta3alom: 'درس',
    anshita: [{ title: 'نشاط', asila: '', ajwiba: '', diagrams: [{ imageUrl: 'image.png' }] }] };
  try {
    storage.set(MEMO_OVERRIDES_KEY, JSON.stringify({ one: lesson }));
    assert.equal((await loadMemoOverrides()).one.anshita[0].diagrams?.length, 1);
    assert.equal(storage.has(MEMO_OVERRIDES_KEY), false);
    const edited = { ...lesson, anshita: [{ ...lesson.anshita[0], diagrams: [] }] };
    await saveMemoOverride('one', edited);
    assert.deepEqual((await loadMemoOverrides()).one.anshita[0].diagrams, []);
    await saveMemoOverride('one', null);
    assert.equal((await loadMemoOverrides()).one, undefined);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
