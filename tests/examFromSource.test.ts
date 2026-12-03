import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TERM_EXAM_POINTS, buildExamFromSource, examToCorrectionMemo, examToHtml, examToPlainText, extractLessonFacts, splitPoints,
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
  const exam = buildExamFromSource(LESSON, { level: '3am', assessment: 'فرض', duration: 'ساعة ونصف', exerciseCount: 3, schoolName: 'الشهيد بن بولعيد', number: '2' });
  const text = examToPlainText(exam, true);
  for (const line of ['الجمهورية الجزائرية الديمقراطية الشعبية', 'متوسطة: الشهيد بن بولعيد', 'السنة الدراسية: الثالثة متوسط', 'المدة: ساعة ونصف', 'المادة: علوم الطبيعة والحياة', 'فرض رقم: 2', 'التمرين الأول: (6 ن)', 'التمرين الثالث: (8 ن)', 'المجموع: 20 نقطة', 'سلّم التصحيح النموذجي']) {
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

const LESSON_3AM = `
المورد المعرفي: تحويل الأغذية إلى مغذيات
الهضم هو مجموعة التحولات الميكانيكية والكيميائية التي تطرأ على الأغذية في الأنبوب الهضمي لتتحول إلى مغذيات.
الإنزيم هو مادة بروتينية تفرزها الغدد الهضمية وتعمل على تبسيط الأغذية المعقدة.
المغذيات هي مواد بسيطة ناتجة عن الهضم قابلة للامتصاص.
الامتصاص هو مرور المغذيات من تجويف الأمعاء الدقيقة إلى الدم واللمف.
العصارة المعدية هي سائل تفرزه غدد جدار المعدة يحتوي على إنزيم الببسين.
يعمل اللعاب على تبسيط النشاء إلى سكر المالتوز.
يتحول النشاء إلى سكر بسيط بسبب تأثير الإنزيمات الهاضمة.
لا يتم هضم النشاء في المعدة لأن وسط المعدة حمضي يوقف عمل إنزيم اللعاب.
تتمثل مراحل الهضم في: الهضم في الفم، الهضم في المعدة، الهضم في الأمعاء الدقيقة.
جدول: نتائج تجربة هضم النشاء في أنابيب اختبار
الأنبوب | المحتوى | نتيجة كاشف ماء اليود
الأنبوب 1 | نشاء + ماء | أزرق بنفسجي
الأنبوب 2 | نشاء + لعاب في 37 درجة | لا يتلون
الأنبوب 3 | نشاء + لعاب مغلي | أزرق بنفسجي
`;

const TERM_OPTIONS = {
  level: '3am' as const, assessment: 'اختبار فصلي' as const, duration: 'ساعة واحدة', exerciseCount: 2,
  directorate: 'مستغانم', schoolYear: '2026/2027', teacherName: 'بن قدادرة محمد', term: 'الفصل الأول',
};

test('اختبار فصلي: تمرينان 06 + 06 من 3 أسئلة ووضعية إدماجية 08 بمعايير النموذج = 20', () => {
  const exam = buildExamFromSource(LESSON_3AM, TERM_OPTIONS);
  assert.deepEqual(exam.exercises.map(exercise => exercise.points), [...TERM_EXAM_POINTS.exercises]);
  assert.ok(exam.exercises.every(exercise => exercise.questions.length === 3));
  assert.ok(exam.situation);
  assert.equal(exam.situation!.points, 8);
  assert.equal(exam.total, 20);
  const criteria = exam.situation!.criteria;
  assert.deepEqual(criteria.map(criterion => criterion.key), ['wajaha', 'isti3mal', 'insijam', 'itqan']);
  assert.deepEqual(criteria.map(criterion => criterion.indicators.length), [exam.situation!.tasks.length, 3, 3, 1]);
  assert.equal(round(criteria.flatMap(criterion => criterion.indicators).reduce((sum, indicator) => sum + indicator.points, 0)), 8);
  assert.equal(criteria[3].indicators[0].points, 1);
  // لا تتكرر المعلومة: مواد الوضعية (الجدول) لا تُستعمل في التمرينين.
  assert.equal(exam.exercises.some(exercise => exercise.questions.some(question => question.kind === 'document')), false);
  // المقارنة بين صفين نتيجتاهما مختلفتان
  assert.ok(exam.situation!.tasks.some(task => task.prompt.includes('«الأنبوب 1» و«الأنبوب 2»')));
});

test('اختبار فصلي: الورقة ومذكرة التصحيح تتبعان القالب الرسمي حرفيًا', () => {
  const exam = buildExamFromSource(LESSON_3AM, TERM_OPTIONS);
  const text = examToPlainText(exam, true);
  for (const line of [
    'الجمهورية الجزائرية الديمقراطية الشعبية - وزارة التربية الوطنية',
    'مديرية التربية لولاية: مستغانم',
    'المستوى: السنة الثالثة متوسط',
    'السنة الدراسية: 2026/2027',
    'الأستاذ(ة): بن قدادرة محمد',
    'مذكرة التصحيح (الإجابة النموذجية وسلّم التنقيط)',
    'اختبار الفصل الأول في مادة علوم الطبيعة والحياة',
    '▪ الموارد المعرفية المستهدفة في الاختبار:',
    '- التمرين الأول |', '- التمرين الثاني |', '- الوضعية الإدماجية |',
    'الجزء الأول: (12 نقطة)',
    'التمرين الأول: (06 نقطة)',
    'التمرين الثاني: (06 نقطة)',
    'مجموع النقاط: 06 ن',
    'الجزء الثاني: الوضعية الإدماجية (08 نقطة)',
    'المعيار 1: الوجاهة | ت1 –',
    'المعيار 4: الإتقان | نظافة الورقة',
    'مجموع نقاط الوضعية الإدماجية: 08 ن',
    'عدد المتعلمين | المتحصلون على 20/10 فأكثر | نسبة النجاح | معدل القسم',
    '3) خطة المعالجة (حلول المعالجة البيداغوجية):',
    'ملاحظات خاصة بالتصحيح:',
    'الأستاذ(ة) المصحح(ة): بن قدادرة محمد     السيد(ة) المفتش(ة)     السيد(ة) المدير(ة)',
  ]) assert.ok(text.includes(line), line);
  assert.ok(text.indexOf('بالتوفيق') < text.indexOf('مذكرة التصحيح (الإجابة النموذجية'));
  const html = examToHtml(exam, true);
  assert.ok(html.includes('الجزء الثاني: الوضعية الإدماجية') && html.includes('مجموع نقاط الوضعية الإدماجية') && html.includes('page-break'));
});

test('اختبار فصلي → مذكرة التصحيح: الوضعية والموارد والمعالجة معبأة، والأخطاء المتكررة فارغة', () => {
  const memo = examToCorrectionMemo(buildExamFromSource(LESSON_3AM, TERM_OPTIONS));
  assert.equal(memo.examType, 'اختبار');
  assert.equal(memo.hasSituation, true);
  assert.equal(memo.part1DeclaredPoints, '12');
  assert.equal(memo.integration.declaredPoints, '8');
  assert.equal(memo.directorate, 'مستغانم');
  assert.equal(memo.teacherName, 'بن قدادرة محمد');
  assert.equal(memo.level, 'السنة الثالثة متوسط');
  assert.deepEqual(memo.resources.map(row => row.exerciseLabel), ['التمرين الأول', 'التمرين الثاني', 'الوضعية الإدماجية']);
  assert.ok(memo.resources.every(row => row.knowledge.trim() && row.criteria.trim()));
  assert.equal(memo.remediation.length, 4);
  assert.ok(memo.remediation.every(row => row.objective.trim() && row.activity.trim()));
  assert.ok(memo.remediation.some(row => row.objective.includes('الوضعية الإدماجية')));
  assert.equal(memo.errors.length, 2);
  assert.ok(memo.errors.every(row => !row.error.trim()));
  assert.ok(Object.values(memo.results).every(value => !String(value).trim()));
  assert.equal(memo.notes.filter(note => note.trim()).length, 3);
  const integrationSum = memo.integration.criteria.flatMap(criterion => criterion.indicators).reduce((sum, indicator) => sum + Number(indicator.points), 0);
  assert.equal(round(integrationSum), 8);
});
