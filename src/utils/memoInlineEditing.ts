import type { LessonMemo, MemoStageKey } from '../types';

/** Apply edits made directly on the memo to its structured, exportable data. */
export function applyMemoTextEdit(lesson: LessonMemo, path: string, value: string): LessonMemo {
  const parts = path.split('.');
  if (parts[0] === 'anshita' && parts.length === 3) {
    const index = Number(parts[1]), key = parts[2];
    if (!['title', 'asila', 'ajwiba', 'zaman', 'mola7adha'].includes(key)) return lesson;
    return { ...lesson, anshita: lesson.anshita.map((a, i) => i === index ? { ...a, [key]: value } : a) };
  }
  if ((parts[0] === 'ustadhNashat' || parts[0] === 'mutaalimNashat') && parts.length === 2) {
    if (!['inilitaq', 'taqasi', 'irsae', 'taqwim'].includes(parts[1])) return lesson;
    return { ...lesson, [parts[0]]: { ...lesson[parts[0]], [parts[1]]: value } };
  }
  if (parts[0] === 'memoLayout' && parts.length === 3 && ['intro', 'problem', 'activities', 'irsae', 'assessment', 'note'].includes(parts[1])
    && ['label', 'duration'].includes(parts[2])) {
    const key = parts[1] as MemoStageKey;
    return { ...lesson, memoLayout: { ...lesson.memoLayout, [key]: { ...lesson.memoLayout?.[key], [parts[2]]: value } } };
  }
  if (parts[0] === 'customSections' && parts.length === 3 && ['title', 'text'].includes(parts[2])) {
    return { ...lesson, customSections: lesson.customSections?.map((s, i) => i === Number(parts[1]) ? { ...s, [parts[2]]: value } : s) };
  }
  const fields = ['memoDate', 'memoNumber', 'midan', 'maqta', 'mawrid', 'ta3alom', 'kafaaKhitamiya',
    'modarajKafaa', 'markaba', 'marifa', 'manhaji', 'ahdafMaarifiya', 'ahdafManhajiya', 'ahdafQiyam',
    'ma3ayirTaqwim', 'moashiratTaqwim', 'mostalahat', 'wasail', 'wadiya', 'moshkila', 'faradiyat',
    'irsae', 'taqwim', 'memoNote', 'studentProblem', 'studentHypotheses'];
  if (parts.length !== 1 || !fields.includes(path)) return lesson;
  return { ...lesson, [path]: value };
}

export interface MemoDiagram { title?: string; svg?: string; imageUrl?: string; sourcePage?: number; description?: string }
export type DiagramLocation = { kind: 'lesson' | 'assessment' | 'activity' | 'section'; index?: number };
/** Replace or remove one illustration while keeping the remaining memo data intact. */
export function updateMemoDiagram(lesson: LessonMemo, location: DiagramLocation, index: number, replacement: MemoDiagram | null): LessonMemo {
  const update = (items: MemoDiagram[]) => items.flatMap((d, i) => i === index ? replacement ? [replacement] : [] : [d]);
  if (location.kind === 'activity') {
    const selected = lesson.anshita[location.index ?? -1]?.diagrams?.[index];
    const identity = (d: any) => d?.imageUrl || d?.svg || d?.diagram_svg || d?.title || d?.diagram_title;
    const key = identity(selected);
    // A source illustration may also be listed at lesson level. Remove that
    // duplicate so deleting it does not make it reappear below the table.
    return { ...lesson,
      diagrams: key ? lesson.diagrams?.filter(d => identity(d) !== key) : lesson.diagrams,
      ...(key && lesson.diagramSvg === key ? { diagramSvg: undefined } : {}),
      ...(key && typeof lesson.diagram === 'object' && identity(lesson.diagram) === key ? { diagram: undefined } : {}),
      anshita: lesson.anshita.map((a, i) => i === location.index ? { ...a, diagrams: update(a.diagrams || []) } : a) };
  }
  if (location.kind === 'section') return { ...lesson, customSections: lesson.customSections?.map((s, i) =>
    i === location.index ? { ...s, diagrams: update(s.diagrams || []) } : s) };
  if (location.kind === 'assessment') return { ...lesson, taqwimDiagrams: update(lesson.taqwimDiagrams || []) };
  const existing = lesson.diagrams?.length ? lesson.diagrams : lesson.diagramSvg
    ? [{ title: lesson.diagramTitle, svg: lesson.diagramSvg, description: lesson.diagramDescription }]
    : typeof lesson.diagram === 'object' && lesson.diagram ? [lesson.diagram] : [];
  return { ...lesson, diagrams: update(existing), diagramSvg: undefined, diagram: undefined };
}
