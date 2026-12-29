import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoSheet } from '../src/components/MemoSheet';
import type { LessonMemo, MemoConfig } from '../src/types';
import { applyMemoTextEdit, updateMemoDiagram } from '../src/utils/memoInlineEditing';

const lesson: LessonMemo = { level: '2am', midan: '', maqta: '', mawrid: '', ta3alom: '',
  anshita: [{ title: 'أول', asila: '', ajwiba: '', diagrams: [{ imageUrl: 'first.png' }, { imageUrl: 'second.png' }] }],
  diagramSvg: '<svg></svg>', customSections: [{ title: 'عنوان', text: '' }] };

test('inline edits update exportable fields without changing the original', () => {
  const edited = applyMemoTextEdit(lesson, 'anshita.0.title', '');
  assert.equal(edited.anshita[0].title, '');
  assert.equal(lesson.anshita[0].title, 'أول');
  assert.equal(applyMemoTextEdit(edited, 'ustadhNashat.irsae', 'نص').ustadhNashat?.irsae, 'نص');
  assert.equal(applyMemoTextEdit(edited, 'customSections.0.text', 'جديد').customSections?.[0].text, 'جديد');
});
test('remove or replace one image and preserve other images', () => {
  const removed = updateMemoDiagram(lesson, { kind: 'activity', index: 0 }, 0, null);
  assert.equal(removed.anshita[0].diagrams?.[0].imageUrl, 'second.png');
  const replaced = updateMemoDiagram(removed, { kind: 'activity', index: 0 }, 0, { imageUrl: 'new.png' });
  assert.equal(replaced.anshita[0].diagrams?.[0].imageUrl, 'new.png');
  const legacy = updateMemoDiagram(lesson, { kind: 'lesson' }, 0, null);
  assert.deepEqual(legacy.diagrams, []);
  assert.equal(legacy.diagramSvg, undefined);
});
test('editable memo exposes text fields and image controls', () => {
  const html = renderToStaticMarkup(React.createElement(MemoSheet, { lesson: { ...lesson, memoFontSize: 9 },
    config: { level: '2am', teacherName: '', schoolName: '', directorate: '' } as MemoConfig,
    activeActivities: [true], onToggleActivity: () => {}, onEditText: () => {}, onChangeLesson: () => {} }));
  assert.match(html, /data-memo-path="anshita.0.title"/);
  assert.match(html, /contentEditable="plaintext-only"/i);
  assert.match(html, /حذف الصورة/);
  assert.match(html, /font-size:9px/);
});
