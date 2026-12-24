/**
 * Shared, deterministic renderer for a daily-logbook lesson.
 *
 * The notebook preview, Word/PDF exports and the printable booklet must all use
 * the same field list.  In particular, free text is an additional activity,
 * not an instruction to discard the structured lesson fields.
 */
export interface LogbookLessonContentRow {
  content?: string;
  manualContent?: string;
  midan?: string;
  maqta?: string;
  mawrid?: string;
  ta3alom?: string;
  moshkila?: string;
  activitiesList?: string[];
  wasail?: string;
  irsaaText?: string;
  taqwim?: string;
  evaluationItems?: string[];
  evaluationResult?: string;
  correctionElements?: string[];
  homework?: string;
  lessonType?: string;
}

/** Whether inline editing would overwrite structured fields rather than free text. */
export function hasStructuredLogbookContent(row: LogbookLessonContentRow): boolean {
  return Boolean(
    row.midan || row.maqta || row.mawrid || row.ta3alom || row.moshkila ||
    row.activitiesList?.length || row.wasail || row.irsaaText || row.taqwim ||
    row.evaluationItems?.length || row.evaluationResult || row.correctionElements?.length ||
    row.homework || row.lessonType === 'correction'
  );
}

const clean = (value: unknown): string => String(value ?? '').trim();

const unique = (values: unknown[]): string[] =>
  Array.from(new Set(values.map(clean).filter(Boolean)));

/**
 * Build the rich-text source consumed by the existing semantic HTML/DOCX
 * renderers.  Labels deliberately remain `<u>…</u>` so the handwriting and
 * Word exporters can style them in the same way as the old notebook.
 */
export function buildLogbookLessonContent(
  row: LogbookLessonContentRow,
  previous?: LogbookLessonContentRow,
): string {
  const content = clean(row.manualContent || row.content);
  const activities = unique(row.activitiesList || []);
  const evaluationItems = unique(row.evaluationItems || []);
  const correctionElements = unique(row.correctionElements || []);
  const evaluationResult = clean(row.evaluationResult);
  const homework = clean(row.homework);
  const isCorrection = row.lessonType === 'correction';
  // Annual exam/assessment rows can still carry a full curriculum hierarchy.
  // Only genuinely non-curriculum statuses bypass the hierarchy renderer.
  const isSpecial = !!row.lessonType && !isCorrection && (
    row.lessonType === 'health' || row.lessonType === 'holiday' ||
    row.lessonType === 'opening' || row.lessonType === 'introductory' ||
    row.lessonType === 'remediation' ||
    (row.lessonType === 'assessment' && !row.midan && !row.maqta && !row.mawrid && !row.ta3alom)
  );

  // Older versions saved the complete rendered cell as manualContent.  Keep
  // that teacher-edited text, but do not print the same structured fields a
  // second time.  Missing fields are still restored from the source row.
  const manualText = clean(row.manualContent);
  const renderedLabels = [
    'الميدان', 'المقطع', 'المورد التعلمي', 'تعلم المورد', 'المشكلة المطروحة',
    'الوسائل', 'الأنشطة', 'النشاط المنجز', 'إرساء المورد', 'التقويم',
    'عناصر التصحيح', 'نتيجة التقويم', 'الواجب المنزلي',
  ];
  const hasRenderedLabel = (label: string) => manualText.includes(`${label}:`);
  if (manualText && hasStructuredLogbookContent(row) && renderedLabels.some(hasRenderedLabel)) {
    const legacyText = manualText.split('\n').map((line) => {
      const match = line.match(/^(\s*)([^:\n]+):/);
      const label = match?.[2].trim();
      return match && label && renderedLabels.includes(label)
        ? `${match[1]}<u>${label}:</u>${line.slice(match[0].length)}`
        : line;
    }).join('\n');
    const legacyParts = [legacyText];
    const addMissing = (label: string, value: unknown) => {
      const text = clean(value);
      if (!hasRenderedLabel(label) && text) legacyParts.push(`<u>${label}:</u> ${text}`);
    };
    addMissing('الميدان', row.midan);
    addMissing('المقطع', row.maqta);
    addMissing('المورد التعلمي', row.mawrid);
    addMissing('تعلم المورد', row.ta3alom);
    addMissing('المشكلة المطروحة', row.moshkila);
    addMissing('الوسائل', row.wasail);
    if (!hasRenderedLabel('الأنشطة') && !hasRenderedLabel('النشاط المنجز')) {
      const rawContent = clean(row.content);
      const legacyActivities = unique([
        ...activities,
        rawContent && rawContent !== manualText ? rawContent : '',
      ]);
      if (legacyActivities.length) legacyParts.push(`<u>الأنشطة:</u> ${legacyActivities.join(' + ')}`);
    }
    addMissing('إرساء المورد', row.irsaaText);
    if (!hasRenderedLabel('التقويم')) {
      const assessment = unique([row.taqwim, ...evaluationItems]);
      if (assessment.length) legacyParts.push(`<u>التقويم:</u> ${assessment.join(' + ')}`);
    }
    addMissing('عناصر التصحيح', correctionElements.join(' + '));
    addMissing('نتيجة التقويم', evaluationResult);
    addMissing('الواجب المنزلي', homework);
    return legacyParts.join('\n');
  }

  const parts: string[] = [];
  const seen = new Set<string>();

  const addLine = (label: string, value: unknown) => {
    const text = clean(value);
    if (!text) return;
    const line = `<u>${label}:</u> ${text}`;
    if (seen.has(line)) return;
    seen.add(line);
    parts.push(line);
  };

  const addEvaluation = () => {
    // Keep one label when both the annual-plan assessment and the teacher's
    // selected evaluation elements are present.
    const assessment = unique([row.taqwim, ...evaluationItems]);
    if (assessment.length) addLine('التقويم', assessment.join(' + '));
  };

  const addCorrectionAndFollowUp = () => {
    if (correctionElements.length) addLine('عناصر التصحيح', correctionElements.join(' + '));
    if (evaluationResult) addLine('نتيجة التقويم', evaluationResult);
    addEvaluation();
    if (homework) addLine('الواجب المنزلي', homework);
  };

  if (isCorrection) {
    if (correctionElements.length) addLine('عناصر التصحيح', correctionElements.join(' + '));
    // `content` is the free-form account of what actually happened.  It is
    // retained even when correctionElements were also selected.
    const correctionSummary = correctionElements.join(' + ');
    if (content && content !== correctionSummary && !correctionElements.includes(content)) addLine('النشاط المنجز', content);
    if (evaluationResult) addLine('نتيجة التقويم', evaluationResult);
    addEvaluation();
    if (homework) addLine('الواجب المنزلي', homework);
    return parts.join('\n');
  }

  if (isSpecial) {
    // Special statuses (absence, exam, holiday, …) have no curriculum
    // hierarchy, but any optional follow-up fields must still survive.
    if (content) parts.push(content);
    addCorrectionAndFollowUp();
    return parts.join('\n');
  }

  const currentMidan = clean(row.midan);
  const previousMidan = clean(previous?.midan);
  const currentMaqta = clean(row.maqta);
  const previousMaqta = clean(previous?.maqta);
  const currentMawrid = clean(row.mawrid);
  const previousMawrid = clean(previous?.mawrid);
  const currentTa3alom = clean(row.ta3alom);
  const previousTa3alom = clean(previous?.ta3alom);
  const isNewMidan = !!currentMidan && (!previous || !previousMidan || previousMidan !== currentMidan);
  const isNewMaqta = !!currentMaqta && (isNewMidan || !previous || !previousMaqta || previousMaqta !== currentMaqta);
  const isNewMawrid = !!currentMawrid && (isNewMaqta || !previous || !previousMawrid || previousMawrid !== currentMawrid);
  const isNewTa3alom = !!currentTa3alom && (isNewMawrid || !previous || !previousTa3alom || previousTa3alom !== currentTa3alom);

  if (isNewMidan) addLine('الميدان', currentMidan);
  if (isNewMaqta) addLine('المقطع', currentMaqta);
  // Resource and learning outcome identify the source lesson and are shown
  // for every session, rather than being hidden as repeated hierarchy.
  if (currentMawrid) addLine('المورد التعلمي', currentMawrid);
  if (currentTa3alom) addLine('تعلم المورد', currentTa3alom);
  if (row.moshkila && (isNewTa3alom || !previous)) addLine('المشكلة المطروحة', row.moshkila);
  if (row.wasail) addLine('الوسائل', row.wasail);

  // Remove a hierarchy line accidentally pasted into an activity, while
  // preserving genuine activity text and free-form manual content.
  const stripRepeatedHierarchy = (text: string) =>
    clean(text)
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => {
        if (!line) return false;
        if (currentMawrid && line === currentMawrid) return false;
        if (currentMaqta && line === currentMaqta) return false;
        if (currentMidan && [currentMidan, `الميدان الأول: ${currentMidan}`, `الميدان الثاني: ${currentMidan}`].includes(line)) return false;
        return true;
      })
      .join('\n');

  const activityValues = unique([...activities, content].map(stripRepeatedHierarchy).filter(Boolean));
  if (activityValues.length) addLine('الأنشطة', activityValues.join(' + '));

  const irsaa = clean(row.irsaaText);
  if (irsaa) addLine('إرساء المورد', irsaa === 'إرساء المورد' ? 'تثبيت وبناء المفهوم الأساسي للمورد' : irsaa);
  addEvaluation();
  if (correctionElements.length) addLine('عناصر التصحيح', correctionElements.join(' + '));
  if (evaluationResult) addLine('نتيجة التقويم', evaluationResult);
  if (homework) addLine('الواجب المنزلي', homework);

  return parts.join('\n');
}
