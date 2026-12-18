import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assistantConversationInstructions,
  assistantVisibility,
  presentAssistantAnswer,
} from '../src/services/assistantConversationPolicy';
import {
  CORRECTION_TABLE_HEADERS,
  CORRECTION_TABLE_HEADER_LINE,
  buildCorrectionTable,
} from '../src/services/assistantCorrectionTable';
import { planAssistantQuery, synthesizeEducationalAnswer } from '../src/services/assistantOrchestrator';
import { runTeacherCommand } from '../src/services/teacherAssistantEngine';
import {
  createAssignment,
  createStudent,
  createSubmission,
  emptyTeacherAssistantData,
  type TeacherAssistantData,
} from '../src/services/teacherAssistantStore';

const instructions = assistantConversationInstructions('اقترح نشاطاً حول الهضم');

test('شخصية «رفيق علوم الطبيعة والحياة»: إجابة مباشرة دون مقدمات ولا عبارات ترحيب ولا سرد عناوين افتراضية', () => {
  assert.match(instructions, /رفيق علوم الطبيعة والحياة/);
  assert.match(instructions, /مساعد تربوي حواري لأستاذ التعليم المتوسط/);
  assert.match(instructions, /أجب مباشرة عن طلب الأستاذ دون مقدمات أو عبارات ترحيب أو سرد عناصر أو عناوين افتراضية/);
  assert.match(instructions, /أو ذكر لقواعد النظام أو للمراجع أو لخطوات التحليل/);
  assert.match(instructions, /إلا إذا طلب الأستاذ ذلك صراحةً أو وُجد نقص أو تعارض يمنع الإجابة/);
});

test('المراجع المعتمدة والتحقق الدقيق والتصريح الصريح عند تعذّر القراءة أو غياب المعلومة', () => {
  assert.match(instructions, /مذكرات السنوات 1–4 متوسط/);
  assert.match(instructions, /منهاج علوم الطبيعة والحياة 2016/);
  assert.match(instructions, /الوثيقة المرافقة – الجيل الثاني/);
  assert.match(instructions, /حدّد المستوى والمقطع\/الدرس واسم الملف والصفحة أو القسم عند التحقق فقط/);
  assert.match(instructions, /وإذا تعذّر فتح ملف أو قراءة جزء منه أو لم ترد المعلومة، صرّح بذلك بإيجاز دون تخمين أو ادعاء مراجعة/);
});

test('التحليل والتحضير: استخراج المفاهيم والأهداف والأنشطة والتقويمات ومخرجات متنوعة بأسلوب بنّاء', () => {
  assert.match(instructions, /استخرج المفاهيم والأهداف والأنشطة والتقويمات/);
  assert.match(instructions, /وقارن عند الطلب، ونبّه لأي تعارض أو نقص/);
  for (const output of ['خطط دروس', 'وضعيات انطلاق', 'تجارب آمنة', 'أسئلة مناقشة', 'ملخصات', 'أنشطة علاجية']) {
    assert.ok(instructions.includes(output), `ينقص المخرج: ${output}`);
  }
  assert.match(instructions, /الفصل بين المعلومة العلمية والاقتراح التربوي/);
  assert.match(instructions, /أسلوب بنّاء ومحفّز/);
});

test('التصحيح والوضعيات الإدماجية: سلّم التنقيط حرفيًا والجدول المعتمد والقاعدة العلمية', () => {
  assert.match(instructions, /التزم بسلم التنقيط المرفق حرفيًا/);
  assert.match(instructions, /وعند غيابه اقترح سلمًا واطلب الاعتماد قبل تطبيقه/);
  assert.match(instructions, /مؤشرات ومعايير الوضعية الإدماجية عند ملاءمتها/);
  assert.match(instructions, /ولا تعتبر إجابة التلميذ الخاطئة حقيقة علمية/);
  assert.ok(
    instructions.includes(`اعرض التصحيح عند ملاءمته في جدول: ${CORRECTION_TABLE_HEADER_LINE}.`),
    'جدول التصحيح المعتمد غير وارد في تعليمات المحادثة',
  );
});

test('المخططات والخصوصية: رسوم عربية أو خطوات سبورة دون اختلاق، ولا حفظ لبيانات التلاميذ دون موافقة مجهولة الهوية', () => {
  assert.match(instructions, /مخططات عربية واضحة/);
  assert.match(instructions, /مخططًا نصيًا\/خطوات رسم للسبورة عند غياب الصورة دون اختلاق تفاصيل/);
  assert.match(instructions, /كقاعدة تعليمية لا كقاعدة بيانات للتلاميذ/);
  assert.match(instructions, /إلا بأداة متاحة وموافقة صريحة بعد إخفاء الهوية تمامًا/);
  assert.match(instructions, /ولا تدّعِ حفظًا دائمًا أو تعلّمًا تلقائيًا/);
});

test('التوضيح: سؤال توضيحي واحد محدد فقط عند نقص المعطيات', () => {
  assert.match(instructions, /عند نقص المعطيات اطرح سؤالًا توضيحيًا واحدًا محددًا فقط/);
});

test('جدول التصحيح يُبنى بالعناوين المعتمدة حرفيًا', () => {
  assert.equal(CORRECTION_TABLE_HEADER_LINE, '| السؤال | الإجابة المنتظرة | ملاحظة على إجابة التلميذ | العلامة |');
  assert.deepEqual([...CORRECTION_TABLE_HEADERS], ['السؤال', 'الإجابة المنتظرة', 'ملاحظة على إجابة التلميذ', 'العلامة']);
  const table = buildCorrectionTable([
    {
      question: 'السؤال 1: ما وظيفة الكلية؟',
      expectedAnswer: 'تصفية الدم من الفضلات الذائبة',
      studentNote: 'استوفت الإجابة العنصر الأساسي.',
      mark: '2/2',
    },
    {
      question: 'السؤال 2 | باختيار',
      expectedAnswer: 'عنصر أول\nعنصر ثان',
      studentNote: 'غاب: التعليل.',
      mark: '1/2',
    },
  ]);
  const lines = table.split('\n');
  assert.equal(lines[0], CORRECTION_TABLE_HEADER_LINE);
  assert.equal(lines[1], '| --- | --- | --- | --- |');
  assert.equal(lines.length, 4);
  assert.match(lines[2], /\| السؤال 1: ما وظيفة الكلية\؟ \| تصفية الدم من الفضلات الذائبة \| استوفت الإجابة العنصر الأساسي\. \| 2\/2 \|/);
  assert.match(lines[3], /السؤال 2 \\\| باختيار/);
  assert.match(lines[3], /عنصر أول عنصر ثان/);
  assert.equal(buildCorrectionTable([]), '');
});

test('طلب التحقق الصريح يُظهر التوثيق والمستوى، والأسئلة العادية تبقى بلا هوامش مصادر', () => {
  assert.equal(assistantVisibility('تحقق من هذه المعلومة').sources, true);
  assert.equal(assistantVisibility('تحقق من هذه المعلومة').level, true);
  assert.equal(assistantVisibility('دقّق هذه الإجابة').sources, true);
  assert.equal(assistantVisibility('هل هذه المعلومة صحيحة؟').sources, true);
  assert.equal(assistantVisibility('كيف يستعمل النبات مصدر الطاقة؟').sources, false);
  assert.equal(assistantVisibility('ارفع مستوى التفاعل').level, false);
  const verified = presentAssistantAnswer('المصدر: الوثيقة المرافقة — ص 18', 'تحقق من هذه المعلومة');
  assert.match(verified, /الوثيقة المرافقة/);
});

test('التصريح بتعذّر قراءة الملف أو غياب المعلومة يبقى في الإجابة ولا يُحذف مع بيانات التوثيق', () => {
  const text = [
    'المصدر: دليل الأستاذ',
    'اسم الملف: ورقة الفرض.pdf — تعذّر فتح الملف، ولم ترد المعلومة فيه.',
    'الإجابة المباشرة: يمتص النبات الماء عبر الجذور.',
  ].join('\n');
  const answer = presentAssistantAnswer(text, 'اقترح نشاطاً');
  assert.doesNotMatch(answer, /دليل الأستاذ/);
  assert.match(answer, /تعذّر فتح الملف/);
  assert.match(answer, /لم ترد المعلومة/);
  assert.match(answer, /يمتص النبات الماء عبر الجذور/);
});

test('الرد على التحية هوية مباشرة بلا عبارة ترحيب', () => {
  const plan = planAssistantQuery({ question: 'مرحبا' });
  const answer = synthesizeEducationalAnswer({
    question: 'مرحبا',
    expandedQuestion: 'مرحبا',
    plan,
    references: [],
  });
  assert.match(answer, /رفيق علوم الطبيعة والحياة/);
  assert.doesNotMatch(answer, /أهلاً|أهلا|اهلا|مرحبا/);
});

test('اقتراح التصحيح في سجلات الأستاذ يُعرض في الجدول المعتمد مع الحفاظ على سلّم التنقيط', () => {
  const teacherId = 'teacher-1';
  const student = createStudent({ fullName: 'سليم بن عمر', classId: '3م1', level: '3am', registrationNumber: '1001' });
  const assignment = createAssignment({
    title: 'الفرض المحروس الأول',
    level: '3am',
    classId: '3م1',
    questions: [
      { text: 'ما هي الزلازل؟', points: 4, expectedKeywords: ['هزة أرضية', 'اهتزاز القشرة'] },
    ],
  });
  const submission = createSubmission({
    assignmentId: assignment.id,
    studentId: student.id,
    answerText: 'الزلزال هزة أرضية تسبب تشقق المباني.',
  });
  const data: TeacherAssistantData = {
    ...emptyTeacherAssistantData(),
    teachers: [{ userId: teacherId, name: 'الأستاذ', email: '', role: 'teacher', registeredAt: new Date().toISOString() }],
    students: [student],
    assignments: [assignment],
    submissions: [submission],
  };
  const result = runTeacherCommand({ text: 'صحح سليم بن عمر في الفرض المحروس الأول', data, actorId: teacherId });
  assert.equal(result.kind, 'proposal');
  const lines = result.reply.split('\n');
  assert.ok(lines.includes(CORRECTION_TABLE_HEADER_LINE), 'جدول التصحيح غير موجود في رد التصحيح');
  const headerIndex = lines.indexOf(CORRECTION_TABLE_HEADER_LINE);
  assert.ok(lines[headerIndex + 1].startsWith('| --- |'));
  assert.match(result.reply, /السؤال 1: ما هي الزلازل؟/);
  assert.match(result.reply, /هزة أرضية/);
  assert.match(result.reply, /2\/4|4\/4|1\/4|3\/4/);
});
