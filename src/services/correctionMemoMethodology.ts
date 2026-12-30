import type { CorrectionMemoData } from './correctionMemoModel';
import {
  addCorrectionMemoReference,
  listCorrectionMemoReferences,
  type CorrectionMemoReference,
} from './correctionMemoReferenceLibrary';

export type CorrectionMemoMethodTopic =
  | 'answers-scoring'
  | 'curriculum-mapping'
  | 'criteria-indicators'
  | 'integration-situation'
  | 'results-analysis'
  | 'recurring-errors'
  | 'remediation'
  | 'class-comparison'
  | 'professional-layout';

export const CORRECTION_MEMO_METHOD_TOPICS: Array<{ id: CorrectionMemoMethodTopic; label: string; guidance: string }> = [
  { id: 'answers-scoring', label: 'الإجابة النموذجية وسلم التنقيط', guidance: 'حلّل المطلوب في كل سؤال أولًا، ثم اكتب عناصر إجابة علمية واضحة واربط كل عنصر بعلامته الجزئية. يجب أن يساوي مجموع العناصر نقطة السؤال، ومجموع الأسئلة نقطة التمرين، ومجموع الأقسام العلامة المستهدفة. ميّز الإجابة المقبولة عن البدائل العلمية الصحيحة، ولا تمنح نقاطًا لمحتوى غير مقروء أو غير متوفر.' },
  { id: 'curriculum-mapping', label: 'ربط الأسئلة بالتعلم', guidance: 'اربط كل تمرين أو سؤال بالميدان والمقطع والموارد المعرفية التي يقيسها اعتمادًا على نص السؤال والمنهاج المتاح. سجّل الربط على مستوى التمرين عند تعذر الفصل بين أسئلته، واترك المطابقة غير المؤكدة للمراجعة بدل تعميم مورد واحد على الورقة.' },
  { id: 'criteria-indicators', label: 'المعايير والمؤشرات', guidance: 'حوّل كل معيار إلى مؤشرات أداء قابلة للملاحظة ومتصلة مباشرة بالمطلوب. تجنب العناوين العامة وحدها، وميّز بين صحة المعرفة، وتوظيف السند/الأدوات، والاستدلال والانسجام، والإتقان. لا تكرر المؤشر ولا تفرض عددًا ثابتًا من المؤشرات.' },
  { id: 'integration-situation', label: 'الوضعية الإدماجية', guidance: 'اقرأ التعليمة والسندات المتاحة قبل بناء شبكة التصحيح. وزّع العلامة بين إنجاز المطلوب (الوجاهة)، وتوظيف الأدلة والمكتسبات، وترابط التفسير أو الحل (الانسجام)، ثم الإتقان. اربط كل عنصر بسند أو معرفة يمكن التحقق منها، ولا تدّع قراءة سند غائب ولا تقوّم مظهر ورقة لم تُقدّم.' },
  { id: 'results-analysis', label: 'تحليل النتائج الإحصائية', guidance: 'استخدم علامات التلاميذ الفعلية فقط، واحسب عدد المسجلين والممتحنين والمتغيبين إن توفرت، وعدد ونسبة من بلغوا عتبة النجاح المحددة، والمتوسط والوسيط والحدين الأعلى والأدنى. اذكر المقام والعتبة بوضوح، وتحقق من اتساق المجاميع والنسب؛ إذا غابت العلامات فاترك التحليل فارغًا ولا تنشئ أرقامًا.' },
  { id: 'recurring-errors', label: 'الأخطاء والصعوبات', guidance: 'استخرج الخطأ المتكرر من إجابات فعلية أو بيانات سؤال/فوج متاحة، واربطه بالسؤال أو المورد ونوع الصعوبة (معرفية، منهجية، تعبيرية أو غيرها). لا تحول ضعف المعدل وحده إلى خطأ مفترض، وميّز الملاحظة المرصودة عن تفسير سببها المحتمل.' },
  { id: 'remediation', label: 'المعالجة البيداغوجية', guidance: 'اجعل كل معالجة استجابة مباشرة لخطأ مرصود: هدف تعلم محدد، نشاط قصير قابل للتنفيذ، سند أو وسيلة مناسبة، والفئة المعنية ومؤشر تحقق لاحق. لا تقترح معالجة عامة منفصلة عن الصعوبة، ولا تسجل نشاطًا منجزًا إذا كان مجرد اقتراح.' },
  { id: 'class-comparison', label: 'المقارنة بين الأقسام', guidance: 'أنشئ جدول مقارنة فقط عند توفر بيانات متجانسة للأقسام (الفترة والاختبار والعتبة والمقام). أظهر العدد والمعدل ونسبة النجاح والوسيط والمدى أو المؤشر المتاح، وتجنب المقارنة المضللة بين مجموعات مختلفة أو استكمال الخانات بالتخمين.' },
  { id: 'professional-layout', label: 'تنظيم وإخراج المذكرة', guidance: 'رتّب المذكرة بحسب الحاجة: بيانات التعريف، خريطة التمرين/المورد/المعيار، الإجابة وسلم التنقيط، شبكة الوضعية عند وجودها، نتائج الأفواج عند توفرها، ثم الأخطاء والمعالجة والتوقيعات عند الحاجة. اجعل الجداول مقروءة ومجموع العلامات ظاهرًا، واحذف الأقسام التي لا تنطبق بدل إنشاء صفحات أو جداول فارغة.' },
];

export const BUILT_IN_CORRECTION_MEMO_REFERENCE = {
  id: 'built-in-correction-memo-methodology-v1',
  title: 'منهجية مستخلصة من نموذج «مذكرة التصحيح بدون ألوان» (6 صفحات)',
  pageCount: 6,
  topics: CORRECTION_MEMO_METHOD_TOPICS.map(topic => topic.id),
  note: 'مرجع منهجي فقط؛ لا تُستعار منه إجابات الاختبار أو أسماء الأقسام أو العلامات أو النتائج.',
} as const;

const TOPIC_MATCHERS: Record<CorrectionMemoMethodTopic, RegExp> = {
  'answers-scoring': /الإجابة النموذجية|العلامة الجزئية|سلم التنقيط|سلم التّنقيط|عناصر الإجابة|المجموع/,
  'curriculum-mapping': /المقطع التعلمي|المورد المعرفي|الموارد المعرفية|الكفاءة الختامية|الميدان/,
  'criteria-indicators': /معايير التقويم|معايير ومؤشرات|مؤشرات التصحيح|مؤشر التصحيح/,
  'integration-situation': /الوضعية الإدماجية|الوجاهة|الاستعمال السليم لأدوات المادة/,
  'results-analysis': /نتائج الفوج|إحصائيات التقويم|نسبة النجاح|معدل القسم/,
  'recurring-errors': /الأخطاء المتكررة|الخطأ المتكرر|الصعوبات المرصودة/,
  remediation: /المعالجة البيداغوجية|خطة المعالجة|النشاط العلاجي/,
  'class-comparison': /جدول إحصائي مقارن|مقارنة الأقسام|الأفواج التربوية/,
  'professional-layout': /ملاحظات خاصة بالتصحيح|الإمضاء|السنة الدراسية|الأستاذ المصحح/,
};

const normalize = (text: string) => text
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .toLowerCase();

export function inferCorrectionMemoMethodTopics(text: string): CorrectionMemoMethodTopic[] {
  const normalized = normalize(text);
  const compact = normalized.replace(/\s+/g, '');
  return CORRECTION_MEMO_METHOD_TOPICS
    .filter(topic => {
      const matcher = TOPIC_MATCHERS[topic.id];
      const compactMatcher = new RegExp(matcher.source.replace(/\s+/g, ''), matcher.flags);
      return matcher.test(normalized) || compactMatcher.test(compact);
    })
    .map(topic => topic.id);
}

export interface CorrectionMemoReferenceMetadata {
  name: string;
  text: string;
  pageCount?: number;
  extractionMethod?: string;
  notes?: string[];
}

/** Store only extracted text and structural topics; no original exam data is copied into generated memos. */
export async function learnCorrectionMemoReference(input: CorrectionMemoReferenceMetadata): Promise<CorrectionMemoReference> {
  const topics = inferCorrectionMemoMethodTopics(input.text);
  return addCorrectionMemoReference({
    title: input.name,
    text: input.text,
    pageCount: input.pageCount,
    extractionMethod: input.extractionMethod,
    extractionNotes: input.notes || [],
    topics,
  });
}

export async function buildCorrectionMemoMethodologyContext(
  queryText: string,
  options: { limit?: number; memo?: CorrectionMemoData } = {},
): Promise<string> {
  const inferred = inferCorrectionMemoMethodTopics(queryText);
  const selectedTopics = new Set<CorrectionMemoMethodTopic>(inferred);
  if (options.memo) {
    if (options.memo.examType === 'اختبار' || options.memo.hasSituation) selectedTopics.add('integration-situation');
    if (options.memo.results.learners || options.memo.results.average || options.memo.results.passRate) selectedTopics.add('results-analysis');
    if (options.memo.errors.some(row => row.error.trim())) selectedTopics.add('recurring-errors');
    if (options.memo.remediation.some(row => row.objective.trim() || row.activity.trim())) selectedTopics.add('remediation');
    if (options.memo.exercises.some(exercise => exercise.questions.some(question => question.text.trim()))) {
      selectedTopics.add('answers-scoring');
      selectedTopics.add('curriculum-mapping');
    }
  }
  selectedTopics.add('professional-layout');

  let references: CorrectionMemoReference[] = [];
  try {
    references = await listCorrectionMemoReferences();
  } catch {
    // The built-in methodology remains available when browser storage is unavailable.
  }
  const limit = Math.max(0, options.limit ?? 5);
  const selected = references
    .map(reference => ({
      reference,
      score: reference.topics.length
        ? reference.topics.reduce((score, topic) => score + (selectedTopics.has(topic) ? 1 : 0), 0)
        : 0.1,
    }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score || b.reference.createdAt.localeCompare(a.reference.createdAt))
    .slice(0, limit);

  const methodNotes = CORRECTION_MEMO_METHOD_TOPICS
    .filter(topic => selectedTopics.has(topic.id))
    .map(topic => `- ${topic.label}: ${topic.guidance}`);
  const matchedTopicLabels = [...new Set(selected.flatMap(({ reference }) => reference.topics)
    .filter(topic => selectedTopics.has(topic))
    .map(topic => CORRECTION_MEMO_METHOD_TOPICS.find(item => item.id === topic)?.label)
    .filter((label): label is string => Boolean(label)))];
  return [
    'منهجية عامة مولّدة من خبرة المنصة، استئناسًا بنموذج مرجعي لا نسخه. هذه التوجيهات ليست مصدرًا للإجابات العلمية أو العلامات أو نتائج فوج جديد.',
    ...methodNotes,
    selected.length
      ? `توجد ${selected.length} مراجع مرفوعة مصنفة منهجيًا في الموضوعات ذات الصلة: ${matchedTopicLabels.join('، ') || 'تنظيم المذكرة'}. استخدمها كدليل على اختيار المنهجية فقط؛ لا تدخل أسماء الملفات أو نصوصها أو إجاباتها أو علامات ونتائج الأفواج السابقة في الإجابة.`
      : 'لا توجد وثيقة مرفوعة ذات صلة؛ استعمل المنهجية العامة أعلاه فقط.',
    'استخرج حقائق الورقة الجديدة من نصها ومصادر المنهاج المرتبطة بها، واستخرج النتائج والأخطاء من بيانات تلاميذها فقط. ميّز بوضوح بين المرصود والمستنتج والمقترح، واترك ما لا تدعمه المعطيات فارغًا للمراجعة.',
  ].join('\n');
}

export function correctionMemoMethodologyChecklist(memo: CorrectionMemoData): string[] {
  const checks: string[] = [];
  const exercises = memo.exercises.filter(exercise => exercise.questions.some(question => question.text.trim()));
  if (!exercises.length) checks.push('حلّل نص الاختبار وحدد أسئلته قبل إنشاء الإجابات وسلم التنقيط.');
  else {
    checks.push('راجع ارتباط كل سؤال بمورد/مقطع مناسب، وتأكد من أن توزيع النقاط يطابق علامة السؤال والتمرين.');
    if (exercises.some(exercise => !exercise.maqta.trim() || !exercise.knowledge.trim())) checks.push('بعض روابط المقطع أو المورد غير محددة؛ استخدم المنهاج أو اطلب مراجعة الأستاذ بدل التخمين.');
  }
  if (memo.examType === 'اختبار' || memo.hasSituation) checks.push('إذا وُجدت وضعية إدماجية، اربط مؤشرات شبكتها بالتعليمة والسندات والموارد المتاحة.');
  const hasScores = Boolean(memo.results.learners || memo.results.average || memo.results.passRate);
  if (!hasScores) checks.push('لا تتوفر نتائج تلاميذ؛ لا تنشئ متوسطًا أو نسبة نجاح أو أخطاء متكررة افتراضية.');
  if (!memo.errors.some(row => row.error.trim())) checks.push('لا تسجل أخطاء متكررة إلا مما ظهر في إجابات التلاميذ أو تحليلهم الفعلي.');
  if (memo.errors.some(row => row.error.trim()) && !memo.remediation.some(row => row.objective.trim() && row.activity.trim())) {
    checks.push('اربط كل خطأ مرصود بهدف ونشاط معالجة ومؤشر تحقق مناسب.');
  }
  return checks;
}

export function referenceTopicLabels(topics: CorrectionMemoMethodTopic[]): string[] {
  return topics.map(id => CORRECTION_MEMO_METHOD_TOPICS.find(topic => topic.id === id)?.label || id);
}

export type { CorrectionMemoReference };
