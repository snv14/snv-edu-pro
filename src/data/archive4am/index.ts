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
import { LESSONS_4AM } from '../memos/lessons4am';
import { ARCHIVE_4AM_EXPERIMENTS as ARCHIVE_4AM_EXPERIMENTS_DERIVED } from './experiments4am';

/**
 * أرشيف المحتوى المصدري للسنة الرابعة متوسط — مبني بنفس النموذج الموحّد لأرشيف
 * السنة الأولى، انطلاقاً من قاعدة المذكرات الرسمية المدخلة في المنصة
 * (lessons4am_maqta1 إلى lessons4am_maqta3).
 *
 * لا تتوفر في المستودع نسخة PDF حرفية لمذكرات هذه السنة، لذلك:
 * - لا تُنسَب أرقام صفحات إلى ملف غير موجود (sourcePage = 0 = غير معروف)؛
 * - لا صور مستخرجة ولا فهرس صفحات؛
 * - التجارب (ARCHIVE_4AM_EXPERIMENTS) مشتقة صراحةً من نصوص المذكرات نفسها
 *   (راجع experiments4am.ts) وليست نقلاً حرفياً من PDF؛
 * - النصوص الرسمية المفهرسة (المخططات السنوية ودليل الأستاذ)
 *   متاحة في تبويب «المصادر والوثائق» داخل العرض.
 */
export const ARCHIVE_4AM_SOURCE_PDF_URL = '';

export const ARCHIVE_4AM_SOURCE_META = {
  level: '4am' as const,
  sourceTitle: 'المحتوى المصدري — السنة الرابعة متوسط — علوم الطبيعة والحياة',
  sourceFile: 'القاعدة الرسمية المدخلة في المنصة (src/data/memos/lessons4am_maqta*.ts)',
  sourcePdfUrl: ARCHIVE_4AM_SOURCE_PDF_URL,
  totalPages: 0,
  author: '',
  school: '',
  location: '',
};

export const ARCHIVE_4AM_LESSONS = LESSONS_4AM;

export const ARCHIVE_4AM_DB: CurriculumArchiveDatabase = buildCurriculumArchive(
  ARCHIVE_4AM_SOURCE_META,
  ARCHIVE_4AM_LESSONS,
  { experiments: ARCHIVE_4AM_EXPERIMENTS_DERIVED },
);


export const ARCHIVE_4AM_TABLES = ARCHIVE_4AM_DB.tables;
export const ARCHIVE_4AM_ACTIVITIES = ARCHIVE_4AM_DB.activities;
export const ARCHIVE_4AM_EVALUATIONS = ARCHIVE_4AM_DB.evaluations;
export const ARCHIVE_4AM_EXPERIMENTS = ARCHIVE_4AM_DB.experiments;
export const ARCHIVE_4AM_MEDIA = ARCHIVE_4AM_DB.media;
export const ARCHIVE_4AM_WORKSHEETS = ARCHIVE_4AM_DB.worksheets;
export const ARCHIVE_4AM_PAGES = ARCHIVE_4AM_DB.pages;

export { collectLessonDiagrams };

export const normalizeArabicSearchText = normalizeArchiveSearchText;

export const search4AMArchive = (query: string) => searchArchive(ARCHIVE_4AM_DB, query);

export const getMediaForLesson = (lessonId: string) => getLessonMediaForDb(ARCHIVE_4AM_DB, lessonId);
export const getExperimentsForLesson = (lessonId: string) =>
  getLessonExperimentsForDb(ARCHIVE_4AM_DB, lessonId);
export const getWorksheetsForLesson = (lessonId: string) =>
  getLessonWorksheetsForDb(ARCHIVE_4AM_DB, lessonId);
export const getTablesForLesson = (lessonId: string) => getLessonTablesForDb(ARCHIVE_4AM_DB, lessonId);

export const recallActivityBundle = (activityOrLessonId: string) =>
  recallArchiveBundle(ARCHIVE_4AM_DB, activityOrLessonId);
