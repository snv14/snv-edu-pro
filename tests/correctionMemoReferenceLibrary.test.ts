import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {
  buildCorrectionMemoMethodologyContext,
  learnCorrectionMemoReference,
} from '../src/services/correctionMemoMethodology';
import { deleteCorrectionMemoReference, listCorrectionMemoReferences } from '../src/services/correctionMemoReferenceLibrary';

test('reference library appends PDF/Word learning sources, deduplicates content, and retrieves methodology only', async () => {
  const textOne = 'مرجع تدريبي خاص 1: مؤشرات التصحيح ومعايير التقويم تربط التعليمة بالسند. 987654321';
  const textTwo = 'مرجع تدريبي خاص 2: خطة المعالجة البيداغوجية مرتبطة بالأخطاء الفعلية للفوج. 123456789';
  const first = await learnCorrectionMemoReference({ name: 'مرجع-تصحيح.pdf', text: textOne, pageCount: 6, extractionMethod: 'pdf-layer' });
  try {
    const duplicate = await learnCorrectionMemoReference({ name: 'نسخة.pdf', text: textOne });
    const second = await learnCorrectionMemoReference({ name: 'نموذج.docx', text: textTwo });
    const stored = await listCorrectionMemoReferences();
    assert.equal(duplicate.id, first.id);
    assert.ok(stored.some(reference => reference.id === first.id));
    assert.ok(stored.some(reference => reference.id === second.id));

    const context = await buildCorrectionMemoMethodologyContext('معايير ومؤشرات التقويم خطة المعالجة الوضعية الإدماجية');
    assert.match(context, /مراجع مرفوعة مصنفة منهجيًا/);
    assert.match(context, /المعالجة البيداغوجية/);
    assert.doesNotMatch(context, /مرجع-تصحيح|مرجع تدريبي خاص|987654321|123456789/);
    await deleteCorrectionMemoReference(second.id);
  } finally {
    await deleteCorrectionMemoReference(first.id);
  }
});
