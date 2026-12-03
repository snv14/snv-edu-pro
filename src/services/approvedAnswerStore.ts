import localforage from 'localforage';
import { normalizeArabic } from './knowledgeBase';
import { extractQueryTokens, tokenSimilarity } from './smartAnswerEngine';

/** البيانات لا تغادر المتصفح. لا تحفظ إلا الإجابات التي اعتمدها الأستاذ صراحة. */
export interface ApprovedAnswerRecord {
  id: string;
  questionText: string;
  questionTokens: string[];
  answer: string;
  points: string;
  level: string;
  maqta?: string;
  concept?: string;
  examType: string;
  createdAt: string;
  uses: number;
}
export type ApprovedAnswerInput = Omit<ApprovedAnswerRecord, 'id' | 'questionTokens' | 'createdAt' | 'uses'> & { source: 'teacher'; approved: true };
const KEY = 'snv-edu-pro.approved-answers.v1';
const MAX = 2000;
let pending: Promise<unknown> = Promise.resolve();
const serialized = <T>(task: () => Promise<T>): Promise<T> => {
  const result = pending.then(task, task);
  pending = result.catch(() => undefined);
  return result;
};
const read = async () => (await localforage.getItem<ApprovedAnswerRecord[]>(KEY)) || [];

export async function loadApprovedAnswers(level = '', examType = ''): Promise<ApprovedAnswerRecord[]> {
  await pending;
  return (await read()).filter(r => (!level || r.level === level) && (!examType || r.examType === examType));
}
export function rememberApprovedAnswer(input: ApprovedAnswerInput): Promise<ApprovedAnswerRecord | null> {
  return serialized(async () => {
    if (input.source !== 'teacher' || input.approved !== true || !normalizeArabic(input.questionText) || !input.answer.trim()) return null;
    const { source: _source, approved: _approved, ...fields } = input;
    const records = await read();
    const old = records.find(r => r.level === input.level && r.examType === input.examType && normalizeArabic(r.questionText) === normalizeArabic(input.questionText));
    const record: ApprovedAnswerRecord = { ...fields, id: old?.id || `answer-${Date.now()}-${Math.random().toString(36).slice(2)}`, questionTokens: extractQueryTokens(input.questionText), createdAt: old?.createdAt || new Date().toISOString(), uses: old?.uses || 0 };
    const next = [...records.filter(r => r.id !== old?.id), record];
    next.sort((a, b) => b.uses - a.uses || b.createdAt.localeCompare(a.createdAt));
    await localforage.setItem(KEY, next.slice(0, MAX));
    return record;
  });
}
export function clearApprovedAnswers(): Promise<void> {
  return serialized(async () => { await localforage.removeItem(KEY); });
}
export function incrementApprovedAnswerUses(ids: string[]): Promise<void> {
  return serialized(async () => {
    const counts = new Map<string, number>();
    ids.forEach(id => counts.set(id, (counts.get(id) || 0) + 1));
    const records = await read();
    for (const r of records) r.uses += counts.get(r.id) || 0;
    await localforage.setItem(KEY, records);
  });
}

/** فهرس كلمات؛ يضمن التطابق الحرفي للأسئلة القصيرة ويقارن المرشحين فقط. */
export function createApprovedAnswerIndex(records: ApprovedAnswerRecord[]) {
  const index = new Map<string, ApprovedAnswerRecord[]>();
  const exactIndex = new Map<string, ApprovedAnswerRecord[]>();
  for (const r of records) {
    const key = normalizeArabic(r.questionText);
    if (key) exactIndex.set(key, [...(exactIndex.get(key) || []), r]);
    for (const token of r.questionTokens) index.set(token, [...(index.get(token) || []), r]);
  }
  return (text: string): ApprovedAnswerRecord | undefined => {
    const normalized = normalizeArabic(text);
    if (!normalized) return undefined;
    const tokens = extractQueryTokens(text);
    const candidates = new Set([...(exactIndex.get(normalized) || []), ...tokens.flatMap(t => index.get(t) || [])]);
    let best: ApprovedAnswerRecord | undefined;
    let bestScore = 0;
    for (const r of candidates) {
      const exact = normalizeArabic(text) === normalizeArabic(r.questionText);
      // التشابه المتبادل يمنع استرجاع سؤال أطول لمجرد احتوائه كلمة واحدة مشتركة.
      const score = exact ? 1 : Math.min(tokenSimilarity(tokens, r.questionTokens), tokenSimilarity(r.questionTokens, tokens));
      if ((exact || (tokens.length >= 2 && r.questionTokens.length >= 2)) && score >= 0.65 && score > bestScore) { best = r; bestScore = score; }
    }
    return best;
  };
}

export const APPROVED_MEMORY_LABEL = 'إجابة معتمدة سابقًا من الأستاذ';
export async function applyApprovedAnswerMemory<T extends { level: string; examType: string; exercises: Array<{ questions: Array<{ text: string; expected?: string; answerState?: 'found' | 'partial' | 'suggested' | 'missing'; answerSourceLabel?: string; approved?: boolean; needsReview?: boolean }> }> }>(analysis: T): Promise<T> {
  const records = await loadApprovedAnswers(analysis.level, analysis.examType === 'غير محدد' ? '' : analysis.examType);
  const find = createApprovedAnswerIndex(records);
  const used: string[] = [];
  for (const exercise of analysis.exercises) for (const q of exercise.questions) {
    const hit = find(q.text);
    if (!hit) continue;
    q.expected = hit.answer; q.answerState = 'found'; q.answerSourceLabel = APPROVED_MEMORY_LABEL;
    q.approved = false; q.needsReview = true; used.push(hit.id);
  }
  if (used.length) await incrementApprovedAnswerUses(used);
  return analysis;
}
