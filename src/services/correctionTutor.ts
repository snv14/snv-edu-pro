import type { CorrectionMemoData } from './correctionMemoModel';

/**
 * «مراجعة التصحيح مع التلميذ»: أستاذ افتراضي يرافق التلميذ في فهم تصحيح الفرض أو الاختبار.
 *
 * القواعد التربوية:
 * 1. يُطلب جواب التلميذ أولًا قبل كشف أي شيء.
 * 2. جواب صحيح أو قريب: ثناء قصير + لماذا هو صحيح (من الإجابة النموذجية).
 * 3. جواب خاطئ أو ناقص: تلميح بسؤال موجّه (سقراطي) أولًا، ثم شرح مبسط إذا بقي التعثر.
 * 4. سؤال واحد في كل مرة، وملخص للفكرة المفتاحية في نهاية كل تمرين.
 * 5. فصحى مبسطة أو دارجة جزائرية حسب اختيار التلميذ.
 * 6. بعد تكرار الخطأ: إعادة الشرح بأبسط طريقة مع مثال من الحياة اليومية.
 * 7. لا تُعرض العلامات أرقامًا خامًا؛ تُربط بأهمية الفكرة.
 *
 * محرك محلي بلا مزوّد خارجي: يعمل على الاستضافة الثابتة ويقارن جواب التلميذ بعناصر الإجابة النموذجية.
 */

export type TutorLanguage = 'fusha' | 'darija';

export interface TutorStep {
  id: string;
  exerciseIndex: number;
  exerciseLabel: string;
  kind: 'question' | 'situation';
  /** ما يُعرض للتلميذ عند السؤال. */
  prompt: string;
  /** عناصر الإجابة النموذجية (كل عنصر فكرة). */
  elements: string[];
  /** تلميح منهجي من الورقة (مثل: استغلال السند 01 و03). */
  methodHint?: string;
  /** وزن الفكرة دون أرقام: أساسية / مهمة / صغيرة. */
  weight: 'major' | 'medium' | 'minor';
}

export interface TutorMessage {
  role: 'tutor' | 'student';
  text: string;
  tone?: 'praise' | 'hint' | 'explain' | 'summary' | 'question' | 'info';
}

export interface TutorSession {
  steps: TutorStep[];
  index: number;
  attempts: number;
  /** عدد الأسئلة المتتالية التي احتاج فيها التلميذ إلى الشرح الكامل. */
  struggles: number;
  phase: 'ask' | 'next' | 'done';
  language: TutorLanguage;
  messages: TutorMessage[];
  /** عناصر الإجابة التي ذكرها التلميذ في محاولاته على السؤال الحالي. */
  covered: string[];
  /** نتيجة كل خطوة (للملخص النهائي): ممتاز / بمساعدة / بالشرح. */
  results: Record<string, 'solo' | 'hinted' | 'explained'>;
}

/* ───────────────────────── معالجة النص العربي ───────────────────────── */

export function normalizeArabicWord(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
}

const STOP = new Set([
  'في', 'من', 'الى', 'الي', 'على', 'علي', 'عن', 'مع', 'هو', 'هي', 'هم', 'ان', 'او', 'ثم', 'التي', 'الذي', 'الذين', 'هذا', 'هذه', 'ذلك', 'تلك',
  'لانه', 'لانها', 'لان', 'لكي', 'كي', 'حتي', 'قد', 'كل', 'بعض', 'عند', 'بين', 'لها', 'له', 'لهم', 'يكون', 'تكون', 'كان', 'كانت', 'ايضا', 'اي', 'ما', 'ماذا',
  'لا', 'لم', 'لن', 'نعم', 'او', 'ام', 'بل', 'اذا', 'اذ', 'حيث', 'وهي', 'وهو', 'فهو', 'فهي', 'بها', 'به', 'فيها', 'فيه', 'منها', 'منه', 'عليها', 'عليه',
  'يحتاج', 'يحتاجها', 'يحتاجه', 'تحتاج', 'حاله', 'نوع', 'ان', 'يجب', 'اعتمد', 'لغياب', 'غياب', 'استنتج', 'نستنتج', 'التفسير', 'النتيجه', 'السبب',
  'the', 'and', 'of',
]);

/** جذع تقريبي: حذف أدوات التعريف والعطف والجر واللواحق الشائعة. */
export function stemArabic(word: string): string {
  let w = normalizeArabicWord(word).replace(/[^\u0621-\u064Aa-z0-9]/g, '');
  for (const prefix of ['وال', 'بال', 'فال', 'كال', 'لل', 'ال']) {
    if (w.startsWith(prefix) && w.length - prefix.length >= 3) { w = w.slice(prefix.length); break; }
  }
  if (/^[وفب]/.test(w) && w.length >= 5) w = w.slice(1);
  for (const suffix of ['يات', 'ات', 'ون', 'ين', 'ان', 'ها', 'هم', 'ه', 'ي']) {
    if (w.endsWith(suffix) && w.length - suffix.length >= 3) { w = w.slice(0, -suffix.length); break; }
  }
  return w;
}

/** مرادفات شائعة في أجوبة تلاميذ المتوسط (العلوم الطبيعية). */
const SYNONYMS: string[][] = [
  ['بروتين', 'بروتيد', 'لحوم', 'لحم', 'بيض', 'اغذيه بناء', 'بناء'],
  ['غلوسيد', 'سكر', 'سكريات', 'نشويات', 'نشا', 'خبز'],
  ['دسم', 'دهن', 'دهون', 'زيت', 'زبد', 'ليبيد'],
  ['طاق', 'طاقه', 'قوه', 'نشاط'],
  ['نمو', 'يكبر', 'كبر', 'ينمو', 'تنمو'],
  ['عمر', 'سن'],
  ['جنس', 'ذكر', 'انث', 'ولد', 'بنت'],
  ['مناخ', 'مناخي', 'طقس', 'برد', 'حرار', 'فصل'],
  ['ضوء', 'شمس', 'نور', 'اضاء'],
  ['ماء', 'مياه', 'سقي'],
  ['ملح', 'املاح', 'اسمد', 'سماد'],
  ['محلول', 'محاليل'],
  ['كربون', 'co2', 'غاز'],
  ['ذبول', 'يذبل', 'ذبل'],
  ['موت', 'يموت', 'تموت', 'ميت'],
  ['بوتاسيوم', 'k'],
  ['تركيز', 'نسب', 'كمي', 'مقدار', 'جرع'],
  ['مفرط', 'بكثر', 'كثير', 'زياد', 'زائد'],
  ['نقص', 'قل', 'قليل', 'ناقص', 'فقر', 'غياب'],
  ['طبيعي', 'عضوي', 'روث', 'كمبوست'],
  ['صيان', 'راح', 'محافظ'],
];

const SYNONYM_INDEX = new Map<string, number>();
SYNONYMS.forEach((group, index) => group.forEach(word => SYNONYM_INDEX.set(stemArabic(word), index)));

const groupOf = (stem: string): number | undefined => {
  if (SYNONYM_INDEX.has(stem)) return SYNONYM_INDEX.get(stem);
  for (const [key, value] of SYNONYM_INDEX) {
    if (key.length >= 3 && stem.length >= 3 && (stem.startsWith(key) || key.startsWith(stem))) return value;
  }
  return undefined;
};

export function contentStems(text: string): string[] {
  const stems = String(text || '')
    .split(/[\s،,؛;:.!?؟()«»"'\-–—/|]+/)
    .map(word => word.trim())
    .filter(Boolean)
    .filter(word => !STOP.has(normalizeArabicWord(word)) && !STOP.has(normalizeArabicWord(word).replace(/^[وفب]/, '')))
    .map(stemArabic)
    .filter(stem => stem.length >= 2 && !/^[0-9]+$/.test(stem) && !STOP.has(stem));
  return Array.from(new Set(stems));
}

const stemsMatch = (a: string, b: string): boolean => {
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) return true;
  const ga = groupOf(a);
  return ga !== undefined && ga === groupOf(b);
};

/* ───────────────────────── تقييم الجواب ───────────────────────── */

export interface AnswerEvaluation {
  verdict: 'correct' | 'partial' | 'wrong' | 'unknown';
  covered: string[];
  missing: string[];
  ratio: number;
}

const IDK = /^(?:لا\s*اعرف|لا\s*أعرف|ما\s*نعرفش|منعرفش|ماعرفتش|ما\s*عرفتش|لا\s*ادري|لا\s*أدري|\?+|؟+|ساعدني|تلميح|مساعده|مساعدة|عاوني)$/;

/** جواب طويل العناصر (جدول نتائج…) يُعد صحيحًا بنصف الأفكار؛ وإلا بثلاثة أرباعها. */
const verdictFor = (ratio: number, total: number): AnswerEvaluation['verdict'] =>
  ratio >= (total > 5 ? 0.5 : 0.75) ? 'correct' : ratio > 0 ? 'partial' : 'wrong';

export function evaluateAnswer(answer: string, step: TutorStep): AnswerEvaluation {
  const clean = String(answer || '').trim();
  if (!clean || IDK.test(normalizeArabicWord(clean).replace(/\s+/g, ' ')) || IDK.test(clean)) {
    return { verdict: 'unknown', covered: [], missing: step.elements, ratio: 0 };
  }
  const answerStems = contentStems(clean);
  const covered: string[] = [];
  const missing: string[] = [];
  let total = 0;
  for (const element of step.elements) {
    const stems = contentStems(element);
    if (!stems.length) continue;
    total += 1;
    const hits = stems.filter(stem => answerStems.some(candidate => stemsMatch(stem, candidate))).length;
    const needed = stems.length <= 2 ? 1 : Math.max(1, Math.ceil(stems.length * 0.34));
    (hits >= needed ? covered : missing).push(element);
  }
  const ratio = total ? covered.length / total : 0;
  return { verdict: verdictFor(ratio, total), covered, missing, ratio };
}

/* ───────────────────────── بناء الخطوات من مذكرة التصحيح ───────────────────────── */

/** عنصر الإجابة: سطر، أو بنود قائمة مفصولة بفواصل («العمر، النشاط، الجنس…»). */
export function splitElements(expected: string): string[] {
  const lines = String(expected || '').split('\n').map(line => line.replace(/^[-–•*]\s*/, '').trim()).filter(Boolean);
  const out: string[] = [];
  for (const line of lines) {
    const parts = line.split(/\s*[،,]\s*/).map(part => part.trim()).filter(Boolean);
    if (parts.length >= 3 && parts.every(part => part.split(/\s+/).length <= 4)) out.push(...parts);
    else out.push(line);
  }
  return out;
}

const weightOf = (points: number): TutorStep['weight'] => (points >= 2 ? 'major' : points >= 1 || points <= 0 ? 'medium' : 'minor');

const VERB_TO_IMPERATIVE: Record<string, string> = {
  'يحدد': 'حدّد', 'يفسر': 'فسّر', 'يقترح': 'اقترح', 'يستخرج': 'استخرج', 'يقدم': 'قدّم', 'يبين': 'بيّن', 'يشرح': 'اشرح',
  'يذكر': 'اذكر', 'يعلل': 'علّل', 'يستنتج': 'استنتج', 'يصنف': 'صنّف', 'يقارن': 'قارن', 'يكتب': 'اكتب', 'يرسم': 'ارسم', 'يوضح': 'وضّح',
};

/** «ان يحدد المشكلة…» ← «حدّد المشكلة…». */
export function toInstruction(text: string): string {
  const clean = text.replace(/^التعليمة\s*[0-9]+\s*[:：]\s*/, '').trim().replace(/^[أا]ن\s+/, '');
  for (const [verb, imperative] of Object.entries(VERB_TO_IMPERATIVE)) {
    if (!clean.startsWith(verb)) continue;
    // PDF قد يلصق الفعل بما بعده: «يحدداملشكلة» ← «حدّد المشكلة».
    const rest = clean.slice(verb.length).replace(/^امل(?=[\u0621-\u064A])/, 'الم').trim();
    return `${imperative} ${rest}`.trim();
  }
  return clean;
}

/** عنوان التمرين دون اسم الملف ولا العلامة (لا تُعرض الأرقام الخام للتلميذ). */
export function cleanExerciseLabel(label: string, index: number): string {
  const clean = String(label || '').split(' — ')[0]
    .replace(/\(?\s*[0-9]+(?:[.,][0-9]+)?\s*(?:نقاط|نقطة|ن)\s*\)?/g, '')
    .replace(/[:：]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const withoutNumber = /التمرين\s+(?:الأول|الاول|الثاني|الثالث|الرابع|الخامس|السادس)/.test(clean) ? clean.replace(/\s+[0-9]+$/, '') : clean;
  return withoutNumber || `التمرين ${ORDINAL_LABEL[index] || index + 1}`;
}

const toNumberLoose = (value: string): number => {
  const parsed = Number(String(value || '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : 0;
};

const ORDINAL_LABEL = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'];

export function buildTutorSteps(data: CorrectionMemoData): TutorStep[] {
  const steps: TutorStep[] = [];
  const plain = data.exercises.filter(exercise => exercise.part === 1);
  plain.forEach((exercise, exerciseIndex) => {
    const label = cleanExerciseLabel(exercise.label, exerciseIndex);
    exercise.questions.forEach((question, questionIndex) => {
      const elements = splitElements(question.expected);
      if (!elements.length) return;
      const number = question.number || String(questionIndex + 1);
      steps.push({
        id: question.id || `${exerciseIndex}-${questionIndex}`,
        exerciseIndex,
        exerciseLabel: label,
        kind: 'question',
        prompt: question.text?.trim()
          ? `${label} — السؤال ${number}: ${question.text.trim()}`
          : `${label} — السؤال ${number} (ارجع إلى ورقة الاختبار واقرأ السؤال ${number}).`,
        elements,
        weight: weightOf(toNumberLoose(question.points)),
      });
    });
  });

  // الوضعية الإدماجية: «التعليمة n» تجمع مؤشرات الوجاهة (المطلوب) والأدوات (المنهجية) والانسجام (الإجابة).
  const criteria = data.integration?.criteria || [];
  const byInstruction = new Map<string, { wajaha?: string; tools?: string; coherence?: string; points: number }>();
  const keyOf = (text: string, slot: number): string => text.match(/^التعليمة\s*([0-9]+)/)?.[1] || String(slot + 1);
  const field = ['wajaha', 'tools', 'coherence'] as const;
  criteria.slice(0, 3).forEach((criterion, criterionIndex) => {
    criterion.indicators.forEach((indicator, slot) => {
      if (!indicator.text.trim()) return;
      const key = keyOf(indicator.text, slot);
      const entry = byInstruction.get(key) || { points: 0 };
      entry[field[criterionIndex]] = indicator.text.replace(/^التعليمة\s*[0-9]+\s*[:：]\s*/, '').trim();
      entry.points += toNumberLoose(indicator.points);
      byInstruction.set(key, entry);
    });
  });
  const situationIndex = plain.length;
  for (const [key, entry] of Array.from(byInstruction.entries()).sort((a, b) => Number(a[0]) - Number(b[0]))) {
    const elements = splitElements(entry.coherence || '');
    if (!elements.length) continue;
    steps.push({
      id: `situation-${key}`,
      exerciseIndex: situationIndex,
      exerciseLabel: 'الوضعية الإدماجية',
      kind: 'situation',
      prompt: `الوضعية الإدماجية — التعليمة ${key}: ${entry.wajaha ? toInstruction(entry.wajaha) : 'ارجع إلى نص الوضعية واقرأ التعليمة.'}`,
      elements,
      methodHint: entry.tools,
      weight: weightOf(entry.points),
    });
  }
  return steps;
}

/* ───────────────────────── تلميحات وأمثلة ───────────────────────── */

interface Bank { stems: string[]; fusha: string; darija: string }

/** أسئلة موجّهة حسب الفكرة الناقصة. */
const SOCRATIC: Bank[] = [
  { stems: ['راتب'], fusha: 'فكّر في كل شخص: الطفل يكبر، والرياضي يبذل جهدًا كبيرًا، والبالغ في راحة. ما اسم الراتب الذي يناسب كل حالة؟', darija: 'خمّم في كل واحد: الطفل راهو يكبر، الرياضي يدير جهد كبير، والكبير راهو مريّح. واش هو الراتب اللي يليق لكل واحد؟' },
  { stems: ['بروتين', 'نمو', 'بناء'], fusha: 'جسم الطفل يكبر كل يوم. من أي مادة يبني عضلاته وعظامه الجديدة؟', darija: 'جسم الطفل راهو يكبر كل نهار. واش يستعمل باش يبني عضلاته وعظامه الجداد؟' },
  { stems: ['طاق', 'غلوسيد', 'دسم', 'رياضي', 'نشاط'], fusha: 'الرياضي يجري ويتعب كثيرًا. ماذا يحتاج جسمه ليستمر في الحركة؟', darija: 'الرياضي يجري ويعيا بزاف. واش يحتاج بدنه باش يقدر يكمل يتحرك؟' },
  { stems: ['صيان', 'راح', 'بالغ'], fusha: 'رجل بالغ توقف عن النمو ولا يقوم بجهد كبير. هل يحتاج غذاءً للبناء أم فقط للمحافظة على جسمه؟', darija: 'راجل كبير ما بقاش يكبر وما يديرش جهد كبير. يحتاج ماكلة باش يبني ولا غير باش يحافظ على بدنه؟' },
  { stems: ['عمر'], fusha: 'هل يأكل الرضيع مثل جدّه؟ ما الذي يختلف بينهما؟', darija: 'البيبي ياكل كيما جدّو؟ واش اللي يفرق بيناتهم؟' },
  { stems: ['جنس'], fusha: 'هل يحتاج الولد والبنت في سن المراهقة الكمية نفسها دائمًا؟', darija: 'الطفل والطفلة في المراهقة يحتاجو نفس الكمية ديما؟' },
  { stems: ['جسم', 'حال'], fusha: 'فكّر في المريض أو المرأة الحامل: هل يتغير ما يحتاجه الجسم؟', darija: 'خمّم في المريض ولا المرا اللي حاملة: الجسم يتبدل واش يحتاج؟' },
  { stems: ['مناخ'], fusha: 'هل نأكل في الشتاء البارد مثل ما نأكل في الصيف الحار؟', darija: 'في الشتا والبرد ناكلو كيما في الصيف والسخانة؟' },
  { stems: ['ضوء'], fusha: 'ماذا يحدث لنبتة نضعها أيامًا في خزانة مظلمة؟', darija: 'واش يصرا لنبتة نحطوها أيام في بلاصة ظلام؟' },
  { stems: ['ملح', 'معدن', 'محلول', 'ماء'], fusha: 'النبتة لا تأكل مثلنا. ماذا تمتص جذورها من التربة؟', darija: 'النبتة ما تاكلش كيفنا. واش تمص العروق تاعها من التراب؟' },
  { stems: ['كربون', 'كلس'], fusha: 'ماء الكلس يمتص غازًا معينًا من الهواء. أي غاز تحتاجه الورقة الخضراء؟', darija: 'ماء الجير يشرب واحد الغاز من الهوا. شمن غاز تحتاجو الورقة الخضرا؟' },
  { stems: ['بوتاسيوم', 'نقص'], fusha: 'قارن ما في التربة مع ما تحتاجه النبتة في السندات: أي عنصر ناقص؟', darija: 'قارن واش كاين في التراب مع واش تحتاج النبتة في السندات: شمن عنصر ناقص؟' },
  { stems: ['مطر', 'امطار'], fusha: 'هل يحتوي ماء المطر على الأملاح المعدنية التي تحتاجها النبتة؟', darija: 'ماء الشتا فيه الأملاح المعدنية اللي تحتاجها النبتة ولا لا؟' },
  { stems: ['تركيز', 'مفرط', 'بكثر'], fusha: 'هل الكثير من الشيء المفيد مفيد دائمًا؟ تذكّر نسبة المحلول في السند.', darija: 'الحاجة المليحة كي تكون بزاف تبقى مليحة؟ تفكّر النسبة تاع المحلول في السند.' },
  { stems: ['طبيعي', 'اسمد'], fusha: 'ما البديل الذي يغذي التربة دون أن يضرها كالأسمدة الكيميائية؟', darija: 'واش نقدرو نستعملو بلاصة الأسمدة الكيميائية باش نغذيو التراب بلا ما نضروه؟' },
];

/** أمثلة من الحياة اليومية لإعادة الشرح بعد تكرار الخطأ. */
const EXAMPLES: Bank[] = [
  { stems: ['بروتين', 'نمو', 'بناء'], fusha: 'مثل البنّاء الذي يحتاج الآجر ليبني بيتًا، جسم الطفل يحتاج البروتينات (اللحم، البيض، العدس) ليبني نفسه.', darija: 'كيما البنّاي يحتاج الياجور باش يبني الدار، جسم الطفل يحتاج البروتينات (اللحم، البيض، العدس) باش يبني روحو.' },
  { stems: ['طاق', 'غلوسيد', 'دسم'], fusha: 'مثل السيارة التي تحتاج الوقود لتسير، الرياضي يحتاج السكريات والدسم (الخبز، العجائن، الزيت) ليتحرك.', darija: 'كيما الطوموبيل تحتاج ليسانس باش تمشي، الرياضي يحتاج السكريات والدسم (الخبز، المقرونة، الزيت) باش يتحرك.' },
  { stems: ['صيان', 'راح'], fusha: 'مثل دراجة مركونة تحتاج قليلًا من الزيت لتبقى سليمة، الجسم في الراحة يحتاج غذاءً للمحافظة عليه فقط.', darija: 'كيما البيسكليت المحطوطة تحتاج شوية زيت باش تبقى صحيحة، البدن في الراحة يحتاج غير ماكلة باش يحافظ على روحو.' },
  { stems: ['مناخ', 'عمر', 'جنس'], fusha: 'في البيت نفسه: الأب العامل، والطفل الصغير، والجدة لا يأكلون الكمية نفسها، وفي الشتاء نشتهي الحساء الساخن أكثر.', darija: 'في نفس الدار: البابا اللي يخدم، والطفل الصغير، والجدة ما ياكلوش نفس الكمية، وفي الشتا نشتهو الشربة السخونة كثر.' },
  { stems: ['ضوء', 'كربون', 'ملح', 'ماء', 'محلول'], fusha: 'النبتة مثل مطبخ صغير: الضوء هو النار، والماء والأملاح وغاز ثاني أكسيد الكربون هي المكونات. إذا غاب مكوّن واحد لا تنضج «الطبخة» فتذبل النبتة.', darija: 'النبتة كيما كوزينة صغيرة: الضو هو النار، والماء والأملاح والغاز هوما المكونات. إذا خصّ مكوّن واحد «الطبخة» ما تطيبش والنبتة تذبل.' },
  { stems: ['تركيز', 'مفرط', 'بكثر'], fusha: 'مثل الملح في الطعام: قليل منه يعطي طعمًا جيدًا، وكثيره يفسد الطبق. كذلك الأسمدة: بتركيز مناسب تفيد، وبكثرة تضر.', darija: 'كيما الملح في الماكلة: شوية يعطي بنّة، وبزاف يخسّر الطبق. هكا ثاني الأسمدة: بالقدر تنفع، وبزاف تضر.' },
  { stems: ['بوتاسيوم', 'نقص', 'مطر'], fusha: 'مثل تلميذ يأكل الخبز فقط دون خضر ولا فواكه: يشبع لكنه يمرض لنقص الفيتامينات. والتربة الناقصة من البوتاسيوم كذلك.', darija: 'كيما تلميذ ياكل غير الخبز بلا خضرة ولا فاكية: يشبع بصح يمرض على خاطر ناقصين الفيتامينات. والتراب اللي ناقص البوتاسيوم كيف كيف.' },
  { stems: ['طبيعي', 'اسمد'], fusha: 'مثل الأكل المطبوخ في البيت مقارنة بالأكل الجاهز: الأسمدة الطبيعية تغذي التربة بلطف وتحافظ عليها.', darija: 'كيما ماكلة الدار مقارنة بالماكلة الجاهزة: الأسمدة الطبيعية تغذي التراب بالشوية وتحافظ عليه.' },
];

/** المدخل الذي يطابق أكبر عدد من أفكار النص (لا أول مطابقة فقط). */
const pickBank = (bank: Bank[], texts: string[]): Bank | undefined => {
  const stems = texts.flatMap(contentStems);
  let best: Bank | undefined;
  let bestScore = 0;
  for (const entry of bank) {
    const score = entry.stems.filter(key => stems.some(stem => stemArabic(key) === stem || stemsMatch(stemArabic(key), stem))).length;
    if (score > bestScore) { best = entry; bestScore = score; }
  }
  return best;
};

/* ───────────────────────── عبارات الأستاذ ───────────────────────── */

const T = {
  greet: {
    fusha: 'مرحبًا! أنا أستاذك الافتراضي في العلوم الطبيعية. سنراجع تصحيح الاختبار معًا، سؤالًا سؤالًا. أخبرني بجوابك أولًا، ولا تقلق من الخطأ: نتعلم منه 🌱',
    darija: 'مرحبا بيك! أنا الأستاذ الافتراضي تاعك في العلوم الطبيعية. نراجعو التصحيح مع بعضانا، سؤال بسؤال. قولي واش جاوبت نتا، وما تخافش من الغلطة: منها نتعلمو 🌱',
  },
  askAnswer: { fusha: 'ما جوابك؟ اكتبه بكلماتك.', darija: 'واش جاوبت؟ اكتبها بكلامك.' },
  praise: {
    fusha: ['أحسنت! جواب صحيح 👏', 'ممتاز! فهمت الفكرة جيدًا 🌟', 'رائع! هذا هو المطلوب ✅'],
    darija: ['صحّيت! جواب صحيح 👏', 'ممتاز! فهمتها مليح 🌟', 'يعطيك الصحة! هذا هو المطلوب ✅'],
  },
  close: { fusha: 'جواب قريب جدًا، ينقصه شيء بسيط.', darija: 'قريب بزاف، خاصك غير حاجة صغيرة.' },
  partial: { fusha: 'بداية جيدة! ذكرت جزءًا من الإجابة، لكن ينقصها شيء.', darija: 'بداية مليحة! قلت جزء من الجواب، بصح مازال خاصك حاجة.' },
  wrong: { fusha: 'ليس تمامًا، لكن لا بأس، لنفكر معًا.', darija: 'ماشي بالضبط، بصح ماشي مشكل، نخمّمو مع بعض.' },
  unknown: { fusha: 'لا بأس أن لا تعرف! سأساعدك بسؤال صغير.', darija: 'ماشي مشكل إذا ما عرفتش! نعاونك بسؤال صغير.' },
  why: { fusha: 'لماذا هذا صحيح؟', darija: 'علاش هذا صحيح؟' },
  hintLetters: { fusha: 'تلميح أوضح: فكّر في كلمة تبدأ بـ', darija: 'تلميح كثر: خمّم في كلمة تبدا بـ' },
  explainIntro: { fusha: 'لنفهمها معًا بهدوء. الإجابة الصحيحة:', darija: 'نفهموها مع بعض بالشوية. الجواب الصحيح:' },
  simpler: { fusha: 'دعني أشرحها بطريقة أبسط:', darija: 'خليني نشرحهالك بطريقة ساهلة كثر:' },
  tryAgain: { fusha: 'حاول مرة أخرى 💪', darija: 'عاود جرّب 💪' },
  next: { fusha: 'هل نمر إلى السؤال التالي؟', darija: 'نفوتو للسؤال اللي موراه؟' },
  method: { fusha: 'منهجيًا: ', darija: 'من ناحية المنهجية: ' },
  summary: { fusha: 'الفكرة المفتاحية في', darija: 'الفكرة الأساسية في' },
  done: {
    fusha: 'انتهينا من مراجعة التصحيح كله! فخور بمجهودك 🎉 راجع الأفكار التي احتجت فيها إلى مساعدة، وسترى أنها صارت أوضح.',
    darija: 'كمّلنا التصحيح كامل! راني فخور بيك 🎉 عاود شوف الأفكار اللي احتجت فيها المعاونة، تولي واضحة كثر.',
  },
  weight: {
    major: { fusha: 'هذه فكرة أساسية في التمرين، تستحق أن تحفظها جيدًا.', darija: 'هذي فكرة أساسية في التمرين، لازم تحفظها مليح.' },
    medium: { fusha: 'هذه فكرة مهمة يُعتمد عليها في التنقيط.', darija: 'هذي فكرة مهمة يحسبوها في التنقيط.' },
    minor: { fusha: 'فكرة صغيرة، لكن لا تنسها لأنها تكمل الجواب.', darija: 'فكرة صغيرة، بصح ما تنساهاش خاطر تكمّل الجواب.' },
  },
};

const pick = <K extends keyof typeof T>(key: K, language: TutorLanguage): string => {
  const entry = T[key] as any;
  const value = entry[language];
  return Array.isArray(value) ? value[Math.floor(Math.random() * value.length)] : value;
};

const bullet = (items: string[]): string => items.map(item => `• ${item}`).join('\n');

/* ───────────────────────── الجلسة ───────────────────────── */

function askMessage(step: TutorStep, language: TutorLanguage): TutorMessage {
  return { role: 'tutor', tone: 'question', text: `${step.prompt}\n${pick('askAnswer', language)}` };
}

export function createTutorSession(data: CorrectionMemoData, language: TutorLanguage = 'fusha'): TutorSession {
  const steps = buildTutorSteps(data);
  const messages: TutorMessage[] = [{ role: 'tutor', tone: 'info', text: pick('greet', language) }];
  if (steps.length) messages.push(askMessage(steps[0], language));
  else messages.push({ role: 'tutor', tone: 'info', text: language === 'darija'
    ? 'مازال ما كاينش إجابة نموذجية في مذكرة التصحيح. خلّي الأستاذ يستورد ورقة التصحيح ولا يكتب الإجابات أولًا.'
    : 'لا توجد إجابات نموذجية في مذكرة التصحيح بعد. يجب أن يستورد الأستاذ ورقة التصحيح أو يكتب الإجابات أولًا.' });
  return { steps, index: 0, attempts: 0, struggles: 0, phase: steps.length ? 'ask' : 'done', language, messages, covered: [], results: {} };
}

function exerciseSummary(session: TutorSession, step: TutorStep): TutorMessage | null {
  const nextStep = session.steps[session.index + 1];
  if (nextStep && nextStep.exerciseIndex === step.exerciseIndex) return null;
  const steps = session.steps.filter(item => item.exerciseIndex === step.exerciseIndex);
  const ideas = steps.map(item => item.elements.slice(0, 3).join('، ')).filter(Boolean);
  if (!ideas.length) return null;
  return {
    role: 'tutor',
    tone: 'summary',
    text: `📌 ${pick('summary', session.language)} ${step.exerciseLabel}:\n${bullet(ideas)}`,
  };
}

function advance(session: TutorSession, out: TutorMessage[]): TutorSession {
  const step = session.steps[session.index];
  const summary = exerciseSummary(session, step);
  if (summary) out.push(summary);
  const nextIndex = session.index + 1;
  if (nextIndex >= session.steps.length) {
    out.push({ role: 'tutor', tone: 'info', text: pick('done', session.language) });
    return { ...session, index: nextIndex, attempts: 0, covered: [], phase: 'done', messages: [...session.messages, ...out] };
  }
  return { ...session, index: nextIndex, attempts: 0, covered: [], phase: 'next', messages: [...session.messages, ...out] };
}

/** متابعة إلى السؤال التالي بعد الثناء أو الشرح. */
export function tutorNext(session: TutorSession): TutorSession {
  if (session.phase !== 'next') return session;
  const step = session.steps[session.index];
  if (!step) return { ...session, phase: 'done' };
  return { ...session, phase: 'ask', messages: [...session.messages, askMessage(step, session.language)] };
}

export function setTutorLanguage(session: TutorSession, language: TutorLanguage): TutorSession {
  if (session.language === language) return session;
  const note = language === 'darija' ? 'واخا! من دوك نهدرو بالدارجة 😊' : 'حسنًا! سنكمل بالفصحى المبسطة 😊';
  return { ...session, language, messages: [...session.messages, { role: 'tutor', tone: 'info', text: note }] };
}

/** رد الأستاذ على جواب التلميذ. */
export function tutorReply(session: TutorSession, answer: string): TutorSession {
  if (session.phase !== 'ask') return session;
  const step = session.steps[session.index];
  if (!step) return session;
  const language = session.language;
  const studentMessage: TutorMessage = { role: 'student', text: answer.trim() || '…' };
  const single = evaluateAnswer(answer, step);
  // التغطية تتراكم عبر المحاولات: ما ذكره التلميذ صحيحًا من قبل لا يضيع.
  const coveredAll = step.elements.filter(element => single.covered.includes(element) || session.covered.includes(element));
  const counted = step.elements.filter(element => contentStems(element).length).length || step.elements.length;
  const ratio = counted ? coveredAll.length / counted : 0;
  const evaluation: AnswerEvaluation = single.verdict === 'unknown' && !coveredAll.length
    ? single
    : { verdict: single.verdict === 'unknown' && ratio < 0.75 ? 'unknown' : verdictFor(ratio, counted), covered: coveredAll, missing: step.elements.filter(element => !coveredAll.includes(element)), ratio };
  const out: TutorMessage[] = [];
  const attempts = session.attempts + 1;

  if (evaluation.verdict === 'correct') {
    const why = bullet(step.elements);
    out.push({
      role: 'tutor',
      tone: 'praise',
      text: `${evaluation.ratio < 1 ? `${pick('praise', language)} ${pick('close', language)}` : pick('praise', language)}\n${pick('why', language)}\n${why}\n${T.weight[step.weight][language]}`,
    });
    const results = { ...session.results, [step.id]: attempts === 1 ? 'solo' as const : 'hinted' as const };
    return advance({ ...session, struggles: 0, results, messages: [...session.messages, studentMessage] }, out);
  }

  const missingFocus = evaluation.missing.length ? evaluation.missing : step.elements;
  if (attempts === 1) {
    const opener = evaluation.verdict === 'partial' ? pick('partial', language) : evaluation.verdict === 'unknown' ? pick('unknown', language) : pick('wrong', language);
    // سؤال موجّه واحد يركز على أول فكرة ناقصة.
    const socratic = pickBank(SOCRATIC, missingFocus.slice(0, 1)) || pickBank(SOCRATIC, missingFocus);
    const method = step.methodHint ? `\n${pick('method', language)}${step.methodHint}` : '';
    const coveredNote = evaluation.covered.length
      ? `\n${language === 'darija' ? 'اللي قلتو صحيح:' : 'ما ذكرته صحيح:'} ${evaluation.covered.join('، ')}`
      : '';
    const question = socratic?.[language] || (language === 'darija'
      ? `عاود اقرا السؤال: واش يطلبو منك بالضبط؟ الجواب فيه ${missingFocus.length > 1 ? `${missingFocus.length} أفكار` : 'فكرة'} مازال ما قلتهاش.`
      : `اقرأ السؤال مرة أخرى: ما المطلوب بالضبط؟ في الإجابة ${missingFocus.length > 1 ? `${missingFocus.length} أفكار` : 'فكرة'} لم تذكرها بعد.`);
    out.push({ role: 'tutor', tone: 'hint', text: `${opener}${coveredNote}\n🤔 ${question}${method}\n${pick('tryAgain', language)}` });
    return { ...session, attempts, covered: coveredAll, messages: [...session.messages, studentMessage, ...out] };
  }

  if (attempts === 2) {
    // تلميح أوضح: بداية الكلمة المفتاحية لكل فكرة ناقصة.
    const frequency = new Map<string, number>();
    step.elements.forEach(element => contentStems(element).forEach(stem => frequency.set(stem, (frequency.get(stem) || 0) + 1)));
    const starts = missingFocus.slice(0, 3).map(element => {
      const stems = contentStems(element);
      // الكلمة المميزة لهذه الفكرة (غير مكررة في باقي العناصر)، وغالبًا آخرها.
      const unique = stems.filter(stem => (frequency.get(stem) || 0) === 1);
      const scientific = unique.find(stem => groupOf(stem) !== undefined);
      const key = scientific || unique[unique.length - 1] || stems[stems.length - 1] || '';
      const word = element.split(/\s+/).find(token => stemArabic(token) === key) || key;
      return word ? `«${word.replace(/^(?:وال|بال|فال|ال)/, '').slice(0, 2)}…»` : '';
    }).filter(Boolean);
    out.push({
      role: 'tutor',
      tone: 'hint',
      text: `${evaluation.verdict === 'partial' ? pick('partial', language) : pick('wrong', language)}\n💡 ${pick('hintLetters', language)} ${starts.join(' / ')}\n${pick('tryAgain', language)}`,
    });
    return { ...session, attempts, covered: coveredAll, messages: [...session.messages, studentMessage, ...out] };
  }

  // شرح مبسط، مع مثال من الحياة اليومية إذا تكرر التعثر.
  const struggles = session.struggles + 1;
  const example = pickBank(EXAMPLES, step.elements);
  const simpler = (struggles >= 2 || attempts >= 3) && example ? `\n\n🏠 ${pick('simpler', language)}\n${example[language]}` : '';
  out.push({
    role: 'tutor',
    tone: 'explain',
    text: `${pick('explainIntro', language)}\n${bullet(step.elements)}${step.methodHint ? `\n${pick('method', language)}${step.methodHint}` : ''}${simpler}\n${T.weight[step.weight][language]}`,
  });
  const results = { ...session.results, [step.id]: 'explained' as const };
  return advance({ ...session, struggles, results, messages: [...session.messages, studentMessage] }, out);
}
