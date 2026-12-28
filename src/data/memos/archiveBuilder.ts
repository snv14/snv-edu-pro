import type { LessonMemo } from '../../types';
import type {
  ActivityRecallBundle,
  ArchiveSearchResultGroup,
  ArchiveSourceTrace,
  ArchivedActivity,
  ArchivedEvaluation,
  ArchivedExperiment,
  ArchivedMediaItem,
  ArchivedPageRecord,
  ArchivedTableRecord,
  ArchivedWorksheet,
  CurriculumArchiveDatabase,
  CurriculumLevel,
} from './archiveSchema';

/**
 * باني أرشيف المحتوى المصدري الموحّد.
 *
 * يستخرج من قاعدة مذكرات أي سنة (LessonMemo[]) نفس البنية الغنية التي يعتمدها
 * أرشيف السنة الأولى متوسط حرفياً: الأنشطة المترابطة بالمعرفات، الجداول الرقمية
 * لكل مقطع من المقاطع (الوضعية / الأنشطة / الإرساء / التقويم)، والتقويمات مع
 * الحل المرجعي.
 *
 * لا يُختلق أي نقص: ما لا يتوفر في المصدر (تجارب مخبرية مستخرجة، صور مرفقة،
 * فهرس صفحات حرفي) يُمرَّر فارغاً عبر `extras` ولا يُولَّد عشوائياً.
 */

export interface ArchiveSourceInput {
  level: CurriculumLevel;
  sourceTitle: string;
  sourceFile: string;
  /** رابط PDF محلي؛ سلسلة فارغة عندما لا يتوفر ملف PDF حرفي لهذه السنة. */
  sourcePdfUrl: string;
  /** عدد الصفحات في المصدر الحرفي؛ 0 عندما لا يوجد مصدر PDF متاح في المستودع. */
  totalPages: number;
  author?: string;
  school?: string;
  location?: string;
}

export interface ArchiveExtras {
  experiments?: ArchivedExperiment[];
  media?: ArchivedMediaItem[];
  extraTables?: ArchivedTableRecord[];
  worksheets?: ArchivedWorksheet[];
  pages?: ArchivedPageRecord[];
}

export const getArchiveLessonKey = (lesson: LessonMemo): string =>
  lesson.sourceLearningUnitId || `lu_${lesson.level}_memo_${lesson.memoNumber || '00'}`;

const buildLessonTrace = (
  source: ArchiveSourceInput,
  lesson: LessonMemo,
  sourcePage?: number,
  activityNumber?: string,
): ArchiveSourceTrace => ({
  sourceFile: source.sourceFile,
  sourceAuthor: source.author ?? '',
  sourceSchool: source.school ?? '',
  sourcePage: sourcePage ?? lesson.sourcePage ?? 0,
  sourcePageEnd: lesson.sourcePageEnd,
  memoNumber: lesson.memoNumber,
  midan: lesson.midan,
  maqtaTitle: lesson.maqta,
  mawridTitle: lesson.mawrid,
  ta3alomTitle: lesson.ta3alom,
  activityNumber,
});

/** استخراج كل الجداول الرقمية المهيكلة من المذكرات + الجداول الإضافية الممررة. */
export function buildArchiveTables(
  source: ArchiveSourceInput,
  lessons: LessonMemo[],
  extraTables: ArchivedTableRecord[] = [],
): ArchivedTableRecord[] {
  const core: ArchivedTableRecord[] = [];
  for (const lesson of lessons) {
    const lessonId = getArchiveLessonKey(lesson);
    const basePage = lesson.sourcePage ?? 0;

    (lesson.wadiyaTables || []).forEach((table, idx) => {
      core.push({
        id: table.table_id || `tbl_${lessonId}_wadiya_${idx + 1}`,
        level: source.level,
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
        core.push({
          id: table.table_id || `tbl_${actId}_${idx + 1}`,
          level: source.level,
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
      core.push({
        id: table.table_id || `tbl_${lessonId}_irsae_${idx + 1}`,
        level: source.level,
        title: table.table_title || `جدول الإرساء — ${lesson.ta3alom}`,
        table,
        section: 'irsae',
        memoNumber: lesson.memoNumber,
        relatedLessonId: lessonId,
        sourcePage: lesson.sourcePageEnd ?? basePage,
      });
    });

    (lesson.taqwimTables || []).forEach((table, idx) => {
      core.push({
        id: table.table_id || `tbl_${lessonId}_taqwim_${idx + 1}`,
        level: source.level,
        title: table.table_title || `جدول التقويم — ${lesson.ta3alom}`,
        table,
        section: 'taqwim',
        memoNumber: lesson.memoNumber,
        relatedLessonId: lessonId,
        sourcePage: lesson.sourcePageEnd ?? basePage,
      });
    });
  }
  return [...core, ...extraTables];
}

function buildEvaluations(
  source: ArchiveSourceInput,
  lessons: LessonMemo[],
  tables: ArchivedTableRecord[],
  media: ArchivedMediaItem[],
): ArchivedEvaluation[] {
  return lessons.map((lesson) => {
    const lessonId = getArchiveLessonKey(lesson);
    const evalPage = lesson.sourcePageEnd ?? lesson.sourcePage ?? 0;
    const evalTables = tables.filter(
      (t) => t.relatedLessonId === lessonId && t.section === 'taqwim',
    );
    const evalMediaIds = media
      .filter(
        (m) =>
          m.relatedLessonId === lessonId &&
          (m.tags.includes('تقويم') || (evalPage > 0 && m.sourcePage === evalPage)),
      )
      .map((m) => m.id);

    // الحل المرجعي: من جداول التقويم إن وجدت، وإلا نص الإرساء كما ورد في المصدر.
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
      level: source.level,
      memoNumber: lesson.memoNumber || '',
      title: `تقويم المورد — مذكرة ${lesson.memoNumber}: ${lesson.ta3alom}`,
      prompt: lesson.taqwim || '',
      modelAnswer: modelAnswerParts.join('\n\n'),
      tableIds: evalTables.map((t) => t.id),
      mediaIds: evalMediaIds,
      relatedLessonId: lessonId,
      relatedActivityIds: lesson.anshita.map(
        (a, idx) => a.sourceActivityId || `${lessonId}_act_${idx + 1}`,
      ),
      sourcePage: evalPage,
      trace: buildLessonTrace(source, lesson, evalPage),
    };
  });
}

function buildActivities(
  source: ArchiveSourceInput,
  lessons: LessonMemo[],
  experiments: ArchivedExperiment[],
  media: ArchivedMediaItem[],
  tables: ArchivedTableRecord[],
  worksheets: ArchivedWorksheet[],
): ArchivedActivity[] {
  return lessons.flatMap((lesson) => {
    const lessonId = getArchiveLessonKey(lesson);
    return lesson.anshita.map((act, idx) => {
      const actId = act.sourceActivityId || `${lessonId}_act_${idx + 1}`;
      const actNum = `نشاط ${String(idx + 1).padStart(2, '0')}`;
      const expIds = experiments.filter((e) => e.relatedActivityId === actId).map((e) => e.id);
      const mediaIds = media.filter((m) => m.relatedActivityId === actId).map((m) => m.id);
      const tableIds = tables.filter((t) => t.relatedActivityId === actId).map((t) => t.id);
      const worksheetIds = worksheets
        .filter((w) => w.relatedLessonId === lessonId && w.category === 'ورقة عمل تلميذ')
        .map((w) => w.id);
      const actSourcePage =
        media.find((m) => m.relatedActivityId === actId)?.sourcePage ?? lesson.sourcePage ?? 0;

      return {
        id: actId,
        level: source.level,
        memoNumber: lesson.memoNumber || '',
        lessonId,
        maqtaId: `maqta_${lesson.maqta}`,
        maqtaTitle: lesson.maqta,
        mawridId: lesson.sourceResourceId || `mawrid_${lesson.mawrid}`,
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
        trace: buildLessonTrace(source, lesson, actSourcePage, actNum),
      };
    });
  });
}

/** بناء قاعدة أرشيف موحدة لأي مستوى انطلاقاً من مذكراته الرسمية. */
export function buildCurriculumArchive(
  source: ArchiveSourceInput,
  lessons: LessonMemo[],
  extras: ArchiveExtras = {},
): CurriculumArchiveDatabase {
  const experiments = extras.experiments ?? [];
  const media = extras.media ?? [];
  const worksheets = extras.worksheets ?? [];
  const tables = buildArchiveTables(source, lessons, extras.extraTables ?? []);
  const evaluations = buildEvaluations(source, lessons, tables, media);
  const activities = buildActivities(source, lessons, experiments, media, tables, worksheets);

  return {
    level: source.level,
    sourceTitle: source.sourceTitle,
    sourceFile: source.sourceFile,
    sourcePdfUrl: source.sourcePdfUrl,
    totalPages: source.totalPages,
    author: source.author ?? '',
    school: source.school ?? '',
    location: source.location ?? '',
    lessons,
    activities,
    experiments,
    media,
    tables,
    evaluations,
    worksheets,
    pages: extras.pages ?? [],
  };
}

// ─── تطبيع النص العربي للبحث الذكي ───────────────────────────────────────────
export const normalizeArchiveSearchText = (text: string): string =>
  (text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();

const matchesTokens = (haystack: string, tokens: string[]): boolean => {
  if (tokens.length === 0) return true;
  const norm = normalizeArchiveSearchText(haystack);
  return tokens.every((tok) => norm.includes(tok));
};

/** البحث الذكي المجمّع في جميع فئات أرشيف أي مستوى. */
export const searchArchive = (
  db: CurriculumArchiveDatabase,
  query: string,
): ArchiveSearchResultGroup => {
  const normQuery = normalizeArchiveSearchText(query);
  const tokens = normQuery.split(' ').filter(Boolean);

  if (tokens.length === 0) {
    return {
      lessons: db.lessons,
      activities: db.activities,
      experiments: db.experiments,
      media: db.media,
      tables: db.tables,
      evaluations: db.evaluations,
      worksheets: db.worksheets,
    };
  }

  return {
    lessons: db.lessons.filter((l) =>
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
          l.anshita.map((a) => `${a.title} ${a.asila || ''} ${a.ajwiba || ''}`).join(' '),
        ].join(' '),
        tokens,
      ),
    ),
    activities: db.activities.filter((a) =>
      matchesTokens(
        [
          a.memoNumber,
          a.maqtaTitle,
          a.mawridTitle,
          a.ta3alom,
          a.title,
          a.instructions,
          a.answersAndConclusions,
        ].join(' '),
        tokens,
      ),
    ),
    experiments: db.experiments.filter((e) =>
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
        ].join(' '),
        tokens,
      ),
    ),
    media: db.media.filter((m) =>
      matchesTokens(
        [
          m.memoNumber || '',
          m.title,
          m.mediaType,
          m.description,
          m.tags.join(' '),
          m.sourcePage > 0 ? `ص ${m.sourcePage}` : '',
        ].join(' '),
        tokens,
      ),
    ),
    tables: db.tables.filter((t) =>
      matchesTokens(
        [
          t.memoNumber || '',
          t.title,
          t.table.table_title || '',
          t.table.headers.join(' '),
          t.table.rows.flat().join(' '),
        ].join(' '),
        tokens,
      ),
    ),
    evaluations: db.evaluations.filter((ev) =>
      matchesTokens(
        [
          ev.memoNumber,
          ev.title,
          ev.prompt,
          ev.modelAnswer,
          ev.trace.maqtaTitle,
          ev.trace.ta3alomTitle,
        ].join(' '),
        tokens,
      ),
    ),
    worksheets: db.worksheets.filter((w) =>
      matchesTokens(
        [w.memoNumber || '', w.title, w.category, w.content, w.instructions.join(' ')].join(' '),
        tokens,
      ),
    ),
  };
};

// ─── دوال الاستدعاء المترابط للمذكرات والدفتر اليومي ────────────────────────
export const getLessonMediaForDb = (
  db: CurriculumArchiveDatabase,
  lessonId: string,
): ArchivedMediaItem[] => db.media.filter((m) => m.relatedLessonId === lessonId);

export const getLessonExperimentsForDb = (
  db: CurriculumArchiveDatabase,
  lessonId: string,
): ArchivedExperiment[] => db.experiments.filter((e) => e.relatedLessonId === lessonId);

export const getLessonWorksheetsForDb = (
  db: CurriculumArchiveDatabase,
  lessonId: string,
): ArchivedWorksheet[] => db.worksheets.filter((w) => w.relatedLessonId === lessonId);

export const getLessonTablesForDb = (
  db: CurriculumArchiveDatabase,
  lessonId: string,
): ArchivedTableRecord[] => db.tables.filter((t) => t.relatedLessonId === lessonId);

/** استدعاء حزمة النشاط الكاملة (المذكرة + النشاط + التجارب + الصور + الجداول + التقويم + أوراق العمل) */
export const recallArchiveBundle = (
  db: CurriculumArchiveDatabase,
  activityOrLessonId: string,
): ActivityRecallBundle | null => {
  let activity = db.activities.find((a) => a.id === activityOrLessonId);
  let lesson = activity
    ? db.lessons.find((l) => getArchiveLessonKey(l) === activity!.lessonId)
    : db.lessons.find((l) => getArchiveLessonKey(l) === activityOrLessonId);

  if (!lesson && activityOrLessonId) {
    lesson = db.lessons.find((l) => l.memoNumber === activityOrLessonId);
  }
  if (!lesson) return null;

  const lessonId = getArchiveLessonKey(lesson);
  if (!activity) {
    activity = db.activities.find((a) => a.lessonId === lessonId);
  }
  if (!activity) return null;

  const experiments = db.experiments.filter(
    (e) => e.relatedActivityId === activity!.id || e.relatedLessonId === lessonId,
  );
  const directMedia = db.media.filter((m) => m.relatedActivityId === activity!.id);
  const media =
    directMedia.length > 0 ? directMedia : db.media.filter((m) => m.relatedLessonId === lessonId);

  const tables = db.tables.filter(
    (t) => t.relatedActivityId === activity!.id || t.relatedLessonId === lessonId,
  );
  const evaluations = db.evaluations.filter((ev) => ev.relatedLessonId === lessonId);
  const worksheets = db.worksheets.filter((w) => w.relatedLessonId === lessonId);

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

// ─── تجميع الرسوم والمخططات (SVG) الموزعة عبر المذكرات والأنشطة ─────────────
export interface ArchiveDiagramRecord {
  id: string;
  title: string;
  svg?: string;
  imageUrl?: string;
  description?: string;
  memoNumber?: string;
  maqta?: string;
  lessonId: string;
}

const diagramField = (raw: unknown, keys: string[]): string | undefined => {
  if (!raw || typeof raw !== 'object') return undefined;
  const record = raw as Record<string, unknown>;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return undefined;
};

/** تجميع كل الرسوم والمخططات الفريدة داخل مذكرات السنة (دون تكرار نفس الرسم). */
export function collectLessonDiagrams(lesson: LessonMemo): ArchiveDiagramRecord[] {
  const lessonId = getArchiveLessonKey(lesson);
  const out: ArchiveDiagramRecord[] = [];
  const seen = new Set<string>();
  let n = 0;
  const push = (raw: unknown, fallbackTitle: string) => {
    if (!raw || typeof raw !== 'object') {
      if (typeof raw === 'string' && raw.trim()) raw = { svg: raw };
      else return;
    }
    const svg = diagramField(raw, ['svg', 'diagram_svg']);
    const imageUrl = diagramField(raw, ['imageUrl', 'image_url', 'url', 'src']);
    if (!svg && !imageUrl) return;
    const key = svg || imageUrl!;
    if (seen.has(key)) return;
    seen.add(key);
    n += 1;
    const title =
      diagramField(raw, ['title', 'diagram_title', 'name']) || fallbackTitle || `رسم تخطيطي ${n}`;
    const description = diagramField(raw, ['description', 'diagram_description']);
    out.push({
      id: `diag_${lessonId}_${n}`,
      title,
      svg,
      imageUrl,
      description,
      memoNumber: lesson.memoNumber,
      maqta: lesson.maqta,
      lessonId,
    });
  };

  for (const diagram of lesson.diagrams ?? []) push(diagram, lesson.ta3alom);
  if (lesson.diagramSvg) {
    push(
      { svg: lesson.diagramSvg, title: lesson.diagramTitle, description: lesson.diagramDescription },
      lesson.ta3alom,
    );
  }
  push(lesson.diagram, lesson.ta3alom);
  for (const activity of lesson.anshita) {
    for (const diagram of activity.diagrams ?? []) {
      push(diagram, activity.title || lesson.ta3alom);
    }
  }
  return out;
}
