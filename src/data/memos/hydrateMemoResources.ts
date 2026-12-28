import type { Activity, ActivityExperiment, LessonMemo, MemoTable } from '../../types';
import type { CurriculumArchiveDatabase } from './archiveSchema';
import { getArchiveLessonKey } from './archiveBuilder';
import { ARCHIVE_2AM_DB } from '../archive2am';
import { ARCHIVE_3AM_DB } from '../archive3am';
import { ARCHIVE_4AM_DB } from '../archive4am';

const archives = { '2am': ARCHIVE_2AM_DB, '3am': ARCHIVE_3AM_DB, '4am': ARCHIVE_4AM_DB };
const normalize = (s: string) => s.trim().replace(/\s+/g, ' ');
const unique = <T,>(items: T[], key: (item: T) => string): T[] => {
  const seen = new Set<string>();
  return items.filter(item => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};
const tableKey = (t: MemoTable) => JSON.stringify([t.headers, t.rows]);
const diagramKey = (d: any) => d.imageUrl || d.svg || d.diagram_svg || d.title || d.diagram_title || '';
const experimentKey = (e: ActivityExperiment) => e.id || e.title;

export function findMemoArchiveLesson(lesson: LessonMemo, archive: CurriculumArchiveDatabase): LessonMemo | undefined {
  if (lesson.level !== archive.level) return undefined;
  const byId = archive.lessons.filter(l =>
    !!lesson.sourceLearningUnitId && l.sourceLearningUnitId === lesson.sourceLearningUnitId);
  const matches = byId.length ? byId : archive.lessons.filter(l =>
    normalize(l.ta3alom) === normalize(lesson.ta3alom));
  return matches.length === 1 ? matches[0] : undefined;
}

/** Join archive resources to the same lesson and activity without changing saved text. */
export function hydrateMemoResources(
  lesson: LessonMemo,
  archive: CurriculumArchiveDatabase,
): LessonMemo {
  if (lesson.level !== archive.level) return lesson;
  const original = findMemoArchiveLesson(lesson, archive);
  if (!original) return lesson;
  const lessonId = getArchiveLessonKey(original);
  const activityIds = new Set<string>();
  const anshita = lesson.anshita.map(activity => {
    const candidates = original.anshita.filter(a =>
      (!!activity.sourceActivityId && a.sourceActivityId === activity.sourceActivityId) ||
      normalize(a.title) === normalize(activity.title));
    if (candidates.length !== 1) return activity;
    const source = candidates[0];
    const index = original.anshita.indexOf(source);
    const id = source.sourceActivityId || `${lessonId}_act_${index + 1}`;
    activityIds.add(id);
    const media = archive.media.filter(m => m.relatedActivityId === id && m.canReuseInMemos);
    const tables = archive.tables.filter(t =>
      t.relatedActivityId === id && (t.section === 'activity' || t.section === 'worksheet'));
    const experiments = archive.experiments.filter(e => e.relatedActivityId === id).map(e => ({
      id: e.id, title: e.title, goal: e.goal, tools: e.tools, materials: e.materials,
      steps: e.steps, observation: e.observation, conclusion: e.conclusion, sourcePage: e.trace.sourcePage,
    }));
    return {
      ...activity,
      diagrams: unique([...(activity.diagrams || []), ...(source.diagrams || []), ...media], diagramKey),
      tables: unique([...(activity.tables || []), ...(source.tables || []), ...tables.map(t => t.table)], tableKey),
      experiments: unique([...(activity.experiments || []), ...(source.experiments || []), ...experiments], experimentKey),
    };
  });
  const lessonMedia = archive.media.filter(m =>
    m.relatedLessonId === lessonId && m.canReuseInMemos &&
    (!m.relatedActivityId || !activityIds.has(m.relatedActivityId)));
  const sectionTables = (section: 'wadiya' | 'irsae' | 'taqwim') =>
    archive.tables.filter(t => t.relatedLessonId === lessonId && !t.relatedActivityId && t.section === section)
      .map(t => t.table);
  const assessmentMedia = lessonMedia.filter(m => m.tags.includes('تقويم'));
  return {
    ...lesson,
    anshita,
    diagrams: unique([...(lesson.diagrams || []), ...lessonMedia.filter(m => !assessmentMedia.includes(m))], diagramKey),
    taqwimDiagrams: unique([...(lesson.taqwimDiagrams || []), ...assessmentMedia], diagramKey),
    wadiyaTables: unique([...(lesson.wadiyaTables || []), ...sectionTables('wadiya')], tableKey),
    irsaeTables: unique([...(lesson.irsaeTables || []), ...sectionTables('irsae')], tableKey),
    taqwimTables: unique([...(lesson.taqwimTables || []), ...sectionTables('taqwim')], tableKey),
    supplementaryTables: unique([
      ...(lesson.supplementaryTables || []),
      ...archive.tables.filter(t => t.relatedLessonId === lessonId && !t.relatedActivityId &&
        (t.section === 'worksheet' || t.section === 'appendix')).map(t => t.table),
    ], tableKey),
  };
}

export function hydrateCurriculumResources(lessons: LessonMemo[]): LessonMemo[] {
  return lessons.map(lesson => lesson.level === '1am'
    ? lesson
    : hydrateMemoResources(lesson, archives[lesson.level] as CurriculumArchiveDatabase));
}
