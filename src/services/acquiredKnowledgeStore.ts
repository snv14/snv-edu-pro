/**
 * الذاكرة المكتسبة لـ«رفيق علوم الطبيعة والحياة»:
 * معرفة دائمة يعتمدها الأستاذ من ملفاته وتصحيحاته، مصنّفة حسب السنة والميدان والمقطع،
 * مرتبطة بمصدرها الأصلي، مع منع التكرار ومنع اعتماد المعلومة غير المؤكدة كحقيقة.
 * التخزين محلي على جهاز الأستاذ (localforage) ولا يُرسل لأي مزوّد، وكل سجل مملوك لمستخدمه.
 */

import localforage from 'localforage';
import { normalizeArabic } from './knowledgeBase';
import { extractQueryTokens, tokenSimilarity } from './smartAnswerEngine';

export type AcquiredKnowledgeOrigin = 'file' | 'approval' | 'correction';
export type AcquiredKnowledgeStatus = 'pending' | 'approved' | 'rejected';

export interface AcquiredKnowledgeRecord {
  id: string;
  title: string;
  text: string;
  /** '1am' | '2am' | '3am' | '4am' | 'all' — تصنيف السنة الدراسية. */
  level: string;
  midan: string;
  maqta: string;
  /** اسم الملف أو المصدر الأصلي الذي اشتُقت منه المعلومة. */
  sourceLabel: string;
  origin: AcquiredKnowledgeOrigin;
  status: AcquiredKnowledgeStatus;
  /** بصمة المحتوى لمنع تكرار المعلومات والوثائق عند رفعها أكثر من مرة. */
  contentHash: string;
  /** مالك السجل (معرّف الأستاذ)؛ لا وصول لسجلات أساتذة آخرين. */
  owner: string;
  createdAt: string;
  updatedAt: string;
}

export interface AcquiredKnowledgeInput {
  title: string;
  text: string;
  level?: string;
  midan?: string;
  maqta?: string;
  sourceLabel?: string;
  origin?: AcquiredKnowledgeOrigin;
  owner?: string;
  /** اعتماد صريح من الأستاذ فور الإنشاء؛ وإلا تبدأ المعلومة بحالة «بانتظار الاعتماد». */
  approved?: boolean;
}

const KEY = 'snv-edu-pro.acquired-knowledge.v1';
const MAX_RECORDS = 600;
const MAX_TEXT = 6000;

const DEFAULT_OWNER = 'local';
const nowIso = () => new Date().toISOString();

/** ذاكرة احتياطية عندما لا يتوفر تخزين المتصفح (بيئات الاختبار أو وضع التخزين المعطل). */
let memoryFallback: AcquiredKnowledgeRecord[] | null = null;

/** بصمة مستقرة للمحتوى بعد التطبيع؛ تمنع إدخال المعلومة نفسها مرتين. */
export function acquiredKnowledgeHash(text: string): string {
  const normalized = normalizeArabic(String(text || '')).replace(/\s+/g, ' ').trim();
  let hash = 5381;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = ((hash * 33) ^ normalized.charCodeAt(i)) >>> 0;
  }
  return `ak-${normalized.length.toString(36)}-${hash.toString(36)}`;
}

const readAll = async (): Promise<AcquiredKnowledgeRecord[]> => {
  try {
    const stored = await localforage.getItem<AcquiredKnowledgeRecord[]>(KEY);
    return Array.isArray(stored) ? stored : [];
  } catch {
    return memoryFallback || [];
  }
};

const writeAll = async (records: AcquiredKnowledgeRecord[]): Promise<void> => {
  const trimmed = records
    .slice()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, MAX_RECORDS);
  memoryFallback = trimmed;
  try {
    await localforage.setItem(KEY, trimmed);
  } catch {
    // لا تخزين متاح؛ تبقى النسخة في الذاكرة الاحتياطية.
  }
};

const cleanText = (value: unknown): string => String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX_TEXT);

const requireOwnership = (record: AcquiredKnowledgeRecord, owner: string): void => {
  if (record.owner !== (owner || DEFAULT_OWNER)) {
    throw new Error('لا يمكنك الوصول إلى معرفة مملوك لأستاذ آخر دون إذنه.');
  }
};

/** يحفظ معلومة مكتسبة؛ يمنع التكرار بنفس المالك والمحتوى ويعيد السجل الموجود. */
export async function rememberAcquiredKnowledge(
  input: AcquiredKnowledgeInput,
): Promise<{ record: AcquiredKnowledgeRecord; created: boolean }> {
  const text = cleanText(input.text);
  const title = cleanText(input.title).slice(0, 160) || 'معرفة مكتسبة';
  if (!text) throw new Error('لا يمكن حفظ معلومة فارغة.');
  const owner = input.owner || DEFAULT_OWNER;
  const contentHash = acquiredKnowledgeHash(text);
  const records = await readAll();
  const existing = records.find(record => record.owner === owner && record.contentHash === contentHash);
  if (existing) return { record: existing, created: false };

  const record: AcquiredKnowledgeRecord = {
    id: `ak-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    text,
    level: input.level || 'all',
    midan: cleanText(input.midan),
    maqta: cleanText(input.maqta),
    sourceLabel: cleanText(input.sourceLabel) || 'إضافة الأستاذ',
    origin: input.origin || 'approval',
    status: input.approved ? 'approved' : 'pending',
    contentHash,
    owner,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  await writeAll([record, ...records]);
  return { record, created: true };
}

export async function loadAcquiredKnowledge(
  filter: { owner?: string; status?: AcquiredKnowledgeStatus } = {},
): Promise<AcquiredKnowledgeRecord[]> {
  const owner = filter.owner || DEFAULT_OWNER;
  const records = await readAll();
  return records.filter(record => record.owner === owner && (!filter.status || record.status === filter.status));
}

/** اعتماد أو رفض معلومة من لوح إدارة المعرفة؛ لا يُعتمد إلا بقرار صريح من المالك. */
export async function setAcquiredKnowledgeStatus(
  id: string,
  status: AcquiredKnowledgeStatus,
  owner = DEFAULT_OWNER,
): Promise<AcquiredKnowledgeRecord> {
  const records = await readAll();
  const record = records.find(item => item.id === id);
  if (!record) throw new Error('المعلومة المطلوبة غير موجودة.');
  requireOwnership(record, owner);
  const updated: AcquiredKnowledgeRecord = { ...record, status, updatedAt: nowIso() };
  await writeAll(records.map(item => (item.id === id ? updated : item)));
  return updated;
}

/** تعديل معلومة معتمدة أو معلّقة؛ النسخة المصححة هي المعتمدة في الاسترجاع لاحقًا. */
export async function updateAcquiredKnowledge(
  id: string,
  patch: { title?: string; text?: string; level?: string; midan?: string; maqta?: string },
  owner = DEFAULT_OWNER,
): Promise<AcquiredKnowledgeRecord> {
  const records = await readAll();
  const record = records.find(item => item.id === id);
  if (!record) throw new Error('المعلومة المطلوبة غير موجودة.');
  requireOwnership(record, owner);
  const nextText = patch.text !== undefined ? cleanText(patch.text) : record.text;
  if (!nextText) throw new Error('لا يمكن تفريغ نص المعلومة.');
  const updated: AcquiredKnowledgeRecord = {
    ...record,
    title: patch.title !== undefined ? cleanText(patch.title).slice(0, 160) || record.title : record.title,
    text: nextText,
    level: patch.level !== undefined ? patch.level : record.level,
    midan: patch.midan !== undefined ? cleanText(patch.midan) : record.midan,
    maqta: patch.maqta !== undefined ? cleanText(patch.maqta) : record.maqta,
    contentHash: acquiredKnowledgeHash(nextText),
    updatedAt: nowIso(),
  };
  await writeAll(records.map(item => (item.id === id ? updated : item)));
  return updated;
}

export async function deleteAcquiredKnowledge(id: string, owner = DEFAULT_OWNER): Promise<void> {
  const records = await readAll();
  const record = records.find(item => item.id === id);
  if (!record) return;
  requireOwnership(record, owner);
  await writeAll(records.filter(item => item.id !== id));
}

export function inAcquiredLevelScope(recordLevel: string, level: string): boolean {
  if (!level || level === 'all') return true;
  return !recordLevel || recordLevel === 'all' || recordLevel === level;
}

/**
 * بحث في المعرفة المعتمدة فقط (الحالة approved) ضمن مستوى المحادثة ومالكها؛
 * لا تُسترجع معرفة مرفوضة أو معلّقة ولا معرفة أساتذة آخرين.
 */
export async function searchAcquiredKnowledge(
  query: string,
  options: { owner?: string; level?: string; limit?: number } = {},
): Promise<AcquiredKnowledgeRecord[]> {
  const owner = options.owner || DEFAULT_OWNER;
  const level = options.level || 'all';
  const limit = options.limit || 4;
  const tokens = extractQueryTokens(query);
  if (!tokens.length) return [];
  const records = await loadAcquiredKnowledge({ owner, status: 'approved' });
  return records
    .filter(record => inAcquiredLevelScope(record.level, level))
    .map(record => ({
      record,
      score: Math.max(
        tokenSimilarity(tokens, extractQueryTokens(record.title)),
        tokenSimilarity(tokens, extractQueryTokens(record.text.slice(0, 800))),
      ),
    }))
    .filter(item => item.score >= 0.34)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(item => item.record);
}
