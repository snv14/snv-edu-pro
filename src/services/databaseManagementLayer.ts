/**
 * طبقة إدارة قاعدتي البيانات (Database Management Layer) — نقطة العبور الوحيدة
 * بين وكيل «رفيق علوم الطبيعة والحياة» وقواعد البيانات:
 *
 *   أ. قاعدة المنصة التعليمية (platform)      — المعرفة المكتسبة/الوثائق/التقويمات.
 *   ب. قاعدة الدفتر اليومي (dailyLogbook)      — الحصص والتعلمات وسجل العمل اليومي.
 *
 * القواعد الملزمة (من البرومنت):
 *   - استقلال القاعدتين التام: كل عملية تُوجَّه لقاعدتها فقط، والربط عبر معرفات مرجعية مشتركة.
 *   - Allow-list للوظائف: لا استعلامات حرة، لا تنفيذ مباشر غير متحقق منه.
 *   - أي إضافة/تعديل/حذف/أرشفة/استرجاع/اعتماد تتطلب موافقة صريحة من الأستاذ.
 *   - التحقق من الهوية والصلاحيات (RBAC لكل قاعدة وكل عملية) قبل التنفيذ.
 *   - Validation ومنع التكرار قبل الكتابة.
 *   - قراءة النتيجة الفعلية من القاعدة بعد التنفيذ (لا افتراض نجاح) + سجل تدقيق + تراجع.
 */

import {
  createDailyLogbookDB,
  initializeDailyDatabase,
  type DailyLesson,
  type DailyLessonStatus,
  type DailyLevelCode,
  isDailyLevelCode,
} from '../dailydb';
import {
  acquiredKnowledgeHash,
  deleteAcquiredKnowledge,
  loadAcquiredKnowledge,
  rememberAcquiredKnowledge,
  searchAcquiredKnowledge,
  setAcquiredKnowledgeStatus,
  updateAcquiredKnowledge,
  type AcquiredKnowledgeRecord,
} from './acquiredKnowledgeStore';
import {
  logAuditEntry,
  getAuditEntry,
  markAuditUndone,
  type AgentAuditEntry,
  type UndoSnapshot,
} from './agentAuditLog';

export type DatabaseId = 'platform' | 'dailyLogbook';
export type OperationKind = 'read' | 'create' | 'update' | 'delete' | 'archive' | 'restore' | 'approve';

export const DATABASE_LABELS: Record<DatabaseId, string> = {
  platform: 'قاعدة المنصة التعليمية',
  dailyLogbook: 'قاعدة الدفتر اليومي',
};

export const OPERATION_KIND_LABELS: Record<OperationKind, string> = {
  read: 'قراءة/بحث',
  create: 'إضافة',
  update: 'تعديل',
  delete: 'حذف',
  archive: 'إلغاء/أرشفة',
  restore: 'استرجاع',
  approve: 'اعتماد',
};

export interface DmlActor {
  uid: string;
  role?: 'teacher' | 'admin';
}

/** صلاحيات مستقلة لكل قاعدة وكل عملية (RBAC) — لا صلاحية عامة موحدة. */
export type ActorPermissions = Record<DatabaseId, OperationKind[]>;

const FULL: OperationKind[] = ['read', 'create', 'update', 'delete', 'archive', 'restore', 'approve'];
const READ_ONLY: OperationKind[] = ['read'];

export const ROLE_PERMISSIONS: Record<'teacher' | 'admin', ActorPermissions> = {
  // الأستاذ يملك بياناته في القاعدتين (عزل المالك داخل كل متجر وقواعد Firestore)؛
  // الصلاحيات ممنوحة بشكل منفصل لكل قاعدة.
  teacher: { platform: [...FULL], dailyLogbook: [...FULL] },
  admin: { platform: [...FULL], dailyLogbook: [...FULL] },
};

export const GUEST_PERMISSIONS: ActorPermissions = {
  platform: [...READ_ONLY],
  dailyLogbook: [...READ_ONLY],
};

export function permissionsFor(actor: DmlActor | null | undefined): ActorPermissions {
  if (!actor?.uid) return GUEST_PERMISSIONS;
  return ROLE_PERMISSIONS[actor.role || 'teacher'];
}

export function canPerform(actor: DmlActor | null | undefined, database: DatabaseId, kind: OperationKind): boolean {
  return permissionsFor(actor)[database].includes(kind);
}

export class PermissionDeniedError extends Error {}
export class OperationNotAllowedError extends Error {}
export class ValidationError extends Error {}
export class DuplicateOperationError extends Error {}
export class ApprovalRequiredError extends Error {}

export interface OperationContext {
  actor: DmlActor;
  params: Record<string, unknown>;
}

export interface OperationExecution {
  /** ملخص النتيجة الفعلية بعد القراءة من القاعدة. */
  resultSummary: string;
  /** الحالة الفعلية المقروءة (للتراجع أو للعرض). */
  actualState?: Record<string, unknown>;
  undo?: UndoSnapshot;
  /** النتيجة الخام للقراءات. */
  data?: unknown;
}

export interface DmlOperationDefinition {
  id: string;
  database: DatabaseId;
  kind: OperationKind;
  title: string;
  description: string;
  /** بناء سطور المعاينة المعروضة على الأستاذ قبل الموافقة. */
  describe: (params: Record<string, unknown>) => string[];
  validate: (params: Record<string, unknown>) => void;
  /** مفتاح منع التكرار؛ يُعاد نفس المفتاح لسجل موجود → تُمنع العملية. */
  dedupeKey?: (params: Record<string, unknown>) => string | null;
  /** هل يمكن التراجع عن العملية بعد التنفيذ؟ */
  undoable?: boolean;
  execute: (ctx: OperationContext) => Promise<OperationExecution>;
}

/* ───────────────────────── أدوات مساعدة ───────────────────────── */

const requireString = (params: Record<string, unknown>, field: string, label: string): string => {
  const value = String(params[field] ?? '').trim();
  if (!value) throw new ValidationError(`الحقل «${label}» مطلوب ولا يمكن أن يكون فارغاً.`);
  return value;
};

const toLevelCode = (params: Record<string, unknown>): DailyLevelCode => {
  const raw = String(params.levelCode ?? params.level ?? '').trim().toUpperCase();
  if (!isDailyLevelCode(raw)) {
    throw new ValidationError('رمز المستوى غير صالح؛ المسموح فقط: 1AM أو 2AM أو 3AM أو 4AM.');
  }
  return raw;
};

const dailyDb = () => {
  const db = createDailyLogbookDB('agent');
  if (!db.isInitialized()) initializeDailyDatabase();
  return db;
};

const lessonFromParams = (params: Record<string, unknown>): {
  date: string;
  startTime?: string;
  endTime?: string;
  lessonTitle?: string;
  learningItemId?: string;
  notes?: string;
  status?: DailyLessonStatus;
} => ({
  date: String(params.date || ''),
  startTime: typeof params.startTime === 'string' ? params.startTime : undefined,
  endTime: typeof params.endTime === 'string' ? params.endTime : undefined,
  lessonTitle: typeof params.lessonTitle === 'string' ? params.lessonTitle : undefined,
  learningItemId: typeof params.learningItemId === 'string' ? params.learningItemId : undefined,
  notes: typeof params.notes === 'string' ? params.notes : undefined,
  status: params.status as DailyLessonStatus | undefined,
});

const lessonSnapshot = (lesson: DailyLesson): Record<string, unknown> => ({
  id: lesson.id,
  progressionId: lesson.progressionId,
  levelCode: lesson.levelCode,
  classId: lesson.classId,
  date: lesson.date,
  startTime: lesson.startTime,
  endTime: lesson.endTime,
  learningItemId: lesson.learningItemId,
  lessonTitle: lesson.lessonTitle,
  status: lesson.status,
  notes: lesson.notes,
});

/* ───────────────────────── قائمة الوظائف المسموحة (Allow-list) ───────────────────────── */

export const DML_OPERATIONS: Record<string, DmlOperationDefinition> = {
  'platform.knowledge.search': {
    id: 'platform.knowledge.search',
    database: 'platform',
    kind: 'read',
    title: 'بحث في المعرفة المكتسبة',
    description: 'البحث في ذاكرة المنصة للمعرفة المعتمدة ضمن مستوى المحادثة.',
    describe: params => [`البحث: «${String(params.query || '')}»`, `المستوى: ${String(params.level || 'all')}`],
    validate: params => requireString(params, 'query', 'نص البحث'),
    execute: async ({ params }) => {
      const records = await searchAcquiredKnowledge(String(params.query), {
        owner: String(params.owner || 'local'),
        level: String(params.level || 'all'),
      });
      return {
        resultSummary: `أُعيدت ${records.length} معلومة مطابقة.`,
        data: records,
      };
    },
  },

  'platform.knowledge.save': {
    id: 'platform.knowledge.save',
    database: 'platform',
    kind: 'create',
    title: 'حفظ معلومة مكتسبة',
    description: 'إضافة معلومة إلى ذاكرة المنصة (تبدأ بحالة «بانتظار الاعتماد»).',
    describe: params => [
      `العنوان: «${String(params.title || '')}»`,
      `النص: ${String(params.text || '').slice(0, 220)}`,
      `التصنيف: ${String(params.level || 'all')} / ${String(params.midan || '—')} / ${String(params.maqta || '—')}`,
    ],
    validate: params => {
      requireString(params, 'text', 'نص المعلومة');
      requireString(params, 'title', 'العنوان');
    },
    dedupeKey: params => acquiredKnowledgeHash(String(params.text || '')),
    undoable: true,
    execute: async ({ params }) => {
      const { record, created } = await rememberAcquiredKnowledge({
        title: String(params.title),
        text: String(params.text),
        level: String(params.level || 'all'),
        midan: String(params.midan || ''),
        maqta: String(params.maqta || ''),
        sourceLabel: String(params.sourceLabel || 'إضافة عبر الوكيل'),
        owner: String(params.owner || 'local'),
        approved: false,
      });
      return {
        resultSummary: created
          ? `حُفظت المعلومة فعلاً بحالة «${record.status}» (المعرّف ${record.id}).`
          : 'المعلومة موجودة مسبقًا (تم منع التكرار)؛ لم تُضف نسخة جديدة.',
        actualState: { id: record.id, status: record.status, contentHash: record.contentHash },
        undo: created ? { type: 'acquiredKnowledge', id: record.id, previous: { existed: false } } : undefined,
      };
    },
  },

  'platform.knowledge.update': {
    id: 'platform.knowledge.update',
    database: 'platform',
    kind: 'update',
    title: 'تعديل معلومة مكتسبة',
    description: 'تصحيح نص معلومة؛ النسخة المصححة هي المعتمدة في الاسترجاع لاحقًا.',
    describe: params => [`المعرّف: ${String(params.id || '')}`, `النص الجديد: ${String(params.text || '').slice(0, 220)}`],
    validate: params => {
      requireString(params, 'id', 'معرّف المعلومة');
      requireString(params, 'text', 'النص');
    },
    undoable: true,
    execute: async ({ params }) => {
      const owner = String(params.owner || 'local');
      const existing = (await loadAcquiredKnowledge({ owner })).find(item => item.id === String(params.id));
      if (!existing) throw new ValidationError('المعلومة المطلوبة غير موجودة في الذاكرة.');
      const updated = await updateAcquiredKnowledge(String(params.id), { text: String(params.text) }, owner);
      return {
        resultSummary: `عُدّلت المعلومة فعلاً (${updated.id}) — النسخة المصححة المعتمدة للاسترجاع.`,
        actualState: { id: updated.id, text: updated.text, contentHash: updated.contentHash },
        undo: {
          type: 'acquiredKnowledge',
          id: updated.id,
          previous: { existed: true, text: existing.text, contentHash: existing.contentHash },
        },
      };
    },
  },

  'platform.knowledge.delete': {
    id: 'platform.knowledge.delete',
    database: 'platform',
    kind: 'delete',
    title: 'حذف معلومة مكتسبة',
    description: 'حذف معلومة من الذاكرة المكتسبة (مع لقطة للتراجع).',
    describe: params => [`المعرّف: ${String(params.id || '')}`],
    validate: params => requireString(params, 'id', 'معرّف المعلومة'),
    undoable: true,
    execute: async ({ params }) => {
      const owner = String(params.owner || 'local');
      const existing = (await loadAcquiredKnowledge({ owner })).find(item => item.id === String(params.id));
      if (!existing) throw new ValidationError('المعلومة المطلوبة غير موجودة.');
      await deleteAcquiredKnowledge(String(params.id), owner);
      return {
        resultSummary: `حُذفت المعلومة فعلاً (${existing.id}).`,
        actualState: { id: existing.id, existed: false },
        undo: {
          type: 'acquiredKnowledge',
          id: existing.id,
          previous: {
            existed: true,
            title: existing.title,
            text: existing.text,
            level: existing.level,
            midan: existing.midan,
            maqta: existing.maqta,
            sourceLabel: existing.sourceLabel,
            status: existing.status,
          },
        },
      };
    },
  },

  'platform.knowledge.approve': {
    id: 'platform.knowledge.approve',
    database: 'platform',
    kind: 'approve',
    title: 'اعتماد معلومة مكتسبة',
    description: 'اعتماد المعلومة كحقيقة معتمدة بعد مراجعة الأستاذ وإقراره.',
    describe: params => [`المعرّف: ${String(params.id || '')}`, `الحالة المطلوبة: ${String(params.status || 'approved')}`],
    validate: params => {
      requireString(params, 'id', 'معرّف المعلومة');
      if (!['approved', 'rejected', 'pending'].includes(String(params.status))) {
        throw new ValidationError('حالة الاعتماد غير صالحة.');
      }
    },
    execute: async ({ params }) => {
      const owner = String(params.owner || 'local');
      const updated = await setAcquiredKnowledgeStatus(
        String(params.id),
        String(params.status) as 'approved' | 'rejected' | 'pending',
        owner,
      );
      return {
        resultSummary: `الحالة الفعلية بعد الاعتماد: ${updated.status}.`,
        actualState: { id: updated.id, status: updated.status },
      };
    },
  },

  'daily.lessons.search': {
    id: 'daily.lessons.search',
    database: 'dailyLogbook',
    kind: 'read',
    title: 'بحث في حصص الدفتر اليومي',
    description: 'عرض الحصص حسب المستوى/التاريخ/الحالة.',
    describe: params => [`المستوى: ${String(params.levelCode || 'كل المستويات')}`, `التاريخ: ${String(params.date || 'كل التواريخ')}`],
    validate: () => undefined,
    execute: async ({ params }) => {
      const db = dailyDb();
      const lessons = db.listLessons({
        levelCode: params.levelCode ? String(params.levelCode) : undefined,
        date: params.date ? String(params.date) : undefined,
      } as { levelCode?: string; date?: string });
      return {
        resultSummary: `أُعيدت ${lessons.length} حصة من الدفتر اليومي.`,
        data: lessons,
      };
    },
  },

  'daily.lessons.create': {
    id: 'daily.lessons.create',
    database: 'dailyLogbook',
    kind: 'create',
    title: 'إضافة حصة إلى الدفتر اليومي',
    description: 'إضافة حصة جديدة بعد التحقق من التاريخ والتعارضات وعرض التفاصيل كاملة.',
    describe: params => [
      `المستوى: ${String(params.levelCode || '')}`,
      `التاريخ: ${String(params.date || '')}${params.dayLabel ? ` (${String(params.dayLabel)})` : ''}`,
      `العنوان: ${String(params.lessonTitle || '—')}`,
      typeof params.startTime === 'string' && params.startTime ? `التوقيت: ${params.startTime} – ${String(params.endTime || '')}` : 'التوقيت: غير محدد',
      params.learningItemId ? `مرتبط بعنصر التعلم: ${String(params.learningItemId)}` : 'غير مرتبط بعنصر تعلم محدد',
    ],
    validate: params => {
      toLevelCode(params);
      requireString(params, 'date', 'تاريخ الحصة');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(params.date))) {
        throw new ValidationError('صيغة التاريخ غير صالحة؛ المطلوب YYYY-MM-DD.');
      }
    },
    dedupeKey: params =>
      `${String(params.levelCode || '').toUpperCase()}|${String(params.date)}|${String(params.lessonTitle || '')}|${String(params.learningItemId || '')}`,
    undoable: true,
    execute: async ({ params }) => {
      const db = dailyDb();
      const levelCode = toLevelCode(params);
      const progression = db.getProgressionByLevel(levelCode);
      if (!progression) throw new ValidationError('لا يوجد تدرج مسجّل لهذا المستوى في الدفتر اليومي.');
      const existingClasses = db.listClasses(levelCode);
      const classId = String(params.classId || '') && existingClasses.some(c => c.id === String(params.classId))
        ? String(params.classId)
        : (existingClasses[0]?.id ?? db.upsertClass({ levelCode, title: `قسم ${levelCode} — تلقائي` }).id);
      const lesson = db.createLesson({
        progressionId: progression.id,
        levelCode,
        classId,
        ...lessonFromParams(params),
      });
      const actual = db.getLesson(lesson.id);
      if (!actual) throw new Error('فشلت قراءة الحصة بعد الإنشاء؛ العملية غير مؤكد نجاحها.');
      return {
        resultSummary: `أُنشئت الحصة فعلاً في الدفتر اليومي (المعرّف ${actual.id} — ${actual.date} — الحالة ${actual.status}).`,
        actualState: lessonSnapshot(actual),
        undo: { type: 'dailyLesson', id: actual.id, previous: { existed: false } },
      };
    },
  },

  'daily.lessons.update': {
    id: 'daily.lessons.update',
    database: 'dailyLogbook',
    kind: 'update',
    title: 'تعديل حصة',
    description: 'تعديل تاريخ/عنوان/محتوى حصة مع تسجيل التغيير في سجل الدفتر.',
    describe: params => [`المعرّف: ${String(params.id || '')}`, `التعديلات: ${JSON.stringify(lessonFromParams(params)).slice(0, 220)}`],
    validate: params => {
      requireString(params, 'id', 'معرّف الحصة');
      if (params.date && !/^\d{4}-\d{2}-\d{2}$/.test(String(params.date))) {
        throw new ValidationError('صيغة التاريخ غير صالحة؛ المطلوب YYYY-MM-DD.');
      }
    },
    undoable: true,
    execute: async ({ params }) => {
      const db = dailyDb();
      const previous = db.getLesson(String(params.id));
      if (!previous) throw new ValidationError('الحصة المطلوبة غير موجودة.');
      const updated = db.updateLesson(String(params.id), lessonFromParams(params) as Partial<DailyLesson>);
      const actual = db.getLesson(String(params.id));
      if (!updated || !actual) throw new Error('فشلت قراءة الحصة بعد التعديل.');
      return {
        resultSummary: `عُدّلت الحصة فعلاً (${actual.id} — ${actual.date} — ${actual.status}).`,
        actualState: lessonSnapshot(actual),
        undo: {
          type: 'dailyLesson',
          id: actual.id,
          previous: { existed: true, ...lessonSnapshot(previous) },
        },
      };
    },
  },

  'daily.lessons.cancel': {
    id: 'daily.lessons.cancel',
    database: 'dailyLogbook',
    kind: 'archive',
    title: 'إلغاء حصة',
    description: 'تحويل حالة الحصة إلى «ملغاة» مع بقائها في السجل.',
    describe: params => [`المعرّف: ${String(params.id || '')}`, `السبب: ${String(params.reason || '—')}`],
    validate: params => requireString(params, 'id', 'معرّف الحصة'),
    undoable: true,
    execute: async ({ params }) => {
      const db = dailyDb();
      const previous = db.getLesson(String(params.id));
      if (!previous) throw new ValidationError('الحصة المطلوبة غير موجودة.');
      const cancelled = db.cancelLesson(String(params.id), String(params.reason || 'إلغاء بطلب الأستاذ'));
      const actual = db.getLesson(String(params.id));
      if (!cancelled || !actual) throw new Error('فشلت قراءة الحصة بعد الإلغاء.');
      return {
        resultSummary: `أُلغيت الحصة فعلاً (${actual.id} — الحالة ${actual.status}).`,
        actualState: lessonSnapshot(actual),
        undo: {
          type: 'dailyLesson',
          id: actual.id,
          previous: { existed: true, ...lessonSnapshot(previous) },
        },
      };
    },
  },

  'daily.lessons.restore': {
    id: 'daily.lessons.restore',
    database: 'dailyLogbook',
    kind: 'restore',
    title: 'استرجاع حصة ملغاة',
    description: 'إعادة الحصة إلى حالة مخططة.',
    describe: params => [`المعرّف: ${String(params.id || '')}`],
    validate: params => requireString(params, 'id', 'معرّف الحصة'),
    undoable: true,
    execute: async ({ params }) => {
      const db = dailyDb();
      const previous = db.getLesson(String(params.id));
      if (!previous) throw new ValidationError('الحصة المطلوبة غير موجودة.');
      const restored = db.restoreLesson(String(params.id));
      const actual = db.getLesson(String(params.id));
      if (!restored || !actual) throw new Error('فشلت قراءة الحصة بعد الاسترجاع.');
      return {
        resultSummary: `استُرجعت الحصة فعلاً (${actual.id} — الحالة ${actual.status}).`,
        actualState: lessonSnapshot(actual),
        undo: {
          type: 'dailyLesson',
          id: actual.id,
          previous: { existed: true, ...lessonSnapshot(previous) },
        },
      };
    },
  },

  'daily.lessons.complete': {
    id: 'daily.lessons.complete',
    database: 'dailyLogbook',
    kind: 'update',
    title: 'إنجاز حصة',
    description: 'تسجيل الحصة كمنجزة.',
    describe: params => [`المعرّف: ${String(params.id || '')}`],
    validate: params => requireString(params, 'id', 'معرّف الحصة'),
    undoable: true,
    execute: async ({ params }) => {
      const db = dailyDb();
      const previous = db.getLesson(String(params.id));
      if (!previous) throw new ValidationError('الحصة المطلوبة غير موجودة.');
      db.completeLesson(String(params.id));
      const actual = db.getLesson(String(params.id));
      if (!actual) throw new Error('فشلت قراءة الحصة بعد الإنجاز.');
      return {
        resultSummary: `سُجلت الحصة كمنجزة فعلاً (${actual.id} — ${actual.status}).`,
        actualState: lessonSnapshot(actual),
        undo: {
          type: 'dailyLesson',
          id: actual.id,
          previous: { existed: true, ...lessonSnapshot(previous) },
        },
      };
    },
  },
};

/* ───────────────────────── التحضير والتنفيذ (موافقة صريحة) ───────────────────────── */

export interface PreparedOperation {
  planId: string;
  operationId: string;
  database: DatabaseId;
  kind: OperationKind;
  title: string;
  description: string;
  /** تفاصيل كاملة تُعرض على الأستاذ قبل أي تنفيذ. */
  preview: string[];
  /** تحذيرات (تعارضات، نقص بيانات) تُعرض مع التفاصيل. */
  warnings: string[];
  params: Record<string, unknown>;
  approvalToken: string;
  actorUid: string;
  createdAt: string;
  expiresAt: string;
}

export interface ExecuteOutcome {
  success: boolean;
  status: 'executed' | 'rejected' | 'failed' | 'duplicate';
  message: string;
  resultSummary?: string;
  actualState?: Record<string, unknown>;
  auditId?: string;
  undoable?: boolean;
  data?: unknown;
}

const PLAN_TTL_MS = 15 * 60 * 1000;
const pendingPlans = new Map<string, PreparedOperation>();

const makeToken = (planId: string, actorUid: string): string =>
  `ok-${planId}-${actorUid}-${Math.random().toString(36).slice(2, 10)}`;

export function getPendingPlan(planId: string): PreparedOperation | undefined {
  return pendingPlans.get(planId);
}

/**
 * تحضير عملية معروضة كاملة على الأستاذ — لا تنفيذ قبل موافقته الصريحة.
 * `warnings` تُملأ من الخارج (مثل تعارضات التواريخ) لتُعرض ضمن التفاصيل.
 */
export function prepareOperation(
  operationId: string,
  params: Record<string, unknown>,
  actor: DmlActor,
  warnings: string[] = [],
): PreparedOperation {
  const operation = DML_OPERATIONS[operationId];
  if (!operation) throw new OperationNotAllowedError(`العملية «${operationId}» ليست ضمن قائمة الوظائف المسموحة.`);
  if (!actor?.uid) throw new PermissionDeniedError('يجب تحديد هوية المستخدم قبل تحضير أي عملية.');
  operation.validate(params);
  const planId = `plan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const plan: PreparedOperation = {
    planId,
    operationId,
    database: operation.database,
    kind: operation.kind,
    title: operation.title,
    description: operation.description,
    preview: operation.describe(params),
    warnings,
    params,
    approvalToken: makeToken(planId, actor.uid),
    actorUid: actor.uid,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + PLAN_TTL_MS).toISOString(),
  };
  pendingPlans.set(planId, plan);
  return plan;
}

/** كشف التكرار: نفس العملية بنفس المفتاح سبق تنفيذها في السجل. */
async function isDuplicate(operation: DmlOperationDefinition, params: Record<string, unknown>): Promise<boolean> {
  if (!operation.dedupeKey) return false;
  const key = operation.dedupeKey(params);
  if (!key) return false;
  const { loadAuditLog } = await import('./agentAuditLog');
  const executed = await loadAuditLog({ limit: 200 });
  return executed.some(entry =>
    entry.status === 'executed' && entry.operationId === operation.id && entry.params
    && operation.dedupeKey?.(entry.params) === key,
  );
}

/**
 * تنفيذ عملية محضَّرة: يُنفَّذ فقط بعد موافقة صريحة (`decision.approved === true`)،
 * مع التحقق من الرمز والهوية والصلاحيات، ومنع التكرار، ثم قراءة النتيجة الفعلية
 * من القاعدة وتسجيلها في سجل التدقيق.
 */
export async function executeOperation(
  plan: PreparedOperation,
  decision: { approved: boolean },
  actor: DmlActor,
): Promise<ExecuteOutcome> {
  const operation = DML_OPERATIONS[plan.operationId];
  if (!operation) throw new OperationNotAllowedError('العملية ليست ضمن قائمة الوظائف المسموحة.');
  if (actor?.uid !== plan.actorUid) {
    throw new PermissionDeniedError('العملية محضَّرة لمستخدم آخر؛ لا يمكنك تنفيذها.');
  }

  if (!decision.approved) {
    const audit = await logAuditEntry({
      actorUid: plan.actorUid,
      operationId: plan.operationId,
      database: plan.database,
      kind: plan.kind,
      title: plan.title,
      summary: plan.preview.join(' — '),
      params: plan.params,
      status: 'rejected',
      resultSummary: 'رفض الأستاذ العملية؛ لم يُنفَّذ أي تغيير.',
    });
    pendingPlans.delete(plan.planId);
    return {
      success: false,
      status: 'rejected',
      message: 'لم تُنفَّذ العملية — تم رفضها بناءً على قرارك.',
      auditId: audit.id,
    };
  }

  const stored = pendingPlans.get(plan.planId);
  if (!stored || stored.approvalToken !== plan.approvalToken) {
    throw new ApprovalRequiredError('رمز الموافقة غير صالح أو منتهي؛ أعد تحضير العملية.');
  }
  if (Date.now() > Date.parse(stored.expiresAt)) {
    pendingPlans.delete(plan.planId);
    throw new ApprovalRequiredError('انتهت صلاحية العملية المحضَّرة؛ أعد تحضيرها.');
  }
  if (!canPerform(actor, plan.database, plan.kind)) {
    throw new PermissionDeniedError(`لا تملك صلاحية «${OPERATION_KIND_LABELS[plan.kind]}» على ${DATABASE_LABELS[plan.database]}.`);
  }

  operation.validate(plan.params);

  if (await isDuplicate(operation, plan.params)) {
    pendingPlans.delete(plan.planId);
    return {
      success: false,
      status: 'duplicate',
      message: 'هذه العملية مسجَّلة مسبقًا (تم منع التكرار)؛ لم يُنفَّذ أي تغيير جديد.',
    };
  }

  try {
    const execution = await operation.execute({ actor, params: plan.params });
    pendingPlans.delete(plan.planId);
    const audit = await logAuditEntry({
      actorUid: plan.actorUid,
      operationId: plan.operationId,
      database: plan.database,
      kind: plan.kind,
      title: plan.title,
      summary: plan.preview.join(' — '),
      params: plan.params,
      status: 'executed',
      resultSummary: execution.resultSummary,
      undo: operation.undoable ? execution.undo : undefined,
    });
    return {
      success: true,
      status: 'executed',
      message: execution.resultSummary,
      resultSummary: execution.resultSummary,
      actualState: execution.actualState,
      auditId: audit.id,
      undoable: Boolean(operation.undoable && execution.undo),
      data: execution.data,
    };
  } catch (error) {
    pendingPlans.delete(plan.planId);
    const message = (error as Error)?.message || 'تعذر تنفيذ العملية.';
    const audit = await logAuditEntry({
      actorUid: plan.actorUid,
      operationId: plan.operationId,
      database: plan.database,
      kind: plan.kind,
      title: plan.title,
      summary: plan.preview.join(' — '),
      params: plan.params,
      status: 'failed',
      resultSummary: message,
    });
    return { success: false, status: 'failed', message, auditId: audit.id };
  }
}

/* ───────────────────────── التراجع (Undo) ───────────────────────── */

/**
 * تراجع حقيقي عن عملية منفذة: يستعيد الحالة السابقة من لقطة سجل التدقيق.
 * يُسمح به فقط لعمليات المالك نفسه والقابلة للعكس.
 */
export async function undoOperation(auditId: string, actor: DmlActor): Promise<ExecuteOutcome> {
  const entry = await getAuditEntry(auditId);
  if (!entry) return { success: false, status: 'failed', message: 'سجل العملية غير موجود.' };
  if (entry.actorUid !== actor.uid) {
    throw new PermissionDeniedError('لا يمكنك التراجع عن عملية أداها مستخدم آخر.');
  }
  if (entry.status !== 'executed' || !entry.undo) {
    return { success: false, status: 'failed', message: 'هذه العملية غير قابلة للعكس.' };
  }

  const snapshot = entry.undo as UndoSnapshot & { previous: Record<string, unknown> };
  if (snapshot.type === 'dailyLesson') {
    const db = dailyDb();
    const lessonId = String(snapshot.previous.id || snapshot.id);
    if (snapshot.previous.existed === false) {
      // العملية كانت إنشاءً → التراجع = حذف الحصة المنشأة.
      const existing = db.getLesson(snapshot.id);
      if (!existing) return { success: false, status: 'failed', message: 'الحصة غير موجودة أصلًا.' };
      db.deleteLesson(snapshot.id);
    } else {
      // استعادة الحقول السابقة للحصة.
      db.updateLesson(lessonId, {
        date: String(snapshot.previous.date),
        startTime: snapshot.previous.startTime as string | undefined,
        endTime: snapshot.previous.endTime as string | undefined,
        lessonTitle: snapshot.previous.lessonTitle as string | undefined,
        learningItemId: snapshot.previous.learningItemId as string | undefined,
        notes: snapshot.previous.notes as string | undefined,
        status: snapshot.previous.status as DailyLessonStatus,
      } as Partial<DailyLesson>);
    }
    const actual = db.getLesson(snapshot.id) || db.getLesson(lessonId);
    await markAuditUndone(auditId);
    return {
      success: true,
      status: 'executed',
      message: `تم التراجع فعلاً عن «${entry.title}» — الحالة الحالية: ${actual ? `${actual.date} / ${actual.status}` : 'محذوفة'}.`,
      resultSummary: 'تم التراجع.',
    };
  }

  if (snapshot.type === 'acquiredKnowledge') {
    const owner = String(entry.params.owner || 'local');
    if (snapshot.previous.existed === false) {
      await deleteAcquiredKnowledge(snapshot.id, owner);
    } else {
      const existing = (await loadAcquiredKnowledge({ owner })).find(item => item.id === snapshot.id);
      if (existing) {
        await updateAcquiredKnowledge(snapshot.id, { text: String(snapshot.previous.text || existing.text) }, owner);
      } else {
        const restored = await rememberAcquiredKnowledge({
          title: String(snapshot.previous.title || 'معرفة مستعادة'),
          text: String(snapshot.previous.text || ''),
          level: String(snapshot.previous.level || 'all'),
          midan: String(snapshot.previous.midan || ''),
          maqta: String(snapshot.previous.maqta || ''),
          sourceLabel: String(snapshot.previous.sourceLabel || 'استعادة بعد تراجع'),
          owner,
          approved: true,
        });
        if (snapshot.previous.status === 'rejected') {
          await setAcquiredKnowledgeStatus(restored.record.id, 'rejected', owner);
        }
      }
    }
    await markAuditUndone(auditId);
    return {
      success: true,
      status: 'executed',
      message: `تم التراجع فعلاً عن «${entry.title}» وحُدّثت الذاكرة المكتسبة.`,
      resultSummary: 'تم التراجع.',
    };
  }

  return { success: false, status: 'failed', message: 'نوع التراجع غير مدعوم لهذه العملية.' };
}

/** للاختبارات: مسح العمليات المحضَّرة. */
export function clearPendingPlans(): void {
  pendingPlans.clear();
}

export type { AgentAuditEntry };
