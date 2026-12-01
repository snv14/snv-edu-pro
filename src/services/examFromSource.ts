import { CorrectionMemoData, createDefaultCorrectionMemo, INTEGRATION_CRITERIA, ITQAN_INDICATOR_TEXT, levelLabel, uid } from './correctionMemoModel';
import { CORRECTION_MEMO_CSS, correctionMemoToHtml, correctionMemoToPlainText } from './correctionMemoDocument';

/**
 * تحويل درس أو ملف مرجعي إلى فرض/اختبار منظم جاهز للطباعة مع سلّم تصحيح نموذجي.
 * كل الأسئلة والإجابات مستخرجة من نص الملف فقط: لا تُضاف أي معلومة علمية من خارجه.
 * يعمل محليًا بالكامل (قواعد لغوية على النص العربي) دون أي مزوّد خارجي.
 */

export type ExamLevel = '1am' | '2am' | '3am' | '4am';
export type ExamAssessment = 'فرض' | 'اختبار فصلي' | 'اختبار قصير';

export const LEVEL_NAMES: Record<ExamLevel, string> = {
  '1am': 'الأولى',
  '2am': 'الثانية',
  '3am': 'الثالثة',
  '4am': 'الرابعة',
};

export interface ExamFromSourceOptions {
  level: ExamLevel;
  assessment: ExamAssessment;
  duration: string;
  exerciseCount: number;
  schoolName?: string;
  number?: string;
  /** عنوان الملف المصدر (يظهر في سلّم التصحيح فقط). */
  sourceTitle?: string;
  /** بيانات ترويسة الاختبار ومذكرة التصحيح الرسمية. */
  directorate?: string;
  teacherName?: string;
  schoolYear?: string;
  /** الفصل: «الفصل الأول»… (الاختبار الفصلي). */
  term?: string;
}

/** الاختبار الفصلي: تمرينان (06 + 06) ووضعية إدماجية (08) كما في النموذج الرسمي. */
export const TERM_EXAM_POINTS = { exercises: [6, 6], part1: 12, situation: 8 } as const;
export const isTermExam = (options: Pick<ExamFromSourceOptions, 'assessment'>): boolean => options.assessment === 'اختبار فصلي';

export interface SituationCriterion {
  key: 'wajaha' | 'isti3mal' | 'insijam' | 'itqan';
  label: string;
  indicators: AnswerElement[];
}

export interface GeneratedSituation {
  points: number;
  topic: string;
  context: string;
  support?: { title: string; rows?: string[][]; text?: string };
  tasks: Array<{ number: string; prompt: string; answer: string }>;
  criteria: SituationCriterion[];
}

export type QuestionKind =
  | 'definition' | 'fill' | 'truefalse' | 'enumerate' | 'function'
  | 'document' | 'diagram' | 'explain' | 'synthesis';

export const QUESTION_KIND_LABEL: Record<QuestionKind, string> = {
  definition: 'فهم واستيعاب — تعريف',
  fill: 'فهم واستيعاب — إكمال الفراغات',
  truefalse: 'فهم واستيعاب — صحيح أم خطأ',
  enumerate: 'تطبيق — استخراج وتعداد',
  function: 'فهم واستيعاب — تحديد الدور',
  document: 'تطبيق — استغلال وثيقة/جدول',
  diagram: 'تطبيق — رسم تخطيطي',
  explain: 'استدلال — تفسير ظاهرة',
  synthesis: 'تركيب — نص علمي',
};

export interface AnswerElement {
  text: string;
  points: number;
}

export interface GeneratedQuestion {
  id: string;
  number: string;
  kind: QuestionKind;
  prompt: string;
  /** عناصر فرعية (عبارات صحيح/خطأ، فراغات…) تُطبع تحت نص السؤال. */
  items?: string[];
  answer: string;
  points: number;
  elements: AnswerElement[];
  /** الجملة أو المقطع الذي أُخذ منه السؤال في الملف. */
  source: string;
}

export type ExerciseFocus = 'فهم واستيعاب' | 'تطبيق' | 'تركيب واستدلال' | 'متنوع';

export interface GeneratedExercise {
  id: string;
  label: string;
  focus: ExerciseFocus;
  points: number;
  /** سند التمرين (جدول أو مقطع من الملف) إن وُجد. */
  support?: { title: string; rows?: string[][]; text?: string };
  questions: GeneratedQuestion[];
}

export interface GeneratedExam {
  options: ExamFromSourceOptions;
  header: {
    republic: string;
    school: string;
    levelLine: string;
    duration: string;
    subject: string;
    assessmentLine: string;
    /** حقول الترويسة الرسمية للاختبار الفصلي. */
    ministry?: string;
    directorate?: string;
    yearLine?: string;
    teacher?: string;
    title?: string;
  };
  exercises: GeneratedExercise[];
  /** الوضعية الإدماجية (الاختبار الفصلي فقط). */
  situation?: GeneratedSituation;
  total: number;
  facts: { definitions: number; functions: number; causes: number; lists: number; tables: number };
  warnings: string[];
}

/* ───────────────────────── تهيئة النص ───────────────────────── */

const ARABIC_LETTER = '\\u0600-\\u06FF';
const SKIP_LINE = /^(?:التمرين|السؤال|النشاط|الوثيقة|الشكل|المورد|الميدان|المقطع|الكفاءة|المستوى|المدة|الأستاذ|ملاحظة|الهدف|الوضعية|المادة|السنة|الصفحة)/;

const cleanLine = (line: string): string =>
  line
    .replace(/[\u200e\u200f\u202a-\u202e]/g, '')
    .replace(/^[\s\-–—•*●○▪►✓✔·]+/, '')
    .replace(/^\(?[0-9٠-٩]{1,2}[).\-]\s+/, '')
    .replace(/^[أ-ي][).]\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();

const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

const stripEnd = (text: string): string => text.replace(/[\s.،,:؛;]+$/, '').trim();

const sentenceCase = (text: string): string => {
  const trimmed = stripEnd(text);
  return trimmed ? `${trimmed}.` : '';
};

/** أسطر الملف بعد التنظيف، والجمل (تقسيم على النقطة وعلامة الاستفهام والسطر). */
function splitSource(text: string): { lines: string[]; sentences: string[] } {
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n')
    .map(cleanLine)
    .filter(line => line.length > 1);
  const sentences: string[] = [];
  for (const line of lines) {
    if (line.includes('|')) continue;
    for (const piece of line.split(/(?<=[.!؟?])\s+/)) {
      const sentence = piece.trim();
      if (sentence.length >= 18 && sentence.length <= 360) sentences.push(sentence);
    }
  }
  return { lines, sentences: Array.from(new Set(sentences)) };
}

/* ───────────────────────── استخراج المعارف ───────────────────────── */

export interface LessonDefinition { term: string; definition: string; source: string }
export interface LessonFunction { subject: string; role: string; source: string }
export interface LessonCause { statement: string; source: string }
export interface LessonList { topic: string; items: string[]; ordered: boolean; source: string }
export interface LessonTable { title: string; rows: string[][] }

export interface LessonFacts {
  definitions: LessonDefinition[];
  functions: LessonFunction[];
  causes: LessonCause[];
  lists: LessonList[];
  tables: LessonTable[];
  sentences: string[];
  /** عنوان الدرس إن وُجد في أول الملف. */
  title?: string;
}

const TERM = `[${ARABIC_LETTER}A-Za-z][${ARABIC_LETTER}A-Za-z\\s\\-()']{1,48}`;
const BAD_TERM = /^(?:و?(?:هو|هي|هذا|هذه|ذلك|تلك|التي|الذي|عند|من|في|على|إلى|الى|كما|لكن|إن|أن|لأن|حيث|ثم|كل|بعض|عندما|إذا|اذا|يتم|يجب|نلاحظ|نستنتج|نسمي|ملاحظة))(?:\s|$)/;

const validTerm = (term: string): boolean => {
  const clean = term.trim();
  return clean.length >= 2 && wordCount(clean) <= 5 && !/[0-9٠-٩]/.test(clean) && !BAD_TERM.test(clean) && !SKIP_LINE.test(clean);
};

const LIST_TERM = /(?:^|\s)(?:في|من|منها|هي|التالية|الآتية)$|^(?:جدول|مراحل|أنواع|خصائص|عناصر|خطوات|أمثلة|نتائج|تتمثل|يتمثل|تتكون|يتكون|تشمل|يشمل|نذكر|ملخص|خلاصة|حوصلة|تعريف|استنتاج|دور|وظيفة|أهمية)/;
const looksLikeList = (text: string): boolean => {
  const parts = text.split(/[،,؛;]/).map(part => part.trim()).filter(Boolean);
  return parts.length >= 3 && parts.every(part => wordCount(part) <= 5);
};

function extractDefinitions(lines: string[], sentences: string[], skip: Set<string>): LessonDefinition[] {
  const found: LessonDefinition[] = [];
  const push = (term: string, definition: string, source: string) => {
    if (skip.has(source)) return;
    const cleanTerm = stripEnd(term).replace(/^(?:إن|ان)\s+/, '');
    const cleanDefinition = stripEnd(definition).replace(/^(?:هو|هي|هما|هم)\s+/, '');
    if (!validTerm(cleanTerm) || LIST_TERM.test(cleanTerm) || looksLikeList(cleanDefinition)) return;
    if (cleanDefinition.length < 12 || wordCount(cleanDefinition) < 3) return;
    if (found.some(item => item.term === cleanTerm)) return;
    found.push({ term: cleanTerm, definition: cleanDefinition, source });
  };

  for (const line of lines) {
    if (SKIP_LINE.test(line) || line.includes('|')) continue;
    // «المصطلح: تعريفه»
    const colon = new RegExp(`^(${TERM}?)\\s*[:：]\\s*(.{12,})$`).exec(line);
    if (colon && !/[؟?]$/.test(line)) push(colon[1], colon[2], line);
  }
  for (const sentence of sentences) {
    if (SKIP_LINE.test(sentence)) continue;
    const isPattern = new RegExp(`^(${TERM}?)\\s+(?:هو|هي|هما|هم)\\s+(.{12,})$`).exec(sentence);
    if (isPattern) push(isPattern[1], isPattern[2], sentence);
    const defines = new RegExp(`(?:يُ?عرَّ?ف|تُ?عرَّ?ف|يعرف|تعرف)\\s+(${TERM}?)\\s+(?:بأنه|بأنها|على أنه|على أنها|بأنّه|بأنّها)\\s+(.{10,})$`).exec(sentence);
    if (defines) push(defines[1], defines[2], sentence);
    const named = new RegExp(`^(.{12,}?)\\s+(?:يسمى|تسمى|يُسمّى|تُسمّى|يدعى|تدعى|نسميه|نسميها)\\s+(?:ب|بـ)?\\s*(${TERM})$`).exec(stripEnd(sentence));
    if (named) push(named[2], named[1], sentence);
  }
  return found.slice(0, 14);
}

const FUNCTION_VERB = /(?:^|\s)(يعمل على|تعمل على|يقوم ب|تقوم ب|يسمح ب|تسمح ب|يساهم في|تساهم في|يضمن|تضمن|يؤمن|تؤمن)/;

function extractFunctions(sentences: string[]): LessonFunction[] {
  const found: LessonFunction[] = [];
  for (const sentence of sentences) {
    const role = new RegExp(`(?:دور|وظيفة)\\s+(${TERM}?)\\s+(?:هو|هي|يتمثل في|تتمثل في|في)\\s+(.{8,})$`).exec(stripEnd(sentence));
    if (role && validTerm(role[1])) {
      found.push({ subject: stripEnd(role[1]), role: stripEnd(role[2]), source: sentence });
      continue;
    }
    const verbFirst = new RegExp(`^(?:يعمل|تعمل|يقوم|تقوم|يساهم|تساهم|يسمح|تسمح)\\s+(${TERM}?)\\s+(?:على|ب|في)\\s*(.{8,})$`).exec(stripEnd(sentence));
    if (verbFirst && validTerm(verbFirst[1])) {
      found.push({ subject: stripEnd(verbFirst[1]), role: sentence.trim(), source: sentence });
      continue;
    }
    const verb = FUNCTION_VERB.exec(sentence);
    if (verb && verb.index > 0) {
      const subject = stripEnd(sentence.slice(0, verb.index));
      const rest = stripEnd(sentence.slice(verb.index).trim());
      if (validTerm(subject) && rest.length > 10) found.push({ subject, role: rest, source: sentence });
    }
  }
  return dedupeBy(found, item => item.subject).slice(0, 10);
}

const CAUSAL = /(?:^|\s)(لأن|لان|لأنّ|بسبب|يؤدي إلى|يؤدي الى|تؤدي إلى|تؤدي الى|ينتج عن|ينتج عنه|ينتج عنها|نتيجة|مما يسمح|مما يؤدي|لذلك|ولهذا|وبالتالي|ومنه)(?=\s)/;

function extractCauses(sentences: string[]): LessonCause[] {
  return dedupeBy(
    sentences
      .filter(sentence => CAUSAL.test(sentence) && sentence.length >= 30 && !/[؟?]$/.test(sentence))
      .map(sentence => ({ statement: sentence, source: sentence })),
    item => item.statement,
  ).slice(0, 10);
}

const LIST_INTRO = /(تتمثل في|يتمثل في|تتكون من|يتكون من|تتألف من|يتألف من|تشمل|يشمل|نذكر منها|من بينها|(?:وهي|هي)\s*[:：])\s*[:：]?\s*(.+)$/;
const SEQUENCE_WORDS = /(مراحل|خطوات|مسار|ترتيب|تسلسل|المرحلة)/;

const splitItems = (text: string): string[] =>
  stripEnd(text)
    .split(/\s*[،,؛;]\s*|\s+ثم\s+|\s+و(?=ال)/)
    .map(item => stripEnd(item.replace(/^و\s*/, '')))
    .filter(item => item.length >= 2 && wordCount(item) <= 9);

const cleanTopic = (value: string): string => stripEnd(value)
  .replace(/[:：]$/, '')
  .replace(/^(?:تتمثل|يتمثل|تتكون|يتكون|تتألف|يتألف|تشمل|يشمل)\s+/, '')
  .replace(/\s+(?:في|من)$/, '')
  .trim();

function extractLists(lines: string[]): LessonList[] {
  const found: LessonList[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.includes('|')) continue;
    const intro = LIST_INTRO.exec(line);
    if (intro) {
      const items = splitItems(intro[2]);
      const topic = cleanTopic(line.slice(0, intro.index));
      if (items.length >= 2 && topic.length >= 4 && items.every(item => wordCount(item) <= 6)) {
        found.push({ topic, items: items.slice(0, 8), ordered: SEQUENCE_WORDS.test(line), source: line });
        continue;
      }
    }
    // «عنوان: عنصر، عنصر، عنصر» في السطر نفسه
    const inline = /^(.{3,60}?)\s*[:：]\s*(.+)$/.exec(line);
    if (inline && !/^جدول/.test(inline[1]) && looksLikeList(inline[2])) {
      const items = inline[2].split(/\s*[،,؛;]\s*/).map(item => stripEnd(item.replace(/^و\s*/, ''))).filter(item => item.length >= 2);
      found.push({ topic: cleanTopic(inline[1]), items: items.slice(0, 8), ordered: SEQUENCE_WORDS.test(inline[1]), source: line });
      continue;
    }
    // عنوان ينتهي بنقطتين متبوع بعناصر في أسطر مستقلة
    if (/[:：]$/.test(line) && wordCount(line) <= 10) {
      const items: string[] = [];
      for (let next = index + 1; next < lines.length && items.length < 8; next += 1) {
        const candidate = lines[next];
        if (/[:：]$/.test(candidate) || wordCount(candidate) > 14 || candidate.includes('|')) break;
        items.push(stripEnd(candidate));
      }
      if (items.length >= 2) {
        found.push({ topic: cleanTopic(line), items, ordered: SEQUENCE_WORDS.test(line), source: [line, ...items].join('\n') });
      }
    }
  }
  return dedupeBy(found, item => item.topic).slice(0, 8);
}

function extractTables(lines: string[]): LessonTable[] {
  const tables: LessonTable[] = [];
  let current: string[][] = [];
  let title = '';
  const flush = () => {
    const rows = current.filter(row => row.length >= 2);
    if (rows.length >= 3) tables.push({ title: title || 'جدول', rows: rows.slice(0, 10) });
    current = [];
  };
  lines.forEach((line, index) => {
    if (line.includes('|')) {
      if (!current.length) title = /جدول|الوثيقة|الشكل|نتائج/.test(lines[index - 1] || '') ? stripEnd(lines[index - 1]) : '';
      current.push(line.split('|').map(cell => cell.trim()).filter(Boolean));
    } else if (current.length) {
      flush();
    }
  });
  flush();
  return tables.slice(0, 3);
}

function dedupeBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter(item => {
    const value = key(item);
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

export function extractLessonFacts(text: string): LessonFacts {
  const { lines, sentences } = splitSource(text);
  const lists = extractLists(lines);
  const tables = extractTables(lines);
  const skip = new Set<string>([...lists.map(list => list.source.split('\n')[0]), ...tables.map(table => table.title)]);
  return {
    definitions: extractDefinitions(lines, sentences, skip),
    functions: extractFunctions(sentences),
    causes: extractCauses(sentences),
    lists,
    tables,
    sentences,
    title: detectTitle(text),
  };
}

/** أول سطر قصير في الملف (مثل «المورد الثاني: دور الأغذية في الجسم») يُعتبر عنوانًا. */
function detectTitle(text: string): string | undefined {
  const first = String(text || '').replace(/\r/g, '').split('\n').map(line => line.trim()).find(line => line.length > 2);
  if (!first || first.includes('|') || first.length > 90) return undefined;
  const afterLabel = first.replace(/^(?:المورد|الدرس|الوحدة|المقطع|الموضوع|العنوان|الميدان)[^:：]{0,30}[:：]\s*/, '');
  const title = stripEnd(afterLabel);
  if (!title || title.length < 4 || wordCount(title) > 10 || /(?:^|\s)(?:هو|هي)\s/.test(title)) return undefined;
  return title;
}

/* ───────────────────────── صياغة الأسئلة ───────────────────────── */

interface Draft {
  kind: QuestionKind;
  prompt: string;
  items?: string[];
  answer: string;
  elements: string[];
  weight: number;
  source: string;
  /** مفتاح يمنع تكرار نفس المعلومة في أكثر من سؤال. */
  key: string;
}

const upperLevel = (level: ExamLevel) => level === '3am' || level === '4am';

/** صفّان متباينان للمقارنة: الأول، وأول صف تختلف نتيجته (آخر عمود) عنه، وإلا الأخير. */
const contrastRows = (rows: string[][]): [string[], string[]] => {
  const first = rows[0];
  const other = rows.slice(1).find(row => (row[row.length - 1] || '') !== (first[first.length - 1] || '')) || rows[rows.length - 1];
  return [first, other];
};

function buildDrafts(facts: LessonFacts, level: ExamLevel): Record<'comprehension' | 'application' | 'reasoning', Draft[]> {
  const comprehension: Draft[] = [];
  const application: Draft[] = [];
  const reasoning: Draft[] = [];
  const defs = facts.definitions;

  // تعريف مصطلحين أو ثلاثة
  if (defs.length) {
    const chosen = defs.slice(0, Math.min(3, defs.length));
    comprehension.push({
      kind: 'definition',
      prompt: chosen.length > 1 ? 'عرّف المصطلحات العلمية الآتية:' : `عرّف المصطلح العلمي الآتي: «${chosen[0].term}».`,
      items: chosen.length > 1 ? chosen.map(item => item.term) : undefined,
      answer: chosen.map(item => `${item.term}: ${item.definition}.`).join('\n'),
      elements: chosen.map(item => `${item.term}: ${item.definition}`),
      weight: chosen.length,
      source: chosen.map(item => item.source).join('\n'),
      key: chosen.map(item => `def:${item.term}`).join('|'),
    });
  }

  // إكمال الفراغات بالمصطلح المناسب (من تعريفات أخرى)
  const fillPool = defs.slice(3, 7).length >= 2 ? defs.slice(3, 7) : defs.slice(0, 4);
  if (fillPool.length >= 2) {
    const chosen = fillPool.slice(0, 4);
    comprehension.push({
      kind: 'fill',
      prompt: `ضع المصطلح المناسب أمام كل تعريف، من بين: ${chosen.map(item => item.term).sort().join(' – ')}.`,
      items: chosen.map(item => `................... : ${item.definition}.`),
      answer: chosen.map((item, index) => `${index + 1}) ${item.term}`).join('\n'),
      elements: chosen.map(item => item.term),
      weight: chosen.length * 0.5,
      source: chosen.map(item => item.source).join('\n'),
      key: chosen.map(item => `fill:${item.term}`).join('|'),
    });
  }

  // صحيح أم خطأ: العبارات الخاطئة مركّبة بتبديل تعريفين من الملف نفسه (لا معلومة من الخارج)
  if (defs.length >= 3) {
    const pool = defs.slice(0, 4);
    const statements = pool.map((item, index) => {
      const falseOne = index % 2 === 1;
      const swapped = pool[(index + 1) % pool.length];
      return falseOne
        ? { text: `${item.term}: ${swapped.definition}.`, correct: false, fix: `${item.term}: ${item.definition}.` }
        : { text: `${item.term}: ${item.definition}.`, correct: true, fix: '' };
    });
    comprehension.push({
      kind: 'truefalse',
      prompt: 'أجب بـ«صحيح» أو «خطأ» مع تصحيح العبارة الخاطئة:',
      items: statements.map(statement => statement.text),
      answer: statements.map((statement, index) => `${index + 1}) ${statement.correct ? 'صحيح' : `خطأ — التصحيح: ${statement.fix}`}`).join('\n'),
      elements: statements.map((statement, index) => `${index + 1}) ${statement.correct ? 'صحيح' : `خطأ، والتصحيح: ${statement.fix}`}`),
      weight: statements.length * 0.5,
      source: pool.map(item => item.source).join('\n'),
      key: pool.map(item => `tf:${item.term}`).join('|'),
    });
  }

  // تحديد الدور
  for (const fn of facts.functions.slice(0, 3)) {
    comprehension.push({
      kind: 'function',
      prompt: `ما دور ${fn.subject}؟`,
      answer: sentenceCase(fn.role.startsWith(fn.subject) ? fn.role : `${fn.subject} ${fn.role}`),
      elements: [fn.role],
      weight: 1,
      source: fn.source,
      key: `fn:${fn.subject}`,
    });
  }

  // استغلال جدول من الملف
  for (const table of facts.tables.slice(0, 1)) {
    const [header, ...rows] = table.rows;
    const [first, last] = contrastRows(rows);
    application.push({
      kind: 'document',
      prompt: `اعتمادًا على ${table.title.startsWith('جدول') ? 'الجدول' : `«${table.title}»`}: قارن بين «${first[0]}» و«${last[0]}» من حيث ${header.slice(1).join(' و')}.`,
      answer: [first, last].map(row => `${row[0]}: ${row.slice(1).map((cell, index) => `${header[index + 1] || ''} ${cell}`.trim()).join('، ')}`).join('\n'),
      elements: [first, last].map(row => `${row[0]}: ${row.slice(1).join('، ')}`),
      weight: 2,
      source: table.rows.map(row => row.join(' | ')).join('\n'),
      key: `table:${table.title}`,
    });
    if (rows.length >= 3) {
      application.push({
        kind: 'document',
        prompt: `استخرج من الجدول قيم «${header[1] || 'العمود الثاني'}» لكل من: ${rows.slice(0, 3).map(row => row[0]).join('، ')}.`,
        answer: rows.slice(0, 3).map(row => `${row[0]}: ${row[1] || ''}`).join('\n'),
        elements: rows.slice(0, 3).map(row => `${row[0]}: ${row[1] || ''}`),
        weight: 1.5,
        source: table.rows.map(row => row.join(' | ')).join('\n'),
        key: `table-values:${table.title}`,
      });
    }
  }

  // تعداد ورسم تخطيطي
  for (const list of facts.lists.slice(0, 3)) {
    if (list.ordered) {
      application.push({
        kind: 'diagram',
        prompt: `أنجز رسمًا تخطيطيًا يلخص ${list.topic}.`,
        answer: list.items.join(' ← '),
        elements: list.items,
        weight: 2,
        source: list.source,
        key: `list:${list.topic}`,
      });
    } else {
      application.push({
        kind: 'enumerate',
        prompt: `${upperLevel(level) ? 'استخرج من الدرس' : 'اذكر'} ${list.topic}.`,
        answer: list.items.map(item => `– ${item}`).join('\n'),
        elements: list.items,
        weight: Math.min(2, list.items.length * 0.5),
        source: list.source,
        key: `list:${list.topic}`,
      });
    }
  }

  // تفسير ظاهرة/علاقة سببية
  for (const cause of facts.causes.slice(0, 4)) {
    const connector = CAUSAL.exec(cause.statement);
    const before = connector ? stripEnd(cause.statement.slice(0, connector.index)) : '';
    const isReason = connector && /لأن|لان|لأنّ|بسبب|ينتج عن|نتيجة/.test(connector[1]);
    const prompt = isReason && before.length >= 10
      ? `${upperLevel(level) ? 'علّل' : 'فسّر'}: ${before}.`
      : `فسّر العلاقة الواردة في العبارة الآتية: «${stripEnd(cause.statement)}».`;
    reasoning.push({
      kind: 'explain',
      prompt,
      answer: sentenceCase(cause.statement),
      // «علّل»: النقطة على السبب وحده (لا على إعادة نص السؤال)؛ «فسّر العلاقة»: السبب والنتيجة.
      elements: isReason && before.length >= 10 && connector
        ? [stripEnd(cause.statement.slice(connector.index + connector[0].length))].filter(Boolean)
        : cause.statement.split(CAUSAL).filter(part => part && !CAUSAL.test(` ${part} `)).map(stripEnd).filter(Boolean).slice(0, 2),
      weight: 1.5,
      source: cause.source,
      key: `cause:${cause.statement}`,
    });
  }

  // سؤال تركيبي: نص علمي يوظف مصطلحات الدرس
  const terms = defs.slice(0, 4);
  if (terms.length >= 3) {
    reasoning.push({
      kind: 'synthesis',
      prompt: `اكتب نصًا علميًا قصيرًا (من 5 إلى 7 أسطر) توظّف فيه المصطلحات الآتية: ${terms.map(item => item.term).join('، ')}.`,
      answer: `نص منسجم يوظف المصطلحات توظيفًا صحيحًا، ومن عناصره:\n${terms.map(item => `– ${item.term}: ${item.definition}.`).join('\n')}`,
      elements: [...terms.map(item => `توظيف «${item.term}» توظيفًا صحيحًا`), 'انسجام النص وسلامة اللغة العلمية'],
      weight: 2.5,
      source: terms.map(item => item.source).join('\n'),
      key: `syn:${terms.map(item => item.term).join(',')}`,
    });
  }

  return { comprehension, application, reasoning };
}

/* ───────────────────────── التنقيط والتجميع ───────────────────────── */

const roundStep = (value: number, step: number) => Math.round(value / step) * step;

/** توزيع مجموع على أوزان بخطوة ثابتة مع حفظ المجموع تمامًا. */
export function splitPoints(total: number, weights: number[], step = 0.5): number[] {
  if (!weights.length) return [];
  const units = Math.round(total / step);
  const weightSum = weights.reduce((sum, weight) => sum + Math.max(0.0001, weight), 0);
  const quotas = weights.map(weight => (units * Math.max(0.0001, weight)) / weightSum);
  const shares = quotas.map(quota => Math.max(1, Math.floor(quota)));
  let remainder = units - shares.reduce((sum, share) => sum + share, 0);
  const order = quotas.map((quota, index) => ({ index, fraction: quota - Math.floor(quota) })).sort((a, b) => b.fraction - a.fraction);
  let cursor = 0;
  while (remainder > 0) {
    shares[order[cursor % order.length].index] += 1;
    remainder -= 1;
    cursor += 1;
  }
  while (remainder < 0) {
    const target = [...order].reverse().find(item => shares[item.index] > 1);
    if (!target) break;
    shares[target.index] -= 1;
    remainder += 1;
  }
  return shares.map(share => roundStep(share * step, step));
}

const EXERCISE_POINTS: Record<number, number[]> = {
  1: [20],
  2: [10, 10],
  3: [6, 6, 8],
  4: [5, 5, 5, 5],
};

const ORDINALS = ['الأول', 'الثاني', 'الثالث', 'الرابع'];

/** الوضعية الإدماجية من مواد الملف نفسه: علاقة سببية + وثيقة/قائمة + توظيف المصطلحات. */
function buildSituation(facts: LessonFacts, drafts: ReturnType<typeof buildDrafts>, used: Set<string>): GeneratedSituation | undefined {
  const tasks: Array<{ prompt: string; answer: string; short: string }> = [];
  const reserve = (key: string) => used.add(key);
  let support: GeneratedSituation['support'];

  const cause = drafts.reasoning.find(draft => draft.kind === 'explain' && !used.has(draft.key));
  if (cause) {
    const body = cause.prompt.replace(/^(?:علّل|فسّر)\s*:\s*/, '');
    const prompt = body.startsWith('فسّر العلاقة')
      ? `اشرح لزملائك ${body.replace(/^فسّر\s+/, '')}`
      : `اشرح لزملائك سبب ما يلي: ${body}`;
    tasks.push({ prompt, answer: cause.answer, short: stripEnd(cause.answer) });
    reserve(cause.key);
  }

  const table = facts.tables[0];
  const listDraft = drafts.application.find(draft => (draft.kind === 'enumerate' || draft.kind === 'diagram') && !used.has(draft.key));
  if (table && table.rows.length >= 3) {
    const [header, ...rows] = table.rows;
    const [first, last] = contrastRows(rows);
    support = { title: table.title, rows: table.rows };
    const answer = [first, last].map(row => `${row[0]}: ${row.slice(1).map((cell, index) => `${header[index + 1] || ''} ${cell}`.trim()).join('، ')}`).join('\n');
    tasks.push({
      prompt: `استغل معطيات السند لتقارن لزملائك بين «${first[0]}» و«${last[0]}» من حيث ${header.slice(1).join(' و')}.`,
      answer,
      short: answer.replace(/\n/g, ' ؛ '),
    });
    reserve(`table:${table.title}`);
    reserve(`table-values:${table.title}`);
  } else if (listDraft) {
    const topic = listDraft.key.replace(/^list:/, '');
    tasks.push({
      prompt: listDraft.kind === 'diagram' ? `لخّص لهم في مخطط ${topic}.` : `بيّن لهم ${topic}.`,
      answer: listDraft.answer,
      short: listDraft.elements.join('، '),
    });
    reserve(listDraft.key);
  }

  const synthesis = drafts.reasoning.find(draft => draft.kind === 'synthesis' && !used.has(draft.key));
  const terms = facts.definitions.slice(0, 4);
  if (synthesis && terms.length >= 3) {
    tasks.push({
      prompt: `اختم المطوية بفقرة منسجمة توظّف فيها المصطلحات الآتية: ${terms.map(item => item.term).join('، ')}.`,
      answer: terms.map(item => `– ${item.term}: ${item.definition}.`).join('\n'),
      short: `توظيف صحيح لـ: ${terms.map(item => item.term).join('، ')}`,
    });
    reserve(synthesis.key);
  } else {
    const fn = drafts.comprehension.find(draft => draft.kind === 'function' && !used.has(draft.key));
    if (fn) {
      tasks.push({ prompt: `وضّح لهم ${fn.prompt.replace(/^ما\s+/, '').replace(/؟$/, '')}.`, answer: fn.answer, short: stripEnd(fn.answer) });
      reserve(fn.key);
    }
  }

  if (tasks.length < 2) return undefined;

  const topic = facts.title || (listDraft ? listDraft.key.replace(/^list:/, '') : '') || facts.definitions[0]?.term || 'الدرس';
  const usedTerms = facts.definitions.slice(0, 4).map(item => item.term);
  const wajaha = splitPoints(3, tasks.map(() => 1), 0.25);
  const criteria: SituationCriterion[] = [
    {
      key: 'wajaha',
      label: INTEGRATION_CRITERIA[0].label,
      indicators: tasks.map((task, index) => ({ text: task.short, points: wajaha[index] })),
    },
    {
      key: 'isti3mal',
      label: INTEGRATION_CRITERIA[1].label,
      indicators: [
        { text: usedTerms.length ? `توظيف المصطلحات العلمية الواردة في الدرس توظيفًا سليمًا (${usedTerms.join('، ')})` : 'توظيف المصطلحات العلمية الواردة في الدرس توظيفًا سليمًا', points: 1 },
        { text: support ? `استغلال معطيات السند (${support.title}) استغلالًا صحيحًا دون خطأ في القيم` : 'استحضار العناصر المطلوبة من مكتسبات الدرس دون خلط', points: 1 },
        { text: cause ? 'صياغة علمية دقيقة تربط السبب بالنتيجة' : 'صياغة علمية دقيقة وسليمة', points: 1 },
      ],
    },
    {
      key: 'insijam',
      label: INTEGRATION_CRITERIA[2].label,
      indicators: [
        { text: 'تسلسل منطقي للأفكار وفق ترتيب التعليمات', points: 0.5 },
        { text: 'عدم التناقض بين الإجابات', points: 0.25 },
        { text: 'تنظيم المطوية ووضوح العرض', points: 0.25 },
      ],
    },
    { key: 'itqan', label: INTEGRATION_CRITERIA[3].label, indicators: [{ text: ITQAN_INDICATOR_TEXT, points: 1 }] },
  ];

  return {
    points: TERM_EXAM_POINTS.situation,
    topic,
    context: `في إطار نشاط نادي العلوم بمتوسطتك حول موضوع «${topic}»، كُلّفت بإعداد مطوية علمية تشرح فيها لزملائك ما تعلّمته في هذا الدرس${support ? '، معتمدًا على السند الآتي ومكتسباتك' : '، معتمدًا على مكتسباتك'}.`,
    ...(support ? { support } : {}),
    tasks: tasks.map((task, index) => ({ number: String(index + 1), prompt: task.prompt, answer: task.answer })),
    criteria,
  };
}

export function buildExamFromSource(text: string, options: ExamFromSourceOptions): GeneratedExam {
  const facts = extractLessonFacts(text);
  const drafts = buildDrafts(facts, options.level);
  const warnings: string[] = [];
  const termExam = isTermExam(options);
  let count = termExam ? 2 : Math.max(1, Math.min(4, Math.round(options.exerciseCount || 3)));

  const totalDrafts = drafts.comprehension.length + drafts.application.length + drafts.reasoning.length;
  if (!totalDrafts) {
    return {
      options,
      header: buildHeader(options),
      exercises: [],
      total: 0,
      facts: summarize(facts),
      warnings: ['لم أجد في الملف تعريفات أو علاقات أو تعدادات واضحة تكفي لصياغة أسئلة. تأكد أن الملف يحتوي نص الدرس نفسه (وليس صورًا غير مقروءة).'],
    };
  }
  const used = new Set<string>();
  // الوضعية الإدماجية تحجز موادها أولًا حتى لا تتكرر المعلومة نفسها في التمرينين.
  const situation = termExam ? buildSituation(facts, drafts, used) : undefined;
  if (termExam && !situation) warnings.push('محتوى الملف لا يكفي لصياغة وضعية إدماجية (تلزم علاقة سببية ووثيقة أو قائمة على الأقل)؛ لم يُضف أي محتوى من خارج الملف.');
  const available = totalDrafts - used.size;
  while (count > 1 && available < count * 2) count -= 1;
  if (count < (termExam ? 2 : options.exerciseCount)) {
    warnings.push(`محتوى الملف يكفي لـ ${count} ${count === 1 ? 'تمرين' : 'تمارين'} فقط دون تكرار المعلومات؛ لم يُضف أي محتوى من خارج الملف.`);
  }

  // توزيع الأسئلة على التمارين حسب التدرج: فهم ← تطبيق ← تركيب واستدلال
  const plan: Array<{ focus: ExerciseFocus; pools: Draft[][] }> =
    count === 1 ? [{ focus: 'متنوع', pools: [drafts.comprehension, drafts.application, drafts.reasoning] }]
      : count === 2 ? [
        { focus: 'فهم واستيعاب', pools: [drafts.comprehension, drafts.application] },
        { focus: 'تركيب واستدلال', pools: [drafts.application, drafts.reasoning, drafts.comprehension] },
      ]
        : count === 3 ? [
          { focus: 'فهم واستيعاب', pools: [drafts.comprehension] },
          { focus: 'تطبيق', pools: [drafts.application, drafts.comprehension] },
          { focus: 'تركيب واستدلال', pools: [drafts.reasoning, drafts.application, drafts.comprehension] },
        ]
          : [
            { focus: 'فهم واستيعاب', pools: [drafts.comprehension] },
            { focus: 'تطبيق', pools: [drafts.application, drafts.comprehension] },
            { focus: 'تطبيق', pools: [drafts.application, drafts.reasoning, drafts.comprehension] },
            { focus: 'تركيب واستدلال', pools: [drafts.reasoning, drafts.application, drafts.comprehension] },
          ];

  const perExercise = count === 1 && !termExam ? 4 : 3;
  const assigned: Draft[][] = plan.map(() => []);
  // جولتان: سؤال واحد على الأقل لكل تمرين، ثم الإكمال حتى الحد.
  for (let round = 0; round < perExercise; round += 1) {
    plan.forEach((step, index) => {
      if (assigned[index].length > round) return;
      for (const pool of step.pools) {
        const next = pool.find(draft => !used.has(draft.key));
        if (next) {
          used.add(next.key);
          assigned[index].push(next);
          break;
        }
      }
    });
  }

  const filled = assigned.map((list, index) => ({ list, step: plan[index] })).filter(item => item.list.length);
  const exercisePoints = termExam
    ? (filled.length === 2 ? [...TERM_EXAM_POINTS.exercises] : [TERM_EXAM_POINTS.part1])
    : (EXERCISE_POINTS[filled.length] || EXERCISE_POINTS[3]);
  const exercises: GeneratedExercise[] = filled.map(({ list, step }, index) => {
    const points = exercisePoints[index];
    const questionPoints = splitPoints(points, list.map(draft => draft.weight), 0.5);
    const table = list.find(draft => draft.kind === 'document') ? facts.tables[0] : undefined;
    return {
      id: uid('gex'),
      label: `التمرين ${ORDINALS[index] || index + 1}`,
      focus: step.focus,
      points,
      ...(table ? { support: { title: table.title, rows: table.rows } } : {}),
      questions: list.map((draft, qIndex) => {
        const qPoints = questionPoints[qIndex];
        const elementPoints = splitPoints(qPoints, draft.elements.length ? draft.elements.map(() => 1) : [1], 0.25);
        return {
          id: uid('gq'),
          number: String(qIndex + 1),
          kind: draft.kind,
          prompt: draft.prompt,
          ...(draft.items ? { items: draft.items } : {}),
          answer: draft.answer,
          points: qPoints,
          elements: (draft.elements.length ? draft.elements : [draft.answer]).map((element, eIndex) => ({ text: element, points: elementPoints[eIndex] ?? 0 })),
          source: draft.source,
        };
      }),
    };
  });

  if (!drafts.reasoning.length) warnings.push('لم يتضمن الملف علاقات سببية صريحة، لذلك لم يُصغ سؤال استدلالي مستقل.');
  if (!facts.tables.length) warnings.push('لا يحتوي الملف جدولًا أو وثيقة قابلة للاستغلال؛ أُعطيت الأولوية لأسئلة التعداد والرسم التخطيطي.');

  return {
    options: { ...options, exerciseCount: exercises.length },
    header: buildHeader(options),
    exercises,
    ...(situation ? { situation } : {}),
    total: exercises.reduce((sum, exercise) => sum + exercise.points, 0) + (situation?.points || 0),
    facts: summarize(facts),
    warnings,
  };
}

const summarize = (facts: LessonFacts) => ({
  definitions: facts.definitions.length,
  functions: facts.functions.length,
  causes: facts.causes.length,
  lists: facts.lists.length,
  tables: facts.tables.length,
});

function buildHeader(options: ExamFromSourceOptions): GeneratedExam['header'] {
  if (isTermExam(options)) {
    const term = options.term?.trim() || 'الفصل الأول';
    return {
      republic: 'الجمهورية الجزائرية الديمقراطية الشعبية',
      ministry: 'وزارة التربية الوطنية',
      directorate: `مديرية التربية لولاية: ${options.directorate?.trim() || '................'}`,
      school: `المتوسطة: ${options.schoolName?.trim() || '................'}`,
      levelLine: `المستوى: ${levelLabel(options.level)}`,
      yearLine: `السنة الدراسية: ${options.schoolYear?.trim() || '................'}`,
      teacher: `الأستاذ(ة): ${options.teacherName?.trim() || '................'}`,
      duration: `المدة: ${options.duration?.trim() || '................'}`,
      subject: 'المادة: علوم الطبيعة والحياة',
      assessmentLine: `اختبار ${term}`,
      title: `اختبار ${term} في مادة علوم الطبيعة والحياة`,
    };
  }
  return {
    republic: 'الجمهورية الجزائرية الديمقراطية الشعبية',
    school: `متوسطة: ${options.schoolName?.trim() || '................'}`,
    levelLine: `السنة الدراسية: ${LEVEL_NAMES[options.level]} متوسط`,
    duration: `المدة: ${options.duration?.trim() || '................'}`,
    subject: 'المادة: علوم الطبيعة والحياة',
    assessmentLine: `${options.assessment} رقم: ${options.number?.trim() || '....'}`,
  };
}

const ITEM_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

const formatPoints = (value: number): string => (Number.isInteger(value) ? String(value) : String(value).replace('.', ','));

/* ───────────────────────── المخرجات ───────────────────────── */

/** نص الوثيقة كاملًا حسب القالب، مع سلّم التصحيح النموذجي في النهاية. */
export function examToPlainText(exam: GeneratedExam, withKey = true): string {
  if (isTermExam(exam.options)) return termExamToPlainText(exam, withKey);
  const h = exam.header;
  const lines: string[] = [
    '-----------------------------------------',
    h.republic,
    h.school,
    `${h.levelLine}          ${h.duration}`,
    `${h.subject}            ${h.assessmentLine}`,
    '',
  ];
  exam.exercises.forEach(exercise => {
    lines.push(`${exercise.label}: (${formatPoints(exercise.points)} ن)`);
    if (exercise.support?.rows) {
      lines.push(`${exercise.support.title}:`);
      exercise.support.rows.forEach(row => lines.push(`| ${row.join(' | ')} |`));
    }
    exercise.questions.forEach(question => {
      lines.push(`${question.number}) ${question.prompt} (${formatPoints(question.points)} ن)`);
      question.items?.forEach((item, index) => lines.push(`   ${ITEM_LETTERS[index] || index + 1}- ${item}`));
    });
    lines.push('');
  });
  lines.push(`المجموع: ${formatPoints(exam.total)} نقطة`);
  lines.push('-----------------------------------------');
  if (withKey) {
    lines.push('', 'سلّم التصحيح النموذجي', '');
    exam.exercises.forEach(exercise => {
      lines.push(`${exercise.label} (${formatPoints(exercise.points)} ن)`);
      exercise.questions.forEach(question => {
        lines.push(`${question.number}) ${question.answer}`);
        lines.push(`   التنقيط (${formatPoints(question.points)} ن): ${question.elements.map(element => `${element.text} [${formatPoints(element.points)}]`).join(' · ')}`);
      });
      lines.push('');
    });
  }
  return lines.join('\n');
}

const escapeHtml = (text: string): string =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** وثيقة HTML للطباعة أو الحفظ كملف Word (A4، من اليمين إلى اليسار). */
export function examToHtml(exam: GeneratedExam, withKey = true): string {
  if (isTermExam(exam.options)) return termExamToHtml(exam, withKey);
  const h = exam.header;
  const letters = ITEM_LETTERS;
  const exercisesHtml = exam.exercises.map(exercise => `
    <section class="ex">
      <h3>${escapeHtml(exercise.label)}: <span class="pts">(${formatPoints(exercise.points)} ن)</span></h3>
      ${exercise.support?.rows ? `<p class="support-title">${escapeHtml(exercise.support.title)}:</p><table class="support">${exercise.support.rows.map((row, index) => `<tr>${row.map(cell => (index === 0 ? `<th>${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join('')}</tr>`).join('')}</table>` : ''}
      <ol class="questions">
        ${exercise.questions.map(question => `<li><span class="q">${escapeHtml(question.prompt)}</span> <span class="pts">(${formatPoints(question.points)} ن)</span>${question.items ? `<ul class="items">${question.items.map((item, index) => `<li><b>${letters[index] || index + 1}-</b> ${escapeHtml(item)}</li>`).join('')}</ul>` : ''}</li>`).join('')}
      </ol>
    </section>`).join('');
  const keyHtml = withKey ? `
    <section class="key">
      <h2>سلّم التصحيح النموذجي</h2>
      <table class="grid">
        <tr><th style="width:16%">التمرين / السؤال</th><th>الإجابة النموذجية</th><th style="width:30%">توزيع النقاط</th><th style="width:8%">المجموع</th></tr>
        ${exam.exercises.map(exercise => exercise.questions.map((question, index) => `
          <tr>
            <td>${index === 0 ? `<b>${escapeHtml(exercise.label)}</b><br/>` : ''}السؤال ${escapeHtml(question.number)}</td>
            <td>${escapeHtml(question.answer).replace(/\n/g, '<br/>')}</td>
            <td>${question.elements.map(element => `${escapeHtml(element.text)} <b>(${formatPoints(element.points)})</b>`).join('<br/>')}</td>
            <td class="c"><b>${formatPoints(question.points)}</b></td>
          </tr>`).join('')).join('')}
        <tr><td colspan="3" class="c"><b>المجموع</b></td><td class="c"><b>${formatPoints(exam.total)}</b></td></tr>
      </table>
    </section>` : '';
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"/><title>${escapeHtml(`${exam.options.assessment} — علوم الطبيعة والحياة`)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  body { font-family: 'Cairo', 'Amiri', 'Traditional Arabic', 'Arial', sans-serif; color: #111; font-size: 13pt; line-height: 1.75; margin: 0; }
  .paper { max-width: 186mm; margin: 0 auto; }
  .head { border: 1.5px solid #111; border-radius: 6px; padding: 6px 10px; margin-bottom: 10px; }
  .head .rep { text-align: center; font-weight: 800; }
  .head .row { display: flex; justify-content: space-between; gap: 12px; font-weight: 700; }
  h3 { margin: 12px 0 4px; font-size: 13.5pt; }
  .pts { font-weight: 700; color: #333; white-space: nowrap; }
  ol.questions { margin: 0; padding-inline-start: 22px; }
  ol.questions > li { margin: 4px 0; }
  ul.items { list-style: none; padding-inline-start: 10px; margin: 2px 0; }
  table.support, table.grid { border-collapse: collapse; width: 100%; margin: 4px 0 8px; font-size: 11.5pt; }
  table.support th, table.support td, table.grid th, table.grid td { border: 1px solid #333; padding: 3px 6px; vertical-align: top; }
  table.support th, table.grid th { background: #eef2f7; }
  .total { text-align: center; font-weight: 800; border-top: 1.5px solid #111; margin-top: 10px; padding-top: 4px; }
  .key { break-before: page; page-break-before: always; }
  .key h2 { text-align: center; font-size: 15pt; margin: 0 0 8px; }
  .c { text-align: center; }
</style></head><body><div class="paper">
  <div class="head">
    <div class="rep">${escapeHtml(h.republic)}</div>
    <div class="row"><span>${escapeHtml(h.school)}</span></div>
    <div class="row"><span>${escapeHtml(h.levelLine)}</span><span>${escapeHtml(h.duration)}</span></div>
    <div class="row"><span>${escapeHtml(h.subject)}</span><span>${escapeHtml(h.assessmentLine)}</span></div>
  </div>
  ${exercisesHtml}
  <div class="total">المجموع: ${formatPoints(exam.total)} نقطة</div>
  ${keyHtml}
</div></body></html>`;
}

/* ───────────────────────── الاختبار الفصلي: الورقة + مذكرة التصحيح الرسمية ───────────────────────── */

const pad2 = (value: number): string => (Number.isInteger(value) && value < 10 ? `0${value}` : formatPoints(value));

function termExamToPlainText(exam: GeneratedExam, withKey: boolean): string {
  const h = exam.header;
  const lines: string[] = [
    '===================================================',
    `${h.republic} - ${h.ministry || 'وزارة التربية الوطنية'}`,
    `${h.directorate || ''}          ${h.school}`,
    `${h.levelLine}              ${h.yearLine || ''}`,
    `${h.subject}    ${h.duration}`,
    '',
    h.title || h.assessmentLine,
    '',
  ];
  if (exam.situation) lines.push(`الجزء الأول: (${pad2(exam.exercises.reduce((sum, exercise) => sum + exercise.points, 0))} نقطة)`, '');
  exam.exercises.forEach(exercise => {
    lines.push(`${exercise.label}: (${pad2(exercise.points)} نقطة)`);
    if (exercise.support?.rows) {
      lines.push(`${exercise.support.title}:`);
      exercise.support.rows.forEach(row => lines.push(`| ${row.join(' | ')} |`));
    }
    exercise.questions.forEach(question => {
      lines.push(`${question.number}) ${question.prompt} (${formatPoints(question.points)} ن)`);
      question.items?.forEach((item, index) => lines.push(`   ${ITEM_LETTERS[index] || index + 1}- ${item}`));
    });
    lines.push('');
  });
  if (exam.situation) {
    const situation = exam.situation;
    lines.push('───────────────────────────────', `الجزء الثاني: الوضعية الإدماجية (${pad2(situation.points)} نقطة)`, '', situation.context);
    if (situation.support?.rows) {
      lines.push(`السند: ${situation.support.title}`);
      situation.support.rows.forEach(row => lines.push(`| ${row.join(' | ')} |`));
    }
    lines.push('المطلوب:');
    situation.tasks.forEach(task => lines.push(`${task.number}) ${task.prompt}`));
    lines.push('');
  }
  lines.push(`المجموع: ${formatPoints(exam.total)} نقطة`, 'بالتوفيق', '===================================================');
  if (withKey) lines.push('', correctionMemoToPlainText(examToCorrectionMemo(exam)), '===================================================');
  return lines.join('\n');
}

function termExamToHtml(exam: GeneratedExam, withKey: boolean): string {
  const h = exam.header;
  const letters = ITEM_LETTERS;
  const supportTable = (support?: { title: string; rows?: string[][] }) => (support?.rows
    ? `<p class="support-title">${escapeHtml(support.title)}:</p><table class="support">${support.rows.map((row, index) => `<tr>${row.map(cell => (index === 0 ? `<th>${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`)).join('')}</tr>`).join('')}</table>`
    : '');
  const part1 = exam.exercises.reduce((sum, exercise) => sum + exercise.points, 0);
  const exercisesHtml = exam.exercises.map(exercise => `
    <section class="ex">
      <h3>${escapeHtml(exercise.label)}: <span class="pts">(${pad2(exercise.points)} نقطة)</span></h3>
      ${supportTable(exercise.support)}
      <ol class="questions">
        ${exercise.questions.map(question => `<li><span class="q">${escapeHtml(question.prompt)}</span> <span class="pts">(${formatPoints(question.points)} ن)</span>${question.items ? `<ul class="items">${question.items.map((item, index) => `<li><b>${letters[index] || index + 1}-</b> ${escapeHtml(item)}</li>`).join('')}</ul>` : ''}</li>`).join('')}
      </ol>
    </section>`).join('');
  const situation = exam.situation;
  const situationHtml = situation ? `
    <hr/>
    <h2 class="part">الجزء الثاني: الوضعية الإدماجية <span class="pts">(${pad2(situation.points)} نقطة)</span></h2>
    <p class="context">${escapeHtml(situation.context)}</p>
    ${supportTable(situation.support ? { title: `السند: ${situation.support.title}`, rows: situation.support.rows } : undefined)}
    <p><b>المطلوب:</b></p>
    <ol class="questions">${situation.tasks.map(task => `<li>${escapeHtml(task.prompt)}</li>`).join('')}</ol>` : '';
  const memoHtml = withKey ? `<div class="page-break"></div>${correctionMemoToHtml(examToCorrectionMemo(exam))}` : '';
  return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"/><title>${escapeHtml(h.title || 'اختبار')}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  body { font-family: 'Cairo', 'Amiri', 'Traditional Arabic', 'Arial', sans-serif; color: #111; font-size: 12.5pt; line-height: 1.7; margin: 0; }
  .paper { max-width: 186mm; margin: 0 auto; }
  .rep { text-align: center; font-weight: 800; line-height: 1.5; }
  .hgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 28px; margin-top: 8px; font-weight: 700; }
  .hgrid .pair { display: flex; gap: 18px; }
  .exam-title { text-align: center; font-size: 15pt; font-weight: 800; color: #1f3a68; margin: 6px 0; }
  hr { border: 0; border-top: 1px solid #333; margin: 10px 0; }
  h2.part { font-size: 13.5pt; color: #1f3a68; margin: 8px 0 4px; }
  h3 { margin: 10px 0 4px; font-size: 13pt; }
  .pts { font-weight: 700; color: #333; white-space: nowrap; }
  ol.questions { margin: 0; padding-inline-start: 22px; }
  ol.questions > li { margin: 4px 0; }
  ul.items { list-style: none; padding-inline-start: 10px; margin: 2px 0; }
  table.support { border-collapse: collapse; width: 100%; margin: 4px 0 8px; font-size: 11.5pt; }
  table.support th, table.support td { border: 1px solid #333; padding: 3px 6px; }
  table.support th { background: #eef2f7; }
  .context { text-align: justify; }
  .total { text-align: center; font-weight: 800; border-top: 1.5px solid #111; margin-top: 10px; padding-top: 4px; }
  .luck { text-align: center; font-weight: 700; margin-top: 4px; }
  .page-break { break-before: page; page-break-before: always; }
  ${CORRECTION_MEMO_CSS}
</style></head><body><div class="paper">
  <div class="rep">${escapeHtml(h.republic)}<br/>${escapeHtml(h.ministry || 'وزارة التربية الوطنية')}</div>
  <div class="hgrid">
    <div>${escapeHtml(h.directorate || '')}</div><div>${escapeHtml(h.school)}</div>
    <div>${escapeHtml(h.levelLine)}</div><div>${escapeHtml(h.yearLine || '')}</div>
    <div>${escapeHtml(h.subject)}</div><div class="pair"><span>${escapeHtml(h.duration)}</span></div>
  </div>
  <hr/>
  <div class="exam-title">${escapeHtml(h.title || h.assessmentLine)}</div>
  ${situation ? `<h2 class="part">الجزء الأول: <span class="pts">(${pad2(part1)} نقطة)</span></h2>` : ''}
  ${exercisesHtml}
  ${situationHtml}
  <div class="total">المجموع: ${formatPoints(exam.total)} نقطة</div>
  <div class="luck">بالتوفيق</div>
  ${memoHtml}
</div></body></html>`;
}

/* ───────────────────────── التحويل إلى مذكرة التصحيح ───────────────────────── */

const KIND_CRITERIA: Record<QuestionKind, string> = {
  definition: 'يعرّف المفاهيم العلمية بدقة',
  fill: 'يوظّف المصطلح العلمي المناسب',
  truefalse: 'يميّز العبارة الصحيحة ويصحّح الخاطئة',
  enumerate: 'يستخرج العناصر المطلوبة من مكتسباته',
  function: 'يحدد دور العنصر بدقة',
  document: 'يستغل معطيات الوثيقة (الجدول) ويقارن',
  diagram: 'ينظّم المعارف في مخطط',
  explain: 'يفسّر علاقة سبب ونتيجة',
  synthesis: 'يوظّف المصطلحات في نص علمي منسجم',
};

const termOf = (text: string): string => stripEnd(text.split(/[:：]/)[0] || text);

/** المفاهيم المستهدفة في سؤال (للعمود «الموارد المعرفية»). */
function conceptsOf(question: GeneratedQuestion, exercise: GeneratedExercise): string[] {
  switch (question.kind) {
    case 'definition': return question.items?.length ? question.items : question.elements.map(element => termOf(element.text));
    case 'fill': return question.elements.map(element => element.text);
    case 'truefalse': return (question.items || []).map(termOf);
    case 'enumerate':
    case 'diagram': return [stripEnd(question.prompt.replace(/^(?:اذكر|استخرج من الدرس|أنجز رسمًا تخطيطيًا يلخص)\s+/, ''))];
    case 'document': return [exercise.support?.title?.replace(/^جدول\s*[:：]?\s*/, '') || 'استغلال جدول'];
    case 'function': return [question.prompt.replace(/^ما\s+/, '').replace(/؟$/, '')];
    case 'explain': return [stripEnd(question.prompt.replace(/^(?:علّل|فسّر)\s*:?\s*/, '').replace(/^العلاقة الواردة في العبارة الآتية:\s*/, '').replace(/[«»]/g, '')).slice(0, 70)];
    default: return [];
  }
}

const uniqueJoin = (items: string[], separator: string, limit = 5): string =>
  Array.from(new Set(items.map(item => item.trim()).filter(Boolean))).slice(0, limit).join(separator);

function remediationRows(exam: GeneratedExam): CorrectionMemoData['remediation'] {
  const rows: CorrectionMemoData['remediation'] = [];
  const seen = new Set<string>();
  const push = (key: string, row: Omit<CorrectionMemoData['remediation'][number], 'id'>) => {
    if (seen.has(key) || rows.length >= (exam.situation && key !== 'situation' ? 3 : 4)) return;
    seen.add(key);
    rows.push({ id: uid('rem'), ...row });
  };
  exam.exercises.forEach(exercise => exercise.questions.forEach(question => {
    const where = `${exercise.label} — س${question.number}`;
    const concepts = uniqueJoin(conceptsOf(question, exercise), '، ', 4);
    if (question.kind === 'definition' || question.kind === 'fill' || question.kind === 'truefalse') {
      push('concepts', { objective: `ضبط المفاهيم: ${concepts}`, activity: 'بطاقات مصطلح/تعريف للمزاوجة، ثم إعادة صياغة التعريف بجملة تامة', support: 'تعاريف الدرس (الملف المصدر)', learners: `من أخطأ في ${where}` });
    } else if (question.kind === 'document') {
      push('document', { objective: `استغلال الوثيقة: ${concepts}`, activity: 'قراءة موجّهة للجدول: استخراج القيم ثم صياغة مقارنة بجملة تامة', support: 'جدول الدرس', learners: `من أخطأ في ${where}` });
    } else if (question.kind === 'explain') {
      push('explain', { objective: `التفسير السببي: ${concepts}`, activity: 'تمرين «سبب ← نتيجة» بالأسهم انطلاقًا من عبارة الدرس، ثم كتابتها بأداة ربط', support: 'عبارات الدرس السببية', learners: `من أخطأ في ${where}` });
    } else if (question.kind === 'enumerate' || question.kind === 'diagram') {
      push('organise', { objective: `تنظيم المعارف: ${concepts}`, activity: 'إكمال مخطط فارغ ثم استرجاع العناصر دون الرجوع إلى الدرس', support: 'مخطط فارغ يعدّه الأستاذ', learners: `من أخطأ في ${where}` });
    } else if (question.kind === 'function') {
      push('function', { objective: `تحديد الأدوار: ${concepts}`, activity: 'جدول «العنصر ← دوره» يملؤه المتعلم من الدرس', support: 'نص الدرس', learners: `من أخطأ في ${where}` });
    }
  }));
  if (exam.situation) {
    push('situation', { objective: 'إنجاز الوضعية الإدماجية (الوجاهة والانسجام)', activity: 'تصحيح جماعي لإجابة نموذجية بشبكة المعايير، ثم إعادة كتابة الفقرة', support: 'شبكة التصحيح بالمعايير', learners: 'من تحصّل على أقل من نصف علامة الوضعية' });
  }
  while (rows.length < 4) rows.push({ id: uid('rem'), objective: '', activity: '', support: '', learners: '' });
  return rows;
}

/** تحويل الوثيقة المولّدة إلى قالب مذكرة التصحيح (الأسئلة، الإجابة النموذجية، سلّم التنقيط، الموارد، المعالجة). */
export function examToCorrectionMemo(exam: GeneratedExam, base?: CorrectionMemoData): CorrectionMemoData {
  const termExam = isTermExam(exam.options);
  const withSituation = Boolean(exam.situation);
  const memo = createDefaultCorrectionMemo(termExam ? 'اختبار' : 'فرض', Math.min(3, Math.max(2, exam.exercises.length)));
  const options = exam.options;
  const part1 = exam.exercises.reduce((sum, exercise) => sum + exercise.points, 0);
  const exercises: CorrectionMemoData['exercises'] = exam.exercises.map(exercise => ({
    id: uid('ex'),
    part: 1 as const,
    label: exercise.label,
    declaredPoints: String(exercise.points),
    maqta: '',
    knowledge: uniqueJoin(exercise.questions.flatMap(question => conceptsOf(question, exercise)), '، '),
    criteria: uniqueJoin(exercise.questions.map(question => KIND_CRITERIA[question.kind]), ' / '),
    source: 'imported' as const,
    questions: exercise.questions.map(question => ({
      id: uid('q'),
      number: question.number,
      text: question.items?.length ? `${question.prompt}\n${question.items.map((item, index) => `${index + 1}- ${item}`).join('\n')}` : question.prompt,
      points: String(question.points),
      expected: question.answer,
      source: 'imported' as const,
      needsReview: true,
      approved: false,
      answerState: 'found' as const,
      answerSourceLabel: `مستخرجة من الملف المصدر${options.sourceTitle ? ` «${options.sourceTitle}»` : ''}`,
      rubric: question.elements.map(element => ({ id: uid('rub'), element: element.text, points: String(element.points) })),
    })),
  }));

  const integration: CorrectionMemoData['integration'] = withSituation && exam.situation
    ? {
        declaredPoints: String(exam.situation.points),
        criteria: memo.integration.criteria.map(criterion => {
          const generated = exam.situation!.criteria.find(item => item.key === criterion.key);
          return generated
            ? { ...criterion, indicators: generated.indicators.map(indicator => ({ id: uid('ind'), text: indicator.text, points: String(indicator.points) })) }
            : criterion;
        }),
      }
    : { ...memo.integration, declaredPoints: '' };

  const merged: CorrectionMemoData = {
    ...memo,
    examType: termExam ? 'اختبار' : 'فرض',
    hasSituation: withSituation,
    term: options.term?.trim() || base?.term || memo.term,
    level: levelLabel(options.level),
    duration: options.duration,
    directorate: options.directorate?.trim() || base?.directorate || memo.directorate,
    schoolName: options.schoolName?.trim() || base?.schoolName || memo.schoolName,
    schoolYear: options.schoolYear?.trim() || base?.schoolYear || memo.schoolYear,
    teacherName: options.teacherName?.trim() || base?.teacherName || memo.teacherName,
    part1DeclaredPoints: String(withSituation ? part1 : exam.total),
    integration,
    exercises,
    resources: [
      ...exercises.map(exercise => ({
        id: uid('res'),
        exerciseLabel: exercise.label,
        maqta: '',
        knowledge: exercise.knowledge,
        criteria: exercise.criteria,
        maqtaSource: 'template' as const,
        knowledgeSource: 'imported' as const,
        criteriaSource: 'imported' as const,
      })),
      ...(withSituation && exam.situation ? [{
        id: uid('res'),
        exerciseLabel: 'الوضعية الإدماجية',
        maqta: '',
        knowledge: exam.situation.topic,
        criteria: 'الوجاهة / الاستعمال السليم لأدوات المادة / الانسجام / الإتقان',
        maqtaSource: 'template' as const,
        knowledgeSource: 'imported' as const,
        criteriaSource: 'imported' as const,
      }] : []),
    ],
    remediation: remediationRows(exam),
    notes: [
      'تُقبل كل صياغة مكافئة علميًا لعناصر الإجابة، دون اشتراط حرفية نص الدرس.',
      'تُجزّأ علامة السؤال حسب عناصر الإجابة الواردة في عمود «ت. الجزئي».',
      withSituation
        ? 'في الوضعية الإدماجية: يُمنح معيارا الانسجام والإتقان إذا قدّم المتعلم إجابة وجيهة عن تعليمة واحدة على الأقل.'
        : 'تُراجع الإجابات المقترحة وتُعتمد من طرف الأستاذ قبل التصحيح.',
    ],
  };
  merged.updatedAt = new Date().toISOString();
  return merged;
}
