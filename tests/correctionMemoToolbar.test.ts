import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('correction memo toolbar no longer exposes the lesson-file builder', () => {
  const source = readFileSync(new URL('../src/components/CorrectionMemoDrawer.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /من ملف درس|ExamFromSourceDrawer|examBuilderOpen/);
  assert.match(source, /استيراد الورقة/);
  assert.match(source, /لصق النص/);
  assert.match(source, /الإجابة النموذجية والتنقيط/);
  assert.doesNotMatch(source, /TEMPLATE_CHOICES|الاختبارات والنتائج/);
  assert.match(source, /مكتبة النماذج/);
  assert.match(source, /accept="\.pdf,\.docx/);
  assert.match(source, /قالب جديد/);
});
