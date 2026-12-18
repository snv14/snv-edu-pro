/**
 * نطاق المستوى الدراسي لـ«رفيق علوم الطبيعة والحياة»:
 * فصل صارم بين السنوات الدراسية — المستوى المحدد هو سياق المحادثة،
 * ولا يُجلب محتوى سنة أخرى، ولا يتغير المستوى تلقائيًا أثناء المحادثة.
 */

import type { KnowledgeLevel } from '../types/knowledge';

export const LEVEL_LABELS: Record<KnowledgeLevel, string> = {
  all: 'كل المستويات',
  '1am': 'السنة الأولى متوسط',
  '2am': 'السنة الثانية متوسط',
  '3am': 'السنة الثالثة متوسط',
  '4am': 'السنة الرابعة متوسط',
};

export const CONCRETE_LEVELS: KnowledgeLevel[] = ['1am', '2am', '3am', '4am'];

export function normalizeLevel(value: unknown): KnowledgeLevel {
  const raw = String(value || '').toLowerCase().trim();
  return (CONCRETE_LEVELS as string[]).includes(raw) ? (raw as KnowledgeLevel) : 'all';
}

export interface ConversationScope {
  /** مستوى المحادثة الفعلي الذي يُقيَّد به البحث. */
  level: KnowledgeLevel;
  /** هل جاء المستوى من سياق المحادثة (لا يتغير تلقائيًا)؟ */
  levelFixed: boolean;
  /** مستوى ذُكر في السؤال ويختلف عن السياق (لا يُطبَّق تلقائيًا). */
  requestedLevel?: KnowledgeLevel;
  /** تنبيه يُعرض للأستاذ عند وجود تعارض بين السؤال والسياق. */
  notice?: string;
}

export const levelMismatchNotice = (requested: KnowledgeLevel, context: KnowledgeLevel): string =>
  `تنبيه: سؤالك يشير إلى ${LEVEL_LABELS[requested]} بينما سياق المحادثة ${LEVEL_LABELS[context]}. لا أغيّر المستوى تلقائيًا؛ يمكنك تغييره يدوياً للانتقال إلى ${LEVEL_LABELS[requested]}.`;

export const levelChangeNotice = (to: KnowledgeLevel, from: KnowledgeLevel = 'all'): string =>
  `تم تغيير المستوى يدوياً إلى ${LEVEL_LABELS[to]}${from !== 'all' ? ` (كان ${LEVEL_LABELS[from]})` : ''}. سياق المحادثة من الآن يعتمد ${LEVEL_LABELS[to]}، ولن أخلط محتوى السنوات الأخرى.`;

export const levelAbsenceDeclaration = (level: KnowledgeLevel, topic = ''): string => {
  const subject = topic ? ` حول «${topic}»` : '';
  if (level === 'all') return `لم أجد هذه المعلومة${subject} في الوثائق المتاحة.`;
  return `لم أجد هذه المعلومة${subject} في محتوى ${LEVEL_LABELS[level]}. لا أعوّضها من مستوى آخر؛ يمكنك تغيير المستوى يدوياً أو توضيح الطلب.`;
};

/**
 * يحسم مستوى المحادثة: المستوى السياقي الثابت أولًا، ثم المستوى المستنتج من السؤال.
 * لا يتغير المستوى السياقي تلقائيًا مهما ذُكر في السؤال؛ يُكتفى بتنبيه الأستاذ.
 */
export function resolveConversationScope(
  detectedLevel: string | undefined,
  contextLevel: string | undefined,
): ConversationScope {
  const context = normalizeLevel(contextLevel);
  const detected = normalizeLevel(detectedLevel);
  if (context !== 'all') {
    const scope: ConversationScope = { level: context, levelFixed: true };
    if (detected !== 'all' && detected !== context) {
      scope.requestedLevel = detected;
      scope.notice = levelMismatchNotice(detected, context);
    }
    return scope;
  }
  return { level: detected, levelFixed: false };
}

/** عنصر معرفي يحمل مستوى (مذكرة، وثيقة، مرجع...). */
export interface LeveledItem {
  level?: string;
}

/** عناصر الوثائق العامة (بلا مستوى محدد) مقبولة في كل السياقات؛ محتوى سنة أخرى مرفوض. */
export function inLevelScope(itemLevel: string | undefined, level: KnowledgeLevel): boolean {
  if (level === 'all') return true;
  const item = normalizeLevel(itemLevel);
  return item === 'all' || item === level;
}

export function filterByLevelScope<T extends LeveledItem>(items: T[], level: KnowledgeLevel): T[] {
  return (items || []).filter(item => inLevelScope(item?.level, level));
}
