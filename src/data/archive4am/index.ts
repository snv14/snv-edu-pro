import type { LessonMemo } from '../../types';
import type {
  ActivityRecallBundle,
  ArchiveSearchResultGroup,
  ArchiveSourceTrace,
  ArchivedActivity,
  ArchivedEvaluation,
  ArchivedExperiment,
  ArchivedMediaItem,
  ArchivedTableRecord,
  ArchivedWorksheet,
  CurriculumArchiveDatabase,
} from '../memos/archiveSchema';
import { normalizeArabicSearchText } from '../archive1am';
import { ARCHIVE_4AM_EXPERIMENTS } from './experiments4am';
import { ARCHIVE_4AM_LESSONS, MEMO_4AM_PAGE_RANGES } from './lessonsEnriched4am';
import { ARCHIVE_4AM_MEDIA } from './mediaLibrary4am';
import {
  ARCHIVE_4AM_EXTRA_TABLES,
  ARCHIVE_4AM_PAGES,
  ARCHIVE_4AM_WORKSHEETS,
} from './worksheetsAndAppendices4am';

export const ARCHIVE_4AM_SOURCE_PDF_URL =
  '/assets/aistudio/_____________4_cf603e1d.pdf';

export const ARCHIVE_4AM_SOURCE_META = {
  level: '4am' as const,
  sourceTitle: 'مذكرات السنة الرابعة متوسط كاملة — علوم الطبيعة والحياة',
  sourceFile: 'مذكرات السنة الرابعة متوسط كاملة.pdf',
  sourcePdfUrl: ARCHIVE_4AM_SOURCE_PDF_URL,
  totalPages: 117,
  author: '',
  school: '',
  location: '',
  email: '',
};

const getLessonKey = (lesson: LessonMemo): string =>
  lesson.sourceLearningUnitId || `lu_4am_memo_${String(lesson.memoNumber || '00').padStart(2, '0')}`;

const buildLessonTrace = (
  lesson: LessonMemo,
  sourcePage?: number,
  activityNumber?: string
): ArchiveSourceTrace => ({
  sourceFile: ARCHIVE_4AM_SOURCE_META.sourceFile,
  sourceAuthor: ARCHIVE_4AM_SOURCE_META.author,
  sourceSchool: ARCHIVE_4AM_SOURCE_META.school,
  sourcePage: sourcePage ?? lesson.sourcePage ?? 1,
  sourcePageEnd: lesson.sourcePageEnd,
  memoNumber: lesson.memoNumber,
  midan: lesson.midan,
  maqtaTitle: lesson.maqta,
  mawridTitle: lesson.mawrid,
  ta3alomTitle: lesson.ta3alom,
  activityNumber,
});

// استخراج جميع الجداول الرقمية الأصلية داخل المذكرات الـ26 + الجداول المرقمنة من صفحات الـ PDF
const CORE_LESSON_TABLES: ArchivedTableRecord[] = [];
ARCHIVE_4AM_LESSONS.forEach((lesson) => {
  const lessonId = getLessonKey(lesson);
  const basePage = lesson.sourcePage ?? 1;

  (lesson.wadiyaTables || []).forEach((table, idx) => {
    CORE_LESSON_TABLES.push({
      id: table.table_id || `tbl_${lessonId}_wadiya_${idx + 1}`,
      level: '4am',
      title: table.table_title || `جدول الوضعية — ${lesson.ta3alom}`,
      table,
      section: 'wadiya',
      memoNumber: lesson.memoNumber,
      relatedLessonId: lessonId,
      sourcePage: basePage,
    });
  });

  lesson.anshita.forEach((act, aIdx) => {
    const actId = act.sourceActivityId || `${lessonId}_act_${aIdx + 1}`;
    (act.tables || []).forEach((table, idx) => {
      CORE_LESSON_TABLES.push({
        id: table.table_id || `tbl_${actId}_${idx + 1}`,
        level: '4am',
        title: table.table_title || act.title,
        table,
        section: 'activity',
        memoNumber: lesson.memoNumber,
        relatedLessonId: lessonId,
        relatedActivityId: actId,
        sourcePage: basePage,
      });
    });
  });

  (lesson.irsaeTables || []).forEach((table, idx) => {
    CORE_LESSON_TABLES.push({
      id: table.table_id || `tbl_${lessonId}_irsae_${idx + 1}`,
      level: '4am',
      title: table.table_title || `جدول الإرساء — ${lesson.ta3alom}`,
      table,
      section: 'irsae',
      memoNumber: lesson.memoNumber,
      relatedLessonId: lessonId,
      sourcePage: lesson.sourcePageEnd ?? basePage,
    });
  });

  (lesson.taqwimTables || []).forEach((table, idx) => {
    CORE_LESSON_TABLES.push({
      id: table.table_id || `tbl_${lessonId}_taqwim_${idx + 1}`,
      level: '4am',
      title: table.table_title || `جدول التقويم — ${lesson.ta3alom}`,
      table,
      section: 'taqwim',
      memoNumber: lesson.memoNumber,
      relatedLessonId: lessonId,
      sourcePage: lesson.sourcePageEnd ?? basePage,
    });
  });
});

export const ARCHIVE_4AM_TABLES: ArchivedTableRecord[] = [
  ...CORE_LESSON_TABLES,
  ...ARCHIVE_4AM_EXTRA_TABLES,
];

// استخراج قاعدة التقويمات الكاملة (26 تقويماً مع الجداول والوسائط المرتبطة)
export const ARCHIVE_4AM_EVALUATIONS: ArchivedEvaluation[] = ARCHIVE_4AM_LESSONS.map((lesson) => {
  const lessonId = getLessonKey(lesson);
  const evalPage = lesson.sourcePageEnd ?? lesson.sourcePage ?? 1;
  const evalTables = ARCHIVE_4AM_TABLES.filter(
    (t) => t.relatedLessonId === lessonId && t.section === 'taqwim'
  );
  const evalMediaIds = ARCHIVE_4AM_MEDIA.filter(
    (m) =>
      m.relatedLessonId === lessonId &&
      (m.tags.includes('تقويم') || m.sourcePage === evalPage)
  ).map((m) => m.id);

  const modelAnswerParts: string[] = [];
  if (evalTables.length > 0) {
    for (const tblRec of evalTables) {
      const hdr = tblRec.table.headers.join(' | ');
      const rws = tblRec.table.rows.map((r) => r.join(' — ')).join('\n');
      modelAnswerParts.push(`${hdr}\n${rws}`);
    }
  } else if (lesson.irsae) {
    modelAnswerParts.push(`الإرساء المرجعي للحل:\n${lesson.irsae}`);
  }

  return {
    id: `eval_${lessonId}`,
    level: '4am',
    memoNumber: lesson.memoNumber || '',
    title: `تقويم المورد — مذكرة ${lesson.memoNumber}: ${lesson.ta3alom}`,
    prompt: lesson.taqwim || '',
    modelAnswer: modelAnswerParts.join('\n\n'),
    tableIds: evalTables.map((t) => t.id),
    mediaIds: evalMediaIds,
    relatedLessonId: lessonId,
    relatedActivityIds: lesson.anshita.map(
      (a, idx) => a.sourceActivityId || `${lessonId}_act_${idx + 1}`
    ),
    sourcePage: evalPage,
    trace: buildLessonTrace(lesson, evalPage),
  };
});

// بناء بنك الأنشطة المستقل المترابط بالمعرّفات
export const ARCHIVE_4AM_ACTIVITIES: ArchivedActivity[] = ARCHIVE_4AM_LESSONS.flatMap((lesson) => {
  const lessonId = getLessonKey(lesson);
  return lesson.anshita.map((act, idx) => {
    const actId = act.sourceActivityId || `${lessonId}_act_${idx + 1}`;
    const actNum = `نشاط ${String(idx + 1).padStart(2, '0')}`;
    const expIds = ARCHIVE_4AM_EXPERIMENTS.filter(
      (e) => e.relatedActivityId === actId
    ).map((e) => e.id);
    const mediaIds = ARCHIVE_4AM_MEDIA.filter(
      (m) => m.relatedActivityId === actId
    ).map((m) => m.id);
    const tableIds = ARCHIVE_4AM_TABLES.filter(
      (t) => t.relatedActivityId === actId
    ).map((t) => t.id);
    const worksheetIds = ARCHIVE_4AM_WORKSHEETS.filter(
      (w) => w.relatedLessonId === lessonId && w.category === 'ورقة عمل تلميذ'
    ).map((w) => w.id);
    const actSourcePage =
      ARCHIVE_4AM_MEDIA.find((m) => m.relatedActivityId === actId)?.sourcePage ??
      lesson.sourcePage ??
      1;

    return {
      id: actId,
      level: '4am',
      memoNumber: lesson.memoNumber || '',
      lessonId,
      maqtaId: `maqta_4am_${lesson.maqta}`,
      maqtaTitle: lesson.maqta,
      mawridId: lesson.sourceResourceId || `mawrid_4am_${lesson.mawrid}`,
      mawridTitle: lesson.mawrid,
      ta3alom: lesson.ta3alom,
      activityNumber: actNum,
      title: act.title,
      instructions: act.asila || '',
      questions: (act.asila || '')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      answersAndConclusions: act.ajwiba || '',
      duration: act.zaman || '30 د',
      workMode: act.mola7adha || 'عمل أفواج',
      sourcePage: actSourcePage,
      experimentIds: expIds,
      mediaIds,
      tableIds,
      evaluationIds: [`eval_${lessonId}`],
      worksheetIds,
      trace: buildLessonTrace(lesson, actSourcePage, actNum),
    };
  });
});

export const ARCHIVE_4AM_DB: CurriculumArchiveDatabase = {
  level: '4am',
  sourceTitle: ARCHIVE_4AM_SOURCE_META.sourceTitle,
  sourceFile: ARCHIVE_4AM_SOURCE_META.sourceFile,
  sourcePdfUrl: ARCHIVE_4AM_SOURCE_META.sourcePdfUrl,
  totalPages: ARCHIVE_4AM_SOURCE_META.totalPages,
  author: ARCHIVE_4AM_SOURCE_META.author,
  school: ARCHIVE_4AM_SOURCE_META.school,
  location: ARCHIVE_4AM_SOURCE_META.location,
  lessons: ARCHIVE_4AM_LESSONS,
  activities: ARCHIVE_4AM_ACTIVITIES,
  experiments: ARCHIVE_4AM_EXPERIMENTS,
  media: ARCHIVE_4AM_MEDIA,
  tables: ARCHIVE_4AM_TABLES,
  evaluations: ARCHIVE_4AM_EVALUATIONS,
  worksheets: ARCHIVE_4AM_WORKSHEETS,
  pages: ARCHIVE_4AM_PAGES,
};

export {
  ARCHIVE_4AM_LESSONS,
  ARCHIVE_4AM_EXPERIMENTS,
  ARCHIVE_4AM_MEDIA,
  ARCHIVE_4AM_EXTRA_TABLES,
  ARCHIVE_4AM_WORKSHEETS,
  ARCHIVE_4AM_PAGES,
  MEMO_4AM_PAGE_RANGES,
  normalizeArabicSearchText,
};

const matchesTokens = (haystack: string, tokens: string[]): boolean => {
  if (tokens.length === 0) return true;
  const norm = normalizeArabicSearchText(haystack);
  return tokens.every((tok) => norm.includes(tok));
};

/** البحث الذكي المجمّع في جميع فئات أرشيف السنة الرابعة متوسط */
export const search4AMArchive = (query: string): ArchiveSearchResultGroup => {
  const normQuery = normalizeArabicSearchText(query);
  const tokens = normQuery.split(' ').filter(Boolean);

  if (tokens.length === 0) {
    return {
      lessons: ARCHIVE_4AM_LESSONS,
      activities: ARCHIVE_4AM_ACTIVITIES,
      experiments: ARCHIVE_4AM_EXPERIMENTS,
      media: ARCHIVE_4AM_MEDIA,
      tables: ARCHIVE_4AM_TABLES,
      evaluations: ARCHIVE_4AM_EVALUATIONS,
      worksheets: ARCHIVE_4AM_WORKSHEETS,
    };
  }

  return {
    lessons: ARCHIVE_4AM_LESSONS.filter((l) =>
      matchesTokens(
        [
          l.memoNumber || '',
          l.maqta,
          l.mawrid,
          l.ta3alom,
          l.wadiya || '',
          l.moshkila || '',
          l.faradiyat || '',
          l.irsae || '',
          l.taqwim || '',
          l.marifa || '',
          l.manhaji || '',
          l.mostalahat || '',
          l.wasail || '',
          l.kafaaKhitamiya || '',
          l.sourcePage ? `ص ${l.sourcePage}` : '',
          l.sourcePageEnd ? `ص ${l.sourcePageEnd}` : '',
          l.anshita
            .map((a) => `${a.title} ${a.asila || ''} ${a.ajwiba || ''}`)
            .join(' '),
        ].join(' '),
        tokens
      )
    ),
    activities: ARCHIVE_4AM_ACTIVITIES.filter((a) =>
      matchesTokens(
        [
          a.memoNumber,
          a.maqtaTitle,
          a.mawridTitle,
          a.ta3alom,
          a.title,
          a.instructions,
          a.answersAndConclusions,
          `ص ${a.sourcePage}`,
        ].join(' '),
        tokens
      )
    ),
    experiments: ARCHIVE_4AM_EXPERIMENTS.filter((e) =>
      matchesTokens(
        [
          e.memoNumber,
          e.title,
          e.goal,
          e.tools.join(' '),
          e.materials.join(' '),
          e.steps.join(' '),
          e.observation,
          e.conclusion,
          e.trace.ta3alomTitle,
          `ص ${e.trace.sourcePage}`,
        ].join(' '),
        tokens
      )
    ),
    media: ARCHIVE_4AM_MEDIA.filter((m) =>
      matchesTokens(
        [
          m.memoNumber || '',
          m.title,
          m.mediaType,
          m.description,
          m.tags.join(' '),
          `ص ${m.sourcePage}`,
        ].join(' '),
        tokens
      )
    ),
    tables: ARCHIVE_4AM_TABLES.filter((t) =>
      matchesTokens(
        [
          t.memoNumber || '',
          t.title,
          t.table.table_title || '',
          t.table.headers.join(' '),
          t.table.rows.flat().join(' '),
          `ص ${t.sourcePage}`,
        ].join(' '),
        tokens
      )
    ),
    evaluations: ARCHIVE_4AM_EVALUATIONS.filter((ev) =>
      matchesTokens(
        [
          ev.memoNumber,
          ev.title,
          ev.prompt,
          ev.modelAnswer,
          ev.trace.maqtaTitle,
          ev.trace.ta3alomTitle,
          `ص ${ev.sourcePage}`,
        ].join(' '),
        tokens
      )
    ),
    worksheets: ARCHIVE_4AM_WORKSHEETS.filter((w) =>
      matchesTokens(
        [
          w.memoNumber || '',
          w.title,
          w.category,
          w.content,
          w.instructions.join(' '),
          `ص ${w.sourcePage}`,
        ].join(' '),
        tokens
      )
    ),
  };
};

// ─── دوال الاستدعاء المترابط للمذكرات والدفتر اليومي ────────────────────────
export const getMediaFor4AMLesson = (lessonId: string): ArchivedMediaItem[] =>
  ARCHIVE_4AM_MEDIA.filter((m) => m.relatedLessonId === lessonId);

export const getExperimentsFor4AMLesson = (lessonId: string): ArchivedExperiment[] =>
  ARCHIVE_4AM_EXPERIMENTS.filter((e) => e.relatedLessonId === lessonId);

export const getWorksheetsFor4AMLesson = (lessonId: string): ArchivedWorksheet[] =>
  ARCHIVE_4AM_WORKSHEETS.filter((w) => w.relatedLessonId === lessonId);

export const getTablesFor4AMLesson = (lessonId: string): ArchivedTableRecord[] =>
  ARCHIVE_4AM_TABLES.filter((t) => t.relatedLessonId === lessonId);

/** استدعاء حزمة النشاط الكاملة (المذكرة + النشاط + التجارب + الصور + الجداول + التقويم + أوراق العمل) */
export const recall4AMActivityBundle = (
  activityOrLessonId: string
): ActivityRecallBundle | null => {
  let activity = ARCHIVE_4AM_ACTIVITIES.find((a) => a.id === activityOrLessonId);
  let lesson = activity
    ? ARCHIVE_4AM_LESSONS.find((l) => getLessonKey(l) === activity!.lessonId)
    : ARCHIVE_4AM_LESSONS.find((l) => getLessonKey(l) === activityOrLessonId);

  if (!lesson && activityOrLessonId) {
    const normNum = activityOrLessonId.padStart(2, '0');
    lesson = ARCHIVE_4AM_LESSONS.find(
      (l) => l.memoNumber === activityOrLessonId || l.memoNumber === normNum
    );
  }
  if (!lesson) return null;

  const lessonId = getLessonKey(lesson);
  if (!activity) {
    activity = ARCHIVE_4AM_ACTIVITIES.find((a) => a.lessonId === lessonId);
  }
  if (!activity) return null;

  const experiments = ARCHIVE_4AM_EXPERIMENTS.filter(
    (e) => e.relatedActivityId === activity!.id || e.relatedLessonId === lessonId
  );
  const directMedia = ARCHIVE_4AM_MEDIA.filter((m) => m.relatedActivityId === activity!.id);
  const media =
    directMedia.length > 0
      ? directMedia
      : ARCHIVE_4AM_MEDIA.filter((m) => m.relatedLessonId === lessonId);

  const tables = ARCHIVE_4AM_TABLES.filter(
    (t) => t.relatedActivityId === activity!.id || t.relatedLessonId === lessonId
  );
  const evaluations = ARCHIVE_4AM_EVALUATIONS.filter((ev) => ev.relatedLessonId === lessonId);
  const worksheets = ARCHIVE_4AM_WORKSHEETS.filter((w) => w.relatedLessonId === lessonId);

  return {
    lesson,
    activity,
    experiments,
    media,
    tables,
    evaluations,
    worksheets,
  };
};
