import type { LessonMemo } from '../types';
import { readWithLocalReader } from './localReader';
import type { KnowledgeFacet, KnowledgeLevel, KnowledgeSourceKind, TeacherKnowledgeDoc } from '../types/knowledge';
import {
  detectLevel,
  extractKnowledge,
  normalizeArabic,
  searchKnowledge,
  toKnowledgeReferences,
  type KnowledgeReference,
} from './knowledgeBase';
import {
  askSmartAi,
  type SmartAiAttachment,
  type SmartAiMessage,
} from './smartAi';
import {
  chunkSpaceText,
  type KnowledgeSpace,
  type SpaceSearchHit,
} from './knowledgeSpaces';
import { loadKnowledgeSettings, type KnowledgeSettings } from './knowledgeLibraryStore';
import { getCachedOfficialSources, preloadOfficialSources } from './knowledgeOfficialSources';
import {
  ASSISTANT_INTENT_LABELS,
  type AssistantIntent,
  type AssistantOutcome,
  type AssistantPlan,
  type ConnectorId,
  type SpaceCitation,
} from './assistantTypes';
import { collectConnectorEvidence } from './assistantConnectors';
import { detectAssistantContext, suggestFollowUps } from './assistantContext';
import { evidenceFromReferences, evidenceFromWeb } from './assistantEvidence';
import { analyzeDocumentLocally } from './documentAgent';
import { localDocumentProvider } from './assistantProviders';
import {
  filterByLevelScope,
  inLevelScope,
  levelAbsenceDeclaration,
  LEVEL_LABELS,
  normalizeLevel,
  resolveConversationScope,
} from './assistantLevelScope';
import { searchAcquiredKnowledge, type AcquiredKnowledgeRecord } from './acquiredKnowledgeStore';
import { runAgentLoop } from './assistantAgentLoop';

/**
 * منسق «رفيق علوم الطبيعة والحياة» (Conversation-First Orchestrator):
 * يحلل سؤال الأستاذ في سياق المحادثة المستمرة، يحدد نطاق البحث تلقائيًا أو حسب التقييد الصريح،
 * يسترجع الأدلة بصفحاتها، يصوغ شرحًا تربويًا منظمًا بدون مصطلحات تقنية، ولا يخترع معلومة غائبة.
 */

export const NO_CONFIRMED_INFORMATION = 'لم أجد هذه المعلومة بشكل صريح في الوثائق المتاحة.';

const clean = (value: unknown): string => String(value ?? '').replace(/\s+/g, ' ').trim();

const SOURCE_REQUEST = /(ما\s*(?:هو|هي)?\s*المصادر?|مصدر\s*(?:هذه|هذا|المعلومه|الجواب)|من\s*اين|من\s*اي\s*وثيقه|وثق|توثيق|استشهاد|مراجع|المراجع|ارفق\s*المصادر|اذكر\s*المصادر|رقم\s*الصفحه)/;
const LEVEL_REQUEST = /(اي\s*مستوي|لاي\s*مستوي|ما\s*المستوي|حدد\s*المستوي|اي\s*سنه|لاي\s*سنه|في\s*اي\s*سنه\s*يدرس)/;
const OPEN_SOURCE_REQUEST = /^(?:افتح|اعرض|ارني|أرني|اظهر|أظهر)\s*(?:لي\s*)?(?:المصدر|الوثيقه|الصفحه|المرجع|المقطع)(?:\s*الاول|\s*الأول|\s*الاصلي|\s*الأصلي)?[.؟!]*$/;
const PURE_GREETING = /^(?:مرحبا|مرحباً|اهلا|أهلا|أهلاً|سلام|السلام عليكم(?:\s+ورحمة الله(?:\s+وبركاته)?)?|صباح الخير|مساء الخير|شكرا|شكراً(?:\s+لك|\s+جزيلا)?|يعطيك العافيه|من انت|من أنت|ما دورك|كيف تساعدني|ماذا يمكنك ان تفعل)[.،؟!]*$/;

/** هل طلب الأستاذ صراحةً رؤية المصادر/المراجع. */
export function wantsSources(question: string): boolean {
  return SOURCE_REQUEST.test(normalizeArabic(question));
}

/** هل طلب الأستاذ صراحةً معرفة المستوى الدراسي. */
export function wantsLevel(question: string): boolean {
  return LEVEL_REQUEST.test(normalizeArabic(question));
}

/** هل طلب الأستاذ فتح الوثيقة المصدرية مباشرة داخل المحادثة («افتح لي المصدر»). */
export function wantsToOpenSource(question: string): boolean {
  return OPEN_SOURCE_REQUEST.test(normalizeArabic(question));
}

/** هل الرسالة تحية أو تعارف محادثي خالص لا يتطلب استخراج وثائق. */
export function isConversationalGreeting(question: string): boolean {
  return PURE_GREETING.test(normalizeArabic(question));
}

/**
 * كشف تقييد البحث بعائلة وثائق محددة صراحةً في سؤال الأستاذ (المتطلب 15).
 * عند عدم التحديد يعيد undefined ليبحث المساعد تلقائيًا في كل الوثائق المتاحة.
 */
export function detectRequestedSourceKinds(question: string): KnowledgeSourceKind[] | undefined {
  const q = normalizeArabic(question);
  if (!q) return undefined;

  const picked = new Set<KnowledgeSourceKind>();
  if (/(?:حسب|في|من|ضمن|وفق)\s+المنهاج(?:\s+فقط|\s+الرسمي)?|(?:المنهاج\s+فقط)/.test(q)) {
    picked.add('curriculum');
  }
  if (
    /(?:حسب|في|من|ضمن|وفق)\s+(?:التدرج|التدرجات|التوزيع\s+السنوي|المخطط\s+السنوي|المخططات\s+السنويه)|(?:التدرج\s+فقط)/.test(q)
    || /هل\s+(?:توجد|يوجد|ورد|وردت|ترد|يرد)\s+في\s+(?:التدرج|التدرجات|المخطط)/.test(q)
  ) {
    picked.add('progression');
  }
  if (/(?:حسب|في|من|ضمن|وفق)\s+(?:دليل\s+الاستاذ|كتاب\s+الاستاذ)|(?:دليل\s+الاستاذ\s+فقط)/.test(q)) {
    picked.add('teacherGuide');
  }
  if (/(?:حسب|في|من|ضمن|وفق)\s+(?:الوثيقه\s+المرافقه)|(?:الوثيقه\s+المرافقه\s+فقط)/.test(q)) {
    picked.add('companionDocument');
  }
  if (/(?:حسب|في|من|ضمن|وفق)\s+(?:المذكرات|المذكره)|(?:المذكرات\s+فقط)/.test(q)) {
    picked.add('memo');
  }

  return picked.size > 0 ? Array.from(picked) : undefined;
}

const IMPERATIVE_FOLLOW_UP = /^(اجعله|اجعلها|اضف|أضف|ادخله|أدخله|حوله|حولها|عدل|عدله|نفسه|نفسها|هذا|هذه|قصير|اعد|أعد|طبقه|طبّقه|اختصره|اختصرها|وسعه|وسعها|بسطه|بسطها|لخصه|لخصها)/;
const ANAPHORIC_REFERENCE = /(?:^|\s)(بها|به|لها|له|منها|منه|عنها|عنه|فيها|فيه|عليها|عليه|مواردها|موارده|انشطتها|انشطته|مركباتها|مركباته|تقويمها|تقويمه|اهدافها|اهدافه|نفس\s+(?:المورد|الموضوع|الدرس|المقطع|الكفاءه)|هذا\s+(?:المورد|الموضوع|الدرس|المقطع|النشاط)|هذه\s+(?:الكفاءه|الوثيقه|الموارد|الانشطه))(?=\s|$)/;
const CONTEXTUAL_LOCATION_PROBE = /^(?:هل\s+(?:توجد|يوجد|وردت|ورد|هي\s+موجوده|هو\s+موجود)|اين\s+(?:اجدها|اجده|توجد|يوجد|ترد|يرد)|في\s+اي\s+(?:مقطع|ميدان|وثيقه|صفحه|تدرج)|وما\s+(?:هي|هو)(?=\s|$)|وماذا\s+عن(?=\s|$))/;

/**
 * كشف أسئلة المتابعة الطبيعية في الحوار المستمر:
 * يشمل الأسئلة المختصرة المعطوفة بـ«و» («والموارد؟»)، الضمائر العائدة («المرتبطة بها»)،
 * وأسئلة التحقق السياقية («هل توجد في التدرج؟»).
 */
export function isEllipticalFollowUp(question: string): boolean {
  const raw = clean(question);
  const q = normalizeArabic(raw);
  if (!q) return false;
  if (wantsToOpenSource(raw)) return true;
  if (IMPERATIVE_FOLLOW_UP.test(q)) return true;
  if (ANAPHORIC_REFERENCE.test(q)) return true;
  if (CONTEXTUAL_LOCATION_PROBE.test(q)) return true;

  const words = q.split(' ').filter(Boolean);
  // أسئلة عطف قصيرة مثل: «والموارد؟»، «والأنشطة؟»، «وفي التدرج؟»، «والسنة الثانية؟»
  if (words.length <= 6 && /^و(?:ال|ما|هل|في|عن|عند|حسب|من|كيف|متي|اين)/.test(words[0])) {
    return true;
  }
  if (words.length <= 3 && /^(?:الموارد|الانشطه|الكفاءات|التقويم|التجارب|المصادر|الوثائق)$/.test(q)) {
    return true;
  }
  return false;
}

/** توسيع أسئلة المتابعة بسياق الموضوع الأساسي من سجل المحادثة دون فقدان السياق عبر عدة أدوار. */
export function expandConversationQuery(question: string, history: SmartAiMessage[] = []): string {
  const q = clean(question);
  if (!q || !history.length) return q;
  const words = normalizeArabic(q).split(' ').filter(Boolean);
  const isFollowUp = isEllipticalFollowUp(q) && words.length <= 14;
  if (!isFollowUp) return q;

  const userMessages = history.filter(item => item.role === 'user' && clean(item.text));
  if (!userMessages.length) return q;

  // البحث عن آخر سؤال تأسيسي يحمل الموضوع الأصلي حتى لو سبقته أسئلة متابعة قصيرة
  const anchor = [...userMessages].reverse().find(item => !isEllipticalFollowUp(item.text))
    || userMessages[userMessages.length - 1];
  const recent = userMessages[userMessages.length - 1];
  if (!anchor?.text) return q;

  if (recent && recent.text !== anchor.text && normalizeArabic(recent.text) !== normalizeArabic(q)) {
    return `${clean(anchor.text)} — ${clean(recent.text)} — ${q}`;
  }
  return `${clean(anchor.text)} — ${q}`;
}

/** استنتاج المستوى الدراسي من السؤال الحالي أو وراثته تلقائيًا في أسئلة المتابعة. */
export function inferConversationLevel(question: string, history: SmartAiMessage[] = []): string {
  const direct = detectLevel(question);
  if (direct !== 'all') return direct;
  if (!history.length || !isEllipticalFollowUp(question)) return 'all';

  for (let i = history.length - 1; i >= 0; i -= 1) {
    const item = history[i];
    if (item.role !== 'user') continue;
    const prevLevel = detectLevel(item.text);
    if (prevLevel !== 'all') return prevLevel;
  }
  return 'all';
}

/** تنظيف الرد في وضع المحادثة الحرة عند طلب إخفاء الهوامش الرقمية الخام. */
export function stripSourceDetails(text: string): string {
  return String(text || '')
    .replace(/\n*#{1,4}\s*(?:المصادر(?:\s*المستعملة)?|المراجع|التوثيق|استشهادات)[\s\S]*$/i, '')
    .replace(/\[[0-9]+\]/g, '')
    .replace(/[ \t]*\((?:ص|صفحة)\s*[0-9]+[^)]*\)/g, '')
    .replace(/^(?:\s*[-*•]?\s*)(?:المصدر|الوثيقة|المرجع)\s*:.*$/gim, '')
    .replace(/وفق(?:ًا|ا)?\s+ل(?:لمنهاج|لتدرج|دليل\s+الأستاذ|لوثيقة\s+المرافقة|لمذكرة)[^.،\n]*[،.]?\s*/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const TOPIC_STOP = /^(اريد|أريد|اقترح|اعطني|أعطني|استخرج|لخص|قارن|ابحث|حلل|اشرح|وضح|ما|ماهي|ماهو|كيف|هل|في|عن|حول|من|على|الي|إلى|درس|مورد|نشاط|انشطه|أنشطة|تجربه|تجربة|تقويم|فرض|اختبار|تدرج|منهاج|وثيقه|وثيقة|مذكره|مذكرة|كل|ما|يتعلق|يخص)+$/i;

const extractTopic = (question: string): string => {
  const raw = clean(question)
    .replace(/^(?:حسب|في|من|ضمن|وفق)\s+(?:المنهاج|التدرج|التدرجات|دليل\s+الأستاذ|الوثيقة\s+المرافقة|المذكرات)(?:\s+فقط|\s+الرسمي)?[،:\s-]*/i, '')
    .replace(/[؟?!.،؛"]/g, ' ');
  const words = raw
    .split(/\s+/)
    .filter(word => word.length > 1 && !TOPIC_STOP.test(normalizeArabic(word)));
  return words.slice(0, 7).join(' ') || clean(question).slice(0, 60);
};

export function detectAssistantLevel(question: string, fallback?: string): string {
  const fromQuestion = detectLevel(question);
  if (fromQuestion !== 'all') return fromQuestion;
  const normalizedFallback = String(fallback || '').toLowerCase();
  if (/^[1-4]am$/.test(normalizedFallback)) return normalizedFallback;
  return 'all';
}

export function detectAssistantIntent(question: string): AssistantIntent {
  const q = normalizeArabic(question);
  if (/(ابحث\s+في\s+الانترنت|بحث\s+في\s+الويب|مصادر\s+حديثه|مراجع\s+خارجيه|على\s+الانترنت|في\s+الويب)/.test(q)) {
    return 'WEB_RESEARCH';
  }
  if (/(قارن|المقارنه\s+بين|الفرق\s+بين\s+الوثيق|الاختلاف\s+بين)/.test(q)) {
    return 'COMPARE_DOCUMENTS';
  }
  if (/(لخص|تلخيص|ملخص\s+الوثيق|خلاصه\s+الملف|اوجز)/.test(q)) {
    return 'SUMMARIZE';
  }
  if (/(حلل\s+(?:هذه\s+)?الوثيق|حلل\s+(?:هذا\s+)?(?:الملف|الاختبار|الفرض)|تحليل\s+وثيق|افحص\s+الملف)/.test(q)) {
    return 'ANALYZE_DOCUMENT';
  }
  if (/(استخرج|استخراج|جرد|اجمع\s+كل|اعرض\s+كل)/.test(q)) {
    return 'EXTRACT_CONTENT';
  }
  if (/(علاجي|معالجه|استدراك|صعوب|لم\s+يتحكم|تعثر|خطا\s+شائع|اخطاء\s+التلاميذ)/.test(q)) {
    return 'REMEDIATION';
  }
  if (/(تقويم|اختبار|فرض|تمرين|وضعيه\s+ادماج|سلم\s+التنقيط|شبكه\s+التقويم)/.test(q)) {
    return 'GENERATE_ASSESSMENT';
  }
  if (/(تجربه|بروتوكول\s+تجريب|مخبر|عمل\s+مخبري)/.test(q)) {
    return /(اقترح|صمم|انشئ|ابتكر|بديل)/.test(q) ? 'GENERATE_ACTIVITY' : 'SEARCH_EXPERIMENT';
  }
  if (/(نشاط|انشطه|وضعيه\s+تعلم|مهمه\s+تعلم)/.test(q)) {
    return /(اقترح|صمم|انشئ|ابتكر|طور|حول)/.test(q) ? 'GENERATE_ACTIVITY' : 'SEARCH_ACTIVITY';
  }
  if (/(التدرج|التوزيع\s+السنوي|المخطط\s+السنوي|تدرج\s+التعلمات)/.test(q)) {
    return 'SEARCH_ANNUAL_PROGRESSION';
  }
  if (/(دليل\s+الاستاذ|كتاب\s+الاستاذ)/.test(q)) {
    return 'SEARCH_TEACHER_GUIDE';
  }
  if (/(الوثيقه\s+المرافقه)/.test(q)) {
    return 'SEARCH_SUPPORTING_DOCUMENT';
  }
  if (/(المنهاج|الكفاءه\s+الختاميه|الكفاءه\s+الشامله|مركبات\s+الكفاءه|الميدان)/.test(q)) {
    return 'SEARCH_CURRICULUM';
  }
  if (/(مذكره|المذكرات|ارساء\s+الموارد|الوضعيه\s+الانطلاقيه)/.test(q)) {
    return 'SEARCH_MEMO';
  }
  return 'GENERAL_EDUCATIONAL_QUERY';
}

export interface PlanArgs {
  question: string;
  level?: string;
  explicitLevel?: boolean;
  requestedKinds?: KnowledgeSourceKind[];
  lesson?: LessonMemo | null;
  curriculum?: LessonMemo[];
  space?: KnowledgeSpace | null;
  allowWebFallback?: boolean;
}

export function planAssistantQuery({
  question,
  level,
  explicitLevel,
  requestedKinds,
  lesson,
  space,
  allowWebFallback = false,
}: PlanArgs): AssistantPlan {
  const intent = detectAssistantIntent(question);
  const detectedInQuestion = detectLevel(question);
  const resolvedLevel = detectAssistantLevel(question, level);
  const topic = extractTopic(question);
  const hasSpaceSources = Boolean(space && space.sources.some(source => source.status === 'ready'));
  const detectedKinds = requestedKinds ?? detectRequestedSourceKinds(question);

  const connectors: ConnectorId[] = ['platform'];
  if (hasSpaceSources) connectors.push('space');

  let webMode: AssistantPlan['webMode'] = 'off';
  let webReason: string | undefined;
  if (intent === 'WEB_RESEARCH') {
    connectors.push('web');
    webMode = 'explicit';
    webReason = 'طلب الأستاذ البحث في المصادر الخارجية صراحةً.';
  } else if (allowWebFallback) {
    webMode = 'fallback';
    webReason = 'يُفعَّل البحث الخارجي فقط إذا لم تكفِ الوثائق المتاحة.';
  }

  const stages: string[] = ['يحلل السؤال...', 'أبحث في الوثائق...'];
  if (hasSpaceSources) stages.push(`أبحث في مساحة المعرفة «${space!.title}»...`);
  stages.push('يتحقق من المصدر...');

  const context = detectAssistantContext({
    question,
    level: resolvedLevel,
    lesson,
    intent,
    intentLabel: ASSISTANT_INTENT_LABELS[intent],
    topic,
    connectors,
  });

  return {
    intent,
    intentLabel: ASSISTANT_INTENT_LABELS[intent],
    level: resolvedLevel,
    explicitLevel: explicitLevel ?? (detectedInQuestion !== 'all'),
    requestedKinds: detectedKinds,
    topic,
    connectors,
    webMode,
    webReason,
    stages,
    context,
  };
}

/** إزالة أي إشارة [n] لا يقابلها مصدر فعلي لمنع الاستشهاد الوهمي. */
export function validateCitationMarkers(text: string, referenceCount: number): string {
  return String(text || '').replace(/\[([0-9]+)\]/g, (match, raw) => {
    const index = Number(raw);
    if (!Number.isFinite(index) || index < 1 || index > referenceCount) return '';
    return match;
  });
}

const formatReferenceLine = (reference: KnowledgeReference, index: number): string => {
  const page = reference.page ? ` — ص ${reference.page}` : '';
  const section = reference.section ? ` (${reference.section})` : '';
  return `- [${index + 1}] **${reference.title}**${section}${page} — *${reference.kindLabel}*`;
};

const formatSpaceLine = (citation: SpaceCitation, index: number): string => {
  const page = citation.page ? ` — ص ${citation.page}` : '';
  return `- [م${index + 1}] **${citation.sourceName}**${page} — *مساحة معرفة الأستاذ*`;
};

/** ضمان وجود قسم مصادر واضح في نهاية الرد الموثق دون تكراره. */
export function ensureSourcesSection(
  text: string,
  references: KnowledgeReference[],
  spaceCitations: SpaceCitation[] = [],
  webSources: Array<{ title: string; uri: string }> = [],
): string {
  const body = String(text || '').trim();
  if (!references.length && !spaceCitations.length && !webSources.length) return body;
  if (/#{1,4}\s*المصادر(?:\s+المستعملة)?/i.test(body)) return body;

  const lines: string[] = ['', '---', '### المصادر المستعملة'];
  references.slice(0, 6).forEach((ref, idx) => lines.push(formatReferenceLine(ref, idx)));
  spaceCitations.slice(0, 4).forEach((cit, idx) => lines.push(formatSpaceLine(cit, idx)));
  webSources.slice(0, 4).forEach(source => lines.push(`- 🌐 [${source.title || source.uri}](${source.uri}) — *مصدر خارجي*`));
  return `${body}\n${lines.join('\n')}`.trim();
}

const GENERATIVE_INTENTS = new Set<AssistantIntent>([
  'GENERATE_ACTIVITY',
  'GENERATE_ASSESSMENT',
  'REMEDIATION',
]);

/** بناء جواب محلي مفصول بوضوح بين الموثق والمقترح (للتوافق مع اختبارات التوثيق الصارم). */
export function buildGroundedLocalAnswer(
  plan: AssistantPlan,
  references: KnowledgeReference[],
  spaceName?: string,
): string {
  if (!references.length) {
    const scopeNote = spaceName ? ` ولا في مساحة المعرفة «${spaceName}»` : '';
    return [
      NO_CONFIRMED_INFORMATION,
      `لم يُعثر على مقتطف مطابق في قاعدة المنصة${scopeNote} للسؤال المطروح.`,
      'يمكنك إعادة صياغة السؤال بكلمات من العنوان الرسمي للمورد أو إرفاق الوثيقة لتحليلها مباشرة.',
    ].join('\n\n');
  }

  const documented = references.slice(0, 5).map((ref, idx) => {
    const page = ref.page ? ` (ص ${ref.page})` : '';
    return `${idx + 1}. **[${idx + 1}] ${ref.title}** — ${ref.section}${page}:\n   > ${clean(ref.snippet)}`;
  });

  const parts: string[] = [
    '### 📘 وارد في المصادر',
    ...documented,
  ];

  if (GENERATIVE_INTENTS.has(plan.intent)) {
    const first = references[0];
    parts.push(
      '',
      '### 🤖 اقتراح المساعد (يحتاج مراجعة الأستاذ)',
      `- **الانطلاق:** توظيف السند الوارد في [${1}] (${first.section}) لطرح تساؤل علمي قصير.`,
      `- **المهمة:** عمل التلاميذ في أفواج لاستخراج العلاقة السببية وصياغة استنتاج مختصر حول «${plan.topic}».`,
      '- **التقويم الفوري:** سؤال تطبيقي واحد يتحقق من التحكم في المفهوم الأساسي قبل الإرساء.',
    );
  }

  return ensureSourcesSection(parts.join('\n'), references);
}

/** جواب محادثي مباشر بلا بطاقات مصدر أو وسوم مستوى (للوضع الحر المجرد من المصادر). */
export function buildConversationalLocalAnswer(
  plan: AssistantPlan,
  references: KnowledgeReference[],
): string {
  if (!references.length) {
    return 'لم أجد في المحتوى المتاح إجابة مؤكدة لهذا السؤال. جرّب ذكر الكلمات العلمية المفتاحية أو موضوع النشاط مباشرة.';
  }

  const snippets = references
    .slice(0, 4)
    .map(ref => clean(ref.snippet))
    .filter(Boolean);

  const lines: string[] = ['### الإجابة'];
  snippets.forEach(snippet => lines.push(`- ${snippet}`));

  if (GENERATIVE_INTENTS.has(plan.intent)) {
    lines.push(
      '',
      '### خطوات مقترحة للتنفيذ',
      `- التمهيد بوضعية قصيرة تثير التساؤل حول «${plan.topic}».`,
      '- استثمار سند أو تجربة بسيطة في أفواج لاستخراج المفهوم الأساسي.',
      '- اختتام النشاط بسؤال تقويمي سريع للتحقق من الفهم.',
    );
  }

  return lines.join('\n');
}

/* ───────────────────── الصياغة التربوية المنظمة لواجهة المحادثة ───────────────────── */

const LEVEL_ARABIC: Record<string, string> = {
  '1am': 'السنة الأولى متوسط',
  '2am': 'السنة الثانية متوسط',
  '3am': 'السنة الثالثة متوسط',
  '4am': 'السنة الرابعة متوسط',
};

const SOURCE_KIND_ARABIC: Record<KnowledgeSourceKind, string> = {
  curriculum: 'المنهاج الرسمي',
  progression: 'التدرجات والمخططات السنوية',
  companionDocument: 'الوثيقة المرافقة',
  teacherGuide: 'دليل الأستاذ',
  memo: 'المذكرات التربوية',
  teacherDocument: 'الملف المرفق',
  acquiredKnowledge: 'المعرفة المكتسبة',
};

const wantsTableOutput = (question: string): boolean =>
  /(?:في\s+جدول|على\s+شكل\s+جدول|جدول\s+(?:مقارنه|يلخص|تلخيصي)|قارن\s+في\s+جدول)/.test(normalizeArabic(question));

const wantsComprehensiveExtraction = (question: string): boolean =>
  /(?:استخرج\s+كل|كل\s+ما\s+(?:يتعلق|يخص|يرتبط)|شامل\s+حول|جميع\s+ما\s+(?:يتعلق|يخص)|جرد\s+شامل)/.test(normalizeArabic(question));

const countUniqueDocuments = (references: KnowledgeReference[], spaceCitations: SpaceCitation[] = []): number => {
  const keys = new Set<string>();
  references.forEach(ref => keys.add(normalizeArabic(ref.title)));
  spaceCitations.forEach(cit => keys.add(normalizeArabic(cit.sourceName)));
  return keys.size;
};

const formatDocCountArabic = (count: number): string => {
  if (count <= 1) return 'وثيقة تربوية واحدة';
  if (count === 2) return 'وثيقتين تربويتين';
  if (count >= 3 && count <= 10) return `${count} وثائق تربوية`;
  return `${count} وثيقة تربوية`;
};

const trimExcerpt = (value: string, max = 320): string => {
  const text = clean(value);
  if (text.length <= max) return text;
  const clipped = text.slice(0, max);
  const lastSpace = clipped.lastIndexOf(' ');
  return `${(lastSpace > 120 ? clipped.slice(0, lastSpace) : clipped).trim()}…`;
};

/**
 * صياغة إجابة تربوية واضحة ومنظمة (المتطلبات 8، 14، 15، 17، 20):
 * تشرح المعلومة بوضوح، تلخص عدد الوثائق عند البحث الشامل، تقسم الإجابات الطويلة إلى أقسام،
 * وتصرح بأمانة عند غياب المعلومة الصريحة مع اقتراح أقرب صفحة ذات صلة.
 */
export function synthesizeEducationalAnswer(args: {
  question: string;
  expandedQuestion: string;
  plan: AssistantPlan;
  references: KnowledgeReference[];
  spaceCitations?: SpaceCitation[];
  nearbyReferences?: KnowledgeReference[];
  /** مستوى المحادثة المُلزِم: عند غياب المعلومة يُصرَّح بالمستوى ولا يُعوَّض من مستوى آخر. */
  scopeLevel?: KnowledgeLevel;
}): string {
  const { question, plan, references, spaceCitations = [], nearbyReferences = [], scopeLevel = 'all' } = args;

  if (isConversationalGreeting(question)) {
    return [
      '«رفيق علوم الطبيعة والحياة» — مساعدك التربوي الحواري في علوم الطبيعة والحياة.',
      'اسألني مباشرة باللغة الطبيعية عن أي كفاءة، مورد، نشاط، تدرج سنوي، أو أرفق ملفًا (اختبار، فرض، أو وثيقة) لتحليله داخل المحادثة.',
    ].join('\n\n');
  }

  if (!references.length && !spaceCitations.length) {
    const lines = [NO_CONFIRMED_INFORMATION];
    if (scopeLevel !== 'all') {
      lines.push(levelAbsenceDeclaration(scopeLevel, plan.topic));
    }
    if (plan.requestedKinds?.length) {
      const restrictedLabel = plan.requestedKinds.map(kind => SOURCE_KIND_ARABIC[kind]).join(' و');
      lines.push(`تم حصر البحث في **${restrictedLabel}** بناءً على طلبك، ولم يظهر نص صريح يطابق السؤال.`);
    }
    const nearby = nearbyReferences[0];
    if (nearby) {
      const pageLabel = nearby.page ? ` في الصفحة ${nearby.page}` : '';
      lines.push(`وجدت معلومات قريبة مرتبطة بهذا الموضوع في **«${nearby.title}»**${pageLabel} (${nearby.section}).`);
    }
    return lines.join('\n\n');
  }

  const docCount = countUniqueDocuments(references, spaceCitations);
  const levelBanner = plan.explicitLevel && LEVEL_ARABIC[plan.level] ? ` (${LEVEL_ARABIC[plan.level]})` : '';
  const scopeBanner = plan.requestedKinds?.length
    ? `حسب **${plan.requestedKinds.map(kind => SOURCE_KIND_ARABIC[kind]).join(' و')}**${levelBanner}:`
    : docCount >= 2
      ? `وجدت معلومات مرتبطة بـ**«${plan.topic}»**${levelBanner} في **${formatDocCountArabic(docCount)}**:`
      : '';

  // عرض جدولي عند طلب المقارنة أو التلخيص في جدول
  if (wantsTableOutput(question) || plan.intent === 'COMPARE_DOCUMENTS') {
    const rows = references.slice(0, 6).map(ref => {
      const page = ref.page ? `ص ${ref.page}` : ref.section || '—';
      return `| ${clean(ref.title)} | ${clean(ref.facetLabel || ref.kindLabel)} (${page}) | ${trimExcerpt(ref.snippet, 160).replace(/\|/g, '،')} |`;
    });
    return [
      scopeBanner || `مقارنة منظمة حول **«${plan.topic}»**${levelBanner}:`,
      '',
      '| الوثيقة | الموضع / العنصر | المضمون المستخرج |',
      '| --- | --- | --- |',
      ...rows,
    ].filter(Boolean).join('\n');
  }

  // هيكلة الإجابات الشاملة والطويلة إلى أقسام تربوية واضحة (المتطلب 17)
  const comprehensive = wantsComprehensiveExtraction(question) || references.length >= 5;
  if (comprehensive) {
    const curriculumRefs = references.filter(ref => ref.kind === 'curriculum');
    const competencyRefs = references.filter(ref => ref.facet === 'kafaa' || ref.facet === 'markaba' || ref.facet === 'ma3ayir');
    const knowledgeRefs = references.filter(ref => ref.facet === 'marifa' || ref.facet === 'irsae' || ref.facet === 'mawrid' || ref.facet === 'mostalahat');
    const methodRefs = references.filter(ref => ref.facet === 'manhaji' || ref.facet === 'activity' || ref.facet === 'instructions' || ref.facet === 'methodology');
    const progressionAndDocs = references.filter(ref => ref.kind === 'progression' || ref.kind === 'companionDocument' || ref.kind === 'teacherGuide');

    const usedIds = new Set<string>();
    const pushGroup = (heading: string, list: KnowledgeReference[], limit = 3): string[] => {
      const fresh = list.filter(item => !usedIds.has(item.id)).slice(0, limit);
      if (!fresh.length) return [];
      fresh.forEach(item => usedIds.add(item.id));
      return [
        `### ${heading}`,
        ...fresh.map(item => `- **${clean(item.section || item.title)}:** ${trimExcerpt(item.snippet, 280)}`),
        '',
      ];
    };

    const structured: string[] = [];
    if (scopeBanner) structured.push(scopeBanner, '');
    structured.push(...pushGroup(`في المنهاج${levelBanner}`, curriculumRefs, 2));
    structured.push(...pushGroup('الكفاءات ومركباتها', competencyRefs, 3));
    structured.push(...pushGroup('الموارد المعرفية', knowledgeRefs, 3));
    structured.push(...pushGroup('الموارد المنهجية والأنشطة', methodRefs, 3));
    structured.push(...pushGroup('الوثائق والتدرجات المرتبطة', progressionAndDocs, 3));

    const remainder = references.filter(item => !usedIds.has(item.id)).slice(0, 3);
    if (remainder.length && structured.length <= 2) {
      structured.push(
        `### خلاصة حول «${plan.topic}»`,
        ...remainder.map(item => `- **${clean(item.section || item.title)}:** ${trimExcerpt(item.snippet, 280)}`),
      );
    }

    if (GENERATIVE_INTENTS.has(plan.intent)) {
      structured.push(
        '',
        '### مقترح تطبيقي للحصة',
        `- الانطلاق من وضعية تساؤل مرتبطة بـ«${plan.topic}» لاستثارة التمثلات الأولية.`,
        '- استثمار سند وثائقي أو تجريبي في أفواج صغيرة لبناء المورد المرحلي.',
        '- اختتام الحصة بتقويم تكويني قصير يقيس مدى التحكم في المورد.',
      );
    }

    return structured.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // إجابة مركزة ومباشرة للأسئلة المحددة
  const primary = references[0];
  const supporting = references.slice(1, 4);
  const parts: string[] = [];
  if (scopeBanner) parts.push(scopeBanner);

  if (primary) {
    parts.push(`${trimExcerpt(primary.snippet, 380)}`);
    if (clean(primary.snippet).length >= 40) {
      const pageSuffix = primary.page ? ` — ص ${primary.page}` : '';
      parts.push(`> «${trimExcerpt(primary.snippet, 210)}» *(من ${primary.title}${pageSuffix})*`);
    }
  }

  if (supporting.length) {
    parts.push('### عناصر مرتبطة في الوثائق');
    supporting.forEach(item => {
      parts.push(`- **${clean(item.section || item.facetLabel || item.title)}:** ${trimExcerpt(item.snippet, 240)}`);
    });
  }

  if (spaceCitations.length) {
    parts.push('### من الملفات المرفوعة');
    spaceCitations.slice(0, 3).forEach(cit => {
      const p = cit.page ? ` (ص ${cit.page})` : '';
      parts.push(`- **${cit.sourceName}${p}:** ${trimExcerpt(cit.snippet, 220)}`);
    });
  }

  if (GENERATIVE_INTENTS.has(plan.intent)) {
    parts.push(
      '### خطوات بيداغوجية مقترحة',
      `- طرح تساؤل انطلاقي يربط التلميذ بمفهوم «${plan.topic}».`,
      '- توجيه المتعلمين لتحليل السند واستنتاج العلاقة العلمية بأنفسهم.',
      '- التحقق من الفهم عبر تعليمة تقويمية مركزة قبل إرساء المورد.',
    );
  }

  return parts.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * قراءة المرفقات داخل المحادثة وتحويلها إلى وثائق جلسة قابلة للتحليل والاستشهاد (المتطلب 13).
 */
async function readChatAttachments(attachments: SmartAiAttachment[], curriculum: LessonMemo[], selectedLevel?: string): Promise<{
  teacherDocs: TeacherKnowledgeDoc[];
  references: KnowledgeReference[];
  analysisSummary: string;
}> {
  const teacherDocs: TeacherKnowledgeDoc[] = [];
  const references: KnowledgeReference[] = [];
  const sections: string[] = [];

  for (const attachment of attachments) {
    let extractedText = '';
    let pages: number | undefined;
    let needsVision = false;
    let readerNotes: string[] = [];

    try {
      // القارئ المحلي الموحّد: يقرأ المستندات والصور (قارئ بصري) وPDF المصوّر دون أي مزوّد خارجي.
      const read = await readWithLocalReader({ name: attachment.name, mimeType: attachment.mimeType, dataUrl: attachment.dataUrl });
      extractedText = read.text.trim();
      pages = read.pages;
      needsVision = read.needsVision;
      readerNotes = read.notes;
    } catch {
      // في بيئة الاختبار أو عند تعذر الخادم نحاول القراءة النصية المباشرة إن كان الملف نصيًا
      if (attachment.dataUrl.startsWith('data:text/')) {
        const base64 = attachment.dataUrl.split(',')[1] || '';
        try {
          extractedText = decodeURIComponent(escape(atob(base64))).trim();
        } catch {
          extractedText = '';
        }
      }
    }

    const docId = `chat-upload-${normalizeArabic(attachment.name).replace(/\s+/g, '-') || Date.now()}`;
    if (extractedText) {
      const localAnalysis = analyzeDocumentLocally(extractedText, { lessons: curriculum, level: /^[1-4]am$/i.test(selectedLevel || '') ? selectedLevel : '' });
      const level = (localAnalysis.level || 'all') as KnowledgeLevel;
      teacherDocs.push({
        id: docId,
        kind: 'teacherDocument',
        title: attachment.name,
        level,
        text: extractedText.slice(0, 80_000),
        createdAt: new Date().toISOString(),
        source: 'teacher',
      });

      const chunks = chunkSpaceText(extractedText, pages);
      chunks.slice(0, 2).forEach((chunk, index) => {
        references.push({
          id: `${docId}-p${chunk.page || index + 1}`,
          kind: 'teacherDocument',
          kindLabel: 'ملف مرفق في المحادثة',
          title: attachment.name,
          section: chunk.page ? `الصفحة ${chunk.page}` : `المقطع ${index + 1}`,
          facet: 'reference',
          facetLabel: 'محتوى الملف',
          level,
          status: 'teacher',
          statusLabel: 'ملف الأستاذ المرفق',
          sourceLabel: attachment.name,
          page: chunk.page || 1,
          snippet: trimExcerpt(chunk.text, 260),
          score: 12,
        });
      });

      const docLines: string[] = [`### قراءة الملف المرفق: «${attachment.name}»`, `**مقتطف مقروء:** ${trimExcerpt(extractedText, 400)}`];
      if (readerNotes.length) docLines.push(`**ملاحظات القارئ:** ${readerNotes.join(' ')}`);
      const metaBadges = [
        localAnalysis.examType !== 'غير محدد' ? `النوع: **${localAnalysis.examType}**` : '',
        localAnalysis.levelLabel ? `المستوى المستخدم للمطابقة: **${localAnalysis.levelLabel}**` : '',
        pages ? `عدد الصفحات: **${pages}**` : '',
        localAnalysis.totalPoints ? `مجموع النقاط المرصود: **${localAnalysis.totalPoints}/20**` : '',
      ].filter(Boolean);
      if (metaBadges.length) docLines.push(metaBadges.join(' · '));

      if (localAnalysis.exercises.length) {
        docLines.push('#### بنية التمارين والوضعيات المرصودة');
        localAnalysis.exercises.forEach(ex => {
          const pts = ex.points !== null ? ` (${ex.points} ن)` : '';
          docLines.push(`- **${ex.title}${pts}:** يتضمن ${ex.questions.length || 1} تعليمات/أسئلة.`);
        });
      }

      // ربط محتوى الملف بالكفاءات والموارد في المنهاج
      if (localAnalysis.matches.length) {
        docLines.push('#### مطابقات محتملة للمنهاج والمذكرات — تحتاج مراجعة');
        localAnalysis.matches.slice(0, 3).forEach(match => {
          docLines.push(
            `- **الميدان:** ${match.midan} ← **المقطع:** ${match.maqta} ← **المورد:** ${match.mawrid}` +
              (match.kafaa ? `\n  - *الكفاءة / المركبة:* ${match.kafaa}` : ''),
          );
        });
      }

      // رصد الجداول أو البيانات الرقمية داخل الملف
      const hasTabularData = /(?:\|.+\||جدول|التجربة\s*[12١٢]|النتائج|المنحنى|الوثيقة\s*[12١٢])/.test(extractedText);
      if (hasTabularData) {
        docLines.push('#### السندات والجداول العلمية في الملف');
        docLines.push('- رُصد ذكر سند أو جدول أو بيانات في النص؛ راجع الملف الأصلي للتحقق من محتواه.');
      }

      sections.push(docLines.join('\n\n'));
    } else {
      const guidance = needsVision || /^image\//.test(attachment.mimeType)
        ? 'لم يتضح نص الصورة أو الملف المصوّر؛ أعد تصويره بوضوح أو الصق النص.'
        : 'تعذرت قراءة نص من الملف؛ تأكد من صيغته أو الصق النص يدويًا.';
      sections.push(`### الملف المرفق: «${attachment.name}»\n\n${guidance}`);
    }
  }

  return {
    teacherDocs,
    references,
    analysisSummary: sections.join('\n\n'),
  };
}

// تصدير localDocumentProvider للاستعمال الاختياري عند الحاجة دون تكرار
export { localDocumentProvider };

export interface OrchestratorRequest {
  question: string;
  level?: string;
  lesson?: LessonMemo | null;
  curriculum: LessonMemo[];
  space?: KnowledgeSpace | null;
  attachments?: SmartAiAttachment[];
  history?: SmartAiMessage[];
  /** آخر مراجع ظهرت في المحادثة لدعم أوامر مثل «افتح لي المصدر». */
  lastReferences?: KnowledgeReference[];
  settings?: Partial<KnowledgeSettings>;
  localFirst?: boolean;
  allowWebFallback?: boolean;
  /** مالك الذاكرة المكتسبة (معرّف الأستاذ)؛ لا تُقرأ معرفة أساتذة آخرين. */
  knowledgeOwner?: string;
  signal?: AbortSignal;
  onStage?: (stage: string) => void;
}

const toSpaceCitations = (hits: SpaceSearchHit[]): SpaceCitation[] =>
  hits.map(hit => ({
    sourceId: hit.source.id,
    sourceName: hit.source.name,
    page: hit.chunk.page,
    snippet: hit.snippet,
    score: hit.score,
  }));

/** تحويل معلومة مكتسبة معتمدة إلى مرجع استرجاع مصنّف بمستوى وميدان ومقطع. */
const toAcquiredReference = (record: AcquiredKnowledgeRecord): KnowledgeReference => ({
  id: record.id,
  kind: 'acquiredKnowledge',
  kindLabel: 'معرفة مكتسبة',
  title: record.title,
  section: [record.midan, record.maqta].filter(Boolean).join(' ← ') || 'معرفة معتمدة من الأستاذ',
  facet: 'reference',
  facetLabel: 'معرفة مكتسبة',
  level: normalizeLevel(record.level),
  status: 'teacher',
  statusLabel: 'معرفة مكتسبة معتمدة',
  sourceLabel: record.sourceLabel,
  snippet: trimExcerpt(record.text, 260),
  score: 11,
  scopeLabel: [record.midan, record.maqta].filter(Boolean).join(' ← '),
});

/** مرفقات المحادثة الحالية (chat-upload-*) تبقى في السياق مهما كان تصنيفها؛ ما عداها يخضع للفصل الصارم بين السنوات. */
const isCurrentChatAttachment = (ref: KnowledgeReference): boolean => ref.id.startsWith('chat-upload-');

const strictLevelFilter = (refs: KnowledgeReference[], level: KnowledgeLevel): KnowledgeReference[] =>
  refs.filter(ref => isCurrentChatAttachment(ref) || inLevelScope(ref.level, level));

export async function runAssistantOrchestrator(request: OrchestratorRequest): Promise<AssistantOutcome> {
  const question = clean(request.question);
  const history = request.history || [];

  // 1. معالجة طلب فتح المصدر السابق مباشرة داخل المحادثة («افتح لي المصدر»)
  if (wantsToOpenSource(question) && request.lastReferences?.length) {
    const targetRef = request.lastReferences[0];
    const plan = planAssistantQuery({
      question,
      level: 'all',
      lesson: null,
      curriculum: request.curriculum,
      space: request.space,
    });
    const pageInfo = targetRef.page ? ` عند **الصفحة ${targetRef.page}**` : '';
    return {
      text: `فتحت لك الوثيقة **«${targetRef.title}»**${pageInfo} مع تحديد المقطع المستخرج مباشرة.`,
      references: request.lastReferences.slice(0, 4),
      spaceCitations: [],
      webSources: [],
      plan,
      evidence: evidenceFromReferences(request.lastReferences.slice(0, 4)),
      followUps: [],
      revealSources: true,
      revealLevel: false,
      openSourceRequest: true,
      matchedDocumentCount: countUniqueDocuments(request.lastReferences),
      usedLocal: true,
      provider: 'knowledge-base',
    };
  }

  // 2. معالجة التحية المحادثية البسيطة فورًا دون إقحام مصادر غير مطلوبة
  if (isConversationalGreeting(question) && !(request.attachments && request.attachments.length)) {
    const plan = planAssistantQuery({
      question,
      level: 'all',
      lesson: null,
      curriculum: request.curriculum,
      space: request.space,
    });
    return {
      text: synthesizeEducationalAnswer({
        question,
        expandedQuestion: question,
        plan,
        references: [],
      }),
      references: [],
      spaceCitations: [],
      webSources: [],
      plan,
      evidence: [],
      followUps: [],
      revealSources: false,
      revealLevel: false,
      matchedDocumentCount: 0,
      usedLocal: true,
      provider: 'knowledge-base',
    };
  }

  // 3. توسيع السياق الحواري وحسم مستوى المحادثة (فصل صارم بين السنوات) وتقييد الوثائق الصريح
  const retrievalQuestion = expandConversationQuery(question, history);
  const detectedLevel = inferConversationLevel(question, history);
  const scope = resolveConversationScope(detectedLevel, request.level);
  const inferredLevel = scope.level;
  const requestedKinds = detectRequestedSourceKinds(question);
  const revealLevel = wantsLevel(question);

  const plan = planAssistantQuery({
    question: retrievalQuestion,
    level: inferredLevel,
    explicitLevel: scope.levelFixed ? wantsLevel(question) : inferredLevel !== 'all',
    requestedKinds,
    lesson: null,
    curriculum: request.curriculum,
    space: request.space,
    allowWebFallback: request.allowWebFallback,
  });

  // حلقة الوكيل: أي عملية كتابة على قاعدة البيانات تُحضَّر فقط بانتظار الموافقة
  // الصريحة، وتُنفَّذ لاحقاً عبر طبقة إدارة قاعدتي البيانات مع قراءة النتيجة الفعلية.
  const agentStep = await runAgentLoop(question, { level: scope.level, owner: request.knowledgeOwner });
  if (agentStep.kind === 'operationPrepared' || agentStep.kind === 'clarify' || agentStep.kind === 'info') {
    return {
      text: agentStep.text,
      references: [],
      spaceCitations: [],
      webSources: [],
      plan,
      evidence: [],
      followUps: agentStep.kind === 'operationPrepared' ? ['راجع التفاصيل كاملة ثم أكّد التنفيذ أو ارفض العملية'] : [],
      revealSources: false,
      revealLevel: scope.levelFixed ? wantsLevel(question) : inferredLevel !== 'all',
      matchedDocumentCount: 0,
      usedLocal: true,
      provider: 'agent-loop',
      agentOperation: agentStep.plan,
    };
  }

  request.onStage?.('يحلل السؤال...');

  // 4. قراءة وتحليل أي ملفات مرفوعة داخل نفس المحادثة
  const hasAttachments = Boolean(request.attachments && request.attachments.length);
  let attachmentBundle: Awaited<ReturnType<typeof readChatAttachments>> = {
    teacherDocs: [],
    references: [],
    analysisSummary: '',
  };
  if (hasAttachments) {
    request.onStage?.('يقرأ الملف المرفق ويحلل محتواه...');
    attachmentBundle = await readChatAttachments(request.attachments!, request.curriculum, request.level);
  }

  // 5. جمع الأدلة من الوثائق الرسمية والتدرجات والمذكرات ومساحات المعرفة والملفات المرفوعة
  request.onStage?.('أبحث في الوثائق...');
  const settings: KnowledgeSettings = { ...loadKnowledgeSettings(), ...(request.settings || {}) };
  const effectiveSearchQuery = !request.localFirst && attachmentBundle.teacherDocs.length
    ? `${retrievalQuestion} ${attachmentBundle.teacherDocs.map(doc => doc.text.slice(0, 600)).join(' ')}`
    : retrievalQuestion;

  const collected = await collectConnectorEvidence({
    question: effectiveSearchQuery,
    plan,
    lesson: null,
    curriculum: request.curriculum,
    space: request.space,
    settings,
    extraDocs: attachmentBundle.teacherDocs,
  });

  // فصل صارم بين السنوات: نتائج المنصة تخضع لنطاق المستوى، ومرفقات المحادثة الحالية تبقى في السياق
  const scopedCollectedRefs = strictLevelFilter(collected.references, scope.level);
  const spaceHitsInScope = request.space && !inLevelScope(request.space.level, scope.level) ? [] : collected.spaceHits;

  // الذاكرة المكتسبة المعتمدة من الأستاذ جزء من أدلة المحادثة ضمن نفس المستوى
  const acquiredRecords = await searchAcquiredKnowledge(retrievalQuestion, {
    owner: request.knowledgeOwner,
    level: scope.level,
    limit: 3,
  });
  const acquiredRefs = acquiredRecords.map(toAcquiredReference);

  const mergedInitialRefs = [
    ...attachmentBundle.references,
    ...acquiredRefs,
    ...scopedCollectedRefs.filter(
      ref => !attachmentBundle.references.some(att => att.id === ref.id) && !acquiredRefs.some(att => att.id === ref.id),
    ),
  ];
  const spaceCitations = toSpaceCitations(spaceHitsInScope);
  const evidence = evidenceFromReferences(mergedInitialRefs);

  // البحث عن مراجع قريبة في حال عدم وجود تطابق صريح (المتطلب 20) — ضمن مستوى المحادثة فقط
  let nearbyReferences: KnowledgeReference[] = [];
  if (!mergedInitialRefs.length && !spaceCitations.length) {
    try {
      await preloadOfficialSources().catch(() => []);
      const broadHits = searchKnowledge(plan.topic || question, {
        officialDocs: getCachedOfficialSources(),
        lessons: request.curriculum,
        level: scope.level === 'all' ? 'all' : scope.level,
        topK: 2,
        minScore: 0.15,
      });
      nearbyReferences = strictLevelFilter(toKnowledgeReferences(broadHits, 2), scope.level);
    } catch {
      nearbyReferences = [];
    }
  }

  request.onStage?.('يتحقق من المصدر...');

  const useWeb = plan.webMode === 'explicit'
    || (plan.webMode === 'fallback' && mergedInitialRefs.length < 2);

  if (request.localFirst) {
    if (request.signal?.aborted) throw new DOMException('تم إيقاف الطلب', 'AbortError');
    // المقتطف الافتتاحي للملف يُعرض كقراءة فقط، وليس دليلًا على إجابة كل سؤال.
    const localRefs = hasAttachments ? collected.references : mergedInitialRefs;
    const localText = [
      scope.notice || '',
      plan.webMode === 'explicit' ? 'البحث في الويب غير متاح في الوضع المحلي. يمكنك اختيار الوضع المتصل.' : '',
      attachmentBundle.analysisSummary,
      synthesizeEducationalAnswer({ question, expandedQuestion: retrievalQuestion, plan, references: localRefs, spaceCitations, nearbyReferences, scopeLevel: scope.level }),
    ].filter(Boolean).join('\n\n');
    return {
      text: localText,
      references: mergedInitialRefs,
      spaceCitations,
      webSources: [],
      plan,
      evidence,
      followUps: suggestFollowUps(plan.intent, plan.topic),
      revealSources: mergedInitialRefs.length > 0 || spaceCitations.length > 0,
      revealLevel,
      matchedDocumentCount: countUniqueDocuments(mergedInitialRefs, spaceCitations),
      usedLocal: true,
      provider: 'knowledge-base',
    };
  }

  try {
    const extraLines: string[] = [];
    if (scope.level !== 'all') {
      extraLines.push(
        `سياق المحادثة: ${LEVEL_LABELS[scope.level]}. التزم بهذا المستوى في كل الإجابة ولا تخلط محتوى السنوات الأخرى؛ وإذا لم ترد المعلومة فيه فصرّح بذلك ولا تعوّضها من مستوى آخر.`,
      );
    }
    if (scope.notice) extraLines.push(scope.notice);
    if (plan.requestedKinds?.length) {
      extraLines.push(
        `تقييد صريح من الأستاذ: اعتمد فقط على المصادر من نوع (${plan.requestedKinds.map(k => SOURCE_KIND_ARABIC[k]).join('، ')}). إذا لم توجد المعلومة صراحةً قل: "${NO_CONFIRMED_INFORMATION}".`,
      );
    } else {
      extraLines.push(
        `إذا لم تكن المعلومة موجودة صراحةً في السياق الموثق، لا تخترعها وقل بوضوح: "${NO_CONFIRMED_INFORMATION}". نظّم الإجابات الطويلة في عناوين واضحة دون أي مصطلحات برمجية.`,
      );
    }
    if (attachmentBundle.analysisSummary) {
      extraLines.push(`نتيجة القراءة الأولية للملف المرفق:\n${attachmentBundle.analysisSummary}`);
    }
    if (spaceHitsInScope.length && request.space) {
      extraLines.push(
        `مقتطفات من ملفات الأستاذ («${request.space.title}»):\n` +
          spaceHitsInScope
            .map((hit, idx) => `[م${idx + 1}] ${hit.source.name}${hit.chunk.page ? ` ص ${hit.chunk.page}` : ''}: ${hit.snippet}`)
            .join('\n'),
      );
    }

    const aiResponse = await askSmartAi({
      question,
      lesson: null,
      curriculum: request.curriculum,
      attachments: request.attachments,
      useWeb,
      level: scope.level,
      expertMode: true,
      conversationMode: true,
      sourcesAllowed: wantsSources(question),
      history,
      signal: request.signal,
      knowledge: {
        enabled: true,
        settings,
        kinds: plan.requestedKinds,
        explicitLevel: plan.explicitLevel && plan.level !== 'all' ? (plan.level as KnowledgeLevel) : undefined,
        extraDocs: attachmentBundle.teacherDocs,
        extraContext: extraLines.join('\n\n'),
        extraReferences: mergedInitialRefs,
      },
    });

    if (!aiResponse) throw new Error('لم يُرجع المزود ردًا.');

    const mergedReferences = strictLevelFilter([...mergedInitialRefs, ...(aiResponse.knowledge || [])], scope.level)
      .filter((ref, index, all) => all.findIndex(existing => existing.id === ref.id) === index)
      .filter(ref => !plan.requestedKinds?.length || plan.requestedKinds.includes(ref.kind) || ref.kind === 'teacherDocument');

    // إذا كان الجواب مستخرجًا محليًا لغياب مزود خارجي، نستعمل الصياغة التربوية المنظمة بدل النص الخام المبتور
    let finalText = aiResponse.localAnswer
      ? [
          attachmentBundle.analysisSummary,
          synthesizeEducationalAnswer({
            question,
            expandedQuestion: retrievalQuestion,
            plan,
            references: mergedReferences,
            spaceCitations,
            nearbyReferences,
            scopeLevel: scope.level,
          }),
        ].filter(Boolean).join('\n\n')
      : validateCitationMarkers(aiResponse.text, mergedReferences.length);

    if (!wantsSources(question) && !aiResponse.localAnswer) {
      finalText = stripSourceDetails(finalText);
    }

    if (scope.notice) finalText = `${scope.notice}\n\n${finalText}`;

    const webSources = aiResponse.sources || [];
    const fullEvidence = [
      ...evidenceFromReferences(mergedReferences),
      ...evidenceFromWeb(webSources),
    ];

    return {
      text: finalText,
      references: mergedReferences,
      spaceCitations,
      webSources,
      plan,
      evidence: fullEvidence,
      followUps: suggestFollowUps(plan.intent, plan.topic),
      revealSources: mergedReferences.length > 0 || spaceCitations.length > 0 || webSources.length > 0,
      revealLevel,
      matchedDocumentCount: countUniqueDocuments(mergedReferences, spaceCitations),
      usedLocal: Boolean(aiResponse.localAnswer),
      provider: aiResponse.provider,
    };
  } catch (error) {
    if (request.signal?.aborted) throw error;
    const synthesized = [
      scope.notice || '',
      attachmentBundle.analysisSummary,
      synthesizeEducationalAnswer({
        question,
        expandedQuestion: retrievalQuestion,
        plan,
        references: mergedInitialRefs,
        spaceCitations,
        nearbyReferences,
        scopeLevel: scope.level,
      }),
    ].filter(Boolean).join('\n\n');

    return {
      text: synthesized,
      references: mergedInitialRefs,
      spaceCitations,
      webSources: [],
      plan,
      evidence,
      followUps: suggestFollowUps(plan.intent, plan.topic),
      revealSources: mergedInitialRefs.length > 0 || spaceCitations.length > 0,
      revealLevel,
      matchedDocumentCount: countUniqueDocuments(mergedInitialRefs, spaceCitations),
      usedLocal: true,
      provider: 'knowledge-base',
    };
  }
}
