/**
 * تنظيف لمرة واحدة: حذف الصفحات المولدة للدفتر وإبقاء استعمال الزمن.
 *
 * ما يُحذف:
 *  - الصفحات المولدة (`rows`) والحصص المؤرشفة (`archivedRows`) داخل `daftar_table_v2027`.
 *  - حالة توليد الصفحات (`hasGeneratedPages`) وتواريخ التوليد المرتبطة بها.
 *  - فهرس الدفتر الأسبوعي `snv_weekly_journal_v1` ومفتاح إصدار الفهرس.
 *  - نسخة الأرشيف القديمة `daftar_logbook_legacy_backup_v1` (بناءً على طلب المستخدم: بلا نسخ احتياطي).
 *
 * ما يُبقى: `gridRows` (استعمال الزمن)، و`holidays`، والهوية العامة (الولاية، المؤسسة، الأستاذ، المادة)،
 * وإعدادات الطباعة والتخطيط. لا يُحذف أي مفتاح آخر.
 *
 * الحفظ اللاحق في `DailyLogbook` يكتب المستند المحلي والسحابي بالقيم الجديدة، فيصبح المستند السحابي
 * `logbook` بالجدول فقط.
 */

export const LOGBOOK_PURGE_MARKER_KEY = 'snv_logbook_generated_purge_v1';
export const LOGBOOK_MAIN_KEY = 'daftar_table_v2027';
const WEEKLY_INDEX_KEY = 'snv_weekly_journal_v1';
const WEEKLY_SCHEMA_KEY = 'snv_weekly_journal_schema';
const LEGACY_BACKUP_KEY = 'daftar_logbook_legacy_backup_v1';

export interface PurgeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** يبني المستند الجديد من القيم الحالية، مع إفراغ كل ما هو صفحات أو حصص مولدة. */
export function purgeGeneratedPayload(parsed: Record<string, unknown>): Record<string, unknown> {
  return {
    ...parsed,
    rows: [],
    archivedRows: [],
    hasGeneratedPages: false,
    explicitlyGeneratedByUser_v2: false,
    generatedThrough: undefined,
  };
}

/**
 * يشغّل التنظيف مرة واحدة فقط.
 * - إن كان المفتاح الرئيسي غير موجود أو تالفاً: يُترك دون تغيير ويُعلَّم التنظيف كمنجز.
 * يعيد true إن نُفّذ التنظيف في هذا الاستدعاء.
 */
export function runLogbookPurgeOnce(storage: PurgeStorage): boolean {
  if (storage.getItem(LOGBOOK_PURGE_MARKER_KEY) === '1') return false;

  const raw = storage.getItem(LOGBOOK_MAIN_KEY);
  if (raw) {
    // JSON التالف لا يُعاد تفسيره ولا يُحذف: قد يحمل استعمال الزمن، فيُترك كما هو.
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        storage.setItem(LOGBOOK_MAIN_KEY, JSON.stringify(purgeGeneratedPayload(parsed)));
      }
    } catch {
      /* يُترك المفتاح التالف دون تعديل */
    }
  }

  storage.removeItem(WEEKLY_INDEX_KEY);
  storage.removeItem(WEEKLY_SCHEMA_KEY);
  storage.removeItem(LEGACY_BACKUP_KEY);
  storage.setItem(LOGBOOK_PURGE_MARKER_KEY, '1');
  return true;
}
