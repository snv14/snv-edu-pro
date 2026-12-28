import type { LessonMemo } from '../../types';
import {
  buildCurriculumArchive,
  collectLessonDiagrams,
  getArchiveLessonKey,
  getLessonExperimentsForDb,
  getLessonMediaForDb,
  getLessonTablesForDb,
  getLessonWorksheetsForDb,
  normalizeArchiveSearchText,
  recallArchiveBundle,
  searchArchive,
} from '../memos/archiveBuilder';
import { ARCHIVE_1AM_EXPERIMENTS } from './experiments1am';
import { ARCHIVE_1AM_LESSONS_PART1 } from './lessonsPart1';
import { ARCHIVE_1AM_LESSONS_PART2 } from './lessonsPart2';
import { ARCHIVE_1AM_LESSONS_PART3 } from './lessonsPart3';
import { ARCHIVE_1AM_MEDIA } from './mediaLibrary1am';
import {
  ARCHIVE_1AM_EXTRA_TABLES,
  ARCHIVE_1AM_PAGES,
  ARCHIVE_1AM_WORKSHEETS,
} from './worksheetsAndAppendices1am';

export const ARCHIVE_1AM_SOURCE_PDF_URL =
  '/assets/aistudio/________________________________e6f4ebb9.pdf';

export const ARCHIVE_1AM_SOURCE_META = {
  level: '1am' as const,
  sourceTitle: 'مذكرات السنة الأولى متوسط كاملة — علوم الطبيعة والحياة',
  sourceFile: 'مذكرات السنة الأولى متوسط كاملة.pdf',
  sourcePdfUrl: ARCHIVE_1AM_SOURCE_PDF_URL,
  totalPages: 98,
  author: '',
  school: '',
  location: '',
};

export const ARCHIVE_1AM_LESSONS: LessonMemo[] = [
  ...ARCHIVE_1AM_LESSONS_PART1,
  ...ARCHIVE_1AM_LESSONS_PART2,
  ...ARCHIVE_1AM_LESSONS_PART3,
];

// المفتاح المستعمل في الأرشيف: معرف وحدة التعلم الرسمي أو مفتاح احتياطي ثابت.
const getLessonKey = getArchiveLessonKey;

/**
 * قاعدة الأرشيف الكاملة للسنة الأولى متوسط — نفس النموذج الموحّد للأرشيف
 * (archiveBuilder) مع الاحتفاظ بالبيانات الحرفية المستخرجة من ملف PDF الأصلي.
 */
export const ARCHIVE_1AM_DB = buildCurriculumArchive(
  ARCHIVE_1AM_SOURCE_META,
  ARCHIVE_1AM_LESSONS,
  {
    experiments: ARCHIVE_1AM_EXPERIMENTS,
    media: ARCHIVE_1AM_MEDIA,
    extraTables: ARCHIVE_1AM_EXTRA_TABLES,
    worksheets: ARCHIVE_1AM_WORKSHEETS,
    pages: ARCHIVE_1AM_PAGES,
  },
);

// استخراج جميع الجداول الرقمية الأصلية داخل المذكرات + الجداول الإضافية الـ 9
export const ARCHIVE_1AM_TABLES = ARCHIVE_1AM_DB.tables;

// قاعدة التقويمات الكاملة (تقويم لكل مذكرة مع الجداول والوسائط المرتبطة)
export const ARCHIVE_1AM_EVALUATIONS = ARCHIVE_1AM_DB.evaluations;

// بنك الأنشطة المستقل (نشاط مترابط بالمعرفات)
export const ARCHIVE_1AM_ACTIVITIES = ARCHIVE_1AM_DB.activities;

export {
  ARCHIVE_1AM_EXPERIMENTS,
  ARCHIVE_1AM_MEDIA,
  ARCHIVE_1AM_EXTRA_TABLES,
  ARCHIVE_1AM_WORKSHEETS,
  ARCHIVE_1AM_PAGES,
  collectLessonDiagrams,
};

// ─── تطبيع النص العربي للبحث الذكي (مُعاد تصديره للتوافق) ───────────────────
export const normalizeArabicSearchText = normalizeArchiveSearchText;

/** البحث الذكي المجمّع في جميع فئات أرشيف السنة الأولى متوسط */
export const search1AMArchive = (query: string) => searchArchive(ARCHIVE_1AM_DB, query);

// ─── دوال الاستدعاء المترابط للمذكرات والدفتر اليومي ────────────────────────
export const getMediaForLesson = (lessonId: string) => getLessonMediaForDb(ARCHIVE_1AM_DB, lessonId);

export const getExperimentsForLesson = (lessonId: string) =>
  getLessonExperimentsForDb(ARCHIVE_1AM_DB, lessonId);

export const getWorksheetsForLesson = (lessonId: string) =>
  getLessonWorksheetsForDb(ARCHIVE_1AM_DB, lessonId);

export const getTablesForLesson = (lessonId: string) => getLessonTablesForDb(ARCHIVE_1AM_DB, lessonId);

/** استدعاء حزمة النشاط الكاملة (المذكرة + النشاط + التجارب + الصور + الجداول + التقويم + أوراق العمل) */
export const recallActivityBundle = (activityOrLessonId: string) =>
  recallArchiveBundle(ARCHIVE_1AM_DB, activityOrLessonId);

export { getLessonKey };
