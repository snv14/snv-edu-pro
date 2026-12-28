import type { LessonMemo } from '../../types';
import { LESSONS_2AM } from '../memos/lessons2am';

/** نطاقات صفحات المذكرات الـ30 داخل ملف مذكرات السنة الثانية متوسط (107 صفحات). */
export const MEMO_2AM_PAGE_RANGES: Record<string, { start: number; end: number }> = {
  '01': { start: 4, end: 5 },
  '02': { start: 6, end: 7 },
  '03': { start: 9, end: 10 },
  '04': { start: 11, end: 12 },
  '05': { start: 13, end: 14 },
  '06': { start: 15, end: 17 },
  '07': { start: 18, end: 19 },
  '08': { start: 20, end: 21 },
  '09': { start: 22, end: 24 },
  '10': { start: 25, end: 26 },
  '11': { start: 30, end: 32 },
  '12': { start: 33, end: 35 },
  '13': { start: 36, end: 39 },
  '14': { start: 45, end: 47 },
  '15': { start: 49, end: 51 },
  '16': { start: 54, end: 56 },
  '17': { start: 58, end: 59 },
  '18': { start: 61, end: 62 },
  '19': { start: 63, end: 64 },
  '20': { start: 68, end: 69 },
  '21': { start: 70, end: 71 },
  '22': { start: 72, end: 73 },
  '23': { start: 75, end: 76 },
  '24': { start: 78, end: 79 },
  '25': { start: 81, end: 82 },
  '26': { start: 84, end: 86 },
  '27': { start: 89, end: 90 },
  '28': { start: 96, end: 98 },
  '29': { start: 103, end: 104 },
  '30': { start: 105, end: 106 },
};

const enrichLesson = (lesson: LessonMemo, pdfMemoNum: string): LessonMemo => {
  const range = MEMO_2AM_PAGE_RANGES[pdfMemoNum] || { start: 1, end: 1 };
  return {
    ...lesson,
    memoNumber: pdfMemoNum,
    sourceLearningUnitId: `lu_2am_memo_${pdfMemoNum}`,
    sourcePage: range.start,
    sourcePageEnd: range.end,
    anshita: lesson.anshita.map((act, aIdx) => ({
      ...act,
      sourceActivityId: `2am:${pdfMemoNum}:activity-${aIdx + 1}`,
    })),
  };
};

/**
 * جميع مذكرات السنة الثانية متوسط المطابقة للملف المصدري (30 مذكرة، 107 صفحات)
 * عبر المقاطع التعلمية الخمسة، مع الإبقاء على قاعدة LESSONS_2AM الأصلية دون تعديل.
 */
export const ARCHIVE_2AM_LESSONS: LessonMemo[] = LESSONS_2AM.map((lesson, idx) =>
  enrichLesson(lesson, String(idx + 1).padStart(2, '0'))
);
