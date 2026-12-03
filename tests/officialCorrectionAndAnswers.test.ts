import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExamTextLocally, importCorrectionFile, correctionMappingFromAgentAnalysis } from '../src/services/correctionMemoImport';
import { analyzeDocumentLocally, parseAgentExercises } from '../src/services/documentAgent';
import { buildLocalCorrectionSource } from '../src/services/correctionMemoLocal';
import { createDefaultCorrectionMemo, INTEGRATION_CRITERIA } from '../src/services/correctionMemoModel';
import type { LessonMemo } from '../src/types';

const memo = `مذكرة التصحيح (الإجابة النموذجية وسلّم التنقيط)
الجزء الأول (12 نقطة):
التمرين الأول: (06 نقطة)
السؤال | عناصر الإجابة | ت. الجزئي | المجموع
1 - الإجابة الأولى
2 - ...
مجموع النقاط 06 ن
التمرين الثاني: (06 نقطة)
السؤال | عناصر الإجابة | ت. الجزئي | المجموع
1 - الإجابة الثانية
مجموع النقاط 06 ن
الجزء الثاني: الوضعية الإدماجية (08 نقطة)
المعيار | مؤشرات التصحيح | ت. الجزئي | المجموع
المعيار 1: الوجاهة
ت1 - مؤشر أ
ت2– مؤشر ب
ت 3 - ...
المعيار 2
الاستعمال السليم لأدوات المادة
ت1- مؤشر ج
ت2 - ...
ت3 - ...
المعيار 3: الانسجام
ت1 - ...
ت2 - ...
ت3 - ...
المعيار 4: الإتقان
ت1 - نظافة الورقة (01 ن)
مجموع نقاط الوضعية الإدماجية 08 ن
التصحيح البعدي وتحليل النتائج
1) نتائج القسم
عدد المتعلمين | المتحصلون على 20/10 فأكثر | نسبة النجاح | معدل القسم
20/10
06 ن
2) الأخطاء المتكررة
3) خطة المعالجة`;

test('official memo preserves two exercises, four criteria and only observed indicators and points', async () => {
  const parsed = parseExamTextLocally(memo)!;
  assert.equal(parsed.officialCorrection, true);
  assert.deepEqual(parsed.exercises.map(e => e.points), [6, 6, 8]);
  assert.equal(parsed.totalPoints, 20);
  assert.deepEqual(parsed.exercises[2].questions.map(q => q.text), INTEGRATION_CRITERIA.map(c => c.label));
  assert.deepEqual(parsed.exercises[2].questions.map(q => q.indicators?.length), [3, 3, 3, 1]);
  assert.equal(parsed.exercises[2].questions[0].indicators?.[2].text, '');
  assert.equal(parsed.exercises[0].questions.length, 2);
  const agent = analyzeDocumentLocally(memo);
  assert.equal(agent.pointsSum, 20);
  assert.equal(agent.totalPoints, 20);
  assert.equal(agent.exercises.length, 3);
  assert.equal(correctionMappingFromAgentAnalysis(agent, 'memo.docx')?.officialCorrection, true);
  const source = buildLocalCorrectionSource(memo, 'اختبار')!;
  assert.equal(source.exercises[2].questions.length, 4);
  const file = new File([memo], 'memo.txt', {type:'text/plain'});
  const dataUrl = `data:text/plain;base64,${Buffer.from(memo).toString('base64')}`;
  const outcome = await importCorrectionFile({ file, dataUrl, examType: 'اختبار', current: createDefaultCorrectionMemo('اختبار') });
  assert.deepEqual(outcome.data.exercises.map(e => e.declaredPoints), ['6', '6']);
  assert.equal(outcome.data.part1DeclaredPoints, '12');
  assert.equal(outcome.data.integration.declaredPoints, '8');
  assert.deepEqual(outcome.data.integration.criteria.map(c => c.indicators.length), [3, 3, 3, 1]);
  assert.equal(outcome.data.integration.criteria[3].indicators[0].points, '1');
});

test('blank point fields remain blank and the regular exam parser is unchanged', async () => {
  const blank = memo.replace(/12 نقطة|06 نقطة|08 نقطة/g, '...');
  const parsed = parseAgentExercises(blank);
  assert.deepEqual(parsed.map(e => e.points), [null, null, null]);
  const file = new File([blank], 'blank.txt', {type:'text/plain'});
  const outcome = await importCorrectionFile({ file, dataUrl:`data:text/plain;base64,${Buffer.from(blank).toString('base64')}`, examType:'اختبار', current:createDefaultCorrectionMemo('اختبار') });
  assert.equal(outcome.data.part1DeclaredPoints, '');
  assert.equal(outcome.data.integration.declaredPoints, '');
  assert.deepEqual(outcome.data.exercises.map(e => e.declaredPoints), ['', '']);
  const regular = parseAgentExercises('التمرين الأول\n1- اذكر وظيفة القلب. (2 ن)\nالتمرين الثاني\n1- عرف الدم. (3 ن)');
  assert.equal(regular.length, 2);
  assert.deepEqual(regular.map(e => e.questions[0].points), [2, 3]);
});

test('analysis retrieves a real activity answer and leaves an unrelated question missing', () => {
  const lessons: LessonMemo[] = [{ level:'4am', midan:'الإنسان والصحة', maqta:'الإطراح', mawrid:'الكلية', ta3alom:'وظيفة الكلية', anshita:[{title:'نشاط', asila:'ما وظيفة الكلية؟', ajwiba:'تنقية الدم من الفضلات.'}] }];
  const text = 'السنة الرابعة متوسط\nالتمرين الأول\n1- ما وظيفة الكلية؟\n2- ما لون تنين المريخ الخيالي؟';
  const analysis = analyzeDocumentLocally(text, { lessons });
  assert.equal(analysis.exercises[0].questions[0].expected, 'تنقية الدم من الفضلات.');
  assert.equal(analysis.exercises[0].questions[0].answerState, 'found');
  assert.equal(analysis.exercises[0].questions[1].answerState, 'missing');
  assert.equal(analysis.exercises[0].questions[1].expected, undefined);
});

test('approved answers persist locally, deduplicate, match, count uses, filter and clear', async () => {
  const store = await import('../src/services/approvedAnswerStore');
  await store.clearApprovedAnswers();
  const input = { source: 'teacher' as const, approved: true as const, questionText:'ما وظيفة الكلية؟', answer:'تنقية الدم من الفضلات.', points:'2', level:'4am', examType:'اختبار' };
  await Promise.all([store.rememberApprovedAnswer(input), store.rememberApprovedAnswer(input)]);
  assert.equal((await store.loadApprovedAnswers()).length, 1);
  const analysis = { level:'4am', examType:'اختبار', exercises:[{ questions:[{text:'ما وظيفة الكلية؟'}, {text:'كيف تتحرك النجوم؟'}] }] };
  await store.applyApprovedAnswerMemory(analysis);
  assert.equal(analysis.exercises[0].questions[0].expected, input.answer);
  assert.equal(analysis.exercises[0].questions[0].answerSourceLabel, store.APPROVED_MEMORY_LABEL);
  assert.equal(analysis.exercises[0].questions[1].expected, undefined);
  assert.equal((await store.loadApprovedAnswers())[0].uses, 1);
  assert.equal((await store.loadApprovedAnswers('3am')).length, 0);
  await store.clearApprovedAnswers();
  assert.equal((await store.loadApprovedAnswers()).length, 0);
});

test('server-style payload keeps empty numbered rows and criterion indicators on import', async () => {
  const previous = globalThis.fetch;
  const source = buildLocalCorrectionSource(memo, 'اختبار', 'memo.docx');
  globalThis.fetch = async () => new Response(JSON.stringify({json: JSON.stringify(source), notes: []}), {status: 200, headers: {'Content-Type':'application/json'}});
  try {
    const file = new File(['fake'], 'memo.docx', {type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
    const outcome = await importCorrectionFile({ file, dataUrl:'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,ZmFrZQ==', examType:'اختبار', current:createDefaultCorrectionMemo('اختبار') });
    assert.equal(outcome.data.exercises[0].questions.length, 2);
    assert.equal(outcome.data.exercises[0].questions[1].expected, '');
    assert.deepEqual(outcome.data.integration.criteria.map(c => c.indicators.length), [3, 3, 3, 1]);
    assert.equal(outcome.data.integration.criteria[3].indicators[0].points, '1');
  } finally { globalThis.fetch = previous; }
});

test('parts are containers even in an ordinary paper', () => {
  const parsed = parseExamTextLocally('الجزء الأول (12 نقطة)\nالتمرين الأول: (6 ن)\n1- عرف الهضم\nالتمرين الثاني: (6 ن)\n1- اذكر الوظيفة\nالجزء الثاني: الوضعية الإدماجية (8 ن)\n1- حلل الوثيقة');
  assert.deepEqual(parsed?.exercises.map(e => e.kind), ['exercise', 'exercise', 'integration']);
});
