import type { LessonMemo } from '../types';
import {
  ANSWER_STATE_LABEL,
  CorrectionExercise,
  CorrectionMemoData,
  CorrectionQuestion,
  GradingRubricItem,
  QuestionAnswerState,
  exerciseTotal,
  formatPoints,
  hasSituationSection,
  integrationTotal,
  overallTotal,
  part1Total,
  toNumber,
  uid,
  validateCorrectionMemo,
} from './correctionMemoModel';
import { AssessmentExam, distributePoints } from './assessmentModel';
import { normalizeArabic, searchKnowledge, stemToken } from './knowledgeBase';

/**
 * محرك الإجابة النموذجية الذكية وسلّم التنقيط التفصيلي والتحقق الشامل
 * -------------------------------------------------------------------
 * يفصل بشكل نظيف بين «قاعدة التقويم» و«قاعدة المعرفة التربوية»،
 * ويبحث وفق الأولوية الصارمة:
 *   1. المصادر الرسمية في المنصة (المنهاج، الوثيقة المرافقة، دليل الأستاذ)
 *   2. المحتوى التربوي المحفوظ وبنك الأسئلة المحلي
 *   3. التصحيحات السابقة وإجابات الأستاذ المعتمدة
 *   4. اقتراح علمي مبني من المفهوم المستهدف يحتاج إلى اعتماد الأستاذ
 */

const QUESTION_STOP_WORDS = new Set([
  'ما', 'ماذا', 'لماذا', 'كيف', 'متي', 'اين', 'هل', 'اذكر', 'فسر', 'علل', 'استنتج',
  'عرف', 'بين', 'حدد', 'اكتب', 'احسب', 'قارن', 'رتب', 'سم', 'سمي', 'اشرح', 'وضح',
  'حلل', 'استخرج', 'باستغلال', 'اعتمادا', 'من', 'في', 'علي', 'عن', 'الي', 'مع',
  'خلال', 'الوثيقه', 'السند', 'الجدول', 'الشكل', 'المنحني', 'التالي', 'التاليه',
  'نقطه', 'نقاط', 'سؤال', 'اجب', 'قدم', 'اقترح',
]);

/** قاموس المفاهيم العلمية المحورية في علوم الطبيعة والحياة للتعليم المتوسط. */
const SNV_CONCEPTS: Array<{ concept: string; keywords: string[] }> = [
  { concept: 'أصل ومصدر الأغذية وتركيبها', keywords: ['تفحم', 'كربون', 'عضوي', 'معدني', 'كاشف', 'نشا', 'بروتين', 'دسم', 'ماء', 'املاح'] },
  { concept: 'الرواتب الغذائية والتوازن الغذائي', keywords: ['راتب', 'غذائي', 'نمو', 'نشاط', 'صيانه', 'انتاج', 'توازن', 'سوء', 'تغذيه', 'تفريط', 'افراط'] },
  { concept: 'التحولات الهضمية والإنزيمات', keywords: ['هضم', 'انزيم', 'اميليز', 'بروتياز', 'ليباز', 'مالتوز', 'غلوكوز', 'احماض', 'امينيه', 'معده', 'معي', 'دقيق'] },
  { concept: 'الامتصاص المعوي والزغابة المعوية', keywords: ['امتصاص', 'زغابه', 'معويه', 'مغذيات', 'دموي', 'لمفاوي', 'كيلوس'] },
  { concept: 'نقل المغذيات والوسط الداخلي', keywords: ['دم', 'لمف', 'سائل', 'بيني', 'كريات', 'بلازما', 'مبادلات', 'وسط', 'داخلي', 'هيموغلوبين'] },
  { concept: 'التنفس الخلوي والتخمر وإنتاج الطاقة', keywords: ['تنفس', 'تخمر', 'طلاقه', 'طاقه', 'اكسجين', 'غاز', 'فحم', 'خميره', 'اسناخ', 'رئويه', 'مبادلات', 'غازيه'] },
  { concept: 'الإطراح وثبات توازن الوسط الداخلي', keywords: ['اطراح', 'كليه', 'بول', 'عرق', 'بوله', 'فضلات', 'سامه', 'نفرون'] },
  { concept: 'التغذية عند النبات الأخضر والتركيب الضوئي', keywords: ['تركيب', 'ضوئي', 'يخضور', 'نسغ', 'ناقص', 'كامل', 'اوبار', 'ماصه', 'ثغور', 'نشا'] },
  { concept: 'التكاثر وإعمار الأوساط والتصنيف', keywords: ['تكاثر', 'القاح', 'امشاج', 'لاقحه', 'بذور', 'ابواغ', 'انتاش', 'ارصاء', 'اعمار', 'تصنيف'] },
  { concept: 'النظام البيئي وتوزع الكائنات الحية', keywords: ['نظام', 'بيئي', 'سلسله', 'غذائيه', 'منتج', 'مستهلك', 'مفكك', 'عوامل', 'مناخيه', 'تربه', 'توازن'] },
  { concept: 'الديناميكية الداخلية للكرة الأرضية (الزلازل والبراكين والصفائح)', keywords: ['زلزال', 'بؤره', 'مركز', 'سطحي', 'فالق', 'مقدار', 'ريشتر', 'صفائح', 'تكتونيه', 'غوص', 'بركان', 'ظهره', 'محيطيه'] },
  { concept: 'الديناميكية الخارجية للكرة الأرضية والمناظر الطبيعية', keywords: ['منظر', 'طبيعي', 'صخور', 'حت', 'تعريه', 'نقل', 'ترسيب', 'كلس', 'غرانيت', 'غضار', 'رمل'] },
  { concept: 'الاتصال العصبي والحركة الإرادية واللاإرادية', keywords: ['عصب', 'عصبون', 'رساله', 'عصبيه', 'مستقبل', 'حسي', 'قشره', 'مخيه', 'نخاع', 'شوكي', 'منعكس', 'اراديه', 'لااراديه', 'مشبك'] },
  { concept: 'الاستجابة المناعية والذات واللاذات', keywords: ['مناعه', 'بلعمه', 'اجسام', 'مضاده', 'لمفاويات', 'مولد', 'ضد', 'لقاح', 'مصل', 'حساسيه', 'حواجز', 'طبيعيه'] },
  { concept: 'انتقال الصفات الوراثية والصبغيات', keywords: ['وراثه', 'صبغيات', 'نمط', 'نووي', 'مورثه', 'اليل', 'امراض', 'وراثيه', 'طفرات', 'قرابه'] },
];

export const extractQueryTokens = (text: string): string[] => {
  const norm = normalizeArabic(text);
  return Array.from(
    new Set(
      norm
        .split(' ')
        .map(stemToken)
        .filter(tok => tok.length >= 2 && !QUESTION_STOP_WORDS.has(tok)),
    ),
  );
};

/** استخلاص المفهوم العلمي المستهدف في السؤال (للبحث الدلالي ولخريطة التعثرات). */
export function detectQuestionConcept(questionText: string, fallbackKnowledge = '', fallbackMaqta = ''): string {
  const tokens = extractQueryTokens(`${questionText} ${fallbackKnowledge}`);
  let best: { concept: string; score: number } | null = null;

  for (const item of SNV_CONCEPTS) {
    let score = 0;
    for (const kw of item.keywords) {
      const stemmedKw = stemToken(normalizeArabic(kw));
      if (tokens.some(tok => tok === stemmedKw || tok.includes(stemmedKw) || stemmedKw.includes(tok))) {
        score += 1;
      }
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { concept: item.concept, score };
    }
  }

  if (best && best.score >= 1) return best.concept;
  if (fallbackKnowledge.trim()) return fallbackKnowledge.trim().slice(0, 90);
  if (fallbackMaqta.trim()) return fallbackMaqta.trim().slice(0, 90);
  const shortTokens = extractQueryTokens(questionText).slice(0, 4);
  return shortTokens.length ? `مفهوم: ${shortTokens.join(' ')}` : 'مفهوم علمي مستهدف';
}

export const tokenSimilarity = (aTokens: string[], bTokens: string[]): number => {
  if (!aTokens.length || !bTokens.length) return 0;
  const bSet = new Set(bTokens);
  let shared = 0;
  for (const tok of aTokens) {
    if (bSet.has(tok)) {
      shared += 1;
      continue;
    }
    for (const cand of bSet) {
      if (tok.length >= 3 && cand.length >= 3 && (tok.includes(cand) || cand.includes(tok))) {
        shared += 0.75;
        break;
      }
    }
  }
  return shared / Math.max(1, Math.min(aTokens.length, Math.max(2, bTokens.length)));
};

export interface SmartAnswerResolution {
  questionId: string;
  state: QuestionAnswerState;
  stateLabel: string;
  answer: string;
  sourceLabel: string;
  sourceTier: 'official' | 'curriculum' | 'previous_correction' | 'suggested' | 'none';
  concept: string;
  confidenceScore: number;
  proposedRubric: GradingRubricItem[];
}

const cleanAnswerSnippet = (raw: string, maxLen = 480): string => {
  const lines = String(raw || '')
    .split(/\r?\n/)
    .map(l => l.replace(/^\s*[-•*]\s*/, '• ').trim())
    .filter(l => l.length > 3 && !/^(الصفحة|الميدان|المقطع|المستوى)\s*[:：]?$/i.test(l));
  const joined = lines.join('\n').trim();
  if (joined.length <= maxLen) return joined;
  return `${joined.slice(0, maxLen).trim()}…`;
};

/** توليد سلّم تنقيط تفصيلي للسؤال بتقسيم عناصر الإجابة وتوزيع نقاط السؤال عليها. */
export function proposeQuestionRubric(expectedAnswer: string, totalQuestionPoints: number | string): GradingRubricItem[] {
  const pts = toNumber(totalQuestionPoints) ?? 0;
  const cleaned = String(expectedAnswer || '').trim();
  if (!cleaned) {
    if (pts <= 0) return [];
    return [{ id: uid('rub'), element: 'العنصر الأساسي للإجابة', points: String(pts) }];
  }

  const rawSegments = cleaned
    .split(/\r?\n|[؛;]|(?:\s+-\s+)|(?:\s+•\s+)/)
    .map(seg => seg.replace(/^[•\-*0-9.)\s]+/, '').trim())
    .filter(seg => seg.length >= 3);

  const elements = (rawSegments.length > 1
    ? rawSegments
    : cleaned
        .split(/(?:،\s*(?=و(?:ذلك|منه|بالتالي)|حيث|لأن|مما\s+يدل|نستنتج))|\.\s+/)
        .map(seg => seg.trim())
        .filter(seg => seg.length >= 4)
  ).slice(0, 6);

  const finalElements = elements.length ? elements : [cleaned.slice(0, 200)];
  if (pts <= 0) {
    return finalElements.map(el => ({
      id: uid('rub'),
      element: el,
      points: '',
    }));
  }

  const weights = finalElements.map(el => Math.max(1, Math.min(4, Math.round(el.length / 35) + 1)));
  const shares = distributePoints(pts, weights, 0.25);
  return finalElements.map((el, idx) => ({
    id: uid('rub'),
    element: el,
    points: String(shares[idx] ?? 0.25),
  }));
}

export interface SmartAnswerSearchContext {
  level?: string;
  maqta?: string;
  curriculumLessons?: LessonMemo[];
  previousExams?: AssessmentExam[];
  bankQuestions?: Array<{ prompt: string; expectedAnswer: string }>;
  currentExamId?: string;
}

/**
 * البحث الذكي عن إجابة سؤال واحد عبر الطبقات الأربع بالترتيب:
 * 1) المصادر الرسمية في المنصة -> 2) المحتوى التربوي المحفوظ وبنك الأسئلة ->
 * 3) التصحيحات السابقة وإجابات الأستاذ -> 4) اقتراح مبني من المفهوم يحتاج لاعتماد الأستاذ.
 */
export function resolveSmartAnswerForQuestion(
  question: CorrectionQuestion,
  exercise: Pick<CorrectionExercise, 'maqta' | 'knowledge' | 'label'>,
  context: SmartAnswerSearchContext = {},
): SmartAnswerResolution {
  const qText = question.text.trim();
  const concept = question.concept?.trim() || detectQuestionConcept(qText, exercise.knowledge, exercise.maqta || context.maqta || '');
  const qTokens = extractQueryTokens(qText);

  if (!qText || !qTokens.length) {
    return {
      questionId: question.id,
      state: 'missing',
      stateLabel: ANSWER_STATE_LABEL.missing,
      answer: '',
      sourceLabel: 'لم يُكتب نص السؤال بعد',
      sourceTier: 'none',
      concept,
      confidenceScore: 0,
      proposedRubric: [],
    };
  }

  // ── 1) البحث في التصحيحات السابقة وإجابات الأستاذ المعتمدة وبنك الأسئلة المحلي (تطابق مباشر عالٍ)
  // نجمع المرشحين من الطبقات الأربع ثم نرتبهم حسب الأولوية والدقة
  interface Candidate {
    answer: string;
    sourceLabel: string;
    tier: 'official' | 'curriculum' | 'previous_correction' | 'suggested';
    similarity: number;
    priorityBoost: number;
  }
  const candidates: Candidate[] = [];

  // أ) المصادر الرسمية في قاعدة المعرفة التربوية (المنهاج، الوثيقة المرافقة، دليل الأستاذ، المدونة الرسمية)
  const kbHits = searchKnowledge(`${qText} ${exercise.knowledge || ''}`.trim(), {
    level: context.level as any,
    lessons: context.curriculumLessons,
    scope: { maqta: exercise.maqta || context.maqta, mawrid: exercise.knowledge },
    topK: 6,
  });

  for (const hit of kbHits) {
    const chunkTokens = extractQueryTokens(`${hit.chunk.section} ${hit.chunk.text}`);
    const sim = tokenSimilarity(qTokens, chunkTokens);
    if (sim < 0.28) continue;
    const isOfficial = hit.chunk.status === 'official' || hit.chunk.kind === 'curriculum' || hit.chunk.kind === 'companionDocument' || hit.chunk.kind === 'teacherGuide';
    const cleaned = cleanAnswerSnippet(hit.snippet || hit.chunk.text, 420);
    if (!cleaned) continue;
    candidates.push({
      answer: cleaned,
      sourceLabel: isOfficial
        ? `المصادر الرسمية — ${hit.chunk.documentTitle}${hit.chunk.page ? ` (ص ${hit.chunk.page})` : ''}`
        : `المحتوى التربوي المحفوظ — ${hit.chunk.documentTitle}`,
      tier: isOfficial ? 'official' : 'curriculum',
      similarity: sim,
      priorityBoost: isOfficial ? 0.22 : 0.14,
    });
  }

  // ب) المحتوى التربوي المحفوظ (بنك الأسئلة المحلي + الأنشطة والوثائق وإرساء الموارد في مذكرات الدروس)
  for (const item of context.bankQuestions || []) {
    if (!item.expectedAnswer?.trim()) continue;
    const itemTokens = extractQueryTokens(item.prompt || '');
    const sim = tokenSimilarity(qTokens, itemTokens);
    if (sim >= 0.4) {
      candidates.push({
        answer: item.expectedAnswer.trim(),
        sourceLabel: 'بنك الأسئلة التربوي المحفوظ في المنصة',
        tier: 'curriculum',
        similarity: sim,
        priorityBoost: 0.2,
      });
    }
  }

  for (const lesson of context.curriculumLessons || []) {
    if (context.level && lesson.level && lesson.level.toLowerCase() !== context.level.toLowerCase()) continue;
    const lessonBlob = [lesson.mawrid, lesson.ta3alom, lesson.markaba, lesson.marifa, lesson.irsae].filter(Boolean).join('\n');
    const lTokens = extractQueryTokens(lessonBlob);
    const sim = tokenSimilarity(qTokens, lTokens);
    if (sim >= 0.34 && (lesson.irsae?.trim() || lesson.marifa?.trim())) {
      const answerBody = cleanAnswerSnippet(lesson.irsae || lesson.marifa || '', 420);
      if (answerBody) {
        candidates.push({
          answer: answerBody,
          sourceLabel: `مذكرة الدرس المحفوظة — ${lesson.ta3alom || lesson.mawrid || lesson.maqta}`,
          tier: 'curriculum',
          similarity: sim,
          priorityBoost: 0.16,
        });
      }
    }
    // البحث داخل أنشطة الدرس وأسئلتها وأجوبتها وجداولها ووثائقها
    for (const act of lesson.anshita || []) {
      const tablesText = (act.tables || [])
        .map(tb => [tb.table_title || '', (tb.headers || []).join(' '), ...(tb.rows || []).map(r => r.join(' '))].join(' '))
        .join('\n');
      const actBlob = [act.title, act.asila, tablesText].filter(Boolean).join('\n');
      const actSim = tokenSimilarity(qTokens, extractQueryTokens(actBlob));
      if (actSim >= 0.38 && act.ajwiba?.trim()) {
        candidates.push({
          answer: cleanAnswerSnippet(act.ajwiba, 420),
          sourceLabel: `نشاط/جدول الدرس المحفوظ — ${act.title || lesson.ta3alom}`,
          tier: 'curriculum',
          similarity: actSim,
          priorityBoost: 0.17,
        });
      }
    }
  }

  // ج) التصحيحات السابقة وإجابات الأستاذ في قاعدة التقويم
  for (const prev of context.previousExams || []) {
    if (prev.id === context.currentExamId) continue;
    for (const prevEx of prev.memo.exercises) {
      for (const prevQ of prevEx.questions) {
        if (!prevQ.expected.trim()) continue;
        const prevTokens = extractQueryTokens(prevQ.text);
        const sim = tokenSimilarity(qTokens, prevTokens);
        if (sim >= 0.42) {
          candidates.push({
            answer: prevQ.expected.trim(),
            sourceLabel: prevQ.source === 'teacher' || prevQ.approved
              ? `إجابة معتمدة للأستاذ — ${prev.title}`
              : `تصحيح سابق — ${prev.title}`,
            tier: 'previous_correction',
            similarity: sim,
            priorityBoost: prevQ.approved ? 0.18 : 0.12,
          });
        }
      }
    }
  }

  if (!candidates.length) {
    return {
      questionId: question.id,
      state: 'missing',
      stateLabel: ANSWER_STATE_LABEL.missing,
      answer: '',
      sourceLabel: 'لا توجد إجابة محفوظة مطابقة — أدخل الإجابة يدوياً',
      sourceTier: 'none',
      concept,
      confidenceScore: 0,
      proposedRubric: [],
    };
  }

  // ترتيب المرشحين حسب الأولوية الصارمة مع مراعاة دقة التطابق الدلالي
  candidates.sort((a, b) => (b.similarity + b.priorityBoost) - (a.similarity + a.priorityBoost));
  const best = candidates[0];
  const combinedScore = Math.min(1, Math.round((best.similarity + best.priorityBoost) * 100) / 100);

  let state: QuestionAnswerState;
  let finalAnswer = best.answer;
  let finalTier = best.tier;
  let finalLabel = best.sourceLabel;

  if (best.similarity >= 0.65) {
    state = 'found';
  } else if (best.similarity >= 0.45) {
    state = 'partial';
  } else {
    state = 'suggested';
    finalTier = 'suggested';
    finalLabel = `اقتراح مبني على «${concept}» (${best.sourceLabel}) — يحتاج إلى اعتماد الأستاذ`;
  }

  return {
    questionId: question.id,
    state,
    stateLabel: ANSWER_STATE_LABEL[state],
    answer: finalAnswer,
    sourceLabel: finalLabel,
    sourceTier: finalTier,
    concept,
    confidenceScore: combinedScore,
    proposedRubric: proposeQuestionRubric(finalAnswer, question.points),
  };
}

export interface BatchSmartAnswerResult {
  exam: AssessmentExam;
  foundCount: number;
  partialCount: number;
  suggestedCount: number;
  missingCount: number;
  resolutions: SmartAnswerResolution[];
}

/**
 * البحث الذكي الشامل لجميع أسئلة الفرض/الاختبار دون الكتابة فوق إجابات الأستاذ المعتمدة مسبقاً
 * ما لم يطلب إعادة التوليد الصريحة. ولا تتحول أي إجابة مقترحة إلى رسمية إلا باعتماد الأستاذ.
 */
export function enrichExamWithSmartAnswers(
  exam: AssessmentExam,
  context: SmartAnswerSearchContext = {},
  options: { overwriteTeacherApproved?: boolean } = {},
): BatchSmartAnswerResult {
  const next: AssessmentExam = structuredClone(exam);
  const resolutions: SmartAnswerResolution[] = [];
  let foundCount = 0;
  let partialCount = 0;
  let suggestedCount = 0;
  let missingCount = 0;

  for (const exercise of next.memo.exercises.filter(ex => ex.part === 1)) {
    for (const question of exercise.questions) {
      if (!question.text.trim()) continue;
      if (!options.overwriteTeacherApproved && (question.approved || (question.source === 'teacher' && question.expected.trim()))) {
        question.answerState = 'approved';
        if (!question.concept) {
          question.concept = detectQuestionConcept(question.text, exercise.knowledge, exercise.maqta);
        }
        if (!question.rubric?.length && question.expected.trim()) {
          question.rubric = proposeQuestionRubric(question.expected, question.points);
        }
        continue;
      }

      const res = resolveSmartAnswerForQuestion(question, exercise, {
        ...context,
        currentExamId: exam.id,
      });
      resolutions.push(res);
      question.concept = res.concept;

      if (res.state === 'missing') {
        missingCount += 1;
        if (!question.expected.trim()) {
          question.answerState = 'missing';
          question.answerSourceLabel = res.sourceLabel;
          question.approved = false;
          question.needsReview = true;
        }
        continue;
      }

      if (res.state === 'found') foundCount += 1;
      else if (res.state === 'partial') partialCount += 1;
      else suggestedCount += 1;

      if (!question.expected.trim() || question.answerState === 'suggested' || question.answerState === 'missing') {
        question.expected = res.answer;
        question.source = res.sourceTier === 'official' || res.sourceTier === 'curriculum' ? 'platform' : 'template';
      }
      question.answerState = res.state;
      question.answerSourceLabel = res.sourceLabel;
      // لا يصبح أي اقتراح معتمداً تلقائياً دون مراجعة الأستاذ واعتماده!
      question.approved = false;
      question.needsReview = true;
      if (!question.rubric?.length && question.expected.trim()) {
        question.rubric = res.proposedRubric;
      }
    }
  }

  next.updatedAt = new Date().toISOString();
  next.memo.updatedAt = next.updatedAt;
  return {
    exam: next,
    foundCount,
    partialCount,
    suggestedCount,
    missingCount,
    resolutions,
  };
}

export interface ReadinessValidationReport {
  isReadyToApprove: boolean;
  targetTotal: number;
  computedTotal: number;
  part1Computed: number;
  integrationComputed: number;
  exceedsTotal: boolean;
  unscoredQuestions: Array<{ exerciseLabel: string; questionNumber: string }>;
  unansweredQuestions: Array<{ exerciseLabel: string; questionNumber: string }>;
  unapprovedSuggestions: Array<{ exerciseLabel: string; questionNumber: string }>;
  duplicatePointAlerts: string[];
  issues: Array<{ severity: 'error' | 'warning'; message: string }>;
}

/**
 * التحقق الشامل من العلامة والإجابة وسلم التنقيط قبل الاعتماد النهائي (المتطلب 11):
 * يفحص مجموع النقاط، نقاط كل تمرين، نقاط كل سؤال، الأسئلة غير المنقطة،
 * التكرارات، عدم تجاوز المجموع المستهدف، والمقترحات التي تنتظر اعتماد الأستاذ.
 */
export function validateAssessmentReadiness(exam: AssessmentExam): ReadinessValidationReport {
  const memo: CorrectionMemoData = exam.memo;
  const targetTotal = memo.targetTotal && memo.targetTotal > 0 ? memo.targetTotal : 20;
  const computedTotal = overallTotal(memo);
  const part1Computed = part1Total(memo);
  const integrationComputed = integrationTotal(memo);
  const exceedsTotal = computedTotal > targetTotal + 0.001;

  const unscoredQuestions: Array<{ exerciseLabel: string; questionNumber: string }> = [];
  const unansweredQuestions: Array<{ exerciseLabel: string; questionNumber: string }> = [];
  const unapprovedSuggestions: Array<{ exerciseLabel: string; questionNumber: string }> = [];
  const duplicatePointAlerts: string[] = [];
  const issues: Array<{ severity: 'error' | 'warning'; message: string }> = [];

  // 1) التحقق من تحذيرات بنية المذكرة الأساسية
  const memoWarnings = validateCorrectionMemo(memo, targetTotal);
  for (const w of memoWarnings) {
    issues.push({ severity: w.blocking ? 'error' : 'warning', message: w.message });
  }

  if (exceedsTotal) {
    issues.unshift({
      severity: 'error',
      message: `تنبيه: المجموع المحسوب (${formatPoints(computedTotal)} ن) يتجاوز العلامة النهائية المستهدفة (${formatPoints(targetTotal)} ن).`,
    });
  }

  // 2) فحص كل تمرين وسؤال بدقة
  for (const ex of memo.exercises.filter(item => item.part === 1)) {
    const activeQuestions = ex.questions.filter(q => q.text.trim() || q.expected.trim() || q.points.trim());
    const numberMap = new Map<string, number>();

    for (const q of activeQuestions) {
      const qNum = q.number.trim() || '؟';
      numberMap.set(qNum, (numberMap.get(qNum) || 0) + 1);

      const qPts = toNumber(q.points);
      if (q.text.trim() && (qPts === null || qPts <= 0)) {
        unscoredQuestions.push({ exerciseLabel: ex.label, questionNumber: qNum });
      }
      if (q.text.trim() && !q.expected.trim()) {
        unansweredQuestions.push({ exerciseLabel: ex.label, questionNumber: qNum });
      }
      if (q.text.trim() && q.expected.trim() && (q.answerState === 'suggested' || q.answerState === 'partial') && !q.approved) {
        unapprovedSuggestions.push({ exerciseLabel: ex.label, questionNumber: qNum });
      }

      // فحص تطابق مجموع عناصر سلم التنقيط التفصيلي مع نقطة السؤال
      if (q.rubric && q.rubric.length > 0 && qPts !== null) {
        const rubPts = q.rubric.map(r => toNumber(r.points)).filter((v): v is number => v !== null);
        if (rubPts.length > 0) {
          const rubSum = Math.round(rubPts.reduce((a, b) => a + b, 0) * 100) / 100;
          if (Math.abs(rubSum - qPts) > 0.01) {
            issues.push({
              severity: 'error',
              message: `${ex.label} / السؤال ${qNum}: مجموع عناصر سلم التنقيط (${formatPoints(rubSum)} ن) لا يطابق نقطة السؤال (${formatPoints(qPts)} ن).`,
            });
          }
        }
      }
    }

    for (const [num, count] of numberMap.entries()) {
      if (count > 1) {
        const msg = `${ex.label}: رقم السؤال «${num}» مكرر ${count} مرات (تحقق من عدم تكرار النقاط).`;
        duplicatePointAlerts.push(msg);
      }
    }

    const exComp = exerciseTotal(ex);
    const exDecl = toNumber(ex.declaredPoints);
    if (exDecl !== null && exComp === 0 && activeQuestions.some(q => q.text.trim())) {
      issues.push({
        severity: 'warning',
        message: `${ex.label}: لم تُوزع النقاط الجزئية على أسئلة التمرين بعد (${formatPoints(exDecl)} ن).`,
      });
    }
  }

  if (unscoredQuestions.length > 0 && computedTotal === 0) {
    issues.push({
      severity: 'error',
      message: `يوجد ${unscoredQuestions.length} سؤال بدون تنقيط.`,
    });
  }
  if (unansweredQuestions.length > 0) {
    issues.push({
      severity: 'warning',
      message: `يوجد ${unansweredQuestions.length} سؤال بدون إجابة نموذجية بعد.`,
    });
  }
  if (unapprovedSuggestions.length > 0) {
    issues.push({
      severity: 'warning',
      message: `يوجد ${unapprovedSuggestions.length} إجابة مقترحة/جزئية تنتظر مراجعة الأستاذ واعتمادها.`,
    });
  }

  const pendingIntegration = hasSituationSection(memo) && memo.integration.criteria.some(c => c.indicators.some(i => i.aiNeedsReview));
  if (pendingIntegration) issues.push({ severity: 'warning', message: 'مؤشرات الوضعية المقترحة بالذكاء الاصطناعي تنتظر مراجعة الأستاذ واعتمادها.' });

  if (hasSituationSection(memo) && integrationComputed === 0 && exam.integrationSituation.trim()) {
    issues.push({
      severity: 'warning',
      message: 'الوضعية مفعّلة ولكن لم تُسند نقاط لمؤشرات معاييرها بعد.',
    });
  }

  const hasErrors = issues.some(i => i.severity === 'error') || unscoredQuestions.length > 0 || computedTotal <= 0;

  return {
    isReadyToApprove: !hasErrors && !pendingIntegration && unapprovedSuggestions.length === 0 && unansweredQuestions.length === 0,
    targetTotal,
    computedTotal,
    part1Computed,
    integrationComputed,
    exceedsTotal,
    unscoredQuestions,
    unansweredQuestions,
    unapprovedSuggestions,
    duplicatePointAlerts,
    issues,
  };
}
