/**
 * اختبارات تصحيح الخلل: «الوضعية الإدماجية لا تُقرأ من ورقة الاختبار».
 * الترويسات الحقيقية للأوراق غالبًا ما تسبقها بادئات وصفية («الثاني: الوضعية
 * الإدماجية»، «القسم: الوضعية»)، أو تُرقَّم مهامها بالحروف (أ) ب) ج) أو بالتطويل.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExamTextLocally } from '../src/services/correctionMemoImport';

const integrationOf = (mapping: ReturnType<typeof parseExamTextLocally>) =>
  (mapping?.exercises || []).filter(exercise => exercise.kind === 'integration').flatMap(exercise => exercise.questions);

test('الخلل الأصلي: «الثاني: الوضعية الإدماجية» تُقرأ الآن من ورقة الاختبار', () => {
  const mapping = parseExamTextLocally([
    'التمرين الأول: (06 نقاط)',
    '1) عرف التمثيل الضوئي.',
    '2) علل.',
    'الثاني: الوضعية الإدماجية (08 نقاط)',
    '1) حلل الوثيقة.',
    '2) استنتج النتيجة.',
  ].join('\n'));
  assert.ok(mapping);
  const integration = integrationOf(mapping);
  assert.equal(integration.length, 2, 'أسئلة الوضعية الإدماجية مقروءة');
  assert.match(integration[0].text, /حلل الوثيقة/);
  assert.ok(mapping!.situationText);
  assert.equal(mapping!.exercises.filter(ex => ex.kind === 'integration').length, 1);
  assert.equal(mapping!.exercises.filter(ex => ex.kind === 'exercise').length, 1);
});

test('بادئات أخرى مثل «القسم: الوضعية» و«2- الوضعية» تُزال وتُقرأ الوضعية', () => {
  for (const heading of ['القسم: الوضعية الإدماجية (08 نقاط)', '2- الوضعية الإدماجية (08 نقاط)', 'الحالة: الوضعية الإدماجية: (08 نقاط)']) {
    const mapping = parseExamTextLocally([
      'التمرين الأول: (06 نقاط)',
      '1) عرف.',
      heading,
      '1) احسب.',
      '2) استنتج.',
    ].join('\n'));
    assert.ok(mapping, heading);
    assert.equal(integrationOf(mapping).length, 2, heading);
  }
});

test('الوضعية الإندماجية (خطأ إملائي شائع) تُقرأ وتُصنَّف إدماجية', () => {
  const mapping = parseExamTextLocally([
    'التمرين الأول: (06 نقاط)',
    '1) عرف.',
    'الوضعية الإندماجية (08 نقاط)',
    '1) احسب.',
  ].join('\n'));
  assert.ok(mapping);
  assert.equal(integrationOf(mapping).length, 1);
});

test('مهام الوضعية المرقّمة بالحروف (أ) ب) ج) أو بالتطويل (1ـ) تُقرأ كأسئلة منفصلة', () => {
  const letters = parseExamTextLocally([
    'التمرين الأول: (06 نقاط)',
    '1) عرف.',
    'الوضعية الإدماجية (08 نقاط)',
    'السند: جدول.',
    'أ) احسب.',
    'ب) استنتج.',
    'ج) اقترح تجربة.',
  ].join('\n'));
  assert.equal(integrationOf(letters).length, 3);
  assert.deepEqual(integrationOf(letters).map(question => question.number), ['أ', 'ب', 'ج']);

  const tatweel = parseExamTextLocally([
    'التمرين الأول: (06 نقاط)',
    '1) عرف.',
    'الوضعية الإدماجية (08 نقاط)',
    '1ـ وظّف المعلومات.',
    '2ـ استنتج النتيجة.',
  ].join('\n'));
  assert.equal(integrationOf(tatweel).length, 2);
});

test('الاستيراد الكامل لا يعلن «الوضعية الإدماجية (لم تُقرأ من الورقة)» بعد التصحيح', async () => {
  const { importCorrectionFile } = await import('../src/services/correctionMemoImport');
  const { createDefaultCorrectionMemo } = await import('../src/services/correctionMemoModel');
  const text = [
    'السنة الثالثة متوسط — اختبار فصلي',
    'التمرين الأول: (06 نقاط)',
    '1) عرف التمثيل الضوئي. (3 ن)',
    '2) علل. (3 ن)',
    'التمرين الثاني: (06 نقاط)',
    '1) قارن. (3 ن)',
    '2) استنتج. (3 ن)',
    'الثاني: الوضعية الإدماجية (08 نقاط)',
    '1) حلل الوثيقة. (4 ن)',
    '2) استنتج النتيجة. (4 ن)',
  ].join('\n');
  const file = new File([text], 'sujet.txt', { type: 'text/plain' });
  const dataUrl = `data:text/plain;base64,${Buffer.from(text).toString('base64')}`;
  const outcome = await importCorrectionFile({
    file,
    dataUrl,
    examType: 'اختبار',
    current: createDefaultCorrectionMemo('اختبار'),
  });
  assert.equal(outcome.data.exercises.length, 2);
  assert.equal(
    outcome.missing.includes('الوضعية الإدماجية (لم تُقرأ من الورقة)'),
    false,
    'الوضعية الإدماجية قُرئت فعلًا من الورقة',
  );
  const filledCriteria = outcome.data.integration.criteria.filter(criterion =>
    criterion.indicators.some(indicator => indicator.text.trim()));
  assert.ok(filledCriteria.length >= 2, 'مؤشرات الوضعية نُقلت إلى معايير القالب المعتمد');
});

test('العقود المجمّدة تبقى سليمة: ترويسة التمرين السابقة لا تُطابَق، والدقيقة ليست سؤالًا', () => {
  // ترويسة ببادئة «عنوان» لا تُقرأ محليًا (تُترك لمسار الوكيل الاحتياطي) كما هي الحال القائمة.
  assert.equal(parseExamTextLocally('عنوان التمرين الأول\n1) الأول (1 ن)'), null);
  const duration = parseExamTextLocally('التمرين الأول\n20 دقيقة\n1) السؤال (2 نقاط)');
  assert.ok(duration);
  assert.deepEqual(duration!.exercises[0].questions.map(question => question.number), ['1']);
});
