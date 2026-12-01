import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExamFromSource, examToCorrectionMemo, examToHtml, examToPlainText, extractLessonFacts, splitPoints,
} from '../src/services/examFromSource';

const LESSON = `
المورد الثاني: دور الأغذية في الجسم
الأغذية البانية: هي الأغذية الغنية بالبروتينات التي تساهم في بناء الجسم ونموه وتجديد خلاياه.
الأغذية الطاقوية: هي الأغذية الغنية بالسكريات والدسم التي تزود الجسم بالطاقة اللازمة لنشاطه.
الأغذية الوظيفية: هي الأغذية الغنية بالفيتامينات والأملاح المعدنية التي تضمن السير الحسن لوظائف العضوية.
الحصة الغذائية هي كمية الأغذية التي يتناولها الفرد خلال 24 ساعة.
سوء التغذية هو اختلال في التوازن الغذائي ناتج عن نقص أو إفراط في تناول بعض الأغذية.
يعمل الماء على نقل المواد المغذية داخل الجسم وتنظيم درجة حرارته.
دور الفيتامين C هو حماية الجسم من مرض الإسقربوط.
يصاب الطفل بمرض الكواشيوركور بسبب نقص البروتينات في غذائه.
الإفراط في تناول السكريات والدسم يؤدي إلى السمنة وأمراض القلب.
تتمثل المجموعات الغذائية في: الحليب ومشتقاته، اللحوم والأسماك والبيض، الخضر والفواكه، الحبوب ومشتقاتها، المواد الدسمة، السكريات.
مراحل الهضم: الهضم الفموي، الهضم المعدي، الهضم المعوي.
جدول: الحاجيات الطاقوية حسب العمر
العمر | الطاقة (كيلوجول/يوم)
طفل 6 سنوات | 7500
مراهق 14 سنة | 11000
بالغ نشيط | 12500
`;

const normalize = (text: string) => text.replace(/[«»"،,.:؛()\-–—|]/g, ' ').replace(/\s+/g, ' ').trim();
const round = (value: number) => Math.round(value * 100) / 100;

test('extractLessonFacts finds definitions, causes, lists and tables without list headings as terms', () => {
  const facts = extractLessonFacts(LESSON);
  const terms = facts.definitions.map(item => item.term);
  assert.ok(terms.includes('الأغذية البانية'));
  assert.ok(terms.includes('الحصة الغذائية'));
  assert.ok(!terms.some(term => /^(?:تتمثل|جدول|مراحل|دور)/.test(term)), terms.join(' | '));
  assert.ok(facts.functions.some(item => item.subject.includes('الماء')));
  assert.ok(facts.causes.length >= 2);
  assert.ok(facts.lists.some(list => list.topic === 'المجموعات الغذائية' && list.items.length === 6));
  assert.ok(facts.lists.some(list => list.topic === 'مراحل الهضم' && list.ordered));
  assert.equal(facts.tables.length, 1);
  assert.equal(facts.tables[0].rows.length, 4);
});

test('splitPoints keeps the exact total in quarter-point steps', () => {
  for (const [total, weights] of [[6, [3, 2, 2]], [8, [1, 1, 1]], [5, [2.5, 2, 1, 1]], [20, [1]]] as Array<[number, number[]]>) {
    const parts = splitPoints(total, weights);
    assert.equal(round(parts.reduce((sum, value) => sum + value, 0)), total);
    assert.ok(parts.every(value => value > 0 && Math.abs(value * 4 - Math.round(value * 4)) < 1e-9));
  }
});

for (const exerciseCount of [1, 2, 3, 4]) {
  test(`buildExamFromSource: ${exerciseCount} exercise(s) total exactly 20 with consistent rubrics`, () => {
    const exam = buildExamFromSource(LESSON, { level: '2am', assessment: 'فرض', duration: 'ساعة واحدة', exerciseCount });
    assert.equal(exam.exercises.length, exerciseCount);
    assert.equal(exam.total, 20);
    assert.equal(round(exam.exercises.reduce((sum, exercise) => sum + exercise.points, 0)), 20);
    for (const exercise of exam.exercises) {
      assert.equal(round(exercise.questions.reduce((sum, question) => sum + question.points, 0)), exercise.points, exercise.label);
      for (const question of exercise.questions) {
        assert.ok(question.answer.trim(), question.prompt);
        assert.equal(round(question.elements.reduce((sum, element) => sum + element.points, 0)), question.points, question.prompt);
      }
    }
  });
}

test('questions mix comprehension, application and reasoning; answers come only from the file', () => {
  const exam = buildExamFromSource(LESSON, { level: '1am', assessment: 'فرض', duration: 'ساعة واحدة', exerciseCount: 3 });
  const kinds = new Set(exam.exercises.flatMap(exercise => exercise.questions.map(question => question.kind)));
  assert.ok(kinds.has('definition'));
  assert.ok(kinds.has('document'));
  assert.ok(kinds.has('explain'));
  assert.ok(kinds.has('synthesis'));
  const source = normalize(LESSON);
  for (const question of exam.exercises.flatMap(exercise => exercise.questions)) {
    if (question.kind === 'truefalse' || question.kind === 'synthesis') continue;
    for (const element of question.elements) {
      for (const word of normalize(element.text).split(' ').filter(item => item.length > 3)) {
        assert.ok(source.includes(word), `«${word}» غير موجود في الملف (${question.prompt})`);
      }
    }
  }
});

test('plain text and HTML follow the requested template and append the correction key', () => {
  const exam = buildExamFromSource(LESSON, { level: '3am', assessment: 'اختبار فصلي', duration: 'ساعة ونصف', exerciseCount: 3, schoolName: 'الشهيد بن بولعيد', number: '2' });
  const text = examToPlainText(exam, true);
  for (const line of ['الجمهورية الجزائرية الديمقراطية الشعبية', 'متوسطة: الشهيد بن بولعيد', 'السنة الدراسية: الثالثة متوسط', 'المدة: ساعة ونصف', 'المادة: علوم الطبيعة والحياة', 'اختبار فصلي رقم: 2', 'التمرين الأول: (6 ن)', 'التمرين الثالث: (8 ن)', 'المجموع: 20 نقطة', 'سلّم التصحيح النموذجي']) {
    assert.ok(text.includes(line), line);
  }
  assert.ok(text.indexOf('المجموع: 20 نقطة') < text.indexOf('سلّم التصحيح النموذجي'));
  assert.ok(!examToPlainText(exam, false).includes('سلّم التصحيح النموذجي'));
  const html = examToHtml(exam, true);
  assert.ok(html.includes('dir="rtl"') && html.includes('A4') && html.includes('سلّم التصحيح النموذجي'));
});

test('thin source: fewer exercises with an explicit warning and no invented content', () => {
  const exam = buildExamFromSource('الخلية هي الوحدة البنائية والوظيفية للكائن الحي.', { level: '1am', assessment: 'اختبار قصير', duration: '20 دقيقة', exerciseCount: 3 });
  assert.equal(exam.total, 20);
  assert.equal(exam.exercises.length, 1);
  assert.ok(exam.warnings.some(warning => warning.includes('لم يُضف أي محتوى من خارج الملف')));
  assert.equal(buildExamFromSource('', { level: '1am', assessment: 'فرض', duration: 'ساعة واحدة', exerciseCount: 2 }).exercises.length, 0);
});

test('examToCorrectionMemo carries questions, model answers and rubrics into the memo template', () => {
  const exam = buildExamFromSource(LESSON, { level: '1am', assessment: 'فرض', duration: 'ساعة واحدة', exerciseCount: 2, sourceTitle: 'درس التغذية' });
  const memo = examToCorrectionMemo(exam);
  assert.equal(memo.exercises.length, 2);
  assert.equal(memo.hasSituation, false);
  const questions = memo.exercises.flatMap(exercise => exercise.questions);
  assert.equal(round(questions.reduce((sum, question) => sum + Number(question.points), 0)), 20);
  for (const question of questions) {
    assert.ok(question.expected.trim());
    assert.equal(question.approved, false);
    assert.equal(round((question.rubric || []).reduce((sum, item) => sum + Number(item.points), 0)), Number(question.points));
  }
});
