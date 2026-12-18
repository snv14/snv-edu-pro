/**
 * سجل تدقيق العمليات (Audit Log) لوكيل «رفيق علوم الطبيعة والحياة»:
 * كل عملية إضافة/تعديل/حذف/أرشفة/استرجاع/اعتماد تُسجَّل هنا مع لقطة تسمح بالتراجع.
 * التخزين محلي على جهاز الأستاذ (localforage مع ذاكرة احتياطية)، ويعكس ما تم فعلاً
 * بعد قراءة النتيجة من قاعدة البيانات — لا افتراضات.
 */

import localforage from 'localforage';

export type AuditStatus = 'executed' | 'rejected' | 'failed' | 'undone';

export interface UndoSnapshot {
  /** نوع اللقطة التي تسمح باستعادة الحالة السابقة. */
  type: 'dailyLesson' | 'acquiredKnowledge';
  id: string;
  /** الحالة السابقة كاملة (حقول محددة فقط) للسماح بتراجع حقيقي. */
  previous: Record<string, unknown>;
}

export interface AgentAuditEntry {
  id: string;
  at: string;
  actorUid: string;
  operationId: string;
  database: 'platform' | 'dailyLogbook';
  kind: 'read' | 'create' | 'update' | 'delete' | 'archive' | 'restore' | 'approve';
  title: string;
  summary: string;
  params: Record<string, unknown>;
  status: AuditStatus;
  /** ملخص النتيجة الفعلية المقروءة من القاعدة بعد التنفيذ. */
  resultSummary?: string;
  undo?: UndoSnapshot;
  undoneAt?: string;
}

const KEY = 'snv-edu-pro.agent-audit-log.v1';
const MAX_ENTRIES = 300;

let memoryFallback: AgentAuditEntry[] | null = null;

const nowIso = () => new Date().toISOString();

const readAll = async (): Promise<AgentAuditEntry[]> => {
  try {
    const stored = await localforage.getItem<AgentAuditEntry[]>(KEY);
    return Array.isArray(stored) ? stored : [];
  } catch {
    return memoryFallback || [];
  }
};

const writeAll = async (entries: AgentAuditEntry[]): Promise<void> => {
  const trimmed = entries.slice(0, MAX_ENTRIES);
  memoryFallback = trimmed;
  try {
    await localforage.setItem(KEY, trimmed);
  } catch {
    // لا تخزين متاح؛ تبقى النسخة في الذاكرة الاحتياطية.
  }
};

export const makeAuditId = (): string =>
  `audit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export async function logAuditEntry(entry: Omit<AgentAuditEntry, 'id' | 'at'>): Promise<AgentAuditEntry> {
  const record: AgentAuditEntry = { ...entry, id: makeAuditId(), at: nowIso() };
  const entries = await readAll();
  await writeAll([record, ...entries]);
  return record;
}

export async function loadAuditLog(filter: { actorUid?: string; limit?: number } = {}): Promise<AgentAuditEntry[]> {
  const entries = await readAll();
  const scoped = filter.actorUid ? entries.filter(entry => entry.actorUid === filter.actorUid) : entries;
  return scoped.slice(0, filter.limit || 50);
}

export async function getAuditEntry(id: string): Promise<AgentAuditEntry | undefined> {
  const entries = await readAll();
  return entries.find(entry => entry.id === id);
}

export async function markAuditUndone(id: string): Promise<AgentAuditEntry | undefined> {
  const entries = await readAll();
  const entry = entries.find(item => item.id === id);
  if (!entry) return undefined;
  const updated: AgentAuditEntry = { ...entry, status: 'undone', undoneAt: nowIso() };
  await writeAll(entries.map(item => (item.id === id ? updated : item)));
  return updated;
}

/** للاختبارات: مسح السجل. */
export async function clearAuditLog(): Promise<void> {
  memoryFallback = [];
  try {
    await localforage.removeItem(KEY);
  } catch {
    // لا تخزين متاح
  }
}
