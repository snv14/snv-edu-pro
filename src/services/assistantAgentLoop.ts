/**
 * حلقة عمل وكيل «رفيق علوم الطبيعة والحياة» (AI Agent Loop):
 *   فهم الطلب ← تحليل النية ونوع العملية ← تحديد القاعدة الصحيحة ← تحضير
 *   العملية عبر قائمة الوظائف المسموحة ← عرض التفاصيل كاملة ← تنفيذ فقط بعد
 *   موافقة صريحة ← قراءة النتيجة الفعلية ← إخبار الأستاذ بما تم ← سجل تدقيق ← تراجع.
 *
 * العمليات الحساسة (إضافة/تعديل/حذف/إلغاء/استرجاع/اعتماد) لا تُنفَّذ أبدًا
 * دون موافقة صريحة؛ وأي إجابة عن نجاح التنفيذ تأتي من قراءة فعلية من القاعدة.
 */

import {
  createDailyLogbookDB,
  initializeDailyDatabase,
  type DailyLesson,
} from '../dailydb';
import {
  DML_OPERATIONS,
  executeOperation,
  getPendingPlan,
  prepareOperation,
  undoOperation,
  type DmlActor,
  type ExecuteOutcome,
  type PreparedOperation,
} from './databaseManagementLayer';

export type AgentLoopKind =
  | 'search'              // لا عملية كتابة؛ يستأنف المساعد استرجاعه المعتاد
  | 'operationPrepared'   // عملية مجهَّزة بانتظار الموافقة الصريحة
  | 'clarify'             // نقص بيانات → سؤال توضيحي واحد
  | 'info';               // إجابة مباشرة دون قاعدة بيانات

export interface AgentLoopOutcome {
  kind: AgentLoopKind;
  text: string;
  plan?: PreparedOperation;
  database?: 'platform' | 'dailyLogbook';
}

export interface AgentLoopContext {
  level: string;
  owner?: string;
}

const WEEKDAYS: Record<string, number> = {
  'الأحد': 0, 'الاحد': 0, 'الإثنين': 1, 'الاثنين': 1, 'الثلاثاء': 2, 'الأربعاء': 3, 'الاربعاء': 3,
  'الخميس': 4, 'الجمعة': 5, 'الجمعه': 5, 'السبت': 6,
};

const LEVEL_TO_DAILY: Record<string, string> = {
  '1am': '1AM', '2am': '2AM', '3am': '3AM', '4am': '4AM',
};

const pad = (value: number) => String(value).padStart(2, '0');

export const toIsoDate = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** حل التاريخ من اللغة الطبيعية: يوم من الأسبوع، غدًا، بعد غد، أو YYYY-MM-DD. */
export function resolveDateFromQuestion(question: string, reference = new Date()): string | null {
  const q = String(question || '');
  const explicit = q.match(/(\d{4}-\d{2}-\d{2})/);
  if (explicit) return explicit[1];

  const base = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
  if (/بعد\s*غد/.test(q)) {
    base.setDate(base.getDate() + 2);
    return toIsoDate(base);
  }
  if (/غداً|غدا|غدًا/.test(q)) {
    base.setDate(base.getDate() + 1);
    return toIsoDate(base);
  }
  for (const [name, weekday] of Object.entries(WEEKDAYS)) {
    if (q.includes(name)) {
      const target = new Date(base);
      let delta = (weekday - base.getDay() + 7) % 7;
      const nextWeek = /الأسبوع\s*(?:القادم|المقبل)|الاسابيع\s*(?:القادمة|القادم)/.test(q);
      if (delta === 0) delta = 7;
      else if (nextWeek) delta += 7;
      target.setDate(base.getDate() + delta);
      return toIsoDate(target);
    }
  }
  return null;
}

export const dayLabelOf = (isoDate: string): string => {
  const names = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const date = new Date(`${isoDate}T12:00:00`);
  return names[date.getDay()] || '';
};

const dailyDb = () => {
  const db = createDailyLogbookDB('agent');
  if (!db.isInitialized()) initializeDailyDatabase();
  return db;
};

type WriteIntent = 'create' | 'cancel' | 'complete' | 'restore';

/** كشف نية الكتابة على الدفتر اليومي — محافظ جدًا: يشترط فعل كتابة + كلمة حصة/درس. */
export function detectDailyWriteIntent(question: string): WriteIntent | null {
  const q = String(question || '');
  const hasLesson = /حصة|حصه|درس/.test(q);
  if (!hasLesson) return null;
  if (/ألغِ|الغي|إلغاء|الغاء|ملغاة|ملغيه/.test(q) && !/أضف|اضف|أنشئ|انشئ/.test(q)) return 'cancel';
  if (/أنجزت|انجزت|أنجز|انجز|منجزة|منجزه|أنهيت|انهيت/.test(q)) return 'complete';
  if (/استرجع|استرجاع|أعد\s+جدولة|استعادة/.test(q) && /ملغاة|ملغيه|ملغية/.test(q)) return 'restore';
  if (/أضف|اضف|أنشئ|انشئ|جهّز|جهز|برمج|سجل/.test(q)) return 'create';
  return null;
}

/** استخراج موضوع الحصة من الصياغة الطبيعية. */
function extractTopic(question: string): string {
  const q = String(question || '');
  const related = q.match(/تتعلق\s+بـ?\s*(.+)$/);
  const about = q.match(/(?:حول|عن)\s+(.+)$/);
  let topic = (related ? related[1] : about ? about[1] : q)
    .replace(/^(?:حصة|حصه|درس)\s+(?:جديدة|جديده)?\s*/, '')
    .replace(/^(?:أضف|اضف|أنشئ|انشئ|جهّز|جهز|برمج|سجل)\s+(?:حصة|حصه|درس)?\s*(?:جديدة|جديده)?\s*/, '')
    .replace(/^(?:في|يوم)\s+(?:الأحد|الاحد|الإثنين|الاثنين|الثلاثاء|الأربعاء|الاربعاء|الخميس|الجمعة|الجمعه|السبت|غداً|غدا|غدًا|بعد\s*غد|\d{4}-\d{2}-\d{2})\s*/, '')
    .replace(/[.؟?].*$/, '')
    .trim();
  topic = topic.replace(/^(?:تتعلق\s+بـ?\s*|حول\s+|عن\s+)/, '').trim();
  return topic.slice(0, 160) || 'حصة جديدة';
}

function matchLearningItem(topic: string): { id?: string; title?: string } {
  const db = dailyDb();
  const tokens = topic.split(/\s+/).filter(token => token.length >= 3);
  if (!tokens.length) return {};
  const items = db.listLearningItems();
  for (const item of items) {
    const title = item.title || '';
    if (tokens.some(token => title.includes(token))) return { id: item.id, title: item.title };
  }
  return {};
}

function findTargetLesson(levelCode: string | undefined, date: string | null): { lesson?: DailyLesson; candidates: DailyLesson[] } {
  const db = dailyDb();
  const candidates = db.listLessons({
    levelCode: levelCode && /[1-4]AM/i.test(levelCode) ? levelCode.toUpperCase() : undefined,
    date: date || undefined,
  } as { levelCode?: string; date?: string });
  return { lesson: candidates.length === 1 ? candidates[0] : undefined, candidates };
}

const formatLessonLine = (lesson: DailyLesson): string =>
  `«${lesson.lessonTitle || 'حصة'}» — ${lesson.date} (${lesson.status})${lesson.learningItemId ? ' — مرتبطة بعنصر تعلم' : ''}`;

/**
 * تشغيل حلقة الوكيل على سؤال الأستاذ. عمليات الكتابة تُحضَّر فقط (عرض كامل
 * + موافقة صريحة)، والقراءة تُترك للاسترجاع المعتاد.
 */
export async function runAgentLoop(question: string, ctx: AgentLoopContext): Promise<AgentLoopOutcome> {
  const intent = detectDailyWriteIntent(question);
  if (!intent) return { kind: 'search', text: '' };

  const actor: DmlActor = { uid: ctx.owner || 'local', role: 'teacher' };
  const levelCode = LEVEL_TO_DAILY[String(ctx.level || '').toLowerCase()] || '';
  const date = resolveDateFromQuestion(question);
  const topic = extractTopic(question);

  if (intent === 'create') {
    if (!levelCode) {
      return {
        kind: 'clarify',
        text: 'لتحضير الحصة في الدفتر اليومي أحتاج مستوى السنة (الأولى/الثانية/الثالثة/الرابعة متوسط) — حدّده من منتقي المستوى ثم أعد الطلب.',
      };
    }
    if (!date) {
      return {
        kind: 'clarify',
        text: 'أحتاج تاريخ الحصة لتحضيرها: اذكر اليوم (مثلًا «يوم الأحد» أو «غداً») أو التاريخ YYYY-MM-DD.',
      };
    }
    const db = dailyDb();
    const sameDay = db.listLessons({ date } as { date?: string });
    const warnings: string[] = [];
    if (sameDay.length) {
      warnings.push(`يوجد ${sameDay.length} حصة مبرمجة في نفس التاريخ (${sameDay.map(item => item.lessonTitle || item.id).join('، ')}) — تحقق من التعارض قبل الاعتماد.`);
    }
    const linked = matchLearningItem(topic);
    const params: Record<string, unknown> = {
      levelCode,
      date,
      dayLabel: dayLabelOf(date),
      lessonTitle: topic,
      learningItemId: linked.id,
      owner: ctx.owner || 'local',
    };
    const plan = prepareOperation('daily.lessons.create', params, actor, warnings);
    return {
      kind: 'operationPrepared',
      database: 'dailyLogbook',
      plan,
      text: [
        'أجهّز العملية التالية على **قاعدة الدفتر اليومي** — لم يُنفَّذ أي شيء بعد:',
        '',
        `**${plan.title}**`,
        ...plan.preview.map(line => `- ${line}`),
        ...(linked.title ? [`- مرتبط بعنصر التعلم: «${linked.title}» (معرّف مرجعي مشترك، لا نسخ محتوى)`] : ['- غير مرتبط بعنصر تعلم محدد — يمكن ربطه لاحقاً.']),
        ...warnings.map(line => `⚠️ ${line}`),
        '',
        'راجع التفاصيل كاملة ثم أكد **«موافقة وتنفيذ»** أو ارفض العملية؛ لا أنفّذ أي إضافة دون موافقتك الصريحة.',
      ].join('\n'),
    };
  }

  // عمليات التعديل/الإلغاء/الإنجاز/الاسترجاع تحتاج تحديد حصة واحدة.
  if (!date && !levelCode) {
    return {
      kind: 'clarify',
      text: 'لتحديد الحصة المطلوبة أحتاج يومًا أو تاريخًا (مثلًا «حصة يوم الأحد»)؛ ويمكن تحديدها بالمستوى أيضًا.',
    };
  }
  const { lesson, candidates } = findTargetLesson(levelCode, date);
  if (!lesson) {
    return {
      kind: 'info',
      text: candidates.length
        ? `وجدت ${candidates.length} حصص مطابقة (${candidates.map(formatLessonLine).join('؛ ')}). حدّد الحصة بعنوانها أو تاريخها حتى أجهّز العملية.`
        : 'لم أجد حصة مطابقة في الدفتر اليومي بهذا المستوى/التاريخ؛ لم أجهّز أي عملية. يمكنك إضافة حصة جديدة أو توضيح التاريخ.',
    };
  }

  const opByIntent: Record<Exclude<WriteIntent, 'create'>, string> = {
    cancel: 'daily.lessons.cancel',
    complete: 'daily.lessons.complete',
    restore: 'daily.lessons.restore',
  };
  const operationId = opByIntent[intent as Exclude<WriteIntent, 'create'>];
  const params: Record<string, unknown> = {
    id: lesson.id,
    reason: topic !== 'حصة جديدة' ? topic : 'بطلب الأستاذ',
    owner: ctx.owner || 'local',
  };
  const plan = prepareOperation(operationId, params, actor);
  return {
    kind: 'operationPrepared',
    database: 'dailyLogbook',
    plan,
    text: [
      'أجهّز العملية التالية على **قاعدة الدفتر اليومي** — لم يُنفَّذ أي شيء بعد:',
      '',
      `**${plan.title}**`,
      `- الحصة: ${formatLessonLine(lesson)}`,
      ...plan.preview.map(line => `- ${line}`),
      '',
      'راجع التفاصيل ثم أكد **«موافقة وتنفيذ»** أو ارفض العملية؛ لا أعدّل ولا ألغي أي حصة دون موافقتك الصريحة.',
    ].join('\n'),
  };
}

/** تنفيذ عملية بعد موافقة الأستاذ الصريحة — النتيجة تُقرأ فعليًا من القاعدة. */
export async function approveAgentOperation(plan: PreparedOperation, actor: DmlActor): Promise<{ outcome: ExecuteOutcome; text: string }> {
  const outcome = await executeOperation(plan, { approved: true }, actor);
  const lines = [
    outcome.success ? 'تم التنفيذ فعليًا — وهذه قراءة النتيجة الحقيقية من القاعدة:' : 'لم تكتمل العملية:',
    '',
    outcome.message,
    ...(outcome.undoable ? ['', 'يمكنك التراجع عن هذه العملية من زر «تراجع» المقابل.'] : []),
  ];
  return { outcome, text: lines.join('\n') };
}

/** رفض العملية: لا يُنفَّذ أي تغيير، ويُسجَّل الرفض في سجل التدقيق. */
export async function rejectAgentOperation(plan: PreparedOperation, actor: DmlActor): Promise<{ outcome: ExecuteOutcome; text: string }> {
  const outcome = await executeOperation(plan, { approved: false }, actor);
  return { outcome, text: 'تم رفض العملية بناءً على قرارك؛ لم يُنفَّذ أي تغيير على قاعدة البيانات.' };
}

export { getPendingPlan, undoOperation, DML_OPERATIONS };
