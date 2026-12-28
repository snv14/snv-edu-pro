import type { CurriculumArchiveDatabase } from '../memos/archiveSchema';
import {
  buildCurriculumArchive,
  collectLessonDiagrams,
  getLessonExperimentsForDb,
  getLessonMediaForDb,
  getLessonTablesForDb,
  getLessonWorksheetsForDb,
  normalizeArchiveSearchText,
  recallArchiveBundle,
  searchArchive,
} from '../memos/archiveBuilder';
import { LESSONS_3AM } from '../memos/lessons3am';

/**
 * أرشيف المحتوى المصدري للسنة الثالثة متوسط — مبني بنفس النموذج الموحّد لأرشيف
 * السنة الأولى، انطلاقاً من قاعدة المذكرات الرسمية المدخلة في المنصة
 * (official_3am_maqta1 إلى official_3am_maqta4).
 *
 * لا تتوفر في المستودع نسخة PDF حرفية لمذكرات هذه السنة، لذلك:
 * - لا تُنسَب أرقام صفحات إلى ملف غير موجود (sourcePage = 0 = غير معروف)؛
 * - لا تُختلق تجارب مخبرية أو صور مستخرجة أو فهرس صفحات؛
 * - النصوص الرسمية المفهرسة (المخططات السنوية ودليل استعمال الكتاب المدرسي)
 *   متاحة في تبويب «المصادر والوثائق» داخل العرض.
 */
export const ARCHIVE_3AM_SOURCE_PDF_URL = '';

export const ARCHIVE_3AM_SOURCE_META = {
  level: '3am' as const,
  sourceTitle: 'المحتوى المصدري — السنة الثالثة متوسط — علوم الطبيعة والحياة',
  sourceFile: 'القاعدة الرسمية المدخلة في المنصة (src/data/memos/official_3am_*.ts)',
  sourcePdfUrl: ARCHIVE_3AM_SOURCE_PDF_URL,
  totalPages: 0,
  author: '',
  school: '',
  location: '',
};

export const ARCHIVE_3AM_LESSONS = LESSONS_3AM;

export const ARCHIVE_3AM_DB: CurriculumArchiveDatabase = buildCurriculumArchive(
  ARCHIVE_3AM_SOURCE_META,
  ARCHIVE_3AM_LESSONS,
);

export const ARCHIVE_3AM_TABLES = ARCHIVE_3AM_DB.tables;
export const ARCHIVE_3AM_ACTIVITIES = ARCHIVE_3AM_DB.activities;
export const ARCHIVE_3AM_EVALUATIONS = ARCHIVE_3AM_DB.evaluations;
export const ARCHIVE_3AM_EXPERIMENTS = ARCHIVE_3AM_DB.experiments;
export const ARCHIVE_3AM_MEDIA = ARCHIVE_3AM_DB.media;
export const ARCHIVE_3AM_WORKSHEETS = ARCHIVE_3AM_DB.worksheets;
export const ARCHIVE_3AM_PAGES = ARCHIVE_3AM_DB.pages;

export { collectLessonDiagrams };

export const normalizeArabicSearchText = normalizeArchiveSearchText;

export const search3AMArchive = (query: string) => searchArchive(ARCHIVE_3AM_DB, query);

export const getMediaForLesson = (lessonId: string) => getLessonMediaForDb(ARCHIVE_3AM_DB, lessonId);
export const getExperimentsForLesson = (lessonId: string) =>
  getLessonExperimentsForDb(ARCHIVE_3AM_DB, lessonId);
export const getWorksheetsForLesson = (lessonId: string) =>
  getLessonWorksheetsForDb(ARCHIVE_3AM_DB, lessonId);
export const getTablesForLesson = (lessonId: string) => getLessonTablesForDb(ARCHIVE_3AM_DB, lessonId);

export const recallActivityBundle = (activityOrLessonId: string) =>
  recallArchiveBundle(ARCHIVE_3AM_DB, activityOrLessonId);
