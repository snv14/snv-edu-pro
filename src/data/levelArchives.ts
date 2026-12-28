import type { LessonMemo } from '../types';
import { getArchiveLessonKey } from './memos/archiveBuilder';
import type {
  ActivityRecallBundle,
  ArchivedExperiment,
  ArchivedMediaItem,
  ArchivedTableRecord,
  ArchivedWorksheet,
} from './memos/archiveSchema';
import * as archive1am from './archive1am';
import * as archive2am from './archive2am';
import * as archive3am from './archive3am';
import * as archive4am from './archive4am';
import { findMemoArchiveLesson } from './memos/hydrateMemoResources';

/**
 * سجل الأرشيفات حسب السنة — نقطة وصول واحدة لأرشيف المحتوى المصدري لكل سنة.
 *
 * السنة الأولى تحمل الأرشيف المصدري الحرفي (تجارب ووسائط وجداول وأوراق عمل)؛
 * والسنوات الثانية والثالثة والرابعة تحمل أرشيفاً مشتقاً من قاعدة المذكرات
 * (أنشطة وتقويمات ومخططات)، وأقسام الصور والتجارب تبقى فارغة بصورة صادقة
 * لعدم توفر ملف PDF مستخرج في المستودع.
 */

export type ArchiveLevel = '1am' | '2am' | '3am' | '4am';

export const ARCHIVE_LEVEL_LABELS: Record<ArchiveLevel, string> = {
  '1am': 'السنة الأولى متوسط',
  '2am': 'السنة الثانية متوسط',
  '3am': 'السنة الثالثة متوسط',
  '4am': 'السنة الرابعة متوسط',
};

export const ARCHIVE_LEVELS: readonly ArchiveLevel[] = ['1am', '2am', '3am', '4am'];

export interface LevelArchive {
  recallActivityBundle: (activityOrLessonId: string) => ActivityRecallBundle | null;
  getExperimentsForLesson: (lessonId: string) => ArchivedExperiment[];
  getMediaForLesson: (lessonId: string) => ArchivedMediaItem[];
  getTablesForLesson: (lessonId: string) => ArchivedTableRecord[];
  getWorksheetsForLesson: (lessonId: string) => ArchivedWorksheet[];
}

export const ARCHIVES: Record<ArchiveLevel, LevelArchive> = {
  '1am': archive1am,
  '2am': {
    recallActivityBundle: archive2am.recall2AMActivityBundle,
    getExperimentsForLesson: archive2am.getExperimentsFor2AMLesson,
    getMediaForLesson: archive2am.getMediaFor2AMLesson,
    getTablesForLesson: archive2am.getTablesFor2AMLesson,
    getWorksheetsForLesson: archive2am.getWorksheetsFor2AMLesson,
  },
  '3am': {
    recallActivityBundle: archive3am.recall3AMActivityBundle,
    getExperimentsForLesson: archive3am.getExperimentsFor3AMLesson,
    getMediaForLesson: archive3am.getMediaFor3AMLesson,
    getTablesForLesson: archive3am.getTablesFor3AMLesson,
    getWorksheetsForLesson: archive3am.getWorksheetsFor3AMLesson,
  },
  '4am': {
    recallActivityBundle: archive4am.recall4AMActivityBundle,
    getExperimentsForLesson: archive4am.getExperimentsFor4AMLesson,
    getMediaForLesson: archive4am.getMediaFor4AMLesson,
    getTablesForLesson: archive4am.getTablesFor4AMLesson,
    getWorksheetsForLesson: archive4am.getWorksheetsFor4AMLesson,
  },
};

export const isArchiveLevel = (value: string): value is ArchiveLevel =>
  (ARCHIVE_LEVELS as readonly string[]).includes(value);

/** أكواد الدفتر الرقمي بالعربية كما تظهر في صفوف الدفتر. */
export const LOGBOOK_LEVEL_CODES: Readonly<Record<string, ArchiveLevel>> = {
  '1م': '1am',
  '2م': '2am',
  '3م': '3am',
  '4م': '4am',
};

export const recallArchiveForLevel = (
  level: string,
  activityOrLessonId: string,
): ActivityRecallBundle | null => {
  const code = ARCHIVES[level as ArchiveLevel]
    ? (level as ArchiveLevel)
    : LOGBOOK_LEVEL_CODES[level];
  if (!code) return null;
  return ARCHIVES[code].recallActivityBundle(activityOrLessonId);
};

export interface LessonArchiveResources {
  experiments: ArchivedExperiment[];
  media: ArchivedMediaItem[];
  tables: ArchivedTableRecord[];
  worksheets: ArchivedWorksheet[];
}

/** موارد الأرشيف المرتبطة بمذكرة معيّنة — تستخدم مفتاح الأرشيف الموحّد (مع بديل رقم المذكرة). */
export const getLessonArchiveResources = (
  level: ArchiveLevel,
  lesson: LessonMemo,
): LessonArchiveResources => {
  const archive = ARCHIVES[level];
  const database = level === '2am' ? archive2am.ARCHIVE_2AM_DB
    : level === '3am' ? archive3am.ARCHIVE_3AM_DB
    : level === '4am' ? archive4am.ARCHIVE_4AM_DB : undefined;
  const matchingLesson = database ? findMemoArchiveLesson(lesson, database) : undefined;
  const key = getArchiveLessonKey(matchingLesson || lesson);
  return {
    experiments: archive.getExperimentsForLesson(key),
    media: archive.getMediaForLesson(key),
    tables: archive.getTablesForLesson(key),
    worksheets: archive.getWorksheetsForLesson(key),
  };
};
