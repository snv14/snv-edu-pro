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
import { ARCHIVE_3AM_EXPERIMENTS } from './experiments3am';
import {
  ARCHIVE_3AM_LESSONS as RAW_ARCHIVE_3AM_LESSONS,
  MEMO_3AM_PAGE_RANGES,
} from './lessonsEnriched3am';
import { ARCHIVE_3AM_MEDIA } from './mediaLibrary3am';
import {
  ARCHIVE_3AM_EXTRA_TABLES,
  ARCHIVE_3AM_PAGES,
  ARCHIVE_3AM_WORKSHEETS,
} from './worksheetsAndAppendices3am';

export const ARCHIVE_3AM_SOURCE_PDF_URL =
  '/assets/aistudio/___________________________b47f8c56.pdf';

export const ARCHIVE_3AM_SOURCE_META = {
  level: '3am' as const,
  sourceTitle: 'مذكرات السنة الثالثة متوسط كاملة — علوم الطبيعة والحياة',
  sourceFile: 'مذكرات السنة الثالثة متوسط كاملة.pdf',
  sourcePdfUrl: ARCHIVE_3AM_SOURCE_PDF_URL,
  totalPages: 101,
  author: '',
  school: '',
  location: '',
  email: '',
};

const getLessonKey = (lesson: LessonMemo): string =>
  lesson.sourceLearningUnitId || `lu_3am_memo_${String(lesson.memoNumber || '00').padStart(2, '0')}`;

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

const SVG_TAQWIM_DIAGRAMS_3AM: Record<
  string,
  Array<{ title: string; svg: string; sourcePage: number; description: string }>
> = {
  lu_3am_memo_15: [
    {
      title: 'مخطط مكونات المنظر الطبيعي (ص 50)',
      sourcePage: 50,
      description: 'مخطط تلخيصي يبرز المكونات الخمسة الأساسية للمنظر الطبيعي.',
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 280" width="680" height="280" direction="rtl" style="font-family: Tajawal, Cairo, Arial, sans-serif; max-width: 100%; height: auto;">
        <rect x="0" y="0" width="680" height="280" rx="14" fill="#fffbeb" stroke="#f59e0b" stroke-width="2"/>
        <text x="340" y="34" text-anchor="middle" font-size="16" font-weight="800" fill="#78350f">المكونات الأساسية للمنظر الطبيعي</text>
        <line x1="340" y1="126" x2="120" y2="92" stroke="#d97706" stroke-width="2.5"/>
        <line x1="340" y1="126" x2="560" y2="92" stroke="#d97706" stroke-width="2.5"/>
        <line x1="340" y1="126" x2="135" y2="215" stroke="#d97706" stroke-width="2.5"/>
        <line x1="340" y1="126" x2="340" y2="225" stroke="#d97706" stroke-width="2.5"/>
        <line x1="340" y1="126" x2="545" y2="215" stroke="#d97706" stroke-width="2.5"/>
        <polygon points="275,92 405,92 435,126 405,160 275,160 245,126" fill="#d97706" stroke="#92400e" stroke-width="2"/>
        <text x="340" y="122" text-anchor="middle" font-size="15" font-weight="800" fill="#ffffff">مكونات</text>
        <text x="340" y="143" text-anchor="middle" font-size="15" font-weight="800" fill="#ffffff">منظر طبيعي</text>
        <rect x="35" y="64" width="160" height="48" rx="10" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
        <text x="115" y="94" text-anchor="middle" font-size="14" font-weight="700" fill="#78350f">التضاريس</text>
        <rect x="485" y="64" width="160" height="48" rx="10" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
        <text x="565" y="94" text-anchor="middle" font-size="14" font-weight="700" fill="#14532d">الغطاء النباتي</text>
        <rect x="45" y="196" width="165" height="48" rx="10" fill="#e0f2fe" stroke="#0284c7" stroke-width="2"/>
        <text x="127" y="226" text-anchor="middle" font-size="14" font-weight="700" fill="#0c4a6e">المجاري المائية</text>
        <rect x="255" y="206" width="170" height="48" rx="10" fill="#f1f5f9" stroke="#475569" stroke-width="2"/>
        <text x="340" y="236" text-anchor="middle" font-size="14" font-weight="700" fill="#0f172a">مكاشف الصخور</text>
        <rect x="468" y="196" width="168" height="48" rx="10" fill="#fce7f3" stroke="#db2777" stroke-width="2"/>
        <text x="552" y="226" text-anchor="middle" font-size="14" font-weight="700" fill="#831843">نشاطات الإنسان</text>
      </svg>`,
    },
  ],
  lu_3am_memo_21: [
    {
      title: 'مخطط تلخيصي للعوامل المؤثرة على تغير منظر طبيعي (ص 68)',
      sourcePage: 68,
      description: 'مخطط يوضح تكامل العوامل المناخية وتدخلات الإنسان في تغير المنظر الطبيعي.',
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 280" width="700" height="280" direction="rtl" style="font-family: Tajawal, Cairo, Arial, sans-serif; max-width: 100%; height: auto;">
        <rect x="0" y="0" width="700" height="280" rx="14" fill="#fffbeb" stroke="#f59e0b" stroke-width="2"/>
        <text x="350" y="34" text-anchor="middle" font-size="16" font-weight="800" fill="#78350f">العوامل المؤثرة على تغير منظر طبيعي</text>
        <line x1="200" y1="98" x2="295" y2="145" stroke="#0284c7" stroke-width="2.5"/>
        <line x1="500" y1="98" x2="405" y2="145" stroke="#d97706" stroke-width="2.5"/>
        <rect x="75" y="56" width="230" height="44" rx="10" fill="#0284c7"/>
        <text x="190" y="84" text-anchor="middle" font-size="14" font-weight="800" fill="#ffffff">عوامل مناخية</text>
        <line x1="115" y1="100" x2="90" y2="195" stroke="#0284c7" stroke-width="2"/>
        <line x1="190" y1="100" x2="190" y2="195" stroke="#0284c7" stroke-width="2"/>
        <line x1="265" y1="100" x2="270" y2="195" stroke="#0284c7" stroke-width="2"/>
        <rect x="35" y="195" width="90" height="42" rx="8" fill="#e0f2fe" stroke="#0284c7" stroke-width="1.8"/>
        <text x="80" y="222" text-anchor="middle" font-size="13" font-weight="700" fill="#0c4a6e">الحرارة</text>
        <rect x="135" y="195" width="90" height="42" rx="8" fill="#e0f2fe" stroke="#0284c7" stroke-width="1.8"/>
        <text x="180" y="222" text-anchor="middle" font-size="13" font-weight="700" fill="#0c4a6e">الرياح</text>
        <rect x="235" y="195" width="90" height="42" rx="8" fill="#e0f2fe" stroke="#0284c7" stroke-width="1.8"/>
        <text x="280" y="222" text-anchor="middle" font-size="13" font-weight="700" fill="#0c4a6e">المياه</text>
        <rect x="395" y="56" width="230" height="44" rx="10" fill="#d97706"/>
        <text x="510" y="84" text-anchor="middle" font-size="14" font-weight="800" fill="#ffffff">تدخلات الإنسان</text>
        <line x1="465" y1="100" x2="455" y2="195" stroke="#d97706" stroke-width="2"/>
        <line x1="555" y1="100" x2="575" y2="195" stroke="#d97706" stroke-width="2"/>
        <rect x="390" y="195" width="120" height="42" rx="8" fill="#fee2e2" stroke="#dc2626" stroke-width="1.8"/>
        <text x="450" y="222" text-anchor="middle" font-size="13" font-weight="700" fill="#7f1d1d">تدخلات سلبية</text>
        <rect x="525" y="195" width="130" height="42" rx="8" fill="#dcfce7" stroke="#16a34a" stroke-width="1.8"/>
        <text x="590" y="222" text-anchor="middle" font-size="13" font-weight="700" fill="#14532d">تدخلات إيجابية</text>
        <rect x="265" y="122" width="170" height="46" rx="12" fill="#92400e"/>
        <text x="350" y="151" text-anchor="middle" font-size="14" font-weight="800" fill="#ffffff">تغير منظر طبيعي</text>
      </svg>`,
    },
  ],
  lu_3am_memo_22: [
    {
      title: 'مخطط الثروات الطبيعية الباطنية في الجزائر (ص 72)',
      sourcePage: 72,
      description: 'تصنيف الموارد الطبيعية الباطنية الرئيسية في الجزائر.',
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 680 230" width="680" height="230" direction="rtl" style="font-family: Tajawal, Cairo, Arial, sans-serif; max-width: 100%; height: auto;">
        <rect x="0" y="0" width="680" height="230" rx="14" fill="#fffbeb" stroke="#f59e0b" stroke-width="2"/>
        <rect x="190" y="24" width="300" height="46" rx="12" fill="#b45309"/>
        <text x="340" y="53" text-anchor="middle" font-size="15" font-weight="800" fill="#ffffff">الثروات الطبيعية الباطنية في الجزائر</text>
        <line x1="340" y1="70" x2="340" y2="100" stroke="#b45309" stroke-width="2.5"/>
        <line x1="95" y1="100" x2="585" y2="100" stroke="#b45309" stroke-width="2.5"/>
        <line x1="95" y1="100" x2="95" y2="128" stroke="#b45309" stroke-width="2"/>
        <line x1="258" y1="100" x2="258" y2="128" stroke="#b45309" stroke-width="2"/>
        <line x1="422" y1="100" x2="422" y2="128" stroke="#b45309" stroke-width="2"/>
        <line x1="585" y1="100" x2="585" y2="128" stroke="#b45309" stroke-width="2"/>
        <rect x="25" y="128" width="140" height="72" rx="10" fill="#e2e8f0" stroke="#475569" stroke-width="2"/>
        <text x="95" y="158" text-anchor="middle" font-size="14" font-weight="800" fill="#0f172a">المعادن</text>
        <text x="95" y="180" text-anchor="middle" font-size="11" fill="#334155">(حديد، فوسفات، ذهب...)</text>
        <rect x="188" y="128" width="140" height="72" rx="10" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
        <text x="258" y="158" text-anchor="middle" font-size="14" font-weight="800" fill="#78350f">المحروقات</text>
        <text x="258" y="180" text-anchor="middle" font-size="11" fill="#78350f">(بترول، غاز طبيعي)</text>
        <rect x="352" y="128" width="140" height="72" rx="10" fill="#e0f2fe" stroke="#0284c7" stroke-width="2"/>
        <text x="422" y="158" text-anchor="middle" font-size="14" font-weight="800" fill="#0c4a6e">المياه الجوفية</text>
        <text x="422" y="180" text-anchor="middle" font-size="11" fill="#075985">(حوض الصحراء الكبرى)</text>
        <rect x="515" y="128" width="145" height="72" rx="10" fill="#ede9fe" stroke="#7c3aed" stroke-width="2"/>
        <text x="587" y="155" text-anchor="middle" font-size="13" font-weight="800" fill="#4c1d95">الموارد المستخرجة</text>
        <text x="587" y="176" text-anchor="middle" font-size="13" font-weight="800" fill="#4c1d95">من المقالع</text>
      </svg>`,
    },
  ],
  lu_3am_memo_28: [
    {
      title: 'مخطط مكونات التربة الحية واللاحية (ص 88)',
      sourcePage: 88,
      description: 'مخطط تصنيفي لمكونات التربة إلى عناصر حية وعناصر لا حية.',
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 225" width="660" height="225" direction="rtl" style="font-family: Tajawal, Cairo, Arial, sans-serif; max-width: 100%; height: auto;">
        <rect x="0" y="0" width="660" height="225" rx="14" fill="#fffbeb" stroke="#f59e0b" stroke-width="2"/>
        <rect x="225" y="20" width="210" height="44" rx="12" fill="#92400e"/>
        <text x="330" y="48" text-anchor="middle" font-size="16" font-weight="800" fill="#ffffff">مكونات التربة</text>
        <line x1="330" y1="64" x2="330" y2="90" stroke="#92400e" stroke-width="2.5"/>
        <line x1="175" y1="90" x2="485" y2="90" stroke="#92400e" stroke-width="2.5"/>
        <line x1="175" y1="90" x2="175" y2="112" stroke="#16a34a" stroke-width="2.5"/>
        <line x1="485" y1="90" x2="485" y2="112" stroke="#0284c7" stroke-width="2.5"/>
        <rect x="40" y="112" width="270" height="88" rx="10" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
        <text x="175" y="140" text-anchor="middle" font-size="15" font-weight="800" fill="#14532d">عناصر حية</text>
        <text x="175" y="165" text-anchor="middle" font-size="12" fill="#166534">كائنات حيوانية ونباتية</text>
        <text x="175" y="185" text-anchor="middle" font-size="12" fill="#166534">وكائنات حية دقيقة (محللة ومهوّية)</text>
        <rect x="350" y="112" width="270" height="88" rx="10" fill="#e0f2fe" stroke="#0284c7" stroke-width="2"/>
        <text x="485" y="140" text-anchor="middle" font-size="15" font-weight="800" fill="#0c4a6e">عناصر لا حية</text>
        <text x="485" y="165" text-anchor="middle" font-size="12" fill="#075985">ماء، أملاح معدنية، هواء</text>
        <text x="485" y="185" text-anchor="middle" font-size="12" fill="#075985">حبيبات التربة (معدنية) وبقايا عضوية</text>
      </svg>`,
    },
  ],
};

export const ARCHIVE_3AM_LESSONS: LessonMemo[] = RAW_ARCHIVE_3AM_LESSONS.map((lesson) => {
  const lessonId = getLessonKey(lesson);
  // The four section covers belong to the first memo of each section.
  const coverPages: Record<string, number> = { '01': 1, '15': 48, '22': 70, '28': 84 };
  const coverPage = coverPages[String(lesson.memoNumber).padStart(2, '0')];
  const sectionCovers = ARCHIVE_3AM_MEDIA.filter(
    m => m.sourcePage === coverPage && m.tags.includes('غلاف')
  ).map(m => ({
    title: m.title,
    imageUrl: m.imageUrl,
    sourcePage: m.sourcePage,
    description: m.description,
  }));
  const enrichedActivities = lesson.anshita.map((act, idx) => {
    const actId = act.sourceActivityId || `${lessonId}_act_${idx + 1}`;
    const linkedMediaDiagrams = ARCHIVE_3AM_MEDIA.filter(
      (m) => m.relatedActivityId === actId
    ).map((m) => ({
      title: m.title,
      imageUrl: m.imageUrl,
      sourcePage: m.sourcePage,
      description: m.description,
    }));

    const linkedExtraTables = ARCHIVE_3AM_EXTRA_TABLES.filter(
      (t) => t.relatedActivityId === actId
    ).map((t) => ({ ...t.table, table_id: t.table.table_id || t.id }));

    const linkedExperiments = ARCHIVE_3AM_EXPERIMENTS.filter(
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

    return {
      ...act,
      sourceActivityId: actId,
      tables: dedupeTables([...(act.tables || []), ...linkedExtraTables]),
      diagrams: dedupeDiagrams([...(act.diagrams || []), ...linkedMediaDiagrams]),
      experiments: linkedExperiments.length > 0 ? linkedExperiments : act.experiments,
    };
  });

  const lessonEvalExtraTables = ARCHIVE_3AM_EXTRA_TABLES.filter(
    (t) =>
      t.relatedLessonId === lessonId &&
      !t.relatedActivityId &&
      (t.section === 'taqwim' || t.title.includes('تقويم'))
  ).map((t) => ({ ...t.table, table_id: t.table.table_id || t.id }));

  const lessonEvalDiagrams = ARCHIVE_3AM_MEDIA.filter(
    (m) => m.relatedLessonId === lessonId && m.tags.includes('تقويم')
  ).map((m) => ({
    title: m.title,
    imageUrl: m.imageUrl,
    sourcePage: m.sourcePage,
    description: m.description,
  }));

  const lessonSvgDiagrams = SVG_TAQWIM_DIAGRAMS_3AM[lessonId] || [];

  return {
    ...lesson,
    anshita: enrichedActivities,
    diagrams: dedupeDiagrams([...(lesson.diagrams || []), ...sectionCovers]),
    taqwimTables: dedupeTables([...(lesson.taqwimTables || []), ...lessonEvalExtraTables]),
    taqwimDiagrams: dedupeDiagrams([
      ...(lesson.taqwimDiagrams || []),
      ...lessonEvalDiagrams,
      ...lessonSvgDiagrams,
    ]),
  };
});

const buildLessonTrace = (
  lesson: LessonMemo,
  sourcePage?: number,
  activityNumber?: string
): ArchiveSourceTrace => ({
  sourceFile: ARCHIVE_3AM_SOURCE_META.sourceFile,
  sourceAuthor: ARCHIVE_3AM_SOURCE_META.author,
  sourceSchool: ARCHIVE_3AM_SOURCE_META.school,
  sourcePage: sourcePage ?? lesson.sourcePage ?? 1,
  sourcePageEnd: lesson.sourcePageEnd,
  memoNumber: lesson.memoNumber,
  midan: lesson.midan,
  maqtaTitle: lesson.maqta,
  mawridTitle: lesson.mawrid,
  ta3alomTitle: lesson.ta3alom,
  activityNumber,
});

// استخراج جميع الجداول الرقمية الأصلية داخل المذكرات الـ32 + الجداول المرقمنة من صفحات الـ PDF
const CORE_LESSON_TABLES: ArchivedTableRecord[] = [];
ARCHIVE_3AM_LESSONS.forEach((lesson) => {
  const lessonId = getLessonKey(lesson);
  const basePage = lesson.sourcePage ?? 1;

  (lesson.wadiyaTables || []).forEach((table, idx) => {
    CORE_LESSON_TABLES.push({
      id: table.table_id || `tbl_${lessonId}_wadiya_${idx + 1}`,
      level: '3am',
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
        level: '3am',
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
      level: '3am',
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
      level: '3am',
      title: table.table_title || `جدول التقويم — ${lesson.ta3alom}`,
      table,
      section: 'taqwim',
      memoNumber: lesson.memoNumber,
      relatedLessonId: lessonId,
      sourcePage: lesson.sourcePageEnd ?? basePage,
    });
  });
});

export const ARCHIVE_3AM_TABLES: ArchivedTableRecord[] = (() => {
  const seen = new Set<string>();
  return [...CORE_LESSON_TABLES, ...ARCHIVE_3AM_EXTRA_TABLES].filter((rec) => {
    if (seen.has(rec.id)) return false;
    seen.add(rec.id);
    return true;
  });
})();

// استخراج قاعدة التقويمات الكاملة (32 تقويماً)
export const ARCHIVE_3AM_EVALUATIONS: ArchivedEvaluation[] = ARCHIVE_3AM_LESSONS.map((lesson) => {
  const lessonId = getLessonKey(lesson);
  const evalPage = lesson.sourcePageEnd ?? lesson.sourcePage ?? 1;
  const evalTables = ARCHIVE_3AM_TABLES.filter(
    (t) => t.relatedLessonId === lessonId && t.section === 'taqwim'
  );
  const evalMediaIds = ARCHIVE_3AM_MEDIA.filter(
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
    level: '3am',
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
export const ARCHIVE_3AM_ACTIVITIES: ArchivedActivity[] = ARCHIVE_3AM_LESSONS.flatMap((lesson) => {
  const lessonId = getLessonKey(lesson);
  return lesson.anshita.map((act, idx) => {
    const actId = act.sourceActivityId || `${lessonId}_act_${idx + 1}`;
    const actNum = `نشاط ${String(idx + 1).padStart(2, '0')}`;
    const expIds = ARCHIVE_3AM_EXPERIMENTS.filter(
      (e) => e.relatedActivityId === actId
    ).map((e) => e.id);
    const mediaIds = ARCHIVE_3AM_MEDIA.filter(
      (m) => m.relatedActivityId === actId
    ).map((m) => m.id);
    const tableIds = ARCHIVE_3AM_TABLES.filter(
      (t) => t.relatedActivityId === actId
    ).map((t) => t.id);
    const worksheetIds = ARCHIVE_3AM_WORKSHEETS.filter(
      (w) => w.relatedLessonId === lessonId && w.category === 'ورقة عمل تلميذ'
    ).map((w) => w.id);
    const actSourcePage =
      ARCHIVE_3AM_MEDIA.find((m) => m.relatedActivityId === actId)?.sourcePage ??
      lesson.sourcePage ??
      1;

    return {
      id: actId,
      level: '3am',
      memoNumber: lesson.memoNumber || '',
      lessonId,
      maqtaId: `maqta_3am_${lesson.maqta}`,
      maqtaTitle: lesson.maqta,
      mawridId: lesson.sourceResourceId || `mawrid_3am_${lesson.mawrid}`,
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

export const ARCHIVE_3AM_DB: CurriculumArchiveDatabase = {
  level: '3am',
  sourceTitle: ARCHIVE_3AM_SOURCE_META.sourceTitle,
  sourceFile: ARCHIVE_3AM_SOURCE_META.sourceFile,
  sourcePdfUrl: ARCHIVE_3AM_SOURCE_META.sourcePdfUrl,
  totalPages: ARCHIVE_3AM_SOURCE_META.totalPages,
  author: ARCHIVE_3AM_SOURCE_META.author,
  school: ARCHIVE_3AM_SOURCE_META.school,
  location: ARCHIVE_3AM_SOURCE_META.location,
  lessons: ARCHIVE_3AM_LESSONS,
  activities: ARCHIVE_3AM_ACTIVITIES,
  experiments: ARCHIVE_3AM_EXPERIMENTS,
  media: ARCHIVE_3AM_MEDIA,
  tables: ARCHIVE_3AM_TABLES,
  evaluations: ARCHIVE_3AM_EVALUATIONS,
  worksheets: ARCHIVE_3AM_WORKSHEETS,
  pages: ARCHIVE_3AM_PAGES,
};

export {
  ARCHIVE_3AM_EXPERIMENTS,
  ARCHIVE_3AM_MEDIA,
  ARCHIVE_3AM_EXTRA_TABLES,
  ARCHIVE_3AM_WORKSHEETS,
  ARCHIVE_3AM_PAGES,
  MEMO_3AM_PAGE_RANGES,
  normalizeArabicSearchText,
};

const matchesTokens = (haystack: string, tokens: string[]): boolean => {
  if (tokens.length === 0) return true;
  const norm = normalizeArabicSearchText(haystack);
  return tokens.every((tok) => norm.includes(tok));
};

/** البحث الذكي المجمّع في جميع فئات أرشيف السنة الثالثة متوسط */
export const search3AMArchive = (query: string): ArchiveSearchResultGroup => {
  const normQuery = normalizeArabicSearchText(query);
  const tokens = normQuery.split(' ').filter(Boolean);

  if (tokens.length === 0) {
    return {
      lessons: ARCHIVE_3AM_LESSONS,
      activities: ARCHIVE_3AM_ACTIVITIES,
      experiments: ARCHIVE_3AM_EXPERIMENTS,
      media: ARCHIVE_3AM_MEDIA,
      tables: ARCHIVE_3AM_TABLES,
      evaluations: ARCHIVE_3AM_EVALUATIONS,
      worksheets: ARCHIVE_3AM_WORKSHEETS,
    };
  }

  return {
    lessons: ARCHIVE_3AM_LESSONS.filter((l) =>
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
    activities: ARCHIVE_3AM_ACTIVITIES.filter((a) =>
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
    experiments: ARCHIVE_3AM_EXPERIMENTS.filter((e) =>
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
    media: ARCHIVE_3AM_MEDIA.filter((m) =>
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
    tables: ARCHIVE_3AM_TABLES.filter((t) =>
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
    evaluations: ARCHIVE_3AM_EVALUATIONS.filter((ev) =>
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
    worksheets: ARCHIVE_3AM_WORKSHEETS.filter((w) =>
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
export const getMediaFor3AMLesson = (lessonId: string): ArchivedMediaItem[] =>
  ARCHIVE_3AM_MEDIA.filter((m) => m.relatedLessonId === lessonId);

export const getExperimentsFor3AMLesson = (lessonId: string): ArchivedExperiment[] =>
  ARCHIVE_3AM_EXPERIMENTS.filter((e) => e.relatedLessonId === lessonId);

export const getWorksheetsFor3AMLesson = (lessonId: string): ArchivedWorksheet[] =>
  ARCHIVE_3AM_WORKSHEETS.filter((w) => w.relatedLessonId === lessonId);

export const getTablesFor3AMLesson = (lessonId: string): ArchivedTableRecord[] =>
  ARCHIVE_3AM_TABLES.filter((t) => t.relatedLessonId === lessonId);

/** استدعاء حزمة النشاط الكاملة (المذكرة + النشاط + التجارب + الصور + الجداول + التقويم + أوراق العمل) */
export const recall3AMActivityBundle = (
  activityOrLessonId: string
): ActivityRecallBundle | null => {
  let activity = ARCHIVE_3AM_ACTIVITIES.find((a) => a.id === activityOrLessonId);
  let lesson = activity
    ? ARCHIVE_3AM_LESSONS.find((l) => getLessonKey(l) === activity!.lessonId)
    : ARCHIVE_3AM_LESSONS.find((l) => getLessonKey(l) === activityOrLessonId);

  if (!lesson && activityOrLessonId) {
    const normNum = activityOrLessonId.padStart(2, '0');
    lesson = ARCHIVE_3AM_LESSONS.find(
      (l) => l.memoNumber === activityOrLessonId || l.memoNumber === normNum
    );
  }
  if (!lesson) return null;

  const lessonId = getLessonKey(lesson);
  if (!activity) {
    activity = ARCHIVE_3AM_ACTIVITIES.find((a) => a.lessonId === lessonId);
  }
  if (!activity) return null;

  const experiments = ARCHIVE_3AM_EXPERIMENTS.filter(
    (e) => e.relatedActivityId === activity!.id || e.relatedLessonId === lessonId
  );
  const directMedia = ARCHIVE_3AM_MEDIA.filter((m) => m.relatedActivityId === activity!.id);
  const media =
    directMedia.length > 0
      ? directMedia
      : ARCHIVE_3AM_MEDIA.filter((m) => m.relatedLessonId === lessonId);

  const tables = ARCHIVE_3AM_TABLES.filter(
    (t) => t.relatedActivityId === activity!.id || t.relatedLessonId === lessonId
  );
  const evaluations = ARCHIVE_3AM_EVALUATIONS.filter((ev) => ev.relatedLessonId === lessonId);
  const worksheets = ARCHIVE_3AM_WORKSHEETS.filter((w) => w.relatedLessonId === lessonId);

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
