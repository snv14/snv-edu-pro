/**
 * سجلات الدفتر اليومي: دفتر واحد لكل (قسم + أسبوع).
 *
 * - الحصص تُولَّد من استعمال الزمن عند الإنشاء، ثم تُعدَّل داخل سجل الأسبوع فقط.
 * - استعمال الزمن لا يُكتب هنا أبداً (قراءة فقط).
 * - كل سجل يُحفظ بمفتاحه الخاص داخل خريطة واحدة، فتعديل سجل لا يغيّر غيره.
 * - الصيغة المعروضة للقالب (LogEntry) تُولَّد من السجل، فلا يتغير القالب ولا التصدير.
 */
import type { LogEntry, TimetableGridRow } from '../components/DailyLogbook';
import { addJournalDays } from './journalWorkflow';
import { getWeekSlots } from './schedule';
import { isValidTimetablePeriod } from '../utils/dailyLogbookGenerator';
import {
  browserStorage,
  checkWeeklyRequest,
  normalizeSectionKey,
  weeklyRecordId,
  type KeyValueStorage,
} from './weeklyJournalStore';

export const LOGBOOK_RECORDS_KEY = 'snv_logbook_records_v2';

/** أنواع الحصة كما اتُّفق عليها: حصة عادية، إضافية، غياب الأستاذ/التلاميذ، فرض، اختبار، تصحيح. */
export type SessionKind =
  | 'lesson' | 'extra' | 'teacher_absent' | 'students_absent' | 'test' | 'exam' | 'correction';

export const SESSION_KIND_LABELS: Record<SessionKind, string> = {
  lesson: 'حصة عادية',
  extra: 'حصة إضافية',
  teacher_absent: 'غياب الأستاذ',
  students_absent: 'غياب التلاميذ',
  test: 'فرض',
  exam: 'اختبار',
  correction: 'تصحيح',
};

export interface LogbookSession {
  id: string;
  /** معرّف الخانة في استعمال الزمن (للتتبع فقط). */
  slotId: string;
  kind: SessionKind;
  date: string;
  time: string;
  /** اسم القسم كما في استعمال الزمن (قد يتضمن الفوج). */
  section: string;
  /** الميدان / المجال. */
  field: string;
  /** المقطع أو الموضوع الدرسي. */
  topic: string;
  /** محتوى الحصة (مُعدّ يدوياً أو مختار من المكتبة). */
  content: string;
  note: string;
}

export interface LogbookRecord {
  id: string;
  sectionKey: string;
  weekStart: string;
  sessions: LogbookSession[];
  createdAt: string;
  updatedAt: string;
}

export type LogbookRecordsMap = Record<string, LogbookRecord>;

export type LogbookResult<T = LogbookRecord> =
  | { ok: true; value: T }
  | { ok: false; message: string; duplicateId?: string };

const SCHOOL_DAY_LIMIT = 5; // الأحد (0) إلى الخميس (4)

/** قراءة الخريطة. السجلات التالفة تُتجاهل دون المساس بالباقي. */
export function readLogbookRecords(storage: KeyValueStorage | null = browserStorage()): LogbookRecordsMap {
  if (!storage) return {};
  try {
    const raw = storage.getItem(LOGBOOK_RECORDS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: LogbookRecordsMap = {};
    for (const [id, rec] of Object.entries(parsed as Record<string, unknown>)) {
      const r = rec as LogbookRecord;
      if (r && typeof r.sectionKey === 'string' && typeof r.weekStart === 'string' && Array.isArray(r.sessions)) {
        out[id] = { ...r, id };
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** كتابة سجل واحد فقط. تعيد false عند فشل التخزين ولا تغيّر شيئاً آخر. */
export function saveLogbookRecord(storage: KeyValueStorage, record: LogbookRecord): boolean {
  try {
    const all = readLogbookRecords(storage);
    all[record.id] = record;
    storage.setItem(LOGBOOK_RECORDS_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

/** كل الدفاتر لقسم معيّن (تصفية حسب الأقسام المسجلة في استعمال الزمن). */
export function recordsForSection(records: LogbookRecordsMap, section: string): LogbookRecord[] {
  const key = normalizeSectionKey(section);
  return Object.values(records)
    .filter(r => r.sectionKey === key)
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/** إنشاء دفتر لقسم وأسبوع. يُولِّد الحصص من استعمال الزمن. يرفض التكرار ويعيد معرّف الدفتر الموجود. */
export function createLogbookRecord(
  storage: KeyValueStorage,
  grid: TimetableGridRow[],
  section: string,
  date: string,
  nowIso: string,
): LogbookResult {
  const check = checkWeeklyRequest(section, date, grid);
  if (check.ok === false) return { ok: false, message: check.message };

  const id = weeklyRecordId(check.sectionKey, check.weekStart);
  const existing = readLogbookRecords(storage)[id];
  if (existing) {
    return { ok: false, message: `يوجد دفتر لقسم «${check.sectionKey}» في هذا الأسبوع.`, duplicateId: id };
  }

  // حصة واحدة لكل (يوم + توقيت). الأفواج المتزامنة في الخانة نفسها تُدمج في حصة واحدة.
  const byDayTime = new Map<string, { first: (typeof getWeekSlots extends (...a: any[]) => infer R ? R : never)[number]; names: string[] }>();
  for (const slot of getWeekSlots(check.sectionKey, check.weekStart, grid)) {
    const key = `${slot.date}|${slot.time}`;
    const hit = byDayTime.get(key);
    if (hit) {
      if (!hit.names.includes(slot.section)) hit.names.push(slot.section);
    } else {
      byDayTime.set(key, { first: slot, names: [slot.section] });
    }
  }
  const sessions: LogbookSession[] = [...byDayTime.values()].map(({ first, names }) => ({
    id: `${id}#${first.id}`,
    slotId: first.id,
    kind: 'lesson',
    date: first.date,
    time: first.time,
    section: names.join(' + '),
    field: '',
    topic: '',
    content: '',
    note: '',
  }));

  const record: LogbookRecord = {
    id,
    sectionKey: check.sectionKey,
    weekStart: check.weekStart,
    sessions,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  if (!saveLogbookRecord(storage, record)) return { ok: false, message: 'تعذر حفظ الدفتر الجديد. أعد المحاولة.' };
  return { ok: true, value: record };
}

export interface SessionInput {
  date: string;
  time: string;
  kind?: SessionKind;
  section?: string;
  field?: string;
  topic?: string;
  content?: string;
  note?: string;
}

/** التحقق من تاريخ الحصة ووقتها داخل أسبوع السجل. */
export function validateSessionTiming(
  record: LogbookRecord,
  input: { date: string; time: string },
  ignoreSessionId?: string,
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return 'تاريخ الحصة غير صالح. أدخل تاريخاً بصيغة YYYY-MM-DD.';
  const d = new Date(`${input.date}T12:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== input.date) {
    return 'تاريخ الحصة غير موجود في التقويم.';
  }
  const offset = Math.round((d.getTime() - new Date(`${record.weekStart}T12:00:00Z`).getTime()) / 86400000);
  if (offset < 0 || offset >= SCHOOL_DAY_LIMIT) {
    return `تاريخ الحصة خارج أسبوع الدفتر (من ${record.weekStart}). الأيام المسموحة من الأحد إلى الخميس.`;
  }
  if (!isValidTimetablePeriod(input.time)) return 'توقيت الحصة غير صالح. اختر فترة من فترات اليوم الدراسي.';
  const clash = record.sessions.find(s => s.id !== ignoreSessionId && s.date === input.date && s.time === input.time);
  if (clash) return 'توجد حصة أخرى في نفس اليوم والتوقيت في هذا الدفتر.';
  return null;
}

/** إضافة حصة يدوية إلى سجل واحد. */
export function addSession(record: LogbookRecord, input: SessionInput, nowIso: string): LogbookResult {
  const error = validateSessionTiming(record, input);
  if (error) return { ok: false, message: error };
  const id = `${record.id}#manual-${nowIso}-${record.sessions.length}`;
  const session: LogbookSession = {
    id,
    slotId: '',
    kind: input.kind ?? 'extra',
    date: input.date,
    time: input.time,
    section: input.section ?? record.sectionKey,
    field: input.field ?? '',
    topic: input.topic ?? '',
    content: input.content ?? '',
    note: input.note ?? '',
  };
  return { ok: true, value: { ...record, sessions: [...record.sessions, session], updatedAt: nowIso } };
}

/** تعديل حصة داخل سجل واحد. يعاد التحقق من التوقيت إذا تغيّر. */
export function updateSession(record: LogbookRecord, sessionId: string, patch: Partial<SessionInput>, nowIso: string): LogbookResult {
  const current = record.sessions.find(s => s.id === sessionId);
  if (!current) return { ok: false, message: 'الحصة غير موجودة في هذا الدفتر.' };
  const next = { ...current, ...patch };
  if (patch.date !== undefined || patch.time !== undefined) {
    const error = validateSessionTiming(record, { date: next.date, time: next.time }, sessionId);
    if (error) return { ok: false, message: error };
  }
  return {
    ok: true,
    value: { ...record, sessions: record.sessions.map(s => (s.id === sessionId ? next : s)), updatedAt: nowIso },
  };
}

/** حذف حصة من سجل واحد فقط. */
export function deleteSession(record: LogbookRecord, sessionId: string, nowIso: string): LogbookResult {
  if (!record.sessions.some(s => s.id === sessionId)) return { ok: false, message: 'الحصة غير موجودة في هذا الدفتر.' };
  return { ok: true, value: { ...record, sessions: record.sessions.filter(s => s.id !== sessionId), updatedAt: nowIso } };
}

/**
 * العرض فقط: القسم، والميدان، والموضوع لا يُعادان داخل الأسبوع بعد أول ظهور لهما.
 * لا يغيّر البيانات المخزنة.
 */
export function hideRepeatedValues(sessions: LogbookSession[]): Array<LogbookSession & { showSection: boolean; showField: boolean; showTopic: boolean }> {
  const ordered = [...sessions].sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const seen = { section: new Set<string>(), field: new Set<string>(), topic: new Set<string>() };
  return ordered.map(s => {
    const showSection = !seen.section.has(s.section);
    const showField = !!s.field && !seen.field.has(s.field);
    const showTopic = !!s.topic && !seen.topic.has(s.topic);
    seen.section.add(s.section);
    if (s.field) seen.field.add(s.field);
    if (s.topic) seen.topic.add(s.topic);
    return { ...s, showSection, showField, showTopic };
  });
}

const DAY_NAMES = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/** تحويل الحصص إلى الصيغة التي يقرؤها القالب والتصدير دون تغيير فيهما. */
export function recordToLogEntries(record: LogbookRecord): LogEntry[] {
  return record.sessions
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
    .map((s): LogEntry => {
      const day = new Date(`${s.date}T12:00:00Z`).getDay();
      const level = (s.section.match(/([1-4])\s*م/) || [])[1];
      const entry: LogEntry = {
        id: s.id,
        dayName: DAY_NAMES[day] ?? '',
        dateStr: s.date,
        time: s.time,
        section: s.section,
        level: level ? `${level}م` : '',
        content: s.content,
        note: s.note,
        midan: s.field || undefined,
        maqta: s.topic || undefined,
      };
      switch (s.kind) {
        case 'teacher_absent':
          entry.attendance = 'غياب الأستاذ';
          break;
        case 'students_absent':
          entry.attendance = 'غياب التلاميذ';
          break;
        case 'test':
          entry.lessonType = 'assessment';
          entry.note = [SESSION_KIND_LABELS.test, s.note].filter(Boolean).join(' — ');
          break;
        case 'exam':
          entry.lessonType = 'assessment';
          entry.note = [SESSION_KIND_LABELS.exam, s.note].filter(Boolean).join(' — ');
          break;
        case 'correction':
          entry.lessonType = 'correction';
          entry.note = [SESSION_KIND_LABELS.correction, s.note].filter(Boolean).join(' — ');
          break;
        case 'extra':
          entry.note = [SESSION_KIND_LABELS.extra, s.note].filter(Boolean).join(' — ');
          break;
        default:
          break;
      }
      return entry;
    });
}

/* ---------------------- الحفظ التلقائي ---------------------- */

export type AutosaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'failed';

export const AUTOSAVE_LABELS: Record<AutosaveState, string> = {
  idle: '',
  dirty: 'تغييرات غير محفوظة',
  saving: 'جارٍ الحفظ…',
  saved: 'تم الحفظ',
  failed: 'فشل الحفظ',
};

export const AUTOSAVE_FAILED_MESSAGE = 'تعذر الحفظ. تحقق من مساحة التخزين ثم اضغط «إعادة المحاولة».';

/**
 * حافظ حفظ تلقائي لسجل واحد. الكتابة الفعلية تُمرَّر كدالة، فيمكن اختبارها دون متصفح.
 * التأخير (debounce) يتولاه المستدعي؛ هنا تُنفَّذ flush() عند الطلب.
 */
export class LogbookAutosaver {
  private pending: LogbookRecord | null = null;
  private stateValue: AutosaveState = 'idle';
  private errorValue: string | null = null;

  constructor(private readonly write: (record: LogbookRecord) => boolean) {}

  get state(): AutosaveState { return this.stateValue; }
  get error(): string | null { return this.errorValue; }
  get hasUnsaved(): boolean { return this.pending !== null || this.stateValue === 'failed'; }

  /** تسجيل نسخة جديدة من السجل لتُحفظ لاحقاً. */
  change(record: LogbookRecord): void {
    this.pending = record;
    this.stateValue = 'dirty';
    this.errorValue = null;
  }

  /** محاولة الحفظ الآن. */
  flush(): AutosaveState {
    if (!this.pending) return this.stateValue;
    this.stateValue = 'saving';
    const ok = this.write(this.pending);
    if (ok) {
      this.pending = null;
      this.stateValue = 'saved';
      this.errorValue = null;
    } else {
      this.stateValue = 'failed';
      this.errorValue = AUTOSAVE_FAILED_MESSAGE;
    }
    return this.stateValue;
  }

  /** إعادة المحاولة بعد الفشل. */
  retry(): AutosaveState {
    return this.flush();
  }
}

/** لتحذير الخروج: هل توجد تغييرات لم تُحفظ؟ */
export function shouldWarnBeforeLeaving(saver: LogbookAutosaver): boolean {
  return saver.hasUnsaved;
}

/** تاريخ الأسبوع التالي لمساعدة الواجهة (اختياري). */
export function nextWeekStart(weekStart: string): string {
  return addJournalDays(weekStart, 7);
}
