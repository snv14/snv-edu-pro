import { CorrectionMemoData, createDefaultCorrectionMemo, levelLabel, uid } from './correctionMemoModel';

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
  };
  exercises: GeneratedExercise[];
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
  };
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
      elements: statements.map((statement, index) => `${index + 1}) ${statement.correct ? 'صحيح' : 'خطأ + التصحيح'}`),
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
    const first = rows[0];
    const last = rows[rows.length - 1];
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
      elements: cause.statement.split(CAUSAL).filter(part => part && !CAUSAL.test(` ${part} `)).map(stripEnd).filter(Boolean).slice(0, 2),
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

export function buildExamFromSource(text: string, options: ExamFromSourceOptions): GeneratedExam {
  const facts = extractLessonFacts(text);
  const drafts = buildDrafts(facts, options.level);
  const warnings: string[] = [];
  let count = Math.max(1, Math.min(4, Math.round(options.exerciseCount || 3)));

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
  while (count > 1 && totalDrafts < count * 2) count -= 1;
  if (count < options.exerciseCount) {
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

  const used = new Set<string>();
  const perExercise = count === 1 ? 4 : 3;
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
  const exercisePoints = EXERCISE_POINTS[filled.length] || EXERCISE_POINTS[3];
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
    total: exercises.reduce((sum, exercise) => sum + exercise.points, 0),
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

/** تحويل الوثيقة المولّدة إلى قالب مذكرة التصحيح (الأسئلة، الإجابة النموذجية، سلّم التنقيط). */
export function examToCorrectionMemo(exam: GeneratedExam, base?: CorrectionMemoData): CorrectionMemoData {
  const memo = createDefaultCorrectionMemo('فرض', Math.min(3, Math.max(2, exam.exercises.length)));
  const merged: CorrectionMemoData = {
    ...memo,
    ...(base ? { teacherName: base.teacherName, schoolName: base.schoolName, directorate: base.directorate, schoolYear: base.schoolYear } : {}),
    examType: 'فرض',
    hasSituation: false,
    level: levelLabel(exam.options.level),
    duration: exam.options.duration,
    schoolName: exam.options.schoolName || base?.schoolName || memo.schoolName,
    part1DeclaredPoints: String(exam.total),
    exercises: exam.exercises.map(exercise => ({
      id: uid('ex'),
      part: 1 as const,
      label: exercise.label,
      declaredPoints: String(exercise.points),
      maqta: '',
      knowledge: '',
      criteria: exercise.focus,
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
        answerSourceLabel: `مستخرجة من الملف المصدر${exam.options.sourceTitle ? ` «${exam.options.sourceTitle}»` : ''}`,
        rubric: question.elements.map(element => ({ id: uid('rub'), element: element.text, points: String(element.points) })),
      })),
    })),
  };
  merged.resources = merged.exercises.map(exercise => ({
    id: uid('res'),
    exerciseLabel: exercise.label,
    maqta: '',
    knowledge: '',
    criteria: exercise.criteria,
    maqtaSource: 'template',
    knowledgeSource: 'template',
    criteriaSource: 'imported',
  }));
  merged.updatedAt = new Date().toISOString();
  return merged;
}
