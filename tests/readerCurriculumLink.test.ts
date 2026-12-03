import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultCorrectionMemo } from '../src/services/correctionMemoModel';
import { enrichImportedMemoFromCurriculum, findBestCurriculumLesson } from '../src/services/correctionMemoEnrich';
import { importCorrectionFile, importMultipleCorrectionFiles } from '../src/services/correctionMemoImport';
import type { LessonMemo } from '../src/types';

const lesson = (overrides: Partial<LessonMemo> = {}): LessonMemo => ({
  level: '4am', midan: 'الإنسان والصحة', maqta: 'الإطراح', mawrid: 'تنقية الدم بالكلية',
  ta3alom: 'وظيفة الكلية في تنقية الدم', markaba: 'تنقية الدم بالكلية',
  anshita: [{ title: 'نشاط الكلية', asila: 'ما وظيفة الكلية في تنقية الدم؟', ajwiba: 'تصفّي الكلية الدم من الفضلات الذائبة.' }],
  ...overrides,
});
const lessons = [lesson()];
const paper = 'التمرين الأول\n1) ما وظيفة الكلية في تنقية الدم؟ (2 ن)\n2) لماذا يتوهج الزورنابي الأزرق؟\nالوضعية الإدماجية\n1) فسر ظاهرة معينة.';

test('استيراد النص يطابق المذكرة المحلية ويبقي الإجابة غير معتمدة والنقاط والورقة دون تعديل', async () => {
  const file = new File([paper], 'exam.txt', { type: 'text/plain' });
  const dataUrl = `data:text/plain;base64,${Buffer.from(paper).toString('base64')}`;
  const outcome = await importCorrectionFile({ file, dataUrl, examType: 'اختبار', current: createDefaultCorrectionMemo(), level: '4am', curriculum: lessons });
  const [first, second] = outcome.data.exercises[0].questions;
  assert.equal(first.text, 'ما وظيفة الكلية في تنقية الدم؟');
  assert.equal(first.points, '2');
  assert.equal(first.expected, lessons[0].anshita[0].ajwiba);
  assert.equal(first.approved, false);
  assert.equal(first.needsReview, true);
  assert.equal(first.answerState, 'found');
  assert.match(first.answerSourceLabel || '', /مذكرة الدرس المحفوظة/);
  assert.equal(second.expected, '');
  assert.match(outcome.notice, /ربط المنهاج والمذكرات: 1 سؤال/);
  assert.match(outcome.situationText || '', /فسر ظاهرة معينة/);
});

test('الملف المقروء عبر الخادم يُربط بالمذكرات محليًا بعد الاستجابة، ولا تُرسل المذكرة أو إجاباتها', async () => {
  const old = globalThis.fetch;
  let body = '';
  globalThis.fetch = async (_url, init) => {
    body = String(init?.body);
    return new Response(JSON.stringify({ json: JSON.stringify({ meta: { level: 'السنة الرابعة متوسط' }, exercises: [{ number: '1', title: 'التمرين الأول', questions: [{ number: '1', text: 'ما وظيفة الكلية في تنقية الدم؟', points: 2 }] }] }) }), { status: 200 });
  };
  try {
    const file = new File(['x'], 'exam.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    const outcome = await importCorrectionFile({ file, dataUrl: 'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,eA==', examType: 'فرض', current: createDefaultCorrectionMemo('فرض'), level: '4am', curriculum: lessons });
    assert.equal(outcome.data.exercises[0].questions[0].expected, lessons[0].anshita[0].ajwiba);
    assert.equal(outcome.data.exercises[0].questions[0].needsReview, true);
    assert.ok(!body.includes(lessons[0].anshita[0].ajwiba));
    assert.ok(!body.includes('نشاط الكلية'));
  } finally { globalThis.fetch = old; }
});

test('النص الملصق وعدة ملفات يمران بالسياق المحلي نفسه', async () => {
  const args = { examType: 'فرض' as const, current: createDefaultCorrectionMemo('فرض'), level: '4am', curriculum: lessons };
  const pasted = await importMultipleCorrectionFiles({ ...args, files: [], pastedText: paper });
  assert.equal(pasted.data.exercises[0].questions[0].expected, lessons[0].anshita[0].ajwiba);
  const files = [new File([paper], 'a.txt', { type: 'text/plain' }), new File([paper], 'b.txt', { type: 'text/plain' })];
  const multiple = await importMultipleCorrectionFiles({ ...args, files });
  assert.equal(multiple.data.exercises.length, 2);
  assert.ok(multiple.data.exercises.every(ex => ex.questions[0].expected === lessons[0].anshita[0].ajwiba));
});

test('تطابق المستوى وحده لا يربط درسًا، ولا يُعمّم درس أحد التمارين على تمرين آخر', () => {
  const a = lesson({ mawrid: 'تنقية الدم بالكلية', ta3alom: 'الكلية الدم الفضلات', markaba: 'الكلية الدم الفضلات' });
  const b = lesson({ maqta: 'النظام البيئي', mawrid: 'السلاسل الغذائية المنتجة', ta3alom: 'السلاسل الغذائية المنتجة', markaba: 'السلاسل الغذائية المنتجة' });
  const wrongLevel = lesson({ level: '3am', maqta: 'مقطع غير مناسب', mawrid: 'الكلية الدم الفضلات', ta3alom: 'الكلية الدم الفضلات' });
  const data = createDefaultCorrectionMemo('فرض');
  data.level = 'السنة الرابعة متوسط';
  data.exercises[0].questions[0].text = 'فسر تنقية الدم بالكلية';
  data.exercises[1].questions[0].text = 'اشرح السلاسل الغذائية المنتجة';
  const result = enrichImportedMemoFromCurriculum(data, [wrongLevel, a, b]);
  assert.equal(result.data.exercises[0].maqta, a.maqta);
  assert.equal(result.data.exercises[1].maqta, b.maqta);
  assert.equal(data.exercises[0].maqta, '');
  const unrelated = structuredClone(data);
  unrelated.exercises[0].questions[0].text = 'لماذا يتوهج الزورنابي الأزرق؟';
  unrelated.exercises[1].questions[0].text = '';
  assert.equal(findBestCurriculumLesson(unrelated, [a]), null);
  assert.equal(enrichImportedMemoFromCurriculum(unrelated, [a]).data.exercises[0].maqta, '');
});

test('سؤال وإجابة بمستوى آخر أو إجابة منقوطة شكلية لا تُستعمل', async () => {
  const wrong = lesson({ level: '3am', anshita: [{ title:'غير مطابق للمستوى', asila:'ما لون الزورنابي البعيد؟', ajwiba:'جواب المستوى الثالث' }] });
  const blank = lesson({ anshita: [{ title:'فارغ', asila:'ما هو الزورنابي المنقط؟', ajwiba:'...' }] });
  const paper = 'التمرين الأول\n1) ما لون الزورنابي البعيد؟\n2) ما هو الزورنابي المنقط؟';
  const result = await importMultipleCorrectionFiles({ files: [], pastedText: paper, examType:'فرض', current:createDefaultCorrectionMemo('فرض'), level:'4am', curriculum:[wrong, blank] });
  assert.ok(result.data.exercises[0].questions.every(q => !q.expected));
});

test('الدرس الرسمي أسبق من مذكرة أخرى لنفس السؤال، وكلاهما يحتاج مراجعة', async () => {
  const official = lesson({ sourceOfficial: true, anshita: [{ title:'رسمي', asila:'ما وظيفة الكلية في تنقية الدم؟', ajwiba:'إجابة رسمية قابلة للمراجعة.' }] });
  const stored = lesson({ anshita: [{ title:'خاص', asila:'ما وظيفة الكلية في تنقية الدم؟', ajwiba:'إجابة مذكرة خاصة.' }] });
  const result = await importMultipleCorrectionFiles({ files: [], pastedText: paper, examType:'فرض', current:createDefaultCorrectionMemo('فرض'), level:'4am', curriculum:[stored, official] });
  const question = result.data.exercises[0].questions[0];
  assert.equal(question.expected, 'إجابة رسمية قابلة للمراجعة.');
  assert.match(question.answerSourceLabel || '', /المنهاج الرسمي/);
  assert.equal(question.approved, false);
  assert.equal(question.needsReview, true);
});

test('وكيل المستندات يربط المذكرات المحلية بعد عودة القراءة دون إرسالها', async () => {
  const old = globalThis.fetch;
  let body = '';
  globalThis.fetch = async (_url, init) => {
    body = String(init?.body);
    return new Response(JSON.stringify({ read:{ needsVision:false }, analysis: { level:'4am', levelLabel:'السنة الرابعة متوسط', title:'الفرض', matches:[], exercises:[{ number:'1', title:'التمرين الأول', kind:'exercise', points:null, questions:[{ number:'1', text:'ما وظيفة الكلية في تنقية الدم؟', points:null }] }], pointsSum:0, totalPoints:null } }), { status:200 });
  };
  try {
    const file = new File(['x'], 'exam.docx', { type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    const result = await importCorrectionFile({ file, dataUrl:'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,eA==', examType:'فرض', current:createDefaultCorrectionMemo('فرض'), level:'4am', curriculum:lessons, viaAgent:true });
    assert.equal(result.data.exercises[0].questions[0].expected, lessons[0].anshita[0].ajwiba);
    assert.ok(!body.includes(lessons[0].anshita[0].ajwiba));
  } finally { globalThis.fetch = old; }
});

test('عند اختلاف مستوى الملف عن الاختيار يُستعمل المستوى المختار ويظهر التنبيه', async () => {
  const old = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ json: JSON.stringify({ meta:{ level:'السنة الثالثة متوسط' }, exercises:[{ number:'1', title:'التمرين الأول', questions:[{ number:'1', text:'ما وظيفة الكلية في تنقية الدم؟' }] }] }) }), { status:200 });
  try {
    const file = new File(['x'], 'exam.docx', { type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    const result = await importCorrectionFile({ file, dataUrl:'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,eA==', examType:'فرض', current:createDefaultCorrectionMemo('فرض'), level:'4am', curriculum:lessons });
    assert.equal(result.data.level, 'السنة الرابعة متوسط');
    assert.equal(result.data.exercises[0].questions[0].expected, lessons[0].anshita[0].ajwiba);
    assert.match(result.notice, /يختلف عن المستوى المختار/);
  } finally { globalThis.fetch = old; }
});
