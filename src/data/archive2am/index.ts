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
import { LESSONS_2AM } from '../memos/lessons2am';

/**
 * أرشيف المحتوى المصدري للسنة الثانية متوسط — مبني بنفس النموذج الموحّد لأرشيف
 * السنة الأولى، انطلاقاً من قاعدة المذكرات الرسمية المدخلة في المنصة
 * (official_2am_maqta1 إلى official_2am_maqta4_5).
 *
 * لا تتوفر في المستودع نسخة PDF حرفية لمذكرات هذه السنة، لذلك:
 * - لا تُنسَب أرقام صفحات إلى ملف غير موجود (sourcePage = 0 = غير معروف)؛
 * - لا تُختلق تجارب مخبرية أو صور مستخرجة أو فهرس صفحات؛
 * - النصوص الرسمية المفهرسة متاحة في تبويب «المصادر والوثائق» داخل العرض.
 */
export const ARCHIVE_2AM_SOURCE_PDF_URL = '';

export const ARCHIVE_2AM_SOURCE_META = {
  level: '2am' as const,
  sourceTitle: 'المحتوى المصدري — السنة الثانية متوسط — علوم الطبيعة والحياة',
  sourceFile: 'القاعدة الرسمية المدخلة في المنصة (src/data/memos/official_2am_*.ts)',
  sourcePdfUrl: ARCHIVE_2AM_SOURCE_PDF_URL,
  totalPages: 0,
  author: '',
  school: '',
  location: '',
};

export const ARCHIVE_2AM_LESSONS = LESSONS_2AM;

export const ARCHIVE_2AM_DB: CurriculumArchiveDatabase = buildCurriculumArchive(
  ARCHIVE_2AM_SOURCE_META,
  ARCHIVE_2AM_LESSONS,
);

export const ARCHIVE_2AM_TABLES = ARCHIVE_2AM_DB.tables;
export const ARCHIVE_2AM_ACTIVITIES = ARCHIVE_2AM_DB.activities;
export const ARCHIVE_2AM_EVALUATIONS = ARCHIVE_2AM_DB.evaluations;
export const ARCHIVE_2AM_EXPERIMENTS = ARCHIVE_2AM_DB.experiments;
export const ARCHIVE_2AM_MEDIA = ARCHIVE_2AM_DB.media;
export const ARCHIVE_2AM_WORKSHEETS = ARCHIVE_2AM_DB.worksheets;
export const ARCHIVE_2AM_PAGES = ARCHIVE_2AM_DB.pages;

export { collectLessonDiagrams };

export const normalizeArabicSearchText = normalizeArchiveSearchText;

export const search2AMArchive = (query: string) => searchArchive(ARCHIVE_2AM_DB, query);

export const getMediaForLesson = (lessonId: string) => getLessonMediaForDb(ARCHIVE_2AM_DB, lessonId);
export const getExperimentsForLesson = (lessonId: string) =>
  getLessonExperimentsForDb(ARCHIVE_2AM_DB, lessonId);
export const getWorksheetsForLesson = (lessonId: string) =>
  getLessonWorksheetsForDb(ARCHIVE_2AM_DB, lessonId);
export const getTablesForLesson = (lessonId: string) => getLessonTablesForDb(ARCHIVE_2AM_DB, lessonId);

export const recallActivityBundle = (activityOrLessonId: string) =>
  recallArchiveBundle(ARCHIVE_2AM_DB, activityOrLessonId);
