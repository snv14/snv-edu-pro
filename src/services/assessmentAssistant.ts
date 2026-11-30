import {
  AssessmentCommandIntent,
  AssessmentExam,
  examCounts,
  interpretAssessmentCommand,
} from './assessmentModel';
import {
  analyzeQuestionsInDepth,
  buildActionableRemediationArtifact,
  buildAnalysisNarrative,
  buildLearningDifficultiesMap,
  compareAssessmentProgress,
  computeExamStats,
  detectRecurringErrors,
} from './assessmentAnalysis';
import { validateAssessmentReadiness } from './smartAnswerEngine';

export interface AssessmentAssistantAction {
  type:
    | 'enrich-answers'
    | 'rebalance-points'
    | 'add-exercise'
    | 'create-support-activity'
    | 'create-remedial-exercise'
    | 'create-followup-exam'
    | 'jump-stage';
  label: string;
  targetStage?: 'exam' | 'answers' | 'memo' | 'grading' | 'analytics' | 'remediation';
  concept?: string;
}

export interface AssessmentAssistantReply {
  intent: AssessmentCommandIntent;
  reply: string;
  actions: AssessmentAssistantAction[];
}

/**
 * المساعد الحواري الذكي داخل قسم التقويم:
 * يجيب فوراً وبأمان تام انطلاقاً من بيانات التقويم الفعلية دون أي هلوسة أو تخمين.
 */
export function answerAssessmentAssistantQuery(
  rawQuery: string,
  exam: AssessmentExam,
  allExams: AssessmentExam[] = [],
): AssessmentAssistantReply {
  const command = interpretAssessmentCommand(rawQuery);
  const stats = computeExamStats(exam);
  const qAnalytics = analyzeQuestionsInDepth(exam, stats);
  const diffMap = buildLearningDifficultiesMap(exam, stats);
  const counts = examCounts(exam);
  const readiness = validateAssessmentReadiness(exam);

  // إيجاد التقويم السابق للمقارنة (الأصل المرتبط به تقويم الدعم أو آخر تقويم لنفس القسم/المستوى)
  const findComparableExam = (): AssessmentExam | undefined => {
    if (exam.parentExamId) {
      const parent = allExams.find(item => item.id === exam.parentExamId);
      if (parent) return parent;
    }
    return allExams
      .filter(item => item.id !== exam.id && item.level === exam.level && (!exam.className || !item.className || item.className === exam.className))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  };

  switch (command.intent) {
    case 'hardest-question': {
      if (!stats.hasData || !qAnalytics.length) {
        return {
          intent: command.intent,
          reply: 'لم تُرصد علامات التلاميذ بعد لتحديد السؤال الأصعب رقمياً. انتقل إلى مرحلة «النتائج» وأدخل العلامات ليظهر لك ترتيب الأسئلة حسب نسبة النجاح.',
          actions: [{ type: 'jump-stage', label: 'الانتقال إلى رصد النتائج', targetStage: 'grading' }],
        };
      }
      const sorted = [...qAnalytics].sort((a, b) => a.successRate - b.successRate);
      const hardest = sorted[0];
      const easiest = sorted[sorted.length - 1];
      return {
        intent: command.intent,
        reply: [
          `• السؤال الأصعب في هذا التقويم هو: **السؤال ${hardest.number} (${hardest.exerciseLabel})**`,
          `  «${hardest.text || hardest.concept}»`,
          `  — نسبة النجاح: **${hardest.successRate}%** (متوسط التحصيل: ${hardest.achievement}% من ${hardest.maxPoints} ن).`,
          `  — المفهوم العلمي المرتبط: **${hardest.concept}**.`,
          sorted.length > 1
            ? `• بالمقابل، السؤال الأعلى تحكماً هو السؤال ${easiest.number} (${easiest.exerciseLabel}) بنسبة نجاح **${easiest.successRate}%**.`
            : '',
        ].filter(Boolean).join('\n'),
        actions: [
          { type: 'create-remedial-exercise', label: `إنشاء تمرين علاجي حول «${hardest.concept}»`, concept: hardest.concept },
          { type: 'jump-stage', label: 'عرض خريطة التعثرات', targetStage: 'analytics' },
        ],
      };
    }

    case 'difficulties': {
      if (!stats.hasData) {
        return {
          intent: command.intent,
          reply: 'لتحديد أكبر صعوبة بدقة دون تخمين، يرجى رصد علامات التلاميذ أولاً في جدول النتائج.',
          actions: [{ type: 'jump-stage', label: 'فتح جدول العلامات', targetStage: 'grading' }],
        };
      }
      const weakNodes = diffMap.filter(n => n.classification === 'يحتاج إلى معالجة' || n.classification === 'متوسط');
      if (!weakNodes.length) {
        return {
          intent: command.intent,
          reply: `مستوى التحكم جيد في جميع المفاهيم المقيسة (معدل القسم ${stats.average20}/20، نسبة النجاح ${stats.passRate}%). لا تظهر تعثرات جماعية حادة.`,
          actions: [{ type: 'jump-stage', label: 'مراجعة التحليل الكامل', targetStage: 'analytics' }],
        };
      }
      const worst = weakNodes[0];
      return {
        intent: command.intent,
        reply: [
          `أكبر صعوبة مسجّلة لدى القسم تتركز في المفهوم: **«${worst.concept}»**`,
          `• التصنيف: **${worst.classification}** (نسبة التحكم: **${worst.masteryRate}%**)`,
          `• الأسئلة المرتبطة: ${worst.questionLabels.join('، ')}`,
          `• طبيعة التعثر الغالبة: **${worst.dominantErrorKind}**`,
          worst.strugglingStudentNames.length
            ? `• التلاميذ المعنيون بالمعالجة (${worst.strugglingCount}): ${worst.strugglingStudentNames.slice(0, 8).join('، ')}`
            : '',
        ].filter(Boolean).join('\n'),
        actions: [
          { type: 'create-support-activity', label: 'إنشاء نشاط دعم لهذا التعثر', concept: worst.concept },
          { type: 'create-followup-exam', label: 'إنشاء تقويم قصير لإعادة القياس', concept: worst.concept },
        ],
      };
    }

    case 'remediate': {
      const targetNode = diffMap[0] || {
        id: 'default-diff',
        concept: exam.remediationTargetConcept || exam.memo.exercises[0]?.knowledge || 'المفهوم العلمي المستهدف',
        questionLabels: [],
        questionIds: [],
        masteryRate: stats.hasData ? stats.average20 * 5 : 45,
        classification: 'يحتاج إلى معالجة' as const,
        dominantErrorKind: 'معرفي' as const,
        strugglingStudentNames: [],
        strugglingCount: 0,
      };
      const draft = buildActionableRemediationArtifact(exam, targetNode, 'نشاط دعم');
      return {
        intent: command.intent,
        reply: [
          `إليك مقترح نشاط معالجة موجّه حول **«${targetNode.concept}»** (يحتاج إلى مراجعتك واعتمادك قبل الحفظ الرسمي):`,
          '',
          draft.content,
        ].join('\n'),
        actions: [
          { type: 'create-support-activity', label: 'إدراج النشاط في قسم المعالجة للتعديل والاعتماد', concept: targetNode.concept },
          { type: 'create-remedial-exercise', label: 'إنشاء تمرين علاجي مرافق', concept: targetNode.concept },
        ],
      };
    }

    case 'create-followup': {
      const targetConcept = diffMap[0]?.concept || exam.remediationTargetConcept || exam.memo.exercises[0]?.knowledge || 'المفهوم المستهدف';
      return {
        intent: command.intent,
        reply: `يمكنني تجهيز مسودة **تقويم دعم قصير لإعادة القياس** حول «${targetConcept}» مرتبط مباشرة بهذا التقويم مع الاحتفاظ بقائمة تلاميذ القسم لتسهيل مقارنة التطور بعد التصحيح.`,
        actions: [
          { type: 'create-followup-exam', label: `إنشاء تقويم دعم لـ «${targetConcept}»`, concept: targetConcept },
        ],
      };
    }

    case 'compare': {
      const prev = findComparableExam();
      if (!prev) {
        return {
          intent: command.intent,
          reply: 'لا يوجد تقويم سابق محفوظ لنفس المستوى/القسم للمقارنة معه حتى الآن. عند إنشاء تقويم ثانٍ أو «تقويم دعم» ستظهر مقارنة التطور تلقائياً.',
          actions: [],
        };
      }
      const comp = compareAssessmentProgress(exam, prev);
      return {
        intent: command.intent,
        reply: [
          `مقارنة التطور بين **«${prev.title}»** و**«${exam.title}»**:`,
          `• المعدل السابق: **${comp.previousAverage20}/20** ← المعدل الحالي: **${comp.currentAverage20}/20** (${comp.averageDelta >= 0 ? `+${comp.averageDelta}` : comp.averageDelta} ن)`,
          `• نسبة النجاح: **${comp.previousPassRate}%** ← **${comp.currentPassRate}%**`,
          `• الحكم التربوي: **${comp.verdict}**`,
          comp.summary,
        ].join('\n'),
        actions: [{ type: 'jump-stage', label: 'عرض جدول مقارنة التطور التفصيلي', targetStage: 'remediation' }],
      };
    }

    case 'analyze': {
      if (!stats.hasData) {
        return {
          intent: command.intent,
          reply: 'لا توجد علامات مرصودة للتلاميذ بعد. رصد العلامات في جدول النتائج يتيح حساب المعدل ونسبة النجاح وخريطة التعثرات بدقة.',
          actions: [{ type: 'jump-stage', label: 'فتح جدول العلامات', targetStage: 'grading' }],
        };
      }
      const errors = detectRecurringErrors(exam);
      const narrative = buildAnalysisNarrative(exam, stats, errors);
      return {
        intent: command.intent,
        reply: [
          `ملخص تحليل نتائج **«${exam.title}»**:`,
          ...narrative.map(line => `• ${line}`),
          `• أعلى علامة: **${stats.highest20}/20** | أدنى علامة: **${stats.lowest20}/20**`,
        ].join('\n'),
        actions: [
          { type: 'jump-stage', label: 'فتح لوحة التحليل وخريطة التعثرات', targetStage: 'analytics' },
          { type: 'jump-stage', label: 'الانتقال إلى خطة المعالجة', targetStage: 'remediation' },
        ],
      };
    }

    case 'answers': {
      return {
        intent: command.intent,
        reply: `يحتوي التقويم حالياً على ${counts.exercises} تمارين و${counts.questions} أسئلة مكتوبة. اضغط أدناه للبحث الذكي عن الإجابات النموذجية من المصادر الرسمية والمحتوى المحفوظ والتصحيحات السابقة (مع بقاء كل إجابة خاضعة لمراجعتك واعتمادك).`,
        actions: [{ type: 'enrich-answers', label: 'البحث الذكي عن الإجابات النموذجية', targetStage: 'answers' }],
      };
    }

    case 'redistribute': {
      return {
        intent: command.intent,
        reply: `المجموع الحالي للتنقيط هو **${readiness.computedTotal}/${readiness.targetTotal} ن**. يمكنك إعادة توزيع النقاط آلياً بالتوازن على التمارين والأسئلة الموجودة ثم تعديل أي عنصر بحرية.`,
        actions: [{ type: 'rebalance-points', label: `إعادة توزيع النقاط على ${readiness.targetTotal}` }],
      };
    }

    case 'add-exercise': {
      return {
        intent: command.intent,
        reply: `يضم التقويم حالياً ${counts.exercises} تمارين. يمكنك إضافة تمرين جديد فوراً مع إعادة موازنة النقاط.`,
        actions: [{ type: 'add-exercise', label: '+ إضافة تمرين جديد' }],
      };
    }

    default: {
      return {
        intent: 'unknown',
        reply: [
          `حالة التقويم الحالي **«${exam.title}»**:`,
          `• الهيكل: ${counts.exercises} تمارين، ${counts.questions} أسئلة، مجموع النقاط ${readiness.computedTotal}/${readiness.targetTotal} ن.`,
          stats.hasData
            ? `• النتائج: ${stats.graded} تلميذاً مصححاً | المعدل **${stats.average20}/20** | نسبة النجاح **${stats.passRate}%**.`
            : '• النتائج: لم تُرصد علامات التلاميذ بعد.',
          '',
          'يمكنك سؤالي مثلاً: «حلل نتائج الفرض»، «ما السؤال الأصعب؟»، «أين توجد أكبر صعوبة؟»، «اقترح نشاط معالجة»، «أنشئ تقويماً قصيراً لهذا التعثر»، أو «قارن نتائج هذا الفرض بالفرض السابق».',
        ].join('\n'),
        actions: [],
      };
    }
  }
}
