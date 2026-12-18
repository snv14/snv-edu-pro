import { CorrectionMemoData, INTEGRATION_CRITERIA, examStructure, fillFromPlatform, levelLabel, uid } from './correctionMemoModel';
import { LessonMemo, MemoConfig } from '../types';
import { applyApprovedAnswerMemory, APPROVED_MEMORY_LABEL } from './approvedAnswerStore';
import { parseOfficialCorrection } from './officialCorrectionParser';
import { parseTeacherCorrection } from './teacherCorrectionParser';
import { repairExtractedArabic } from './arabicTextRepair';
import { getOfficialCurriculumDatabase } from '../data/memos/curriculumDb';
import type { AgentAnalysis, AgentReadResponse } from './documentAgent';
import { correctionMimeOf, detectCorrectionFormat, isSupportedCorrectionFormat, textFromLocalFormat } from './correctionFileFormats';
import { apiFetch } from './apiClient';

export interface MappedQuestion {
  number: string;
  text: string;
  points?: number | string;
  expected?: string;
  answerState?: 'found' | 'partial' | 'suggested' | 'missing';
  answerSourceLabel?: string;
  indicators?: Array<{ number: string; text: string; points?: number }>;
}

export interface MappedExercise {
  number: string;
  title?: string;
  kind?: 'exercise' | 'integration';
  questions: MappedQuestion[];
  points?: number;
}

export interface MappedMeta {
  level?: string;
  midan?: string;
  maqta?: string;
  kafaa?: string;
  mawrid?: string;
  term?: string;
  duration?: string;
  title?: string;
}

export interface CorrectionSourceMapping {
  title?: string;
  meta?: MappedMeta;
  exercises: MappedExercise[];
  totalPoints?: number | string;
  detectedDocuments?: string[];
  situationText?: string;
  situationFirst?: boolean;
  source: 'file';
  officialCorrection?: boolean;
  part1Points?: number;
}

export interface ExtractionOutcome {
  data: CorrectionMemoData;
  extractedExercises: number;
  extractedQuestions: number;
  extractedPoints: number;
  detectedDocuments?: string[];
  situationText?: string;
  isUnclear?: boolean;
  usedAI: boolean;
  notice: string;
  missing: string[];
}

/** كل صيغ الورقة المقبولة: صور، PDF، Word (DOCX/DOC)، ODT، RTF، PPTX/ODP، XLSX/ODS، HTML، TXT/MD/CSV. */
export const isSupportedCorrectionFile = (file: File): boolean => isSupportedCorrectionFormat(file.name, file.type);

export const readFileAsDataUrl = async (file: File): Promise<string> => {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('تعذر قراءة الملف'));
      reader.readAsDataURL(file);
    });
  }
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  const mime = correctionMimeOf(file.name, file.type);
  return `data:${mime};base64,${btoa(binary)}`;
};

const dataUrlBytes = (dataUrl: string): Uint8Array => {
  try {
    const binary = atob(dataUrl.split(',')[1] || '');
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return new Uint8Array();
  }
};

/** نوع MIME الموحّد داخل رأس dataUrl (بعض المتصفحات ترسل نوعًا فارغًا لملفات RTF/ODT/MD). */
const normalizeDataUrl = (dataUrl: string, mime: string): string => {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return dataUrl;
  return `data:${mime};base64,${dataUrl.slice(comma + 1)}`;
};

const isIntegrationHeading = (heading: string): boolean =>
  /الوضعية\s*(الإدماجية|الادماجية|الإندماجية|الاندماجية|الإندماجيه|الانطلاقية|الانطلاقيه)?/.test(heading)
  || /وضعية\s*(إدماجية|ادماجية|اندماجية|انطلاقية|انطلاقيه)?/.test(heading);

/**
 * إزالة البادئات الوصفية قبل ترويسة الوضعية الإدماجية في أوراق الاختبار:
 * «الثاني: الوضعية الإدماجية»، «القسم: الوضعية ...»، «2- الوضعية ...» وغيرها.
 * تُطبَّق على أسطر الوضعية فقط — لا تُغيَّر ترويسات التمارين.
 */
const stripSituationHeadingPrefix = (line: string): string =>
  line.replace(
    /^[ \t]*(?:(?:القسم|الحالة|المرحلة|المسألة|النوع|البند|المطلب|المرحلة)[ \t]*(?:[ \t]+(?:الثاني|الثانية|الثانيه|2))?[ \t]*[:：.\-–)ـ]{1,3}[ \t]*|(?:الثاني|الثانية|الثانيه|2)[ \t]*[:：.\-–)ـ]{1,3}[ \t]*|(?:الثاني|الثانية|الثانيه|2)[ \t]+[:：.\-–)ـ]{0,3}[ \t]*|[0-9]{1,2}[ \t]*[:：.\-–)ـ][ \t]*|[[:：.\-–)ـ][ \t]*)(?=الوضعية)/,
    '',
  );

const ORDINAL_MAP: Record<string, string> = {
  'الأول': '1', 'الاول': '1',
  'الثاني': '2',
  'الثالث': '3',
  'الرابع': '4',
  'الخامس': '5',
};

/** رصد السندات والوثائق والجداول والرسومات المذكورة في نص الفرض دون اختراع محتوى. */
export function extractDocumentReferences(text: string): string[] {
  const cleaned = (text || '').replace(/\r/g, '');
  if (!cleaned.trim()) return [];
  const found: string[] = [];
  const linePattern = /(?:^|\n)\s*((?:السند|الوثيقة|الجدول|الشكل|المنحنى|الرسم(?:\s+التخطيطي)?)\s*(?:رقم\s*)?[0-9١-٩()أ-ي]*\s*[::\-–]?[^\n]{0,220})/g;
  for (const match of cleaned.matchAll(linePattern)) {
    const snippet = (match[1] || '').trim();
    if (snippet.length >= 4 && !found.includes(snippet)) {
      found.push(snippet);
    }
  }
  return found.slice(0, 12);
}

/**
 * استخراج التمارين من نص ورقة التقييم محليًا، دون أي تخمين:
 * يعتمد على ترويسات التمارين والأسئلة المرقّمة، ويعزل الوضعية (إن وجدت) والوثائق.
 */
export function parseExamTextLocally(text: string): CorrectionSourceMapping | null {
  // ترقيم التطويل (1ـ 2ـ) يُحوَّل إلى ترقيم قياسي قبل أن تزيل مرحلة إصلاح النص علامة التطويل.
  const cleaned = repairExtractedArabic((text || '').replace(/^([0-9\u0660-\u0669\u06F0-\u06F9]{1,2})[ \t]*ـ[ \t]*/gm, '$1) '))
    .replace(/[\u0660-\u0669]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[\u06F0-\u06F9]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));

  if (!cleaned.trim()) return null;
  const official = parseOfficialCorrection(cleaned) || parseTeacherCorrection(cleaned);
  if (official) return official;

  // الجزآن حاويتان لا تمرينان؛ لا نحذف ترويسة الوضعية نفسها.
  // البادئات الوصفية قبل ترويسة الوضعية (مثل «الثاني: الوضعية الإدماجية») تُزال
  // حتى تُقرأ الوضعية الإدماجية من أوراق الاختبار الحقيقية.
  const structuralText = cleaned
    .replace(/^[ \t]*الجزء[ \t]+(?:الأول|الاول|1)[^\n]*$/gm, '')
    .replace(/^[ \t]*الجزء[ \t]+(?:الثاني|2)[ \t]*[:：.\-–]?[ \t]*(?=الوضعية)/gm, '')
    .replace(/^[ \t]*الجزء[ \t]+(?:الثاني|2)[^\n]*$/gm, '')
    .split('\n')
    .map(line => stripSituationHeadingPrefix(line))
    .join('\n');
  const exercisePattern = /(?:^|\n)\s*(التمرين(?:\s+(?:الأول|الاول|الثاني|الثالث|الرابع|الخامس))?|الوضعية(?:\s+(?:الإدماجية|الادماجية|الإندماجية|الاندماجية|الإندماجيه|الانطلاقية|الانطلاقيه))?)[ \t]*([0-9]*)?[ \t]*[:：.\-–]?[ \t]*(?:\([ \t]*([0-9]+(?:[.,][0-9]+)?)[ \t]*(?:نقطة|نقاط|ن)[ \t]*\))?[ \t]*[:：.\-–]?[ \t]*/g;
  const matches = Array.from(structuralText.matchAll(exercisePattern));
  if (!matches.length) return null;

  const exercises: MappedExercise[] = [];
  let situationText = '';
  // أسئلة الوضعية الإدماجية تُرقَّم أحيانًا بالحروف (أ) ب) ج) أو بعلامة التطويل (1ـ)؛
  // التمارين العادية تبقى بترقيم رقمي فقط كما في الأوراق الرسمية.
  const digitQuestionPattern = /(?:^|\n)\s*([0-9]{1,2})\s*[)\-–.:]([\s\S]*?)(?=\n\s*(?:[0-9]{1,2})\s*[)\-–.:]|\n\s*(?:التمرين|الجزء|الوضعية)|$)/g;
  const integrationQuestionPattern = /(?:^|\n)\s*([0-9]{1,2}|[أإآا-ي])\s*[)\-–.:ـ]([\s\S]*?)(?=\n\s*(?:[0-9]{1,2}|[أإآا-ي])\s*[)\-–.:ـ]|\n\s*(?:التمرين|الجزء|الوضعية)|$)/g;
  matches.forEach((match, index) => {
    const start = (match.index || 0) + match[0].length;
    const end = index + 1 < matches.length ? (matches[index + 1].index || structuralText.length) : structuralText.length;
    const body = structuralText.slice(start, end);
    const rawHeading = match[1] || '';
    const ordinalWord = Object.keys(ORDINAL_MAP).find(word => rawHeading.includes(word));
    const heading = rawHeading.includes('الجزء') ? 'الجزء' : rawHeading.startsWith('التمرين') ? 'التمرين' : rawHeading;
    const number = match[2] || (ordinalWord ? ORDINAL_MAP[ordinalWord] : String(index + 1));

    const integration = isIntegrationHeading(rawHeading);
    const questionPattern = integration ? integrationQuestionPattern : digitQuestionPattern;
    const questionMatches = Array.from(body.matchAll(questionPattern));
    const questions: MappedQuestion[] = questionMatches
      .map(questionMatch => {
        const questionNumber = questionMatch[1];
        const rawText = (questionMatch[2] || '').trim();
        const pointsMatch = rawText.match(/\(?\s*([0-9]+(?:[.,][0-9]+)?)\s*(?:نقطة|نقاط|ن|pts?|points?)\s*\)?/i);
        const textWithoutPoints = pointsMatch ? rawText.replace(pointsMatch[0], '').trim() : rawText;
        if (!textWithoutPoints && !pointsMatch) return null;
        const result: MappedQuestion = { number: questionNumber, text: textWithoutPoints };
        if (pointsMatch) result.points = Number(pointsMatch[1].replace(',', '.'));
        return result;
      })
      .filter((item): item is MappedQuestion => Boolean(item));

    if (integration && body.trim() && !situationText) {
      situationText = body.trim();
    }
    if (questions.length) {
      exercises.push({
        number,
        title: heading,
        kind: integration ? 'integration' : 'exercise',
        ...(match[3] ? { points: Number(match[3].replace(',', '.')) } : {}),
        questions,
      });
    } else if (integration && body.trim()) {
      exercises.push({
        number,
        title: heading,
        kind: 'integration',
        ...(match[3] ? { points: Number(match[3].replace(',', '.')) } : {}),
        questions: [{ number: '1', text: body.trim().slice(0, 1200) }],
      });
    }
  });

  if (!exercises.length) return null;

  const totalMatch = cleaned.match(/(?:المجموع|مجموع\s+النقاط|العلامة\s+النهائية)\s*[::]?\s*([0-9]+(?:[.,][0-9]+)?)\s*(?:ن|نقطة)?/);
  const detectedDocuments = extractDocumentReferences(cleaned);
  return {
    exercises,
    totalPoints: totalMatch ? Number(totalMatch[1].replace(',', '.')) : undefined,
    ...(detectedDocuments.length ? { detectedDocuments } : {}),
    ...(situationText ? { situationText } : {}),
    situationFirst: exercises[0]?.kind === 'integration',
    source: 'file',
  };
}

const toPointsString = (value: unknown): string => {
  if (value === undefined || value === null || value === '') return '';
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  return Number.isFinite(parsed) ? String(parsed) : '';
};

const asText = (value: unknown, max = 4000): string => (typeof value === 'string' ? value.slice(0, max) : '');

const normalizeMeta = (parsed: any): MappedMeta => ({
  level: asText(parsed?.meta?.level, 80),
  midan: asText(parsed?.meta?.midan, 300),
  maqta: asText(parsed?.meta?.maqta, 300),
  kafaa: asText(parsed?.meta?.kafaa, 800),
  mawrid: asText(parsed?.meta?.mawrid, 300),
  term: asText(parsed?.meta?.term, 60),
  duration: asText(parsed?.meta?.duration, 60),
  title: asText(parsed?.meta?.title, 200),
});

const normalizeExercises = (parsed: any): MappedExercise[] =>
  Array.isArray(parsed?.exercises)
    ? parsed.exercises
      .map((exercise: any, index: number): MappedExercise => {
        const title = asText(exercise?.title, 120);
        return {
          number: String(exercise?.number || index + 1),
          title: title || undefined,
          points: typeof exercise?.points === 'number' ? exercise.points : undefined,
          kind: exercise?.kind === 'integration' || isIntegrationHeading(title) ? 'integration' : 'exercise',
          questions: Array.isArray(exercise?.questions)
            ? exercise.questions
              .map((question: any, qIndex: number): MappedQuestion => ({
                number: String(question?.number || qIndex + 1),
                text: asText(question?.text, 2000).trim(),
                points: question?.points,
                expected: asText(question?.expected, 4000),
                answerState: ['found', 'partial', 'suggested', 'missing'].includes(question?.answerState) ? question.answerState : undefined,
                answerSourceLabel: asText(question?.answerSourceLabel, 300),
                indicators: Array.isArray(question?.indicators) ? question.indicators : undefined,
              }))
              .filter(question => parsed?.officialCorrection || question.text || question.expected || question.indicators?.length)
            : [],
        };
      })
      .filter((exercise: MappedExercise) => parsed?.officialCorrection || exercise.questions.length > 0)
    : [];

/**
 * تطبيق بنية الورقة على التمارين المستخرجة:
 * الفرض يحتفظ بالتمارين فقط، والاختبار بتمرينين ثم وضعية إدماجية في معاييرها.
 */
const buildExercises = (
  mapping: CorrectionSourceMapping,
  examType: 'فرض' | 'اختبار',
  base: CorrectionMemoData,
  fileName: string
) => {
  const structure = examStructure(examType);
  const plain = mapping.exercises.filter(exercise => exercise.kind !== 'integration');
  const integration = mapping.exercises.filter(exercise => exercise.kind === 'integration');
  const selected = plain.slice(0, examType === 'اختبار' ? structure.exercises : 6);

  const exercises = selected.map((exercise, index) => {
    const fallbackLabel = index === 0 ? 'التمرين الأول' : index === 1 ? 'التمرين الثاني' : `التمرين ${index + 1}`;
    const fromFile = exercise.title && !/^(التمرين|الجزء)$/.test(exercise.title)
      ? `${exercise.title} ${exercise.number}`
      : fallbackLabel;
    return {
      id: uid('ex'),
      part: 1 as const,
      label: `${fromFile} — ${fileName}`.slice(0, 120),
      declaredPoints: toPointsString(exercise.points),
      maqta: base.exercises[index]?.maqta || '',
      knowledge: base.exercises[index]?.knowledge || '',
      criteria: base.exercises[index]?.criteria || '',
      source: 'imported' as const,
      questions: exercise.questions.map((question, qIndex) => ({
        id: uid('q'),
        number: question.number || String(qIndex + 1),
        text: (question.text || '').trim(),
        points: toPointsString(question.points),
        expected: (question.expected || '').trim(),
        source: 'imported' as const,
        needsReview: Boolean(question.answerState) || !question.text,
        approved: false,
        answerState: question.answerState,
        answerSourceLabel: question.answerSourceLabel,
      })),
    };
  });

  return { exercises, integration };
};

export interface ImportCorrectionArgs {
  file: File;
  dataUrl: string;
  examType: 'فرض' | 'اختبار';
  current: CorrectionMemoData;
  lesson?: LessonMemo | null;
  curriculum?: LessonMemo[];
  level?: string;
  config?: MemoConfig;
  /** قراءة عبر وكيل المستندات المحلي بدل مسار التحليل العادي. */
  viaAgent?: boolean;
  /** تفعيل اكتشاف الوضعية الاختيارية في الفرض (النماذج المرنة C وD). */
  allowFlexibleSituation?: boolean;
  /** متابعة مراحل القراءة (مثل نسبة التعرف الضوئي) لعرضها للأستاذ. */
  onProgress?: (message: string) => void;
}

/** تحويل تحليل وكيل المستندات إلى صيغة المصدر التي يستهلكها قالب التصحيح. */
export function correctionMappingFromAgentAnalysis(
  analysis: AgentAnalysis,
  fileName: string,
): CorrectionSourceMapping | null {
  if (!analysis.exercises.length) return null;
  const best = analysis.matches[0];
  const baseName = fileName ? fileName.replace(/\.[^.]+$/, '') : analysis.title;
  return {
    title: baseName,
    meta: {
      level: analysis.levelLabel,
      midan: best?.midan || '',
      maqta: best?.maqta || '',
      kafaa: best?.kafaa || '',
      mawrid: best?.mawrid || '',
      term: '',
      duration: '',
      title: baseName,
    },
    exercises: analysis.exercises.map(exercise => ({
      number: exercise.number,
      title: exercise.title,
      kind: exercise.kind,
      points: exercise.points ?? undefined,
      questions: exercise.questions.map(question => ({
        number: question.number,
        text: question.text,
        expected: question.expected,
        answerState: question.answerState,
        answerSourceLabel: question.answerSourceLabel,
        indicators: question.indicators,
        points: question.points === null ? undefined : question.points,
      })),
    })),
    situationText: analysis.situationText,
    situationFirst: analysis.situationFirst,
    detectedDocuments: analysis.detectedDocuments,
    officialCorrection: analysis.officialCorrection,
    part1Points: analysis.part1Points ?? undefined,
    totalPoints: analysis.totalPoints ?? (analysis.pointsSum > 0 ? analysis.pointsSum : undefined),
    source: 'file',
  };
}

/** تحويل JSON خدمة التحليل المحلية إلى مصدر قالب التصحيح. */
const mappingFromServicePayload = (payload: any): CorrectionSourceMapping | null => {
  if (typeof payload?.json !== 'string' || !payload.json.trim()) return null;
  const parsed = JSON.parse(payload.json);
  const exercises = normalizeExercises(parsed);
  if (!exercises.length) return null;
  return {
    title: asText(parsed?.title, 200),
    // تصنيف المنهاج من الخادم استدلالي وليس بيانات مقروءة؛ يُعاد ربط كل تمرين محليًا.
    meta: parsed?.source === 'local'
      ? { ...normalizeMeta(parsed), midan: '', maqta: '', kafaa: '', mawrid: '' }
      : normalizeMeta(parsed),
    exercises,
    totalPoints: parsed?.totalPoints,
    situationText: asText(parsed?.situationText, 12000) || undefined,
    situationFirst: typeof parsed?.situationFirst === 'boolean' ? parsed.situationFirst : undefined,
    detectedDocuments: Array.isArray(parsed?.detectedDocuments) ? parsed.detectedDocuments.filter((item: unknown): item is string => typeof item === 'string').slice(0, 12) : undefined,
    officialCorrection: parsed?.officialCorrection === true,
    part1Points: typeof parsed?.part1Points === 'number' ? parsed.part1Points : undefined,
    source: 'file',
  };
};

interface ServiceRead {
  mapping: CorrectionSourceMapping | null;
  status: number;
  error: string;
  notes: string[];
}

/** خدمة التحليل المحلية للمنصة: تقرأ المرفق (Word/ODT/PPTX/XLSX/PDF النصي…) أو نصًا جاهزًا. */
async function analyzeWithPlatform(args: {
  examType: string;
  examText?: string;
  attachment?: { name: string; mimeType: string; size: number; dataUrl: string };
}): Promise<ServiceRead> {
  try {
    const response = await apiFetch('/api/correction/analyze-source', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        examType: args.examType,
        examText: args.examText || '',
        attachments: args.attachment ? [args.attachment] : [],
      }),
    });
    const payload = await response.json().catch(() => ({}));
    const notes = Array.isArray(payload?.notes) ? payload.notes.filter((note: unknown) => typeof note === 'string') : [];
    if (!response.ok) {
      return { mapping: null, status: response.status, error: typeof payload?.error === 'string' ? payload.error : '', notes };
    }
    return { mapping: mappingFromServicePayload(payload), status: response.status, error: '', notes };
  } catch {
    return { mapping: null, status: 0, error: 'تعذر الاتصال بخدمة التحليل', notes: [] };
  }
}

const canReadVisually = (): boolean => typeof window !== 'undefined' && typeof document !== 'undefined';

/**
 * الاستيراد بكل الصيغ، وكل القراءة محلية داخل المنصة دون مزوّد خارجي:
 * - TXT/MD/CSV/JSON/HTML/RTF: تُفك في المتصفح مباشرة.
 * - Word (DOCX/DOC)، ODT، PowerPoint (PPTX/ODP)، Excel (XLSX/ODS)، PDF النصي: خادم المنصة.
 * - الصور وPDF المصوّر: تعرف ضوئي عربي/فرنسي داخل المتصفح.
 * ثم يُعبّأ قالب مذكرة التصحيح (التمارين، الأسئلة، النقاط، الوضعية) وتُطبّق بنية نوع الورقة.
 * أي فشل يُعلن صراحة، ولا تُملأ خانات بالظن.
 */
export async function importCorrectionFile(args: ImportCorrectionArgs): Promise<ExtractionOutcome> {
  const { file, examType, current, lesson, curriculum, config, viaAgent = false, allowFlexibleSituation = false, onProgress } = args;
  const selectedLevel = args.level || config?.level || lesson?.level || '';
  let readerLevel = selectedLevel;
  const lessons = curriculum?.length ? [...curriculum] : getOfficialCurriculumDatabase();
  if (lesson && !lessons.includes(lesson)) lessons.push(lesson);
  // لا نفترض أن الدرس المفتوح يطابق الورقة المستوردة.
  const base = fillFromPlatform(current, { config, level: selectedLevel }).data;
  const format = detectCorrectionFormat(file.name, file.type);
  const mime = format?.mime || file.type || 'application/octet-stream';
  const dataUrl = normalizeDataUrl(args.dataUrl, mime);
  let mapping: CorrectionSourceMapping | null = null;
  let notice = '';
  let pdfVisualAttempted = false;
  let readVia: 'text' | 'server' | 'agent' | 'ocr' | 'pdf-layer' = 'server';
  const readerNotes: string[] = [];
  const usedAI = false; // Compatibility field for the import recovery UI; all readers are local.

  /** نص مقروء ← قالب: المحلل المحلي أولًا ثم محلل الخادم الأوسع (الوكيل المحلي). */
  const mapText = async (text: string): Promise<CorrectionSourceMapping | null> => {
    if (!text.trim()) return null;
    const local = parseExamTextLocally(text);
    if (local?.officialCorrection) return local;
    if (local) {
      const { analyzeDocumentLocally } = await import('./documentAgent');
      const analyzed = analyzeDocumentLocally(text, { examType, level: selectedLevel, fileName: file.name, lessons });
      readerLevel = analyzed.level || selectedLevel;
      // Preserve the existing parser's structure, references and totals; only add answers.
      for (const [i, exercise] of local.exercises.entries()) {
        if (exercise.kind === 'integration') continue;
        for (const [j, question] of exercise.questions.entries()) {
          const answer = analyzed.exercises[i]?.questions[j];
          if (answer?.text === question.text) {
            question.expected = answer.expected;
            question.answerState = answer.answerState;
            question.answerSourceLabel = answer.answerSourceLabel;
          }
        }
      }
      return local;
    }
    if (!canReadVisually()) return null;
    const service = await analyzeWithPlatform({ examType, examText: text.slice(0, 120_000) });
    return service.mapping;
  };

  /** PDF مصوّر أو بخطوط بلا خريطة: pdf.js داخل المتصفح ثم القراءة البصرية للصفحات. */
  const readPdfVisually = async (): Promise<{ mapping: CorrectionSourceMapping | null; notice: string }> => {
    try {
      const { readPdfInBrowser } = await import('./correctionOcr');
      const pdf = await readPdfInBrowser(file, onProgress);
      readVia = pdf.method === 'ocr' ? 'ocr' : 'pdf-layer';
      if (pdf.unreadPages?.length) readerNotes.push(`لم تُقرأ الصفحات ${pdf.unreadPages.join('، ')} كاملة؛ راجعها أو ارفعها منفصلة.`);
      onProgress?.('تحليل النص المقروء…');
      const visualMapping = await mapText(pdf.text);
      if (visualMapping) return { mapping: visualMapping, notice: '' };
      return {
        mapping: null,
        notice: pdf.text.trim()
          ? 'قُرئ ملف PDF لكن لم تظهر تمارين مرقّمة بوضوح. راجع جودة المسح أو الصق النص أو أدخل التمارين يدويًا.'
          : 'لم يُقرأ نص من ملف PDF. أعد مسحه بدقة أعلى أو الصق النص يدويًا.',
      };
    } catch {
      return { mapping: null, notice: 'تعذر فتح ملف PDF في المتصفح للقراءة البصرية. الصق نص الورقة أو أدخل التمارين يدويًا.' };
    }
  };

  // PDF المختلط قد يعيد طبقة نص ناقصة من الخادم؛ نقرأ كل صفحة في المتصفح أولاً.
  if (format?.kind === 'pdf' && canReadVisually()) {
    pdfVisualAttempted = true;
    const visual = await readPdfVisually();
    mapping = visual.mapping;
    notice = visual.notice;
  }

  if (mapping) {
    // استُخرجت الورقة بالفعل من PDF داخل المتصفح.
  } else if (!format) {
    notice = 'صيغة الملف غير معروفة. المقبول: صورة، PDF، Word، ODT، RTF، PowerPoint، Excel، HTML أو ملف نصي.';
  } else if (format.kind === 'text' || format.kind === 'html' || format.kind === 'rtf') {
    readVia = 'text';
    onProgress?.('قراءة نص الملف…');
    const text = textFromLocalFormat(dataUrlBytes(dataUrl), format);
    mapping = await mapText(text);
    if (!mapping) {
      notice = text.trim()
        ? 'لم أتعرف على تمارين مرقّمة في الملف النصي. حرّر التمارين يدويًا.'
        : 'الملف النصي فارغ.';
    }
  } else if (format.kind === 'image') {
    readVia = 'ocr';
    if (!canReadVisually()) {
      notice = 'قراءة الصور تتم بالتعرف الضوئي داخل المتصفح. الصق نص الورقة أو أدخل التمارين يدويًا.';
    } else {
      try {
        const { ocrImageFile } = await import('./correctionOcr');
        const text = await ocrImageFile(file, onProgress);
        onProgress?.('تحليل النص المقروء…');
        mapping = await mapText(text);
        if (!mapping) {
          notice = text.trim()
            ? 'قُرئت الصورة لكن لم تظهر تمارين مرقّمة بوضوح (صورة باهتة أو مائلة). صوّر الورقة بإضاءة جيدة، أو الصق النص، أو أدخل التمارين يدويًا.'
            : 'لم يُقرأ نص من الصورة. صوّر الورقة بوضوح أكبر أو الصق النص يدويًا.';
        }
      } catch {
        notice = 'تعذر تشغيل القراءة البصرية المحلية في هذا المتصفح. الصق نص الورقة أو أدخل التمارين يدويًا.';
      }
    }
  } else if (viaAgent) {
    readVia = 'agent';
    onProgress?.('وكيل المستندات يقرأ الملف…');
    try {
      const response = await apiFetch('/api/agent/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: file.name, mimeType: mime, dataUrl, examType, level: selectedLevel }),
      });
      const payload = await response.json().catch(() => ({} as AgentReadResponse));
      if (!response.ok) {
        notice = typeof (payload as any)?.error === 'string'
          ? `تعذر على وكيل المستندات قراءة الملف: ${(payload as any).error}. أدخل التمارين يدويًا.`
          : 'تعذر على وكيل المستندات قراءة الملف. أدخل التمارين يدويًا.';
      } else if ((payload as AgentReadResponse)?.read?.needsVision) {
        notice = 'وكيل المستندات قرأ الملف لكنه مصوّر؛ تعذرت قراءته بصريًا. الصق النص أو أدخل التمارين يدويًا.';
      } else {
        const agentAnalysis = (payload as AgentReadResponse)?.analysis;
        readerLevel = agentAnalysis?.level || selectedLevel;
        mapping = agentAnalysis ? correctionMappingFromAgentAnalysis(agentAnalysis, file.name) : null;
        if (mapping?.meta) {
          mapping.meta = { ...mapping.meta, midan: '', maqta: '', kafaa: '', mawrid: '' };
        }
        if (mapping) notice = '';
        if (!mapping) notice = 'لم يستخرج وكيل المستندات تمارين مرقّمة من الملف. أدخل التمارين يدويًا أو الصق النص.';
      }
    } catch {
      notice = 'تعذر الاتصال بوكيل المستندات. أدخل التمارين يدويًا.';
    }
    if (!mapping && format.kind === 'pdf' && !pdfVisualAttempted && canReadVisually()) {
      const visual = await readPdfVisually();
      if (visual.mapping) {
        mapping = visual.mapping;
        notice = '';
      }
    }
  } else {
    // Word/ODT/PowerPoint/Excel تُقرأ داخل المتصفح أولًا: تعمل حتى على الاستضافة الثابتة بلا خادم.
    if (format.kind === 'office' || format.kind === 'doc') {
      onProgress?.('قراءة المستند داخل المتصفح…');
      const { readOfficeInBrowser } = await import('./browserOfficeReader');
      const officeText = await readOfficeInBrowser(dataUrlBytes(dataUrl), file.name);
      if (officeText.trim()) {
        readVia = 'text';
        if (format.kind === 'doc') readerNotes.push('قراءة تقريبية لملف Word القديم (.doc)؛ راجع الأسئلة والنقاط قبل الاعتماد.');
        onProgress?.('تحليل النص المقروء…');
        mapping = await mapText(officeText);
        if (!mapping) notice = 'قُرئ المستند لكن لم تظهر تمارين مرقّمة بوضوح. حرّر التمارين يدويًا أو الصق النص.';
      }
    }
  }
  if (!mapping && format && !viaAgent && (format.kind === 'pdf' || format.kind === 'office' || format.kind === 'doc')) {
    onProgress?.(format.kind === 'pdf' ? 'قراءة طبقة نص PDF…' : 'قراءة المستند على خادم المنصة…');
    const service = await analyzeWithPlatform({
      examType,
      attachment: { name: file.name, mimeType: mime, size: file.size, dataUrl },
    });
    readerNotes.push(...service.notes);
    mapping = service.mapping;
    if (mapping) notice = '';

    // PDF مصوّر أو بخطوط بلا خريطة: pdf.js داخل المتصفح ثم القراءة البصرية للصفحات.
    if (!mapping && format.kind === 'pdf' && !pdfVisualAttempted && canReadVisually()) {
      const visual = await readPdfVisually();
      mapping = visual.mapping;
      notice = visual.notice;
    } else if (!mapping && notice && [0, 404, 405, 501, 502, 504].includes(service.status)) {
      // لا خادم (استضافة ثابتة): نُبقي ملاحظة القارئ المحلي لأنها أدق من «تعذر الاتصال».
    } else if (!mapping) {
      if (service.status === 0) notice = 'تعذر الاتصال بخدمة التحليل. أدخل التمارين يدويًا.';
      else if (service.status === 503) {
        notice = service.error
          ? `${service.error} أدخل التمارين يدويًا أو الصق النص.`
          : 'لم أقرأ تمارين من هذا الملف. الصق النص أو أدخل التمارين يدويًا ثم استعمل «تعبئة من قاعدة البيانات» و«اقتراح التنقيط».';
      } else if (service.status >= 400) {
        notice = service.error ? `تعذر تحليل الملف: ${service.error}. أدخل التمارين يدويًا.` : 'تعذر تحليل الملف. أدخل التمارين يدويًا.';
      } else {
        notice = 'لم أستخرج أسئلة قابلة للاعتماد من الملف. أدخل التمارين يدويًا.';
      }
    }
  }

  if (!mapping) {
    return {
      data: { ...base, examType },
      extractedExercises: 0,
      extractedQuestions: 0,
      extractedPoints: 0,
      usedAI: false,
      notice,
      missing: ['التمارين', 'الأسئلة', 'النقاط'],
    };
  }

  // ذاكرة الإجابات تبقى في جهاز الأستاذ؛ تُطبق بعد عودة تحليل الخادم، لا تُرسل إليه.
  if (!mapping.officialCorrection) {
    try {
      const level = selectedLevel || ({ 'السنة الأولى متوسط': '1am', 'السنة الثانية متوسط': '2am', 'السنة الثالثة متوسط': '3am', 'السنة الرابعة متوسط': '4am' } as Record<string, string>)[mapping.meta?.level || ''] || readerLevel;
      if (level) await applyApprovedAnswerMemory({ level, examType, exercises: mapping.exercises.filter(ex => ex.kind !== 'integration').map(ex => ({ questions: ex.questions.filter(q => !q.expected?.trim() || q.answerState !== 'found') })) });
    } catch (error) { readerNotes.push('تعذر قراءة ذاكرة الإجابات المحلية.'); }
  }
  // مسار Word وPDF وخدمة الوكيل يسترجعان المذكرات المحلية بعد القراءة، دون إرسالها للخادم.
  if (!mapping.officialCorrection) {
    const level = selectedLevel || ({ 'السنة الأولى متوسط': '1am', 'السنة الثانية متوسط': '2am', 'السنة الثالثة متوسط': '3am', 'السنة الرابعة متوسط': '4am' } as Record<string, string>)[mapping.meta?.level || ''] || readerLevel;
    const { linkReaderQuestionsToCurriculum } = await import('./documentAgent');
    linkReaderQuestionsToCurriculum(mapping.exercises, level, lessons);
  }
  const memoryCount = mapping.exercises.flatMap(ex => ex.questions).filter(q => q.answerSourceLabel === APPROVED_MEMORY_LABEL).length;
  const { exercises, integration } = buildExercises(mapping, examType, base, file.name);
  const fileHasSituation = allowFlexibleSituation && integration.length > 0;
  const effectiveSituation = examType === 'اختبار' || fileHasSituation;

  const integrationQuestions = integration.flatMap(exercise => exercise.questions);
  const criteria = base.integration.criteria.map(criterion => structuredClone(criterion));
  if (effectiveSituation && mapping.officialCorrection) {
    // خانات القالب ثابتة وفارغة؛ المؤشر المقروء يوضع في خانته المرقمة فقط.
    criteria.forEach((criterion, index) => {
      criterion.indicators = Array.from({ length: index === 3 ? 1 : 3 }, () => ({ id: uid('ind'), text: '', points: '' }));
    });
    for (const question of integrationQuestions) {
      const criterion = criteria[Number(question.number) - 1];
      if (!criterion) continue;
      for (const ind of question.indicators || []) {
        const slot = criterion.indicators[Number(ind.number) - 1];
        if (!slot) continue;
        slot.text = ind.text;
        slot.points = toPointsString(ind.points);
      }
    }
  } else if (effectiveSituation && integrationQuestions.length) {
    integrationQuestions.forEach((question, index) => {
      const criterion = criteria[index % criteria.length];
      const indicator = criterion.indicators.find(item => !item.text.trim()) || criterion.indicators[0];
      if (!indicator) return;
      indicator.text = (question.expected || question.text || '').slice(0, 1000);
      if (question.points !== undefined && question.points !== '') {
        indicator.points = toPointsString(question.points);
      }
    });
  }

  const extractedQuestions = exercises.reduce((sum, exercise) => sum + exercise.questions.length, 0)
    + (effectiveSituation ? integrationQuestions.length : 0);
  const extractedPoints = exercises.reduce(
    (sum, exercise) => sum + exercise.questions.filter(question => question.points && !Number.isNaN(Number(question.points))).length,
    0
  );

  const meta = mapping.meta || {};
  if (selectedLevel && meta.level && meta.level !== levelLabel(selectedLevel) && meta.level !== selectedLevel) {
    readerNotes.push(`المستوى المقروء «${meta.level}» يختلف عن المستوى المختار «${levelLabel(selectedLevel)}»؛ تحقّق منه قبل الاعتماد.`);
  }
  const structure = examStructure(examType);
  const part1Declared = typeof mapping.totalPoints === 'number'
    ? String(Math.min(Number(mapping.totalPoints), 20))
    : effectiveSituation
      ? '12'
      : String(structure.part1Points);

  const missing: string[] = [];
  if (!exercises.some(exercise => exercise.questions.some(question => question.points))) missing.push('النقاط الجزئية (لم تُقرأ من الورقة)');
  if (!exercises.some(exercise => exercise.questions.some(question => question.expected))) missing.push('عناصر الإجابة (تُكتب يدويًا أو تُولَّد آليًا)');
  if (!meta.midan) missing.push('الميدان (يمكن تعبئته من قاعدة البيانات)');
  if (!meta.kafaa) missing.push('الكفاءة الختامية (يمكن تعبئتها من قاعدة البيانات)');
  if (examType === 'اختبار' && !integrationQuestions.length) missing.push('الوضعية الإدماجية (لم تُقرأ من الورقة)');

  const data: CorrectionMemoData = {
    ...base,
    examType,
    ...(examType === 'فرض' ? { hasSituation: fileHasSituation, situationFirst: Boolean(mapping.situationFirst) } : {}),
    title: base.title,
    term: meta.term || base.term,
    duration: meta.duration || base.duration,
    level: selectedLevel ? levelLabel(selectedLevel) : meta.level || base.level,
    midan: meta.midan || base.midan,
    midanSource: meta.midan ? 'imported' : base.midanSource,
    competence: meta.kafaa || base.competence,
    competenceSource: meta.kafaa ? 'imported' : base.competenceSource,
    part1DeclaredPoints: mapping.officialCorrection ? toPointsString(mapping.part1Points) : part1Declared,
    integration: {
      declaredPoints: mapping.officialCorrection ? toPointsString(integration[0]?.points) : effectiveSituation ? String(structure.integrationPoints || 8) : '',
      criteria,
    },
    exercises,
  };

  // صفوف الموارد تُبنى من جديد لتطابق التمارين المستخرجة، مع نقل ما عُبّئ من المنصة.
  data.resources = exercises.map((exercise, index) => {
    const existing = base.resources[index];
    return {
      id: uid('res'),
      exerciseLabel: exercise.label,
      maqta: meta.maqta || existing?.maqta || '',
      knowledge: meta.mawrid || existing?.knowledge || '',
      criteria: existing?.criteria || '',
      maqtaSource: (meta.maqta ? 'imported' : existing?.maqtaSource || 'template') as CorrectionMemoData['resources'][number]['maqtaSource'],
      knowledgeSource: (meta.mawrid ? 'imported' : existing?.knowledgeSource || 'template') as CorrectionMemoData['resources'][number]['knowledgeSource'],
      criteriaSource: (existing?.criteriaSource || 'template') as CorrectionMemoData['resources'][number]['criteriaSource'],
    };
  });
  if (effectiveSituation) {
    const integrationRow = base.resources.find(row => row.exerciseLabel.includes('الإدماجية'));
    data.resources.push({
      id: uid('res'),
      exerciseLabel: 'الوضعية الإدماجية',
      maqta: meta.maqta || integrationRow?.maqta || '',
      knowledge: meta.mawrid || integrationRow?.knowledge || '',
      criteria: base.integration.criteria.map(criterion => criterion.label).join(' · '),
      maqtaSource: meta.maqta ? 'imported' : integrationRow?.maqtaSource || 'template',
      knowledgeSource: meta.mawrid ? 'imported' : integrationRow?.knowledgeSource || 'template',
      criteriaSource: 'platform',
    });
  }

  const summaries: Record<'text' | 'server' | 'agent' | 'ocr' | 'pdf-layer', string> = {
    agent: 'قرأ وكيل المستندات الملف محليًا وعبّأ قالب التصحيح من قاعدة المنصة. راجع كل سؤال ونقطة قبل الاعتماد.',
    ocr: 'قُرئت الورقة بالتعرف الضوئي داخل المتصفح وعُبّئ قالب التصحيح. القراءة البصرية قد تخطئ في بعض الكلمات: راجع كل سؤال ونقطة قبل الاعتماد.',
    'pdf-layer': 'قُرئ نص PDF داخل المتصفح وعُبّئ قالب التصحيح دون مزوّد خارجي. راجعه قبل الاعتماد.',
    text: 'قُرئ الملف محليًا داخل المنصة، واستُخرجت التمارين والنقاط دون مزوّد خارجي. راجعها قبل الاعتماد.',
    server: 'قُرئ الملف محليًا داخل المنصة، واستُخرجت التمارين والنقاط دون مزوّد خارجي. راجعها قبل الاعتماد.',
  };
  const extraNotes = Array.from(new Set(readerNotes)).join(' ');
  const linkedCount = mapping.exercises.filter(ex => ex.kind !== 'integration').flatMap(ex => ex.questions).filter(q => q.expected?.trim() && q.answerSourceLabel && q.answerSourceLabel !== APPROVED_MEMORY_LABEL).length;
  const memoryNote = ` ربط المنهاج والمذكرات: ${linkedCount} سؤال؛ ذاكرة الإجابات المعتمدة سابقًا: ${memoryCount} سؤال. جميع الإجابات المسترجعة تحتاج مراجعة الأستاذ.`;
  const summary = extraNotes ? `${summaries[readVia]} ${extraNotes}` : summaries[readVia];

  return {
    data,
    extractedExercises: exercises.length,
    extractedQuestions,
    extractedPoints,
    ...(mapping.detectedDocuments ? { detectedDocuments: mapping.detectedDocuments } : {}),
    ...(mapping.situationText ? { situationText: mapping.situationText } : {}),
    usedAI,
    notice: (notice || summary) + memoryNote,
    missing,
  };
}

/**
 * استيراد فرض جاهز من ملف واحد أو عدة ملفات/صور متتابعة:
 * يدمج الصفحات بالترتيب ويعيد بناء الهيكل الفعلي (الوضعية الاختيارية + التمارين + الأسئلة + النقاط + الوثائق)
 * وينبّه الأستاذ بوضوح إذا كانت إحدى الوثائق أو الصور غير واضحة دون اختراع أي محتوى.
 */
export async function importMultipleCorrectionFiles(args: {
  files: File[];
  examType: 'فرض' | 'اختبار';
  current: CorrectionMemoData;
  lesson?: LessonMemo | null;
  curriculum?: LessonMemo[];
  level?: string;
  config?: MemoConfig;
  pastedText?: string;
}): Promise<ExtractionOutcome> {
  const { files, examType, current, lesson, curriculum, level, config, pastedText } = args;

  // إذا ألصق الأستاذ نصاً مستخرجاً (OCR أو نص مباشر) نحلله فوراً بدقة دون تخمين
  if (pastedText && pastedText.trim()) {
    const encoded = `data:text/plain;base64,${btoa(unescape(encodeURIComponent(pastedText)))}`;
    const syntheticFile = new File([pastedText], 'نص_الفرض.txt', { type: 'text/plain' });
    return importCorrectionFile({
      file: syntheticFile,
      dataUrl: encoded,
      examType,
      current,
      lesson,
      curriculum,
      level,
      config,
      allowFlexibleSituation: true,
    });
  }

  if (!files.length) {
    return {
      data: current,
      extractedExercises: 0,
      extractedQuestions: 0,
      extractedPoints: 0,
      isUnclear: true,
      usedAI: false,
      notice: 'لم يُرفق أي ملف للاستيراد.',
      missing: ['التمارين'],
    };
  }

  if (files.length === 1) {
    const dataUrl = await readFileAsDataUrl(files[0]);
    const single = await importCorrectionFile({
      file: files[0],
      dataUrl,
      examType,
      current,
      lesson,
      curriculum,
      level,
      config,
      allowFlexibleSituation: true,
    });
    if (single.extractedExercises === 0) {
      single.isUnclear = true;
    }
    return single;
  }

  // عدة ملفات أو عدة صور: نقرأها بالترتيب وندمج التمارين المكتشفة دون اختراع عناصر إضافية
  let workingMemo = structuredClone(current);
  const mergedExercises: CorrectionMemoData['exercises'] = [];
  const mergedDocs: string[] = [];
  const unclearFiles: string[] = [];
  let situationText = '';
  let hasAnySituation = false;
  let totalQuestions = 0;
  let totalPoints = 0;
  let memoryAnswers = 0;
  let curriculumAnswers = 0;

  for (const file of files) {
    const dataUrl = await readFileAsDataUrl(file);
    const step = await importCorrectionFile({
      file,
      dataUrl,
      examType,
      current: workingMemo,
      lesson,
      curriculum,
      level,
      config,
      allowFlexibleSituation: true,
    });
    if (step.extractedExercises === 0) {
      unclearFiles.push(file.name);
      continue;
    }
    workingMemo = step.data;
    mergedExercises.push(...step.data.exercises);
    memoryAnswers += step.data.exercises.flatMap(ex => ex.questions).filter(q => q.answerSourceLabel === APPROVED_MEMORY_LABEL).length;
    curriculumAnswers += step.data.exercises.flatMap(ex => ex.questions).filter(q => q.expected.trim() && q.answerSourceLabel && q.answerSourceLabel !== APPROVED_MEMORY_LABEL).length;
    if (step.detectedDocuments?.length) {
      step.detectedDocuments.forEach(doc => {
        if (!mergedDocs.includes(doc)) mergedDocs.push(doc);
      });
    }
    if (step.situationText && !situationText) situationText = step.situationText;
    if (step.data.hasSituation) hasAnySituation = true;
    totalQuestions += step.extractedQuestions;
    totalPoints += step.extractedPoints;
  }

  if (!mergedExercises.length) {
    return {
      data: current,
      extractedExercises: 0,
      extractedQuestions: 0,
      extractedPoints: 0,
      isUnclear: true,
      usedAI: false,
      notice: `تنبيه: الوثائق أو الصور المرفوعة (${unclearFiles.join('، ')}) لم يقرأها القارئ البصري المحلي بوضوح؛ أعد تصويرها أو الصق النص يدوياً — لم يخترع النظام أي محتوى غير موجود.`,
      missing: ['التمارين', 'الأسئلة', 'النقاط'],
    };
  }

  // إعادة ترقيم عناوين التمارين المدمجة بالترتيب الفعلي
  mergedExercises.forEach((ex, idx) => {
    const ordinal = idx === 0 ? 'الأول' : idx === 1 ? 'الثاني' : idx === 2 ? 'الثالث' : String(idx + 1);
    ex.label = `التمرين ${ordinal}`;
  });
  workingMemo.exercises = mergedExercises;
  if (examType === 'فرض') {
    workingMemo.hasSituation = hasAnySituation;
  }
  workingMemo.resources = [
    ...mergedExercises.map(ex => ({
      id: uid('res'),
      exerciseLabel: ex.label,
      maqta: ex.maqta || '',
      knowledge: ex.knowledge || '',
      criteria: ex.criteria || '',
      maqtaSource: 'imported' as const,
      knowledgeSource: 'imported' as const,
      criteriaSource: 'template' as const,
    })),
    ...(hasAnySituation || examType === 'اختبار'
      ? [{
          id: uid('res'),
          exerciseLabel: 'الوضعية الإدماجية',
          maqta: '',
          knowledge: '',
          criteria: INTEGRATION_CRITERIA.map(c => c.label).join(' · '),
          maqtaSource: 'template' as const,
          knowledgeSource: 'template' as const,
          criteriaSource: 'platform' as const,
        }]
      : []),
  ];

  const unclearNotice = unclearFiles.length > 0
    ? ` (تنبيه: تعذرت قراءة ${unclearFiles.join('، ')} لعدم وضوح النص — لم يُخترع محتوى بديل عنها).`
    : '';

  return {
    data: workingMemo,
    extractedExercises: mergedExercises.length,
    extractedQuestions: totalQuestions,
    extractedPoints: totalPoints,
    ...(mergedDocs.length ? { detectedDocuments: mergedDocs } : {}),
    ...(situationText ? { situationText } : {}),
    isUnclear: unclearFiles.length > 0,
    usedAI: false,
    notice: `تم دمج وتحليل ${files.length - unclearFiles.length} من أصل ${files.length} ملفات وإعادة بناء هيكل الفرض الفعلي. ربط المنهاج والمذكرات: ${curriculumAnswers} سؤال؛ ذاكرة الإجابات المعتمدة سابقًا: ${memoryAnswers} سؤال؛ راجع الإجابات قبل اعتمادها.${unclearNotice}`,
    missing: [],
  };
}

export const INTEGRATION_HEADING = INTEGRATION_CRITERIA.map(criterion => criterion.label).join(' · ');
