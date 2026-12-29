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
import { ARCHIVE_2AM_EXPERIMENTS } from './experiments2am';
import {
  ARCHIVE_2AM_LESSONS as RAW_ARCHIVE_2AM_LESSONS,
  MEMO_2AM_PAGE_RANGES,
} from './lessonsEnriched2am';
import { ARCHIVE_2AM_MEDIA } from './mediaLibrary2am';
import { EVALUATION_INDICATORS_2AM, REFERENCE_TABLES_2AM, REFERENCE_MEDIA_2AM } from './referenceEnrichment2am';
import {
  ARCHIVE_2AM_EXTRA_TABLES,
  ARCHIVE_2AM_PAGES,
  ARCHIVE_2AM_WORKSHEETS,
} from './worksheetsAndAppendices2am';

export const ARCHIVE_2AM_SOURCE_PDF_URL =
  '/assets/aistudio/___________________________6c098a6d.pdf';

export const ARCHIVE_2AM_SOURCE_META = {
  level: '2am' as const,
  sourceTitle: 'مذكرات السنة الثانية متوسط كاملة — علوم الطبيعة والحياة',
  sourceFile: 'مذكرات السنة الثانية متوسط كاملة.pdf',
  sourcePdfUrl: ARCHIVE_2AM_SOURCE_PDF_URL,
  totalPages: 107,
  author: '',
  school: '',
  location: '',
  email: '',
};

const getLessonKey = (lesson: LessonMemo): string =>
  lesson.sourceLearningUnitId || `lu_2am_memo_${String(lesson.memoNumber || '00').padStart(2, '0')}`;

const dedupeTables = (tables: LessonMemo['taqwimTables'] = []) => {
  const seen = new Set<string>();
  return tables.filter((t) => {
    const key = t.table_id || `${t.table_title || ''}|${t.headers.join('|')}|${t.rows.length}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const dedupeDiagrams = (diagrams: any[] = []) => {
  const seen = new Set<string>();
  return diagrams.filter((d) => {
    const key = d.imageUrl || d.title || d.diagram_title || d.svg?.slice(0, 64) || '';
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const ARCHIVE_2AM_LESSONS: LessonMemo[] = RAW_ARCHIVE_2AM_LESSONS.map((lesson) => {
  const lessonId = getLessonKey(lesson);
  // Opening and integration documents sit between the numbered memos in the source.
  const sectionPages: Record<string, number[]> = {
    '01': [1, 2, 3], '10': [29], '13': [40], '14': [43, 44],
    '15': [53], '20': [66, 67], '27': [87, 88], '29': [101, 102],
  };
  const pages = sectionPages[String(lesson.memoNumber).padStart(2, '0')] || [];
  const sectionDiagrams = ARCHIVE_2AM_MEDIA.filter(
    m => !m.relatedLessonId && pages.includes(m.sourcePage)
  ).map(m => ({
    title: m.title,
    imageUrl: m.imageUrl,
    sourcePage: m.sourcePage,
    description: m.description,
  }));
  const enrichedActivities = lesson.anshita.map((act, idx) => {
    const actId = act.sourceActivityId || `${lessonId}_act_${idx + 1}`;
    const linkedMediaDiagrams = ARCHIVE_2AM_MEDIA.filter(
      (m) => m.relatedActivityId === actId
    ).map((m) => ({
      title: m.title,
      imageUrl: m.imageUrl,
      sourcePage: m.sourcePage,
      description: m.description,
    }));

    const linkedExtraTables = ARCHIVE_2AM_EXTRA_TABLES.filter(
      (t) => t.relatedActivityId === actId
    ).map((t) => ({ ...t.table, table_id: t.table.table_id || t.id }));

    const linkedExperiments = ARCHIVE_2AM_EXPERIMENTS.filter(
      (e) => e.relatedActivityId === actId
    ).map((e) => ({
      id: e.id,
      title: e.title,
      goal: e.goal,
      tools: e.tools,
      materials: e.materials,
      steps: e.steps,
      observation: e.observation,
      conclusion: e.conclusion,
      sourcePage: e.trace?.sourcePage,
    }));

    const referenceDiagrams = REFERENCE_MEDIA_2AM
      .filter(m => m.memo === lesson.memoNumber && m.activity === idx)
      .map(m => ({
        title: m.title,
        imageUrl: `/assets/2am_hocine/${m.file}.jpg`,
        description: `مرجع مذكرات 2 متوسط - Hocine Pro، ص ${m.page}`,
      }));

    return {
      ...act,
      sourceActivityId: actId,
      tables: dedupeTables([...(act.tables || []), ...linkedExtraTables]),
      diagrams: dedupeDiagrams([...(act.diagrams || []), ...linkedMediaDiagrams, ...referenceDiagrams]),
      experiments: linkedExperiments.length > 0 ? linkedExperiments : act.experiments,
    };
  });

  const lessonEvalExtraTables = ARCHIVE_2AM_EXTRA_TABLES.filter(
    (t) =>
      t.relatedLessonId === lessonId &&
      !t.relatedActivityId &&
      (t.section === 'taqwim' || t.title.includes('تقويم'))
  ).map((t) => ({ ...t.table, table_id: t.table.table_id || t.id }));

  const lessonEvalDiagrams = ARCHIVE_2AM_MEDIA.filter(
    (m) => m.relatedLessonId === lessonId && m.tags.includes('تقويم')
  ).map((m) => ({
    title: m.title,
    imageUrl: m.imageUrl,
    sourcePage: m.sourcePage,
    description: m.description,
  }));

  return {
    ...lesson,
    anshita: enrichedActivities,
    ma3ayirTaqwim: lesson.ma3ayirTaqwim || (EVALUATION_INDICATORS_2AM[lesson.memoNumber || ''] || []).join('\n'),
    irsaeTables: dedupeTables([...(lesson.irsaeTables || []), ...(REFERENCE_TABLES_2AM[lesson.memoNumber || ''] || [])]),
    diagrams: dedupeDiagrams([...(lesson.diagrams || []), ...sectionDiagrams]),
    taqwimTables: dedupeTables([...(lesson.taqwimTables || []), ...lessonEvalExtraTables]),
    taqwimDiagrams: dedupeDiagrams([...(lesson.taqwimDiagrams || []), ...lessonEvalDiagrams]),
  };
});

const buildLessonTrace = (
  lesson: LessonMemo,
  sourcePage?: number,
  activityNumber?: string
): ArchiveSourceTrace => ({
  sourceFile: ARCHIVE_2AM_SOURCE_META.sourceFile,
  sourceAuthor: ARCHIVE_2AM_SOURCE_META.author,
  sourceSchool: ARCHIVE_2AM_SOURCE_META.school,
  sourcePage: sourcePage ?? lesson.sourcePage ?? 1,
  sourcePageEnd: lesson.sourcePageEnd,
  memoNumber: lesson.memoNumber,
  midan: lesson.midan,
  maqtaTitle: lesson.maqta,
  mawridTitle: lesson.mawrid,
  ta3alomTitle: lesson.ta3alom,
  activityNumber,
});

// استخراج جميع الجداول الرقمية الأصلية داخل المذكرات الـ30 + الجداول المرقمنة من صفحات الـ PDF
const CORE_LESSON_TABLES: ArchivedTableRecord[] = [];
ARCHIVE_2AM_LESSONS.forEach((lesson) => {
  const lessonId = getLessonKey(lesson);
  const basePage = lesson.sourcePage ?? 1;

  (lesson.wadiyaTables || []).forEach((table, idx) => {
    CORE_LESSON_TABLES.push({
      id: table.table_id || `tbl_${lessonId}_wadiya_${idx + 1}`,
      level: '2am',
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
        level: '2am',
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
      level: '2am',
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
      level: '2am',
      title: table.table_title || `جدول التقويم — ${lesson.ta3alom}`,
      table,
      section: 'taqwim',
      memoNumber: lesson.memoNumber,
      relatedLessonId: lessonId,
      sourcePage: lesson.sourcePageEnd ?? basePage,
    });
  });
});

export const ARCHIVE_2AM_TABLES: ArchivedTableRecord[] = (() => {
  const seen = new Set<string>();
  return [...CORE_LESSON_TABLES, ...ARCHIVE_2AM_EXTRA_TABLES].filter((rec) => {
    if (seen.has(rec.id)) return false;
    seen.add(rec.id);
    return true;
  });
})();

// استخراج قاعدة التقويمات الكاملة (30 تقويماً)
export const ARCHIVE_2AM_EVALUATIONS: ArchivedEvaluation[] = ARCHIVE_2AM_LESSONS.map((lesson) => {
  const lessonId = getLessonKey(lesson);
  const evalPage = lesson.sourcePageEnd ?? lesson.sourcePage ?? 1;
  const evalTables = ARCHIVE_2AM_TABLES.filter(
    (t) => t.relatedLessonId === lessonId && t.section === 'taqwim'
  );
  const evalMediaIds = ARCHIVE_2AM_MEDIA.filter(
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
    level: '2am',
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
export const ARCHIVE_2AM_ACTIVITIES: ArchivedActivity[] = ARCHIVE_2AM_LESSONS.flatMap((lesson) => {
  const lessonId = getLessonKey(lesson);
  return lesson.anshita.map((act, idx) => {
    const actId = act.sourceActivityId || `${lessonId}_act_${idx + 1}`;
    const actNum = `نشاط ${String(idx + 1).padStart(2, '0')}`;
    const expIds = ARCHIVE_2AM_EXPERIMENTS.filter(
      (e) => e.relatedActivityId === actId
    ).map((e) => e.id);
    const mediaIds = ARCHIVE_2AM_MEDIA.filter(
      (m) => m.relatedActivityId === actId
    ).map((m) => m.id);
    const tableIds = ARCHIVE_2AM_TABLES.filter(
      (t) => t.relatedActivityId === actId
    ).map((t) => t.id);
    const worksheetIds = ARCHIVE_2AM_WORKSHEETS.filter(
      (w) => w.relatedLessonId === lessonId && w.category === 'ورقة عمل تلميذ'
    ).map((w) => w.id);
    const actSourcePage =
      ARCHIVE_2AM_MEDIA.find((m) => m.relatedActivityId === actId)?.sourcePage ??
      lesson.sourcePage ??
      1;

    return {
      id: actId,
      level: '2am',
      memoNumber: lesson.memoNumber || '',
      lessonId,
      maqtaId: `maqta_2am_${lesson.maqta}`,
      maqtaTitle: lesson.maqta,
      mawridId: lesson.sourceResourceId || `mawrid_2am_${lesson.mawrid}`,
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

export const ARCHIVE_2AM_DB: CurriculumArchiveDatabase = {
  level: '2am',
  sourceTitle: ARCHIVE_2AM_SOURCE_META.sourceTitle,
  sourceFile: ARCHIVE_2AM_SOURCE_META.sourceFile,
  sourcePdfUrl: ARCHIVE_2AM_SOURCE_META.sourcePdfUrl,
  totalPages: ARCHIVE_2AM_SOURCE_META.totalPages,
  author: ARCHIVE_2AM_SOURCE_META.author,
  school: ARCHIVE_2AM_SOURCE_META.school,
  location: ARCHIVE_2AM_SOURCE_META.location,
  lessons: ARCHIVE_2AM_LESSONS,
  activities: ARCHIVE_2AM_ACTIVITIES,
  experiments: ARCHIVE_2AM_EXPERIMENTS,
  media: ARCHIVE_2AM_MEDIA,
  tables: ARCHIVE_2AM_TABLES,
  evaluations: ARCHIVE_2AM_EVALUATIONS,
  worksheets: ARCHIVE_2AM_WORKSHEETS,
  pages: ARCHIVE_2AM_PAGES,
};

export {
  ARCHIVE_2AM_EXPERIMENTS,
  ARCHIVE_2AM_MEDIA,
  ARCHIVE_2AM_EXTRA_TABLES,
  ARCHIVE_2AM_WORKSHEETS,
  ARCHIVE_2AM_PAGES,
  MEMO_2AM_PAGE_RANGES,
  normalizeArabicSearchText,
};

const matchesTokens = (haystack: string, tokens: string[]): boolean => {
  if (tokens.length === 0) return true;
  const norm = normalizeArabicSearchText(haystack);
  return tokens.every((tok) => norm.includes(tok));
};

/** البحث الذكي المجمّع في جميع فئات أرشيف السنة الثانية متوسط */
export const search2AMArchive = (query: string): ArchiveSearchResultGroup => {
  const normQuery = normalizeArabicSearchText(query);
  const tokens = normQuery.split(' ').filter(Boolean);

  if (tokens.length === 0) {
    return {
      lessons: ARCHIVE_2AM_LESSONS,
      activities: ARCHIVE_2AM_ACTIVITIES,
      experiments: ARCHIVE_2AM_EXPERIMENTS,
      media: ARCHIVE_2AM_MEDIA,
      tables: ARCHIVE_2AM_TABLES,
      evaluations: ARCHIVE_2AM_EVALUATIONS,
      worksheets: ARCHIVE_2AM_WORKSHEETS,
    };
  }

  return {
    lessons: ARCHIVE_2AM_LESSONS.filter((l) =>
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
    activities: ARCHIVE_2AM_ACTIVITIES.filter((a) =>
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
    experiments: ARCHIVE_2AM_EXPERIMENTS.filter((e) =>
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
    media: ARCHIVE_2AM_MEDIA.filter((m) =>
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
    tables: ARCHIVE_2AM_TABLES.filter((t) =>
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
    evaluations: ARCHIVE_2AM_EVALUATIONS.filter((ev) =>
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
    worksheets: ARCHIVE_2AM_WORKSHEETS.filter((w) =>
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
export const getMediaFor2AMLesson = (lessonId: string): ArchivedMediaItem[] =>
  ARCHIVE_2AM_MEDIA.filter((m) => m.relatedLessonId === lessonId);

export const getExperimentsFor2AMLesson = (lessonId: string): ArchivedExperiment[] =>
  ARCHIVE_2AM_EXPERIMENTS.filter((e) => e.relatedLessonId === lessonId);

export const getWorksheetsFor2AMLesson = (lessonId: string): ArchivedWorksheet[] =>
  ARCHIVE_2AM_WORKSHEETS.filter((w) => w.relatedLessonId === lessonId);

export const getTablesFor2AMLesson = (lessonId: string): ArchivedTableRecord[] =>
  ARCHIVE_2AM_TABLES.filter((t) => t.relatedLessonId === lessonId);

/** استدعاء حزمة النشاط الكاملة (المذكرة + النشاط + التجارب + الصور + الجداول + التقويم + أوراق العمل) */
export const recall2AMActivityBundle = (
  activityOrLessonId: string
): ActivityRecallBundle | null => {
  let activity = ARCHIVE_2AM_ACTIVITIES.find((a) => a.id === activityOrLessonId);
  let lesson = activity
    ? ARCHIVE_2AM_LESSONS.find((l) => getLessonKey(l) === activity!.lessonId)
    : ARCHIVE_2AM_LESSONS.find((l) => getLessonKey(l) === activityOrLessonId);

  if (!lesson && activityOrLessonId) {
    const normNum = activityOrLessonId.padStart(2, '0');
    lesson = ARCHIVE_2AM_LESSONS.find(
      (l) => l.memoNumber === activityOrLessonId || l.memoNumber === normNum
    );
  }
  if (!lesson) return null;

  const lessonId = getLessonKey(lesson);
  if (!activity) {
    activity = ARCHIVE_2AM_ACTIVITIES.find((a) => a.lessonId === lessonId);
  }
  if (!activity) return null;

  const experiments = ARCHIVE_2AM_EXPERIMENTS.filter(
    (e) => e.relatedActivityId === activity!.id || e.relatedLessonId === lessonId
  );
  const directMedia = ARCHIVE_2AM_MEDIA.filter((m) => m.relatedActivityId === activity!.id);
  const media =
    directMedia.length > 0
      ? directMedia
      : ARCHIVE_2AM_MEDIA.filter((m) => m.relatedLessonId === lessonId);

  const tables = ARCHIVE_2AM_TABLES.filter(
    (t) => t.relatedActivityId === activity!.id || t.relatedLessonId === lessonId
  );
  const evaluations = ARCHIVE_2AM_EVALUATIONS.filter((ev) => ev.relatedLessonId === lessonId);
  const worksheets = ARCHIVE_2AM_WORKSHEETS.filter((w) => w.relatedLessonId === lessonId);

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
