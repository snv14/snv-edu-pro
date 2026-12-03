import { LessonMemo, MemoConfig } from '../types';

/** مصدر كل معلومة داخل المذكرة، يُعرض للأستاذ ولا يُخفى. */
export type MemoFieldSource = 'platform' | 'imported' | 'ai' | 'teacher' | 'template';

export type MemoConfidence = 'مرتفعة' | 'متوسطة' | 'منخفضة';

export const SOURCE_LABEL: Record<MemoFieldSource, string> = {
  platform: 'من المنصة',
  imported: 'مستورد من الورقة',
  ai: 'اقتراح سابق — للمراجعة',
  teacher: 'محرَّر يدويًا',
  template: 'قالب فارغ',
};

export const SOURCE_CONFIDENCE: Record<MemoFieldSource, MemoConfidence> = {
  platform: 'مرتفعة',
  imported: 'متوسطة',
  ai: 'منخفضة',
  teacher: 'مرتفعة',
  template: 'منخفضة',
};

export type QuestionAnswerState = 'found' | 'partial' | 'missing' | 'suggested' | 'approved';

export const ANSWER_STATE_LABEL: Record<QuestionAnswerState, string> = {
  found: 'إجابة موجودة في قاعدة البيانات',
  partial: 'إجابة جزئية — تحتاج استكمالاً',
  missing: 'لا توجد إجابة محفوظة — إدخال يدوي',
  suggested: 'اقتراح يحتاج إلى اعتماد الأستاذ',
  approved: 'إجابة معتمدة من الأستاذ',
};

export interface GradingRubricItem {
  id: string;
  element: string;
  points: string;
}

export interface CorrectionQuestion {
  id: string;
  number: string;
  text: string;
  points: string;
  expected: string;
  source: MemoFieldSource;
  needsReview: boolean;
  /** حالة الإجابة النموذجية ومصدرها وموافقة الأستاذ عليها. */
  answerState?: QuestionAnswerState;
  answerSourceLabel?: string;
  approved?: boolean;
  teacherNote?: string;
  /** المفهوم العلمي أو المهارة التي يقيسها السؤال (لخريطة التعثرات). */
  concept?: string;
  /** عناصر سلم التنقيط التفصيلي للسؤال. */
  rubric?: GradingRubricItem[];
}

/** يظل اعتماد الأستاذ مربوطًا بنص السؤال والإجابة اللذين راجعهما فعلًا. */
export function editCorrectionQuestion(question: CorrectionQuestion, field: 'text' | 'expected', value: string): void {
  if (question[field] === value) return;
  question[field] = value;
  question.approved = false;
  question.answerState = question.expected.trim() ? 'suggested' : 'missing';
  question.answerSourceLabel = '';
  question.needsReview = Boolean(question.expected.trim());
  if (field === 'expected') question.source = 'teacher';
}

export interface CorrectionExercise {
  id: string;
  part: 1 | 2;
  label: string;
  declaredPoints: string;
  maqta: string;
  knowledge: string;
  criteria: string;
  questions: CorrectionQuestion[];
  source: MemoFieldSource;
}

export const INTEGRATION_CRITERIA = [
  { key: 'wajaha', label: 'المعيار 1: الوجاهة' },
  { key: 'isti3mal', label: 'المعيار 2: الاستعمال السليم لأدوات المادة' },
  { key: 'insijam', label: 'المعيار 3: الانسجام' },
  { key: 'itqan', label: 'المعيار 4: الإتقان' },
] as const;

export type IntegrationKey = typeof INTEGRATION_CRITERIA[number]['key'];

export interface IntegrationIndicator {
  id: string;
  text: string;
  points: string;
  /** اقتراح مولّد لم يراجعه الأستاذ بعد. */
  aiNeedsReview?: boolean;
}

export interface IntegrationCriterion {
  id: string;
  key: IntegrationKey;
  label: string;
  indicators: IntegrationIndicator[];
}

export interface ResourceRow {
  id: string;
  exerciseLabel: string;
  maqta: string;
  knowledge: string;
  criteria: string;
  maqtaSource: MemoFieldSource;
  knowledgeSource: MemoFieldSource;
  criteriaSource: MemoFieldSource;
}

export interface RepeatedErrorRow {
  id: string;
  exercise: string;
  error: string;
  kind: string;
  learners: string;
  cause: string;
}

export interface RemediationRow {
  id: string;
  objective: string;
  activity: string;
  support: string;
  learners: string;
}

export interface CorrectionMemoData {
  version: 1;
  examType: 'فرض' | 'اختبار';
  /** هل يتضمن التقويم وضعية إدماجية/انطلاقية؟ اختياري في الفرض (نماذج A/B بدون وضعية، C/D بوضعية). */
  hasSituation?: boolean;
  /** هل تعرض الوضعية في بداية الفرض قبل التمارين (النموذجان C وD)؟ */
  situationFirst?: boolean;
  /** تاريخ إجراء الفرض أو الاختبار. */
  examDate?: string;
  /** العلامة الكلية المستهدفة (افتراضياً 20). */
  targetTotal?: number;
  title: string;
  term: string;
  level: string;
  /** الميدان المستهدف في الورقة (يُعبّأ من قاعدة المناهج). */
  midan: string;
  /** الكفاءة الختامية/المستهدفة المرتبطة بالمورد. */
  competence: string;
  midanSource: MemoFieldSource;
  competenceSource: MemoFieldSource;
  schoolName: string;
  directorate: string;
  schoolYear: string;
  teacherName: string;
  duration: string;
  part1DeclaredPoints: string;
  integration: {
    declaredPoints: string;
    criteria: IntegrationCriterion[];
  };
  resources: ResourceRow[];
  exercises: CorrectionExercise[];
  results: { learners: string; above10: string; passRate: string; average: string };
  errors: RepeatedErrorRow[];
  remediation: RemediationRow[];
  notes: string[];
  updatedAt: string;
}

export interface CorrectionSourceMeta {
  field: string;
  source: MemoFieldSource;
  confidence: MemoConfidence;
}

let counter = 0;
/** معرّفات مستقرة عند النسخ، حتى تبقى تعديلات الأستاذ مربوطة بسؤالها. */
export const uid = (prefix = 'cm') => {
  const cryptoApi = (globalThis as any)?.crypto;
  if (cryptoApi?.randomUUID) return `${prefix}-${cryptoApi.randomUUID()}`;
  return `${prefix}-${Date.now().toString(36)}-${(counter += 1).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
};

const emptyQuestion = (number: string): CorrectionQuestion => ({
  id: uid('q'),
  number,
  text: '',
  points: '',
  expected: '',
  source: 'template',
  needsReview: false,
});

export const emptyExercise = (part: 1 | 2, label: string): CorrectionExercise => ({
  id: uid('ex'),
  part,
  label,
  declaredPoints: '',
  maqta: '',
  knowledge: '',
  criteria: '',
  questions: [emptyQuestion('1'), emptyQuestion('2'), emptyQuestion('3')],
  source: 'template',
});

const emptyIndicator = (): IntegrationIndicator => ({ id: uid('ind'), text: '', points: '' });

/** المعيار 4 (الإتقان) سطر واحد في النموذج الرسمي بنقطة واحدة. */
export const ITQAN_INDICATOR_TEXT = 'نظافة الورقة - وضوح الخط – نصائح قيمية اضافية. الإبداع والتميز في الإجابة';
export const ITQAN_POINTS = '1';

const emptyCriterion = (index: number): IntegrationCriterion => ({
  id: uid('crit'),
  key: INTEGRATION_CRITERIA[index].key,
  label: INTEGRATION_CRITERIA[index].label,
  indicators: INTEGRATION_CRITERIA[index].key === 'itqan' ? [emptyIndicator()] : [emptyIndicator(), emptyIndicator(), emptyIndicator()],
});

const isBlankIndicatorList = (indicators: IntegrationIndicator[]): boolean =>
  indicators.every(indicator => !indicator.text.trim() && !indicator.points.trim());



const emptyResource = (exerciseLabel: string): ResourceRow => ({
  id: uid('res'),
  exerciseLabel,
  maqta: '',
  knowledge: '',
  criteria: '',
  maqtaSource: 'template',
  knowledgeSource: 'template',
  criteriaSource: 'template',
});

/**
 * بنية ورقة التقييم: الفرض تمرينان أو ثلاثة تمارين بلا وضعية إدماجية،
 * والاختبار تمرينان ووضعية إدماجية. الاعتماد عليها يمنع ظهور أقسام
 * لا تنتمي لنوع الورقة، ويضبط التنقيط الافتراضي على 20 نقطة.
 */
export interface ExamStructure {
  exercises: number;
  /** توزيع الجزء الأول على التمارين، مثل 6+6 في الاختبار. */
  exercisePoints: number[];
  integration: boolean;
  part1Points: number;
  integrationPoints: number;
  total: number;
}

/** توزيعات التنقيط المعتمدة؛ الأستاذ يستطيع تغييرها يدويًا داخل المذكرة. */
export const EXAM_POINT_PRESETS: Record<'فرض' | 'اختبار', Record<2 | 3, number[]>> = {
  'اختبار': { 2: [6, 6], 3: [6, 6, 8] },
  'فرض': { 2: [10, 10], 3: [7, 7, 6] },
};

const EXERCISE_LABELS = ['التمرين الأول', 'التمرين الثاني', 'التمرين الثالث'];

export const examStructure = (examType: 'فرض' | 'اختبار', exerciseCount = 2): ExamStructure => {
  // الاختبار تمرينان دائمًا + وضعية إدماجية؛ الفرض تمرينان أو ثلاثة.
  const count: 2 | 3 = examType === 'اختبار' ? 2 : (exerciseCount === 3 ? 3 : 2);
  const exercisePoints = EXAM_POINT_PRESETS[examType][count];
  const integrationPoints = examType === 'اختبار' ? 8 : 0;
  return {
    exercises: count,
    exercisePoints,
    integration: integrationPoints > 0,
    part1Points: exercisePoints.reduce((sum, value) => sum + value, 0),
    integrationPoints,
    total: 20,
  };
};

export function createDefaultCorrectionMemo(examType: 'فرض' | 'اختبار' = 'اختبار', exerciseCount = 2): CorrectionMemoData {
  const structure = examStructure(examType, exerciseCount);
  const exercises = structure.exercisePoints.map((points, index) => {
    const exercise = emptyExercise(1, EXERCISE_LABELS[index] || `التمرين ${index + 1}`);
    exercise.declaredPoints = String(points);
    return exercise;
  });
  return {
    version: 1,
    examType,
    title: 'مذكرة التصحيح (الإجابة النموذجية وسلّم التنقيط)',
    term: 'الفصل الأول',
    level: '',
    midan: '',
    competence: '',
    midanSource: 'template',
    competenceSource: 'template',
    schoolName: '',
    directorate: '',
    schoolYear: '',
    teacherName: '',
    duration: '',
    part1DeclaredPoints: String(structure.part1Points),
    integration: {
      declaredPoints: structure.integration ? String(structure.integrationPoints) : '',
      criteria: INTEGRATION_CRITERIA.map((_, index) => emptyCriterion(index)),
    },
    resources: [
      ...exercises.map(exercise => emptyResource(exercise.label)),
      ...(structure.integration ? [emptyResource('الوضعية الإدماجية')] : []),
    ],
    exercises,
    results: { learners: '', above10: '', passRate: '', average: '' },
    errors: [
      { id: uid('err'), exercise: '', error: '', kind: '', learners: '', cause: '' },
      { id: uid('err'), exercise: '', error: '', kind: '', learners: '', cause: '' },
    ],
    remediation: [
      { id: uid('rem'), objective: '', activity: '', support: '', learners: '' },
      { id: uid('rem'), objective: '', activity: '', support: '', learners: '' },
    ],
    notes: ['', '', ''],
    updatedAt: new Date().toISOString(),
  };
}

/** رقم من نص عربي/لاتيني؛ الفراغ يعني غير محدد وليس صفراً. */
/**
 * يطبّق بنية نوع الورقة على مسودة قائمة دون حذف أي عمل كتبه الأستاذ:
 * الفرض يُخفي الوضعية الإدماجية ويجعل الجزء الأول من 20، والاختبار يضمن
 * تمرينين ووضعية إدماجية من 8. القيم التي عدّلها الأستاذ لا تُستبدل.
 */
/** التمرين فارغ إذا لم يحتو أي سؤال؛ النقطة الافتراضية وحدها لا تحفظه. */
const isBlankExercise = (exercise: CorrectionExercise): boolean =>
  exercise.questions.every(question => !question.text.trim() && !question.expected.trim() && !question.points.trim());

export function applyExamStructure(
  data: CorrectionMemoData,
  examType: 'فرض' | 'اختبار',
  exerciseCount?: number
): CorrectionMemoData {
  const next: CorrectionMemoData = structuredClone(data);
  const currentCount = next.exercises.filter(exercise => exercise.part === 1).length || 2;
  const wantedCount = exerciseCount ?? currentCount;
  const previous = examStructure(next.examType, currentCount);
  const structure = examStructure(examType, wantedCount);
  next.examType = examType;

  if (!next.part1DeclaredPoints.trim() || toNumber(next.part1DeclaredPoints) === previous.part1Points) {
    next.part1DeclaredPoints = String(structure.part1Points);
  }
  if (!next.integration.declaredPoints.trim() || toNumber(next.integration.declaredPoints) === previous.integrationPoints) {
    next.integration.declaredPoints = structure.integration ? String(structure.integrationPoints) : '';
  }

  // إضافة التمارين الناقصة بالتسمية والنقطة الافتراضية.
  for (let index = next.exercises.filter(exercise => exercise.part === 1).length; index < structure.exercises; index += 1) {
    const exercise = emptyExercise(1, EXERCISE_LABELS[index] || `التمرين ${index + 1}`);
    exercise.declaredPoints = String(structure.exercisePoints[index] ?? '');
    next.exercises.push(exercise);
    next.resources.push(emptyResource(exercise.label));
  }

  // تقليل العدد لا يحذف إلا التمارين الفارغة، حفاظًا على ما كتبه الأستاذ.
  let partOneCount = next.exercises.filter(exercise => exercise.part === 1).length;
  while (partOneCount > structure.exercises) {
    const last = [...next.exercises].reverse().find(exercise => exercise.part === 1);
    if (!last || !isBlankExercise(last)) break;
    next.exercises = next.exercises.filter(exercise => exercise.id !== last.id);
    next.resources = next.resources.filter(row => row.exerciseLabel !== last.label);
    partOneCount -= 1;
  }

  // ضبط نقطة كل تمرين على التوزيع الجديد فقط إن كانت فارغة أو مطابقة للتوزيع السابق.
  next.exercises.filter(exercise => exercise.part === 1).forEach((exercise, index) => {
    const previousPoints = previous.exercisePoints[index];
    const declared = toNumber(exercise.declaredPoints);
    if (!exercise.declaredPoints.trim() || (previousPoints !== undefined && declared === previousPoints)) {
      const target = structure.exercisePoints[index];
      if (target !== undefined) exercise.declaredPoints = String(target);
    }
  });

  if (structure.integration && !next.resources.some(row => row.exerciseLabel.includes('الإدماجية'))) {
    next.resources.push(emptyResource('الوضعية الإدماجية'));
  }
  if (!structure.integration) {
    next.resources = next.resources.filter(row => !row.exerciseLabel.includes('الإدماجية'));
  }

  next.updatedAt = new Date().toISOString();
  return next;
}

export const toNumber = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const normalized = value
    .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[\u066B]/g, '.')
    .replace(/[\u066C]/g, '')
    .replace(/[^\d.,-]/g, '')
    .replace(',', '.');
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

export const formatPoints = (value: number | null): string =>
  value === null ? '—' : (Number.isInteger(value) ? String(value) : value.toFixed(1));

export const exerciseTotal = (exercise: CorrectionExercise): number => {
  const total = exercise.questions.reduce((sum, question) => sum + (toNumber(question.points) || 0), 0);
  return Math.round(total * 100) / 100;
};

export const criterionTotal = (criterion: IntegrationCriterion): number => {
  const total = criterion.indicators.reduce((sum, indicator) => sum + (toNumber(indicator.points) || 0), 0);
  return Math.round(total * 100) / 100;
};

/** هل الوضعية مفعّلة في هذه الورقة؟ اختيارية في الفرض، ومفعّلة افتراضياً في الاختبار. */
export const hasSituationSection = (data: Pick<CorrectionMemoData, 'examType' | 'hasSituation'>): boolean =>
  typeof data.hasSituation === 'boolean' ? data.hasSituation : data.examType === 'اختبار';

export const hasUnreviewedIntegrationSuggestions = (data: CorrectionMemoData): boolean =>
  hasSituationSection(data) && data.integration.criteria.some(criterion => criterion.indicators.some(indicator => indicator.aiNeedsReview));

export const integrationTotal = (data: CorrectionMemoData): number => {
  if (!hasSituationSection(data)) return 0;
  const total = data.integration.criteria.reduce((sum, criterion) => sum + criterionTotal(criterion), 0);
  return Math.round(total * 100) / 100;
};

export const part1Total = (data: CorrectionMemoData): number => {
  const total = data.exercises.filter(exercise => exercise.part === 1).reduce((sum, exercise) => sum + exerciseTotal(exercise), 0);
  return Math.round(total * 100) / 100;
};

export const overallTotal = (data: CorrectionMemoData): number =>
  Math.round((part1Total(data) + integrationTotal(data)) * 100) / 100;

export interface CorrectionWarning {
  message: string;
  blocking: boolean;
}

/** تحقق من تطابق مجموع سلّم التنقيط مع العلامة النهائية، دون منع الحفظ أو التصدير. */
export function validateCorrectionMemo(data: CorrectionMemoData, expectedTotal = 20): CorrectionWarning[] {
  const warnings: CorrectionWarning[] = [];

  data.exercises.forEach(exercise => {
    const declared = toNumber(exercise.declaredPoints);
    const computed = exerciseTotal(exercise);
    // نقطة معلنة بلا أسئلة منقّطة ليست خطأً؛ القالب الجديد يبقى بلا تنبيهات مانعة.
    if (computed > 0 && declared !== null && computed !== declared) {
      warnings.push({
        message: `${exercise.label}: مجموع الأسئلة ${formatPoints(computed)} ن لا يطابق النقطة المعلنة ${formatPoints(declared)} ن.`,
        blocking: true,
      });
    }
    if (declared === null && computed > 0) {
      warnings.push({ message: `${exercise.label}: النقطة الإجمالية غير محددة.`, blocking: false });
    }
  });

  const showSituation = hasSituationSection(data);
  if (hasUnreviewedIntegrationSuggestions(data)) warnings.push({ message: 'مؤشرات الوضعية المقترحة بالذكاء الاصطناعي تنتظر مراجعة الأستاذ واعتمادها.', blocking: true });
  const declaredPart1 = toNumber(data.part1DeclaredPoints);
  const computedPart1 = part1Total(data);
  if (declaredPart1 !== null && computedPart1 > 0 && declaredPart1 !== computedPart1) {
    warnings.push({
      message: `الجزء الأول: مجموع التمارين ${formatPoints(computedPart1)} ن لا يطابق النقطة المعلنة ${formatPoints(declaredPart1)} ن.`,
      blocking: true,
    });
  }

  const declaredIntegration = toNumber(data.integration.declaredPoints);
  const computedIntegration = integrationTotal(data);
  if (showSituation && declaredIntegration !== null && computedIntegration > 0 && declaredIntegration !== computedIntegration) {
    warnings.push({
      message: `الوضعية الإدماجية: مجموع المعايير ${formatPoints(computedIntegration)} ن لا يطابق النقطة المعلنة ${formatPoints(declaredIntegration)} ن.`,
      blocking: true,
    });
  }

  const targetMax = data.targetTotal && data.targetTotal > 0 ? data.targetTotal : expectedTotal;
  const total = overallTotal(data);
  if (total > 0 && Math.abs(total - targetMax) > 0.001) {
    warnings.push({
      message: `المجموع العام ${formatPoints(total)} ن يختلف عن ${formatPoints(targetMax)} ن. راجع سلّم التنقيط.`,
      blocking: true,
    });
  }

  // التحقق من وجود سؤال محرر بدون تنقيط عندما بدأ الأستاذ بالتنقيط
  if (total > 0) {
    const unscored = data.exercises
      .flatMap(exercise => exercise.questions.map(question => ({ exercise, question })))
      .filter(({ question }) => question.text.trim() && (toNumber(question.points) === null || (toNumber(question.points) ?? 0) <= 0));
    if (unscored.length) {
      warnings.push({
        message: `يوجد ${unscored.length} سؤال بدون تنقيط: ${unscored.slice(0, 4).map(({ exercise, question }) => `${exercise.label}/${question.number}`).join('، ')}.`,
        blocking: true,
      });
    }
  }

  // التحقق من أرقام الأسئلة المكررة داخل نفس التمرين
  data.exercises.forEach(exercise => {
    const seenNums = new Set<string>();
    const dupNums = new Set<string>();
    exercise.questions.forEach(q => {
      if (!q.text.trim() && !q.points.trim()) return;
      const key = q.number.trim();
      if (!key) return;
      if (seenNums.has(key)) dupNums.add(key);
      seenNums.add(key);
    });
    if (dupNums.size > 0) {
      warnings.push({
        message: `${exercise.label}: يوجد تكرار في ترقيم/تنقيط الأسئلة (${Array.from(dupNums).join('، ')}).`,
        blocking: true,
      });
    }
  });

  const unanswered = data.exercises
    .flatMap(exercise => exercise.questions.map(question => ({ exercise, question })))
    .filter(({ question }) => question.text.trim() && !question.expected.trim());
  if (unanswered.length) {
    warnings.push({
      message: `${unanswered.length} سؤالًا بلا عناصر إجابة: ${unanswered.slice(0, 4).map(({ exercise, question }) => `${exercise.label}/${question.number}`).join('، ')}${unanswered.length > 4 ? '…' : ''}`,
      blocking: false,
    });
  }

  return warnings;
}

/** حالة كل خانة مصدرها، لعرض الشارات داخل المحرر. */
export function collectFieldSources(data: CorrectionMemoData): CorrectionSourceMeta[] {
  const meta: CorrectionSourceMeta[] = [];
  const push = (field: string, source: MemoFieldSource) => meta.push({ field, source, confidence: SOURCE_CONFIDENCE[source] });

  push('schoolName', data.schoolName ? 'teacher' : 'template');
  push('directorate', data.directorate ? 'teacher' : 'template');
  push('schoolYear', data.schoolYear ? 'teacher' : 'template');
  push('teacherName', data.teacherName ? 'teacher' : 'template');
  data.exercises.forEach(exercise => {
    exercise.questions.forEach(question => push(`${exercise.label}/${question.number}`, question.source));
  });
  return meta;
}

const LEVEL_LABEL: Record<string, string> = {
  '1am': 'السنة الأولى متوسط',
  '2am': 'السنة الثانية متوسط',
  '3am': 'السنة الثالثة متوسط',
  '4am': 'السنة الرابعة متوسط',
};

export const levelLabel = (level?: string): string => (level ? LEVEL_LABEL[level] || level : '');

const kept = (current: string, next: string | undefined): string => current.trim() ? current : (next || '');

/**
 * تعبئة آلية من بيانات المنصة فقط، دون المساس بأي قيمة أدخلها الأستاذ.
 * لا تُختلق قيمة غير موجودة في الإعدادات أو قاعدة المناهج.
 */
export function fillFromPlatform(
  data: CorrectionMemoData,
  context: { config?: MemoConfig; lesson?: LessonMemo | null; curriculum?: LessonMemo[]; level?: string }
): { data: CorrectionMemoData; filled: string[]; skipped: string[] } {
  const { config, lesson, curriculum = [], level } = context;
  const filled: string[] = [];
  const skipped: string[] = [];
  const next: CorrectionMemoData = structuredClone(data);

  const assign = (key: string, current: string, value: string | undefined | null, apply: (text: string) => void) => {
    const target = (value || '').trim();
    if (!target) { skipped.push(key); return; }
    if (current.trim()) { skipped.push(key); return; }
    apply(target);
    filled.push(key);
  };

  assign('المؤسسة', next.schoolName, config?.schoolName, text => { next.schoolName = text; });
  assign('مديرية التربية', next.directorate, config?.directorate, text => { next.directorate = text; });
  assign('السنة الدراسية', next.schoolYear, config?.schoolYear, text => { next.schoolYear = text; });
  assign('الأستاذ(ة)', next.teacherName, config?.teacherName, text => { next.teacherName = text; });
  assign('المستوى', next.level, levelLabel(lesson?.level || level), text => { next.level = text; });
  assign('الميدان', next.midan, lesson?.midan, text => { next.midan = text; next.midanSource = 'platform'; });
  assign('الكفاءة الختامية', next.competence, lesson?.kafaaKhitamiya, text => { next.competence = text; next.competenceSource = 'platform'; });

  if (lesson) {
    const sameLevel = curriculum.filter(item => item.level === lesson.level);
    const sameMaqta = sameLevel.filter(item => item.maqta === lesson.maqta);
    const criteria = lesson.ma3ayirTaqwim || sameMaqta.map(item => item.ma3ayirTaqwim).filter(Boolean).join(' | ');
    const knowledge = lesson.markaba || lesson.ta3alom || lesson.mawrid;

    const integrationVisible = next.examType === 'اختبار';
    next.resources.forEach((resource, index) => {
      const isIntegrationRow = resource.exerciseLabel.includes('الإدماجية');
      if (!integrationVisible && isIntegrationRow) return;
      if (index >= next.exercises.length + (integrationVisible ? 1 : 0)) return;
      if (!resource.maqta.trim() && lesson.maqta) { resource.maqta = lesson.maqta; resource.maqtaSource = 'platform'; filled.push(`المقطع/${resource.exerciseLabel}`); }
      if (!resource.knowledge.trim() && knowledge) { resource.knowledge = knowledge; resource.knowledgeSource = 'platform'; filled.push(`الموارد المعرفية/${resource.exerciseLabel}`); }
      if (!resource.criteria.trim() && criteria) { resource.criteria = criteria; resource.criteriaSource = 'platform'; filled.push(`المعايير/${resource.exerciseLabel}`); }
    });

    next.exercises.forEach(exercise => {
      if (!exercise.maqta.trim() && lesson.maqta) { exercise.maqta = lesson.maqta; }
      if (!exercise.knowledge.trim() && knowledge) { exercise.knowledge = knowledge; }
      if (!exercise.criteria.trim() && criteria) { exercise.criteria = criteria; }
    });
  } else {
    skipped.push('بيانات المورد الحالي');
  }

  next.updatedAt = new Date().toISOString();
  return { data: next, filled, skipped };
}

const clampString = (value: unknown, max = 4000): string =>
  typeof value === 'string' ? value.slice(0, max) : (typeof value === 'number' ? String(value) : '');

const normalizeSource = (value: unknown): MemoFieldSource =>
  value === 'platform' || value === 'imported' || value === 'ai' || value === 'teacher' || value === 'template' ? value : 'template';

/** استرجاع آمن: يقبل المسودات القديمة أو التالفة دون كسر الواجهة. */
export function normalizeCorrectionMemo(raw: unknown): CorrectionMemoData {
  const base = createDefaultCorrectionMemo();
  if (!raw || typeof raw !== 'object') return base;
  const source = raw as Partial<CorrectionMemoData>;

  const exercises = Array.isArray(source.exercises) && source.exercises.length
    ? source.exercises.slice(0, 12).map((exercise, index) => ({
        id: clampString((exercise as any)?.id, 80) || uid('ex'),
        part: ((exercise as any)?.part === 2 ? 2 : 1) as 1 | 2,
        label: clampString((exercise as any)?.label, 120) || `التمرين ${index + 1}`,
        declaredPoints: clampString((exercise as any)?.declaredPoints, 20),
        maqta: clampString((exercise as any)?.maqta, 300),
        knowledge: clampString((exercise as any)?.knowledge),
        criteria: clampString((exercise as any)?.criteria),
        source: normalizeSource((exercise as any)?.source),
        questions: Array.isArray((exercise as any)?.questions) && (exercise as any).questions.length
          ? (exercise as any).questions.slice(0, 40).map((question: any, qIndex: number) => {
              const rawState = question?.answerState;
              const validState: QuestionAnswerState | undefined =
                rawState === 'found' || rawState === 'partial' || rawState === 'missing' || rawState === 'suggested' || rawState === 'approved'
                  ? rawState
                  : undefined;
              const rubric: GradingRubricItem[] | undefined = Array.isArray(question?.rubric)
                ? question.rubric.slice(0, 20).map((item: any) => ({
                    id: clampString(item?.id, 80) || uid('rub'),
                    element: clampString(item?.element, 2000),
                    points: clampString(item?.points, 20),
                  }))
                : undefined;
              return {
                id: clampString(question?.id, 80) || uid('q'),
                number: clampString(question?.number, 20) || String(qIndex + 1),
                text: clampString(question?.text, 12000),
                points: clampString(question?.points, 20),
                expected: clampString(question?.expected, 16000),
                source: normalizeSource(question?.source),
                needsReview: Boolean(question?.needsReview),
                ...(validState ? { answerState: validState } : {}),
                ...(question?.answerSourceLabel ? { answerSourceLabel: clampString(question.answerSourceLabel, 300) } : {}),
                ...(typeof question?.approved === 'boolean' ? { approved: question.approved } : {}),
                ...(question?.teacherNote ? { teacherNote: clampString(question.teacherNote, 2000) } : {}),
                ...(question?.concept ? { concept: clampString(question.concept, 300) } : {}),
                ...(rubric && rubric.length ? { rubric } : {}),
              };
            })
          : [emptyQuestion('1')],
      }))
    : base.exercises;

  const criteriaSource = Array.isArray(source.integration?.criteria) ? source.integration.criteria : [];
  const criteria = INTEGRATION_CRITERIA.map((definition, index) => {
    const stored = criteriaSource.find(item => item?.key === definition.key) || criteriaSource[index];
    let indicators: IntegrationIndicator[] = Array.isArray(stored?.indicators) && stored.indicators.length
      ? stored.indicators.slice(0, 10).map((indicator: any) => ({
          id: clampString(indicator?.id, 80) || uid('ind'),
          text: clampString(indicator?.text, 1000),
          points: clampString(indicator?.points, 20),
          ...(typeof indicator?.aiNeedsReview === 'boolean' ? { aiNeedsReview: indicator.aiNeedsReview } : {}),
        }))
      : emptyCriterion(index).indicators;
    // مسودات قديمة: سطر الإتقان كان ثلاثة أسطر فارغة؛ النموذج الرسمي سطر واحد.
    if (definition.key === 'itqan' && indicators.length > 1 && isBlankIndicatorList(indicators)) indicators = indicators.slice(0, 1);
    return {
      id: clampString(stored?.id, 80) || uid('crit'),
      key: definition.key,
      label: definition.label,
      indicators,
    };
  });

  const resources = Array.isArray(source.resources) && source.resources.length
    ? source.resources.slice(0, 16).map(resource => ({
        id: clampString(resource?.id, 80) || uid('res'),
        exerciseLabel: clampString(resource?.exerciseLabel, 120),
        maqta: clampString(resource?.maqta, 300),
        knowledge: clampString(resource?.knowledge),
        criteria: clampString(resource?.criteria),
        maqtaSource: normalizeSource(resource?.maqtaSource),
        knowledgeSource: normalizeSource(resource?.knowledgeSource),
        criteriaSource: normalizeSource(resource?.criteriaSource),
      }))
    : base.resources;

  const errors = Array.isArray(source.errors) && source.errors.length
    ? source.errors.slice(0, 30).map(error => ({
        id: clampString(error?.id, 80) || uid('err'),
        exercise: clampString(error?.exercise, 200),
        error: clampString(error?.error, 1000),
        kind: clampString(error?.kind, 60),
        learners: clampString(error?.learners, 60),
        cause: clampString(error?.cause, 1000),
      }))
    : base.errors;

  const remediation = Array.isArray(source.remediation) && source.remediation.length
    ? source.remediation.slice(0, 30).map(row => ({
        id: clampString(row?.id, 80) || uid('rem'),
        objective: clampString(row?.objective, 1000),
        activity: clampString(row?.activity, 1000),
        support: clampString(row?.support, 600),
        learners: clampString(row?.learners, 200),
      }))
    : base.remediation;

  const notes = Array.isArray(source.notes) && source.notes.length
    ? source.notes.slice(0, 6).map(note => clampString(note, 600))
    : base.notes;

  return {
    version: 1,
    examType: source.examType === 'اختبار' ? 'اختبار' : 'فرض',
    ...(typeof source.hasSituation === 'boolean' ? { hasSituation: source.hasSituation } : {}),
    ...(typeof source.situationFirst === 'boolean' ? { situationFirst: source.situationFirst } : {}),
    ...(source.examDate ? { examDate: clampString(source.examDate, 40) } : {}),
    ...(typeof source.targetTotal === 'number' && Number.isFinite(source.targetTotal) ? { targetTotal: source.targetTotal } : {}),
    title: clampString(source.title, 200) || base.title,
    term: clampString(source.term, 60) || base.term,
    level: clampString(source.level, 80),
    midan: clampString(source.midan, 300),
    competence: clampString(source.competence, 800),
    midanSource: normalizeSource(source.midanSource),
    competenceSource: normalizeSource(source.competenceSource),
    schoolName: clampString(source.schoolName, 200),
    directorate: clampString(source.directorate, 200),
    schoolYear: clampString(source.schoolYear, 60),
    teacherName: clampString(source.teacherName, 200),
    duration: clampString(source.duration, 60),
    part1DeclaredPoints: clampString(source.part1DeclaredPoints, 20) || base.part1DeclaredPoints,
    integration: {
      declaredPoints: clampString(source.integration?.declaredPoints, 20) || base.integration.declaredPoints,
      criteria,
    },
    resources,
    exercises,
    results: {
      learners: clampString(source.results?.learners, 60),
      above10: clampString(source.results?.above10, 60),
      passRate: clampString(source.results?.passRate, 60),
      average: clampString(source.results?.average, 60),
    },
    errors,
    remediation,
    notes,
    updatedAt: clampString(source.updatedAt, 40) || new Date().toISOString(),
  };
}

/** خيارات عرض الترويسة مع قيم بديلة بصرية فقط، لا تُحفظ ولا تُعتبر بيانات. */
export const displayValue = (value: string, fallback = '................'): string => value.trim() || fallback;

export { kept as keepFilledValue };
