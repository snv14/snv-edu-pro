import type { LessonMemo } from '../../types';
import { LESSONS_4AM } from '../memos/lessons4am';

/** نطاقات صفحات المذكرات الـ26 داخل ملف مذكرات السنة الرابعة متوسط (117 صفحة). */
export const MEMO_4AM_PAGE_RANGES: Record<string, { start: number; end: number }> = {
  '01': { start: 2, end: 4 },
  '02': { start: 6, end: 7 },
  '03': { start: 8, end: 9 },
  '04': { start: 13, end: 15 },
  '05': { start: 18, end: 19 },
  '06': { start: 21, end: 22 },
  '07': { start: 25, end: 26 },
  '08': { start: 31, end: 33 },
  '09': { start: 34, end: 35 },
  '10': { start: 39, end: 41 },
  '11': { start: 43, end: 44 },
  '12': { start: 47, end: 48 },
  '13': { start: 51, end: 52 },
  '14': { start: 54, end: 56 },
  '15': { start: 62, end: 63 },
  '16': { start: 66, end: 68 },
  '17': { start: 69, end: 71 },
  '18': { start: 73, end: 76 },
  '19': { start: 85, end: 87 },
  '20': { start: 89, end: 91 },
  '21': { start: 93, end: 94 },
  '22': { start: 98, end: 100 },
  '23': { start: 103, end: 105 },
  '24': { start: 107, end: 109 },
  '25': { start: 111, end: 113 },
  '26': { start: 114, end: 116 },
};

/**
 * جميع مذكرات السنة الرابعة متوسط (26 مذكرة) مرتبطة بمعرّفات الأرشيف
 * وأرقام الصفحات الأصلية داخل الملف المصدري ذي 117 صفحة،
 * دون تعديل أو فقدان أي حقل في قاعدة LESSONS_4AM الحالية.
 */
export const ARCHIVE_4AM_LESSONS: LessonMemo[] = LESSONS_4AM.map((lesson, idx) => {
  const num = String(lesson.memoNumber || idx + 1).padStart(2, '0');
  const range = MEMO_4AM_PAGE_RANGES[num] || { start: 1, end: 1 };
  const unitId = lesson.sourceLearningUnitId || `lu_4am_memo_${num}`;
  return {
    ...lesson,
    memoNumber: num,
    sourceLearningUnitId: unitId,
    sourcePage: lesson.sourcePage ?? range.start,
    sourcePageEnd: lesson.sourcePageEnd ?? range.end,
    anshita: lesson.anshita.map((act, aIdx) => ({
      ...act,
      sourceActivityId: act.sourceActivityId || `4am:${num}:activity-${aIdx + 1}`,
    })),
  };
});
