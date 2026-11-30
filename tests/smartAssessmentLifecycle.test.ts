import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  applyFlexibleExamModel,
  createAssessmentExam,
  deriveAssessmentLifecycleStatus,
  makeStudentResult,
  partOneExercises,
  toggleExamSituation,
  updateQuestionRubric,
  updateStudentScore,
} from '../src/services/assessmentModel';
import {
  hasSituationSection,
  overallTotal,
} from '../src/services/correctionMemoModel';
import {
  extractDocumentReferences,
  importMultipleCorrectionFiles,
  parseExamTextLocally,
} from '../src/services/correctionMemoImport';
import {
  detectQuestionConcept,
  enrichExamWithSmartAnswers,
  proposeQuestionRubric,
  resolveSmartAnswerForQuestion,
  validateAssessmentReadiness,
} from '../src/services/smartAnswerEngine';
import {
  analyzeQuestionsInDepth,
  buildActionableRemediationArtifact,
  buildLearningDifficultiesMap,
  compareAssessmentProgress,
  createRemediationFollowUpExam,
} from '../src/services/assessmentAnalysis';
import { answerAssessmentAssistantQuery } from '../src/services/assessmentAssistant';
import { CorrectionMemoSheet } from '../src/components/CorrectionMemoSheet';
import { AssessmentExamPaper } from '../src/components/AssessmentPaper';

test('منشئ الفرض المرن يدعم النماذج A وB وC وD وعدد التمارين الديناميكي والوضعية الاختيارية', () => {
  const modelA = createAssessmentExam({ examType: 'فرض', examModel: 'A', level: '2am' });
  assert.equal(partOneExercises(modelA).length, 2);
  assert.equal(hasSituationSection(modelA.memo), false);
  assert.equal(overallTotal(modelA.memo), 20);

  const modelB = applyFlexibleExamModel(modelA, 'B');
  assert.equal(partOneExercises(modelB).length, 3);
  assert.equal(hasSituationSection(modelB.memo), false);
  assert.equal(overallTotal(modelB.memo), 20);

  const modelC = applyFlexibleExamModel(modelB, 'C');
  assert.equal(partOneExercises(modelC).length, 2);
  assert.equal(hasSituationSection(modelC.memo), true);
  assert.equal(modelC.memo.situationFirst, true);
  assert.equal(overallTotal(modelC.memo), 20);

  const modelD = applyFlexibleExamModel(modelC, 'D');
  assert.equal(partOneExercises(modelD).length, 3);
  assert.equal(hasSituationSection(modelD.memo), true);
  assert.equal(modelD.memo.situationFirst, true);
  assert.equal(overallTotal(modelD.memo), 20);

  // عدد تمارين ديناميكي حر (مثلاً 4 تمارين بدون وضعية)
  const custom4 = createAssessmentExam({ examType: 'فرض', examModel: 'custom', exerciseCount: 4, hasSituation: false, level: '3am' });
  assert.equal(partOneExercises(custom4).length, 4);
  assert.equal(hasSituationSection(custom4.memo), false);
  assert.equal(overallTotal(custom4.memo), 20);
});

test('القالب الرسمي لمذكرة التصحيح وقالب الفرض يحترمان إخفاء وإظهار الوضعية والتمرين الثالث وسلّم التنقيط', () => {
  const examNoSit = createAssessmentExam({ examType: 'فرض', examModel: 'A', level: '1am', examDate: '2026-11-30' });
  examNoSit.memo.exercises[0].questions[0].text = 'عرّف التنفس الخلوي.';
  examNoSit.memo.exercises[0].questions[0].expected = 'هدم المغذيات في وجود الأكسجين لإنتاج الطاقة.';
  examNoSit.memo.exercises[0].questions[0].rubric = [
    { id: 'r1', element: 'ذكر استهلاك الأكسجين والمغذيات', points: '1' },
    { id: 'r2', element: 'ذكر تحرير الطاقة', points: '1' },
  ];

  const sheetHtmlNoSit = renderToStaticMarkup(React.createElement(CorrectionMemoSheet, { data: examNoSit.memo, editable: false }));
  assert.equal(sheetHtmlNoSit.includes('التمرين الثالث'), false);
  assert.equal(sheetHtmlNoSit.includes('الجزء الثاني: الوضعية الإدماجية'), false);
  assert.ok(sheetHtmlNoSit.includes('المجموع العام للفرض'));
  assert.ok(sheetHtmlNoSit.includes('ذكر تحرير الطاقة'));

  const paperHtmlNoSit = renderToStaticMarkup(React.createElement(AssessmentExamPaper, { exam: examNoSit }));
  assert.ok(paperHtmlNoSit.includes('2026-11-30'));
  assert.equal(paperHtmlNoSit.includes('الوضعية الإدماجية'), false);

  // عند تفعيل الوضعية في فرض (نموذج C) تظهر في القالبين
  const examWithSit = toggleExamSituation(examNoSit, true, true);
  examWithSit.integrationSituation = 'سياق الوضعية حول التغذية المتوازنة.';
  const sheetHtmlSit = renderToStaticMarkup(React.createElement(CorrectionMemoSheet, { data: examWithSit.memo, editable: false }));
  assert.ok(sheetHtmlSit.includes('الجزء الثاني: الوضعية الإدماجية'));
  const paperHtmlSit = renderToStaticMarkup(React.createElement(AssessmentExamPaper, { exam: examWithSit }));
  assert.ok(paperHtmlSit.includes('سياق الوضعية حول التغذية المتوازنة'));
});

test('الاستيراد المتعدد يكتشف الوضعية والتمارين والوثائق وينبه الأستاذ عند عدم الوضوح دون اختراع محتوى', async () => {
  const textModelC = [
    'الوضعية:',
    'يعاني طفل من التعب المستمر نتيجة سوء التغذية.',
    'السند 1: جدول يوضح تركيب الوجبة الغذائية اليومية.',
    '1) شخّص الحالة المرضية. (4 ن)',
    '2) قدّم نصيحتين للتغذية المتوازنة. (4 ن)',
    'التمرين الأول:',
    'الوثيقة 2: رسم تخطيطي للزغابة المعوية.',
    '1) سمّ البيانات المرقمة. (6 ن)',
    'التمرين الثاني:',
    '1) حدّد مسار المغذيات الممتصة. (6 ن)',
  ].join('\n');

  const parsed = parseExamTextLocally(textModelC);
  assert.ok(parsed);
  assert.equal(parsed.situationFirst, true);
  assert.ok((parsed.detectedDocuments || []).some(d => d.includes('السند 1')));
  assert.ok((parsed.detectedDocuments || []).some(d => d.includes('الوثيقة 2')));
  assert.equal(extractDocumentReferences(textModelC).length >= 2, true);

  const base = createAssessmentExam({ examType: 'فرض', level: '4am' });
  const imported = await importMultipleCorrectionFiles({
    files: [],
    examType: 'فرض',
    current: base.memo,
    pastedText: textModelC,
  });
  assert.equal(imported.extractedExercises, 2);
  assert.equal(imported.data.hasSituation, true);
  assert.equal(imported.data.situationFirst, true);

  // ملف غير واضح أو نص فارغ بلا بنية تمارين: تنبيه صريح وعدم اختراع أي تمرين
  const unclearFile = new File(['نص عشوائي غير مقروء من صورة باهتة'], 'scan_blurry.txt', { type: 'text/plain' });
  const unclearOutcome = await importMultipleCorrectionFiles({
    files: [unclearFile],
    examType: 'فرض',
    current: base.memo,
  });
  assert.equal(unclearOutcome.extractedExercises, 0);
  assert.equal(unclearOutcome.isUnclear, true);
});

test('محرك الإجابة الذكية يبحث دلالياً ويحترم الأولويات والاعتماد ويعيد حساب سلّم التنقيط والتحقق', () => {
  // تصحيح سابق معتمد من الأستاذ
  const prevExam = createAssessmentExam({ examType: 'فرض', level: '4am', title: 'فرض الهضم السابق' });
  prevExam.memo.exercises[0].questions[0].text = 'ما هو دور الزغابة المعوية في المعي الدقيق؟';
  prevExam.memo.exercises[0].questions[0].expected = 'امتصاص المغذيات البسيطة ونقلها إلى الدم واللمف.';
  prevExam.memo.exercises[0].questions[0].approved = true;
  prevExam.memo.exercises[0].questions[0].source = 'teacher';

  const current = createAssessmentExam({ examType: 'فرض', examModel: 'A', level: '4am' });
  current.memo.exercises[0].questions[0].text = 'حدّد دور الزغابة المعوية في الامتصاص المعوي.';
  current.memo.exercises[0].questions[0].points = '4';
  current.memo.exercises[0].questions[1].text = 'سؤال افتراضي غير موجود بتاتاً xyz987.';
  current.memo.exercises[0].questions[1].points = '6';

  assert.ok(detectQuestionConcept(current.memo.exercises[0].questions[0].text).includes('الامتصاص'));

  const resolvedKnown = resolveSmartAnswerForQuestion(
    current.memo.exercises[0].questions[0],
    current.memo.exercises[0],
    { level: '4am', previousExams: [prevExam], currentExamId: current.id },
  );
  assert.ok(resolvedKnown.answer.length > 5);
  assert.ok(['found', 'partial', 'suggested'].includes(resolvedKnown.state));

  const batch = enrichExamWithSmartAnswers(current, {
    level: '4am',
    previousExams: [prevExam],
    currentExamId: current.id,
  });
  // لا يتم اعتماد أي إجابة آلياً دون مراجعة الأستاذ
  assert.equal(batch.exam.memo.exercises[0].questions[0].approved, false);

  // تقسيم سلّم التنقيط وإعادة الحساب التلقائي
  const rubric = proposeQuestionRubric('ذكر البنية النسيجية؛ تحديد مقر الامتصاص؛ تبيان طريقي النقل', 3);
  assert.equal(rubric.length, 3);
  const updatedRubricExam = updateQuestionRubric(
    batch.exam,
    batch.exam.memo.exercises[0].id,
    batch.exam.memo.exercises[0].questions[0].id,
    [
      { id: 'r1', element: 'العنصر 1', points: '1.5' },
      { id: 'r2', element: 'العنصر 2', points: '2.5' },
    ],
  );
  assert.equal(updatedRubricExam.memo.exercises[0].questions[0].points, '4');

  // التحقق من تجاوز العلامة النهائية أو الأسئلة غير المنقطة
  updatedRubricExam.memo.exercises[0].questions[1].points = '25';
  const readiness = validateAssessmentReadiness(updatedRubricExam);
  assert.equal(readiness.exceedsTotal, true);
  assert.equal(readiness.isReadyToApprove, false);
});

test('تحليل الأسئلة وخريطة التعثرات وتقويم الدعم ومقارنة التطور والمساعد الحواري', () => {
  let exam1 = createAssessmentExam({ examType: 'فرض', examModel: 'A', level: '2am', className: '2م1', title: 'الفرض الأول' });
  const ex1 = exam1.memo.exercises[0];
  const ex2 = exam1.memo.exercises[1];
  ex1.questions = [
    { id: 'q1', number: '1', text: 'عرّف النظام البيئي.', points: '10', expected: 'مجموع الكائنات الحية والمدى الحيوي الجغرافي.', concept: 'النظام البيئي وتوزع الكائنات الحية', source: 'teacher', needsReview: false, approved: true },
  ];
  ex2.questions = [
    { id: 'q2', number: '1', text: 'فسّر آلية التنفس عند الأسماك في الأوساط المائية.', points: '10', expected: 'مبادلات غازية غلصمية.', concept: 'التنفس الخلوي والتخمر وإنتاج الطاقة', source: 'teacher', needsReview: false, approved: true },
  ];
  exam1.memo.exercises = [ex1, ex2];
  exam1.memo.part1DeclaredPoints = '20';
  ex1.declaredPoints = '10';
  ex2.declaredPoints = '10';

  const s1 = makeStudentResult('أمين');
  const s2 = makeStudentResult('سلمى');
  const s3 = makeStudentResult('كريم');
  exam1.results = [s1, s2, s3];

  // القسم جيد في س1 ومتعثر بشدة في س2 (المعدل ~ 9.7)
  exam1 = updateStudentScore(exam1, s1.id, 'q1', 8);
  exam1 = updateStudentScore(exam1, s1.id, 'q2', 2);
  exam1 = updateStudentScore(exam1, s2.id, 'q1', 7);
  exam1 = updateStudentScore(exam1, s2.id, 'q2', 2);
  exam1 = updateStudentScore(exam1, s3.id, 'q1', 8);
  exam1 = updateStudentScore(exam1, s3.id, 'q2', 2);

  assert.equal(deriveAssessmentLifecycleStatus(exam1), 'تم التصحيح');

  const qDetails = analyzeQuestionsInDepth(exam1);
  const q2Detail = qDetails.find(q => q.questionId === 'q2');
  assert.ok(q2Detail);
  assert.equal(q2Detail.status, 'صعوبة واضحة');
  assert.ok(q2Detail.conclusion.includes('صعوبة واضحة'));

  const diffMap = buildLearningDifficultiesMap(exam1);
  const weakConcept = diffMap.find(n => n.classification === 'يحتاج إلى معالجة');
  assert.ok(weakConcept);
  assert.equal(weakConcept.strugglingCount, 3);

  // إنشاء نشاط دعم يخضع لاعتماد الأستاذ
  const supportDraft = buildActionableRemediationArtifact(exam1, weakConcept, 'نشاط دعم');
  assert.equal(supportDraft.approved, false);
  assert.ok(supportDraft.content.includes(weakConcept.concept));

  // إنشاء تقويم دعم مرتبط بالتقويم الأصلي ومع نقل تلاميذ القسم
  let followUp = createRemediationFollowUpExam(exam1, weakConcept);
  assert.equal(followUp.isRemediationExam, true);
  assert.equal(followUp.parentExamId, exam1.id);
  assert.equal(followUp.results.length, 3);

  // رصد علامات متحسنة في تقويم الدعم (المعدل 13.3/20)
  followUp.results = followUp.results.map(r => ({ ...r, quickTotal: 13.3 }));
  const comparison = compareAssessmentProgress(followUp, exam1);
  assert.equal(comparison.verdict, 'تحسن مستوى التحكم');
  assert.ok(comparison.averageDelta > 3);
  assert.equal(comparison.studentComparisons.length, 3);

  // المساعد الحواري داخل التقويم يجيب من الأرقام الفعلية
  const hardestReply = answerAssessmentAssistantQuery('ما السؤال الأصعب؟', exam1, [exam1, followUp]);
  assert.equal(hardestReply.intent, 'hardest-question');
  assert.ok(hardestReply.reply.includes('السؤال 1'));

  const compareReply = answerAssessmentAssistantQuery('قارن نتائج هذا الفرض بالفرض السابق', followUp, [exam1, followUp]);
  assert.equal(compareReply.intent, 'compare');
  assert.ok(compareReply.reply.includes('تحسن مستوى التحكم'));
});
