import type { NextFunction, Request, Response } from 'express';
import sanitizeHtml from 'sanitize-html';
import { z } from 'zod';

/**
 * التحقق من المدخلات على الخادم (لا نعتمد على تحقق الواجهة).
 *  - البنية والأنواع والحدود: مخططات zod لكل نقطة نهاية؛ أي مدخل خارج المخطط يُرفض بـ 400.
 *  - الحقول القصيرة التي تُعرض كعناوين (اسم ملف، عنوان، معرّف…): تُنزع منها أي وسوم HTML
 *    بمكتبة sanitize-html (محلل HTML حقيقي، لا regex)، وتُحذف محارف التحكم.
 *  - النصوص الطويلة (محتوى وثائق/أسئلة) لا تُعدَّل لأنها قد تحتوي رموزاً مشروعة مثل "a < b"؛
 *    حمايتها تتم بالترميز عند الإخراج (React يرمّز النصوص، وما يُعرض كـ HTML يمر عبر DOMPurify).
 */

// محارف التحكم غير المرئية (باستثناء السطر الجديد والجدولة) ومحارف اتجاه النص الخطرة (Trojan Source).
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

const decodeBasicEntities = (value: string) =>
  value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

/** ينزع كل وسوم HTML ومحتوى script/style من نص قصير ويعيد نصاً خاماً (يُرمَّز لاحقاً عند العرض). */
export const stripHtml = (value: string): string => {
  const cleaned = sanitizeHtml(value, {
    allowedTags: [],
    allowedAttributes: {},
    disallowedTagsMode: 'discard',
    nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'iframe', 'object', 'embed'],
  });
  // sanitize-html يرمّز & < > في الناتج؛ نعيدها نصاً خاماً لأن React سيرمّزها عند العرض.
  return decodeBasicEntities(cleaned);
};

export const cleanText = (value: string): string => value.replace(CONTROL_CHARS, '');

/** حقل عنوان قصير: نص بلا HTML ولا محارف تحكم، مقصوص إلى الطول الأقصى. */
export const label = (max: number) =>
  z.string().max(max * 4).transform((value) => stripHtml(cleanText(value)).trim().slice(0, max));

/** نص طويل: يُحدّ طوله وتُحذف محارف التحكم فقط. */
export const longText = (max: number) => z.string().max(max).transform(cleanText);

/** dataURL بترميز base64 فقط، بحد أقصى للطول. */
const DATA_URL_HEADER = /^data:(?:[a-z0-9.+-]+\/[a-z0-9.+-]+)?(?:;[a-z0-9=._+-]+)*;base64,/i;
const BASE64_BODY = /^[A-Za-z0-9+/=\r\n]*$/;
export const dataUrl = (max: number) =>
  z.string().max(max, 'حجم الملف أكبر من الحد المسموح.').refine((value) => {
    if (value === '') return true;
    const header = DATA_URL_HEADER.exec(value.slice(0, 300));
    return Boolean(header) && BASE64_BODY.test(value.slice(header![0].length));
  }, 'صيغة الملف غير صالحة (dataURL base64 مطلوب).');

const mimeType = z.union([z.literal(''), z.string().max(120).regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i, 'نوع الملف غير صالح.')]);

export const attachmentSchema = (maxDataUrl: number) => z.object({
  name: label(255).optional(),
  mimeType,
  dataUrl: dataUrl(maxDataUrl),
});

const level = z.string().max(16).optional();
const flag = z.boolean().optional();

const teacherDocSchema = z.object({
  id: label(128).optional(),
  kind: z.string().max(40).optional(),
  title: label(160).optional(),
  level: z.string().max(16).optional(),
  text: longText(200_000).optional(),
  authority: label(160).optional(),
  url: z.string().max(500).optional(),
  createdAt: z.string().max(40).optional(),
  source: z.string().max(20).optional(),
}).loose();

/* ─────────────────────────── مخططات نقاط النهاية ─────────────────────────── */

export const schemas = {
  geminiGenerate: z.object({
    prompt: longText(200_000).optional(),
    question: longText(20_000).optional(),
    attachments: z.array(attachmentSchema(20_000_000)).max(6).optional(),
    useWeb: flag,
  }),

  smartAssistant: z.object({
    question: longText(20_000),
    level,
    attachments: z.array(attachmentSchema(15_000_000)).max(4).optional(),
    useWeb: flag,
    expertMode: flag,
    assistantMode: label(40).optional(),
    history: z.array(z.object({ role: z.string().max(20).optional(), text: longText(20_000).optional() }).loose()).max(100).optional(),
    knowledge: z.array(z.object({
      id: label(200).optional(),
      kind: label(40).optional(),
      title: label(200).optional(),
      section: label(200).optional(),
      facet: label(40).optional(),
      level: label(16).optional(),
      status: label(40).optional(),
      sourceLabel: label(200).optional(),
      scopeLabel: label(200).optional(),
      url: z.string().max(500).optional(),
      text: longText(20_000).optional(),
    }).loose()).max(100).optional(),
  }),

  knowledgeSearch: z.object({
    query: longText(2_000),
    level,
    kinds: z.array(z.string().max(40)).max(20).optional(),
    facets: z.array(z.string().max(40)).max(20).optional(),
    topK: z.coerce.number().int().min(1).max(30).optional(),
    teacherDocs: z.array(teacherDocSchema).max(24).optional(),
  }),

  knowledgeExtract: z.object({
    query: longText(4_000),
    level,
    facets: z.array(z.string().max(40)).max(20).optional(),
    maxCandidates: z.coerce.number().int().min(1).max(8).optional(),
    teacherDocs: z.array(teacherDocSchema).max(24).optional(),
  }),

  correctionAnalyze: z.object({
    examType: label(40).refine((value) => value.length > 0, 'نوع التقويم مطلوب.'),
    examText: longText(200_000).optional(),
    attachments: z.array(attachmentSchema(28_000_000)).max(6).optional(),
  }),

  pedagogicalNote: z.object({
    gradeLevel: label(40).refine((value) => value.length > 0, 'المستوى مطلوب.'),
    topic: label(500).refine((value) => value.length > 0, 'الموضوع مطلوب.'),
    attachments: z.array(attachmentSchema(8_500_000)).max(6).optional(),
    useWebResearch: flag,
    modelSections: z.array(label(200)).max(30).optional(),
    sourceContext: z.record(z.string(), z.unknown()).optional(),
  }),

  documentRead: z.object({
    name: label(200).optional(),
    mimeType: z.string().max(120).optional(),
    dataUrl: dataUrl(28_000_000).optional(),
    text: longText(120_000).optional(),
  }),

  agentRead: z.object({
    name: label(200).optional(),
    mimeType: z.string().max(120).optional(),
    dataUrl: dataUrl(28_000_000).optional(),
    text: longText(120_000).optional(),
    textSource: z.string().max(20).optional(),
    examType: label(40).optional(),
    level,
    memory: z.array(z.object({
      id: label(128).optional(),
      title: label(160).optional(),
      level: label(16).optional(),
      examType: label(40).optional(),
      points: z.union([z.number(), z.string().max(20), z.null()]).optional(),
      keywords: z.array(label(80)).max(30).optional(),
    }).loose()).max(30).optional(),
    teacherDocs: z.array(teacherDocSchema).max(24).optional(),
  }),
} as const;

/** وسيط تحقق: يستبدل req.body بالنسخة المنظفة، أو يرد 400 برسالة عربية مختصرة. */
export const validateBody = <T extends z.ZodType>(schema: T) => (req: Request, res: Response, next: NextFunction) => {
  if (!req.is('application/json')) {
    return res.status(415).json({ error: 'يجب إرسال الطلب بصيغة application/json.' });
  }
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue?.path?.length ? ` (${issue.path.slice(0, 4).join('.')})` : '';
    return res.status(400).json({ error: `مدخلات غير صالحة${where}: ${issue?.message || 'قيمة غير مقبولة'}`.slice(0, 300), code: 'INVALID_INPUT' });
  }
  req.body = result.data;
  return next();
};
