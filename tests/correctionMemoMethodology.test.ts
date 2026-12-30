import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultCorrectionMemo } from '../src/services/correctionMemoModel';
import {
  BUILT_IN_CORRECTION_MEMO_REFERENCE,
  correctionMemoMethodologyChecklist,
  inferCorrectionMemoMethodTopics,
  type CorrectionMemoMethodTopic,
} from '../src/services/correctionMemoMethodology';

test('methodology inference learns structure categories from concatenated PDF text, not old test facts', () => {
  const text = 'الإجابة النموذجية وسلم التنقيط المقطع التعلمي الموارد المعرفية معايير ومؤشرات التقويم الوضعية الإدماجية نتائج الفوج إحصائيات التقويم الأخطاء المتكررة خطة المعالجة جدول إحصائي مقارن ملاحظات خاصة بالتصحيح';
  const topics = inferCorrectionMemoMethodTopics(text);
  const expected: CorrectionMemoMethodTopic[] = [
    'answers-scoring', 'curriculum-mapping', 'criteria-indicators', 'integration-situation',
    'results-analysis', 'recurring-errors', 'remediation', 'class-comparison', 'professional-layout',
  ];
  for (const topic of expected) assert.ok(topics.includes(topic), `expected methodology topic ${topic}`);
  assert.equal(BUILT_IN_CORRECTION_MEMO_REFERENCE.pageCount, 6);
  assert.match(BUILT_IN_CORRECTION_MEMO_REFERENCE.note, /لا تُستعار منه/);
});

test('new memo checklist refuses to invent class statistics or recurring errors without pupil data', () => {
  const memo = createDefaultCorrectionMemo();
  const checklist = correctionMemoMethodologyChecklist(memo).join(' ');
  assert.match(checklist, /لا تنشئ متوسطًا أو نسبة نجاح/);
  assert.match(checklist, /لا تسجل أخطاء متكررة/);
  assert.doesNotMatch(checklist, /66\.7|11\.61|أولى متوسط 1/);
});
