import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoSheet } from '../src/components/MemoSheet';
import { memoStage } from '../src/utils/memoLayout';
import { memoOverrideKey, readMemoOverrides, saveMemoOverrides } from '../src/utils/memoOverrides';
import type { LessonMemo, MemoConfig } from '../src/types';

const lesson: LessonMemo = {
  level: '2am', midan: 'ميدان', maqta: 'مقطع', mawrid: 'مورد', ta3alom: 'تعلم',
  anshita: [{ title: 'نشاط', asila: 'سؤال', ajwiba: 'جواب', diagrams: [{ imageUrl: 'data:image/png;base64,AA==' }] }],
};
test('memo stage customization retains empty values and supports hiding', () => {
  const edited = { ...lesson, memoLayout: { intro: { duration: '', hidden: true } } };
  assert.equal(memoStage(edited, 'intro').duration, '');
  assert.equal(memoStage(edited, 'intro').hidden, true);
  assert.equal(memoStage(edited, 'assessment').duration, '5 دقائق');
});
test('preview uses full-width image rows and renders additional sections', () => {
  const html = renderToStaticMarkup(React.createElement(MemoSheet, { lesson: { ...lesson, memoLayout: { intro: { hidden: true } },
    customSections: [{ title: 'قسم إضافي', text: 'نص جديد' }] }, config: { level: '2am', teacherName: '', schoolName: '', directorate: '' } as MemoConfig,
    activeActivities: [true], onToggleActivity: () => {}, editable: false }));
  assert.match(html, /width:14%/);
  assert.match(html, /colSpan="4"/i);
  assert.match(html, /نص جديد/);
  assert.doesNotMatch(html, />وضعية الانطلاق</);
});
test('overrides are keyed by original lesson identity', () => {
  const store = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v),
  } });
  try {
    const key = memoOverrideKey(lesson);
    saveMemoOverrides({ [key]: { ...lesson, wadiya: 'تعديل' } });
    assert.equal(readMemoOverrides()[key].wadiya, 'تعديل');
    assert.notEqual(key, memoOverrideKey({ ...lesson, level: '3am' }));
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
