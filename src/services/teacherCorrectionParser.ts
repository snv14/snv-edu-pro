import type { CorrectionSourceMapping, MappedExercise, MappedQuestion } from './correctionMemoImport';
import { INTEGRATION_CRITERIA } from './correctionMemoModel';

/**
 * مذكرة تصحيح «حرّة» يكتبها الأستاذ (الصيغة الشائعة في المتوسطات):
 * - الجزء الأول: تمارين بعناوين «التمرين الأول/الثاني (06 نقاط)» وإجابات مرقّمة،
 *   والعلامات الجزئية مكتوبة داخل السطر: «… البروتينات 0,5 لأنه …0,5».
 * - الجزء الثاني: جدول الوضعية الإدماجية «التعليمات × المعايير (الوجاهة / استعمال أدوات المادة / الانسجام) × المؤشرات × العلامة».
 * تُقرأ الأرقام الموجودة فقط، ولا تُخترع علامة أو مؤشر.
 */

const ORDINALS: Record<string, string> = {
  'الأول': '1', 'الاول': '1', 'الثاني': '2', 'الثالث': '3', 'الرابع': '4', 'الخامس': '5',
};

const EXERCISE_HEADING = /^[ \t]*التمرين[ \t]*(الأول|الاول|الثاني|الثالث|الرابع|الخامس|[1-5])[^\n]*$/gm;
const PART_TWO = /^[ \t]*(?:الجزء[ \t]*(?:الثاني|2)[^\n]*|الوضعية[ \t]*(?:الإدماجية|الادماجية)[^\n]*)$/m;

const num = (value: string): number => Number(value.replace(',', '.'));

/** العلامة المعلنة في عنوان: «(06 نقاط)» أو «(12نقطة)». */
const headingPoints = (heading: string): number | undefined => {
  const match = heading.match(/([0-9]+(?:[.,][0-9]+)?)[ \t]*(?:نقطة|نقاط|ن)(?=[\s)\]:]|$)/);
  return match ? num(match[1]) : undefined;
};

/**
 * العلامات الجزئية داخل السطر: كسور عشرية (0,5 / 0.25 / 2,5 ن) غير ملتصقة بـ‰ أو %،
 * أو عدد صحيح يتبعه «ن». الأعداد الصحيحة المجردة (السند 01، القسم الى 4) لا تُعد علامات.
 */
const INLINE_MARK = /(?<![0-9/.,])([0-9]{1,2}[.,][0-9]{1,2})(?![0-9‰%/])(?:[ \t]*ن(?![\u0621-\u064A]))?|(?<![0-9/.,])([0-9]{1,2})[ \t]*ن(?![\u0621-\u064A])/g;

interface MarkedText { text: string; marks: number[]; endsWithMark?: boolean }

function takeMarks(line: string, options: { trailingInteger?: boolean } = {}): MarkedText {
  const marks: number[] = [];
  const end = line.trimEnd().length;
  let endsWithMark = false;
  let text = line.replace(INLINE_MARK, (match: string, decimal: string | undefined, integer: string | undefined, offset: number) => {
    marks.push(num(decimal || integer || '0'));
    if (offset + match.trimEnd().length >= end) endsWithMark = true;
    return ' ';
  });
  if (options.trailingInteger) {
    // داخل جدول الوضعية: «… بتركيز مناسب 2» أو سطر لا يحوي إلا العلامة.
    const trailing = text.match(/(^|[\s.])([0-8])[ \t]*$/);
    if (trailing && !/(?:السند|الوثيقة|الشكل|بنسبة|رقم)[ \t]*[0-8][ \t]*$/.test(text)) {
      marks.push(Number(trailing[2]));
      endsWithMark = true;
      text = text.slice(0, (trailing.index || 0) + trailing[1].length);
    }
  }
  return { text: text.replace(/[ \t]+/g, ' ').trim(), marks, endsWithMark };
}

/** أسطر ملفوفة تُدمج بمسافة؛ السطر المنتهي بعلامة أو المبدوء بشرطة يبدأ عنصرًا جديدًا. */
const joinMarked = (items: MarkedText[]): string => {
  let out = '';
  let breakNext = false;
  for (const item of items) {
    if (!item.text) { breakNext = breakNext || item.marks.length > 0; continue; }
    if (out) out += breakNext || /^[-–•*]/.test(item.text) ? '\n' : ' ';
    out += item.text;
    breakNext = Boolean(item.endsWithMark);
  }
  return out.trim();
};

const sum = (values: number[]): number | undefined =>
  values.length ? Math.round(values.reduce((total, value) => total + value, 0) * 100) / 100 : undefined;

const dropPageFooters = (text: string): string =>
  text.replace(/^[ \t]*(?:ال)?ص(?:ّ|)?فحة[ \t]*[0-9]+[ \t]*(?:من|\/)[ \t]*[0-9]+[ \t]*$/gm, '');

function parseExercise(number: string, heading: string, body: string): MappedExercise {
  const lines = body.split('\n').map(line => line.trim()).filter(Boolean);
  const questions: MappedQuestion[] = [];
  let current: { number: string; lines: string[] } | null = null;
  const preamble: string[] = [];
  const flush = () => {
    if (!current) return;
    const parsed = current.lines.map(line => takeMarks(line));
    const marks = parsed.flatMap(item => item.marks);
    // سطر أول بلا علامة تليه أسطر معلَّمة = نص السؤال، والباقي عناصر الإجابة.
    const firstIsPrompt = parsed.length > 1 && parsed[0].marks.length === 0 && parsed.slice(1).some(item => item.marks.length);
    questions.push({
      number: current.number,
      text: firstIsPrompt ? parsed[0].text : '',
      expected: joinMarked(firstIsPrompt ? parsed.slice(1) : parsed),
      points: sum(marks),
    });
    current = null;
  };
  for (const line of lines) {
    const numbered = line.match(/^([0-9]{1,2})[ \t]*[-–)\.:][ \t]*(.*)$/);
    if (numbered && !/^[0-9]/.test(numbered[2])) {
      flush();
      current = { number: numbered[1], lines: numbered[2] ? [numbered[2]] : [] };
      continue;
    }
    if (current) current.lines.push(line);
    else preamble.push(line);
  }
  flush();
  if (!questions.length && preamble.length) {
    // تمرين بلا أسئلة مرقّمة (جدول نتائج + استنتاج): سؤال واحد بعناصر الإجابة كما وردت.
    const parsed = preamble.map(line => takeMarks(line));
    questions.push({ number: '1', text: '', expected: parsed.map(item => item.text).filter(Boolean).join('\n'), points: sum(parsed.flatMap(item => item.marks)) });
  } else if (preamble.length && questions[0]) {
    // سياق قبل السؤال الأول (نص التمرين) يبقى مرجعًا للسؤال الأول.
    const context = preamble.map(line => takeMarks(line).text).filter(Boolean).join(' ');
    if (context && !questions[0].text) questions[0].text = context.slice(0, 600);
  }
  // «التمرين» وحده: القالب يكتب «التمرين الأول/الثاني» من الرقم دون نقاط العنوان.
  return { number, title: 'التمرين', kind: 'exercise', points: headingPoints(heading), questions };
}

export interface SituationInstruction {
  number: string;
  wajaha: { text: string; points?: number };
  tools: { text: string; points?: number };
  coherence: { text: string; points?: number };
  /** العلامة الكاملة للتعليمة إن كُتبت («2ن»). */
  total?: number;
}

const WAJAHA = /^(?:[1-9][ \t]+)?(?:ال)?وجاهة[ \t]*[:：\-–]?[ \t]*/;
const TOOLS = /^(?:[1-9][ \t]+)?(?:ال)?استعمال(?:[ \t]+ال?سليم)?[ \t]+(?:ل?[أا]دوات|ال?[أا]دوات)[ \t]*(?:ال?مادة)?[ \t]*[:：\-–]?[ \t]*/;
const COHERENCE = /^(?:[1-9][ \t]+)?(?:ال)?[اإ]?نسجام[ \t]*[:：\-–]?[ \t]*/;

/** جدول الوضعية: كل «الوجاهة» تفتح تعليمة جديدة، ثم «استعمال أدوات المادة» ثم «الانسجام». */
export function parseSituationTable(text: string): SituationInstruction[] {
  const lines = dropPageFooters(text).split('\n').map(line => line.trim()).filter(Boolean);
  const instructions: SituationInstruction[] = [];
  let current: SituationInstruction | null = null;
  let field: 'wajaha' | 'tools' | 'coherence' | null = null;
  const parts: Record<'wajaha' | 'tools' | 'coherence', MarkedText[]> = { wajaha: [], tools: [], coherence: [] };
  const close = () => {
    if (!current) return;
    for (const key of ['wajaha', 'tools', 'coherence'] as const) {
      const items = parts[key];
      current[key] = { text: joinMarked(items), points: sum(items.flatMap(item => item.marks)) };
      parts[key] = [];
    }
    instructions.push(current);
    current = null;
    field = null;
  };
  for (const raw of lines) {
    let line = raw;
    // العلامة الكاملة للتعليمة: «2ن» / «3.5ن» في خلية مستقلة (قد تلتصق بنهاية سطر).
    let total: number | undefined;
    line = line.replace(/(?:^|[ \t])([0-9]{1,2}(?:[.,][0-9]{1,2})?)[ \t]*ن[ \t]*$/, (_m, value: string) => {
      total = num(value);
      return '';
    }).trim();
    const instructionNumber = line.match(/^([1-9])[ \t]+/)?.[1];
    if (WAJAHA.test(line)) {
      close();
      current = {
        number: instructionNumber || String(instructions.length + 1),
        wajaha: { text: '' }, tools: { text: '' }, coherence: { text: '' },
      };
      field = 'wajaha';
      line = line.replace(WAJAHA, '');
    } else if (current && TOOLS.test(line)) {
      if (instructionNumber) current.number = instructionNumber;
      field = 'tools';
      line = line.replace(TOOLS, '');
    } else if (current && COHERENCE.test(line)) {
      if (instructionNumber) current.number = instructionNumber;
      field = 'coherence';
      line = line.replace(COHERENCE, '');
    } else if (current && field === 'tools' && /^(?:ال)?مادة(?:\s|$)/.test(line)) {
      // بقية خلية «استعمال أدوات | المادة» على السطر الموالي.
      line = line.replace(/^(?:ال)?مادة[ \t]*/, '');
    } else if (current && /^[1-9]$/.test(line) && field !== 'coherence') {
      current.number = line;
      line = '';
    }
    if (current && total !== undefined) current.total = total;
    if (!current || !field) continue;
    if (!line) continue;
    parts[field].push(takeMarks(line, { trailingInteger: field === 'coherence' || /^[0-9]+(?:[.,][0-9]+)?$/.test(line) }));
  }
  close();
  // ترقيم متسلسل عند تكرار رقم أو غيابه.
  const seen = new Set<string>();
  instructions.forEach((item, index) => {
    if (seen.has(item.number)) item.number = String(index + 1);
    seen.add(item.number);
  });
  return instructions.filter(item => item.wajaha.text || item.tools.text || item.coherence.text);
}

/** هل النص مذكرة تصحيح بعلامات جزئية داخلية أو جدول تعليمات للوضعية؟ */
export function looksLikeTeacherCorrection(text: string): boolean {
  const headings = text.match(EXERCISE_HEADING) || [];
  if (!headings.length) return false;
  const marks = (text.match(/(?<![0-9/.,])[0-9]{1,2}[.,][0-9]{1,2}(?![0-9‰%/])/g) || []).length;
  const table = /(?:ال)?وجاهة/.test(text) && /[اإ]?نسجام/.test(text) && /التعليم(?:ات|ة)/.test(text);
  return marks >= 3 || table;
}

export function parseTeacherCorrection(input: string): CorrectionSourceMapping | null {
  const text = dropPageFooters(input);
  if (!looksLikeTeacherCorrection(text)) return null;
  const partTwo = text.match(PART_TWO);
  const splitAt = partTwo?.index ?? text.length;
  // جداول Word: «1 | الإجابة | 0,5» في الجزء الأول، وكل خلية سطرًا مستقلًا في جدول الوضعية.
  const part1 = text.slice(0, splitAt)
    .replace(/\n[ \t]*\|[ \t]*/g, ' | ')
    .replace(/^[ \t]*\|[ \t]*/gm, '')
    .replace(/^([0-9]{1,2})[ \t]*\|[ \t]*/gm, '$1- ')
    .replace(/[ \t]*\|[ \t]*/g, ' ');
  const part2 = text.slice(splitAt).replace(/[ \t]*\|[ \t]*/g, '\n');

  const headings = Array.from(part1.matchAll(EXERCISE_HEADING));
  if (!headings.length) return null;
  const exercises: MappedExercise[] = headings.map((heading, index) => {
    const start = (heading.index || 0) + heading[0].length;
    const end = headings[index + 1]?.index ?? part1.length;
    const word = heading[1];
    return parseExercise(ORDINALS[word] || word, heading[0], part1.slice(start, end));
  }).filter(exercise => exercise.questions.some(question => question.expected || question.text));
  if (!exercises.length) return null;

  const part1Heading = part1.match(/^[ \t]*الجزء[ \t]*(?:الأول|الاول|1)[^\n]*$/m)?.[0] || '';
  const part2Heading = part2.match(/^[^\n]*$/m)?.[0] || '';
  const instructions = part2 ? parseSituationTable(part2) : [];
  if (part2.trim()) {
    const criteria: Array<{ key: 'wajaha' | 'tools' | 'coherence'; number: string; label: string }> = [
      { key: 'wajaha', number: '1', label: INTEGRATION_CRITERIA[0].label },
      { key: 'tools', number: '2', label: INTEGRATION_CRITERIA[1].label },
      { key: 'coherence', number: '3', label: INTEGRATION_CRITERIA[2].label },
    ];
    const questions: MappedQuestion[] = criteria.map(criterion => ({
      number: criterion.number,
      text: criterion.label,
      indicators: instructions.slice(0, 3).map((instruction, index) => ({
        number: String(index + 1),
        text: instruction[criterion.key].text ? `التعليمة ${instruction.number}: ${instruction[criterion.key].text}` : '',
        points: instruction[criterion.key].points,
      })),
    }));
    questions.push({ number: '4', text: INTEGRATION_CRITERIA[3].label, indicators: [] });
    exercises.push({
      number: String(exercises.length + 1),
      title: 'الوضعية الإدماجية',
      kind: 'integration',
      points: headingPoints(part2Heading) ?? headingPoints(part2.split('\n').slice(0, 3).join(' ')),
      questions,
    });
  }

  const part1Points = headingPoints(part1Heading);
  const integrationPoints = exercises.find(exercise => exercise.kind === 'integration')?.points;
  const declared = exercises.filter(exercise => exercise.kind === 'exercise').map(exercise => exercise.points);
  const totalPoints = part1Points !== undefined && integrationPoints !== undefined
    ? part1Points + integrationPoints
    : declared.every(points => points !== undefined) && integrationPoints !== undefined
      ? declared.reduce<number>((total, points) => total + (points || 0), 0) + integrationPoints
      : undefined;

  return {
    source: 'file',
    exercises,
    officialCorrection: true,
    part1Points: part1Points ?? (declared.every(points => points !== undefined) ? declared.reduce<number>((total, points) => total + (points || 0), 0) : undefined),
    totalPoints,
  };
}
