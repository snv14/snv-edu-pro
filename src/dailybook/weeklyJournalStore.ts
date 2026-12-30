/**
 * سجل الدفتر الأسبوعي المستقل (المرحلة الأولى).
 *
 * فهرس فوق البيانات الحالية، لا يحل محلها:
 *  - الحصص تبقى `LogEntry[]` داخل `daftar_table_v2027` كما هي، وحالة التأشير تبقى داخل كل حصة.
 *  - استعمال الزمن (`algeria_sciences_timetable_grid`) يُقرأ فقط ولا يُكتب هنا أبداً.
 *  - كل سجل مفتاحه = (اسم القسم الأساسي + تاريخ بداية الأسبوع)، فلا يتكرر الأسبوع لنفس القسم.
 *
 * التخزين: `localStorage` فقط، بمفتاح مستقل `snv_weekly_journal_v1`.
 * الترحيل إضافي فقط: يأخذ نسخة احتياطية للمفاتيح المحمية ثم يضيف مفتاح الفهرس ومفتاح الإصدار.
 */
import type { LogEntry, TimetableGridRow } from '../components/DailyLogbook';
import { addJournalDays, weekStart } from './journalWorkflow';
import { getWeekSlots } from './schedule';
import { extractGroupInfo, isValidTimetablePeriod } from '../utils/dailyLogbookGenerator';

export const WEEKLY_JOURNAL_KEY = 'snv_weekly_journal_v1';
export const WEEKLY_JOURNAL_SCHEMA_KEY = 'snv_weekly_journal_schema';
export const WEEKLY_JOURNAL_BACKUP_KEY = 'snv_weekly_journal_backup_v1';
export const WEEKLY_JOURNAL_SCHEMA_VERSION = 1;

/** المفاتيح التي تُحفظ نسخة احتياطية منها قبل الترحيل. لا يكتب الترحيل فيها أبداً. */
export const PROTECTED_JOURNAL_KEYS = [
  'algeria_sciences_timetable_grid',
  'daftar_table_v2027',
  'snv_dailyjournal_v1',
] as const;

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface WeeklyJournalRecord {
  /** المعرّف الحتمي = القسم + تاريخ بداية الأسبوع. */
  id: string;
  /** اسم القسم الأساسي (بدون الفوج)، كما يُقرأ من استعمال الزمن. */
  sectionKey: string;
  /** تاريخ بداية الأسبوع (الأحد) بصيغة YYYY-MM-DD. */
  weekStart: string;
  /** معرّفات الحصص (LogEntry.id) المرتبطة بهذا القسم في هذا الأسبوع. */
  entryIds: string[];
  createdAt: string;
  updatedAt: string;
}

export type WeeklyRequestCheck =
  | { ok: true; sectionKey: string; weekStart: string }
  | { ok: false; message: string };

export type WeeklyCreateResult =
  | { ok: true; status: 'created' | 'exists'; record: WeeklyJournalRecord }
  | { ok: false; message: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** التخزين الافتراضي للمتصفح، أو null عندما لا يتوفر (مثلاً في الخادم). */
export function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** اسم القسم الأساسي: يزيل الفوج ويوحّد المسافات، مثل «2 م 1 (فوج 1)» → «2م1». */
export function normalizeSectionKey(section: string): string {
  const base = extractGroupInfo(section.trim().replace(/\s+/g, ' ')).baseSection;
  return (base || section).replace(/\s+/g, ' ').trim();
}

/** الأقسام المسجلة فعلياً في استعمال الزمن (أسماء أساسية، بدون تكرار). */
export function listTimetableSections(grid: TimetableGridRow[]): string[] {
  const names = new Set<string>();
  for (const row of grid) {
    if (!isValidTimetablePeriod(row.time)) continue;
    for (const cell of Object.values(row.cells || {})) {
      const text = String(cell || '').trim();
      if (text) names.add(normalizeSectionKey(text));
    }
  }
  return [...names].sort((a, b) => a.localeCompare(b, 'ar'));
}

/** تاريخ YYYY-MM-DD صالح فعلاً في التقويم (يرفض 2026-02-31 مثلاً). */
function isRealDate(date: string): boolean {
  if (!DATE_RE.test(date)) return false;
  const d = new Date(`${date}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

/** التحقق من طلب إنشاء دفتر أسبوع: التاريخ، والقسم المسجل، ووجود حصص له في ذلك الأسبوع. */
export function checkWeeklyRequest(section: string, date: string, grid: TimetableGridRow[]): WeeklyRequestCheck {
  if (!section.trim()) return { ok: false, message: 'اختر القسم أولاً.' };
  if (!isRealDate(date)) return { ok: false, message: 'تاريخ الأسبوع غير صالح. أدخل تاريخاً بصيغة YYYY-MM-DD.' };
  const start = weekStart(date);
  if (!start) return { ok: false, message: 'تعذر تحديد بداية الأسبوع.' };
  const sectionKey = normalizeSectionKey(section);
  if (!listTimetableSections(grid).includes(sectionKey)) {
    return { ok: false, message: `القسم «${sectionKey}» غير مسجل في استعمال الزمن.` };
  }
  if (getWeekSlots(sectionKey, start, grid).length === 0) {
    return { ok: false, message: `لا توجد حصص للقسم «${sectionKey}» في استعمال الزمن لهذا الأسبوع.` };
  }
  return { ok: true, sectionKey, weekStart: start };
}

export function weeklyRecordId(sectionKey: string, start: string): string {
  return `${sectionKey}|${start}`;
}

/** قراءة الفهرس. أي عناصر تالفة تُتجاهل دون المساس بالباقي. */
export function readWeeklyRecords(storage: KeyValueStorage | null): WeeklyJournalRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(WEEKLY_JOURNAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((r): r is WeeklyJournalRecord =>
      !!r && typeof r.id === 'string' && typeof r.sectionKey === 'string' && typeof r.weekStart === 'string' &&
      Array.isArray(r.entryIds) && typeof r.createdAt === 'string' && typeof r.updatedAt === 'string');
  } catch {
    return [];
  }
}

function writeWeeklyRecords(storage: KeyValueStorage, records: WeeklyJournalRecord[]): boolean {
  try {
    storage.setItem(WEEKLY_JOURNAL_KEY, JSON.stringify(records));
    return true;
  } catch {
    return false;
  }
}

export function findWeeklyRecord(records: WeeklyJournalRecord[], sectionKey: string, start: string): WeeklyJournalRecord | undefined {
  return records.find(r => r.sectionKey === sectionKey && r.weekStart === start);
}

/** الحصص المرتبطة بالقسم في الأسبوع: من الحصص الحالية فقط، دون الإصدارات المعدّلة. */
export function linkedEntryIds(rows: LogEntry[], sectionKey: string, start: string): string[] {
  const end = addJournalDays(start, 7);
  return rows
    .filter(r => {
      const day = r.dateStr.slice(0, 10);
      return !r.journal?.revisionOf && day >= start && day < end && normalizeSectionKey(r.section) === sectionKey;
    })
    .map(r => r.id);
}

/** لقطة من المفاتيح المحمية كما هي الآن (null = غير موجود). */
function snapshotProtected(storage: KeyValueStorage): Record<string, string | null> {
  return Object.fromEntries(PROTECTED_JOURNAL_KEYS.map(k => [k, storage.getItem(k)]));
}

function sameValues(a: Record<string, string | null>, b: Record<string, string | null>): boolean {
  return PROTECTED_JOURNAL_KEYS.every(k => a[k] === b[k]);
}

/**
 * ترحيل إضافي وقابل للتراجع.
 * - إن كان الإصدار الحالي موجوداً والفهرس موجوداً فلا شيء يُفعل.
 * - وإلا: نسخة احتياطية للمفاتيح المحمية، ثم التحقق منها، ثم إضافة الفهرس والإصدار.
 * يفشل الترحيل كله إن فشلت النسخة الاحتياطية، فلا يُكتب شيء.
 */
export function ensureWeeklyJournalSchema(storage: KeyValueStorage, nowIso: string): 'ready' | 'migrated' {
  if (storage.getItem(WEEKLY_JOURNAL_SCHEMA_KEY) === String(WEEKLY_JOURNAL_SCHEMA_VERSION) &&
      storage.getItem(WEEKLY_JOURNAL_KEY) !== null) {
    return 'ready';
  }
  const values = snapshotProtected(storage);
  const backup = JSON.stringify({ version: WEEKLY_JOURNAL_SCHEMA_VERSION, createdAt: nowIso, values });
  storage.setItem(WEEKLY_JOURNAL_BACKUP_KEY, backup);
  const stored = storage.getItem(WEEKLY_JOURNAL_BACKUP_KEY);
  let verified = false;
  try {
    verified = stored !== null && sameValues(JSON.parse(stored).values, values);
  } catch {
    verified = false;
  }
  if (!verified) throw new Error('فشل التحقق من النسخة الاحتياطية قبل الترحيل؛ لم يُنفَّذ الترحيل.');
  if (storage.getItem(WEEKLY_JOURNAL_KEY) === null) storage.setItem(WEEKLY_JOURNAL_KEY, '[]');
  storage.setItem(WEEKLY_JOURNAL_SCHEMA_KEY, String(WEEKLY_JOURNAL_SCHEMA_VERSION));
  return 'migrated';
}

/**
 * التراجع عن الترحيل: يحذف الفهرس ومفتاح الإصدار فقط.
 * لا يلمس المفاتيح المحمية، فيعود التخزين إلى الحالة السابقة للترحيل تماماً.
 */
export function rollbackWeeklyJournal(storage: KeyValueStorage): void {
  storage.removeItem(WEEKLY_JOURNAL_KEY);
  storage.removeItem(WEEKLY_JOURNAL_SCHEMA_KEY);
}

/**
 * استعادة إجبارية من النسخة الاحتياطية للمفاتيح المحمية.
 * خطرة: تُرجع القيم كما كانت عند الترحيل وتفقد أي تعديل لاحق عليها.
 * لا تُستدعى من الواجهة؛ هي للاستعادة اليدوية عند الضرورة فقط.
 */
export function restoreProtectedFromBackup(storage: KeyValueStorage): boolean {
  const raw = storage.getItem(WEEKLY_JOURNAL_BACKUP_KEY);
  if (!raw) return false;
  let values: Record<string, string | null>;
  try {
    values = JSON.parse(raw).values;
  } catch {
    return false;
  }
  for (const key of PROTECTED_JOURNAL_KEYS) {
    const value = values[key];
    if (value === null || value === undefined) storage.removeItem(key);
    else storage.setItem(key, value);
  }
  return true;
}

/**
 * إنشاء دفتر أسبوع للقسم، أو إرجاع الموجود إن كان مسجلاً مسبقاً.
 * لا يكتب إلا في فهرس `weeklyJournal`، ولا يغيّر الحصص أو استعمال الزمن.
 */
export function createOrOpenWeeklyRecord(
  storage: KeyValueStorage,
  input: { section: string; date: string },
  grid: TimetableGridRow[],
  rows: LogEntry[],
  nowIso: string,
): WeeklyCreateResult {
  const check = checkWeeklyRequest(input.section, input.date, grid);
  if ('message' in check) return { ok: false, message: check.message };
  try {
    ensureWeeklyJournalSchema(storage, nowIso);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'تعذر تجهيز التخزين.' };
  }
  const records = readWeeklyRecords(storage);
  const existing = findWeeklyRecord(records, check.sectionKey, check.weekStart);
  if (existing) return { ok: true, status: 'exists', record: existing };
  const record: WeeklyJournalRecord = {
    id: weeklyRecordId(check.sectionKey, check.weekStart),
    sectionKey: check.sectionKey,
    weekStart: check.weekStart,
    entryIds: linkedEntryIds(rows, check.sectionKey, check.weekStart),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  if (!writeWeeklyRecords(storage, [...records, record])) {
    return { ok: false, message: 'تعذر حفظ دفتر الأسبوع في التخزين المحلي. تحقق من المساحة المتاحة وأعد المحاولة.' };
  }
  return { ok: true, status: 'created', record };
}

/**
 * تحديث روابط الحصص لسجل واحد فقط. لا يلمس أي سجل آخر.
 * يعيد السجل كما هو إن لم تتغير الروابط (فلا يُحدَّث الطابع الزمني).
 */
export function refreshWeeklyRecordLinks(
  storage: KeyValueStorage,
  record: WeeklyJournalRecord,
  rows: LogEntry[],
  nowIso: string,
): WeeklyJournalRecord {
  const entryIds = linkedEntryIds(rows, record.sectionKey, record.weekStart);
  if (entryIds.join('|') === record.entryIds.join('|')) return record;
  const updated = { ...record, entryIds, updatedAt: nowIso };
  const records = readWeeklyRecords(storage);
  const next = records.map(r => (r.id === record.id ? updated : r));
  writeWeeklyRecords(storage, next);
  return updated;
}
