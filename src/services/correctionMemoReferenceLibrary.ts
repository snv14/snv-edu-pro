import localforage from 'localforage';
import type { CorrectionMemoMethodTopic } from './correctionMemoMethodology';

export interface CorrectionMemoReference {
  id: string;
  title: string;
  text: string;
  pageCount?: number;
  sourceFormat: 'pdf' | 'docx';
  extractionMethod?: string;
  extractionNotes: string[];
  topics: CorrectionMemoMethodTopic[];
  createdAt: string;
  contentHash: string;
}

const STORE_KEY = 'snv-edu-pro.correction-memo-reference-library.v1';
const MAX_REFERENCES = 200;
const MAX_REFERENCE_CHARS = 400_000;
const MAX_LIBRARY_CHARS = 20_000_000;
const store = localforage.createInstance({ name: 'snv-edu-pro', storeName: 'correction_memo_references' });

function hashText(text: string): string {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function sourceFormatOf(title: string): 'pdf' | 'docx' {
  return /\.pdf$/i.test(title) ? 'pdf' : 'docx';
}

export async function listCorrectionMemoReferences(): Promise<CorrectionMemoReference[]> {
  const references = await store.getItem<CorrectionMemoReference[]>(STORE_KEY);
  return Array.isArray(references) ? references : [];
}

export async function addCorrectionMemoReference(input: {
  title: string;
  text: string;
  pageCount?: number;
  extractionMethod?: string;
  extractionNotes?: string[];
  topics: CorrectionMemoMethodTopic[];
}): Promise<CorrectionMemoReference> {
  const title = String(input.title || '').trim().slice(0, 180);
  const text = String(input.text || '').trim().slice(0, MAX_REFERENCE_CHARS);
  if (!title || text.length < 40) throw new Error('لم يُستخرج نص كافٍ لحفظ هذا النموذج المرجعي.');

  const current = await listCorrectionMemoReferences();
  const contentHash = hashText(text);
  const duplicate = current.find(reference => reference.contentHash === contentHash);
  if (duplicate) return duplicate;
  if (current.length >= MAX_REFERENCES) throw new Error(`وصلت مكتبة النماذج إلى حدها (${MAX_REFERENCES} نموذجًا). احذف نموذجًا يدويًا قبل إضافة المزيد.`);
  const currentChars = current.reduce((total, reference) => total + reference.text.length, 0);
  if (currentChars + text.length > MAX_LIBRARY_CHARS) throw new Error('امتلأت مساحة مكتبة النماذج المحلية. احذف نموذجًا يدويًا أو أضف نسخة نصية أقصر.');

  const reference: CorrectionMemoReference = {
    id: `memo-ref-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    title,
    text,
    pageCount: Number.isFinite(input.pageCount) && Number(input.pageCount) > 0 ? Number(input.pageCount) : undefined,
    sourceFormat: sourceFormatOf(title),
    extractionMethod: input.extractionMethod,
    extractionNotes: (input.extractionNotes || []).slice(0, 8),
    topics: [...new Set(input.topics)],
    createdAt: new Date().toISOString(),
    contentHash,
  };
  await store.setItem(STORE_KEY, [...current, reference]);
  return reference;
}

export async function deleteCorrectionMemoReference(id: string): Promise<void> {
  const current = await listCorrectionMemoReferences();
  await store.setItem(STORE_KEY, current.filter(reference => reference.id !== id));
}

export function correctionMemoReferenceFormatLabel(reference: Pick<CorrectionMemoReference, 'sourceFormat'>): string {
  return reference.sourceFormat === 'pdf' ? 'PDF' : 'Word';
}
