import type { LessonMemo } from '../types';

export const MEMO_OVERRIDES_KEY = 'snv_memo_content_overrides_v1';
export function memoOverrideKey(lesson: LessonMemo): string {
  return JSON.stringify([lesson.level, lesson.sourceLearningUnitId || '', lesson.maqta, lesson.mawrid, lesson.ta3alom]);
}
export function readMemoOverrides(): Record<string, LessonMemo> {
  try {
    const value = JSON.parse(localStorage.getItem(MEMO_OVERRIDES_KEY) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
export function saveMemoOverrides(value: Record<string, LessonMemo>): void {
  localStorage.setItem(MEMO_OVERRIDES_KEY, JSON.stringify(value));
}
