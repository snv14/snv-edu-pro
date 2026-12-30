import type { HolidayEntry, LogEntry, TimetableGridRow } from '../components/DailyLogbook';
import {
  OFFICIAL_1AM_DISTRIBUTION, OFFICIAL_2AM_DISTRIBUTION,
  OFFICIAL_3AM_DISTRIBUTION, OFFICIAL_4AM_DISTRIBUTION,
  type OfficialAnnualDistributionRow,
} from '../data/curriculum/officialAnnualDistributionData';
import { ANNUAL_STORAGE_KEY, getDefaultCalendarSettings, recalculateDistributionRows, alignToSunday, type SchoolCalendarSettings } from './annualDistributionDateUtils';
import { annualDistributionVersion } from './annualDistributionMigration';
import { detectLevelFromSection, extractGroupInfo, formatDateToIsoString, getLogbookPeriodEnd, isValidTimetablePeriod } from './dailyLogbookGenerator';
import { LOGBOOK_PROGRESSIONS, type PedagogicalUnitRecord } from '../data/logbook';
import { readJournalStore } from '../dailybook/store';

export type AnnualLevel = '1am' | '2am' | '3am' | '4am';
export const ANNUAL_LEVELS: AnnualLevel[] = ['1am', '2am', '3am', '4am'];
const DEFAULT_ROWS: Record<AnnualLevel, OfficialAnnualDistributionRow[]> = {
  '1am': OFFICIAL_1AM_DISTRIBUTION, '2am': OFFICIAL_2AM_DISTRIBUTION,
  '3am': OFFICIAL_3AM_DISTRIBUTION, '4am': OFFICIAL_4AM_DISTRIBUTION,
};
export interface AnnualPlan {
  rows: Record<AnnualLevel, OfficialAnnualDistributionRow[]>;
  settings: SchoolCalendarSettings;
  settingsByLevel: Record<AnnualLevel, SchoolCalendarSettings>;
}

/** Use the same saved version and calendar calculation as the annual-distribution screen. */
export function readAnnualPlan(schoolYear: string, raw?: string | null): AnnualPlan {
  let stored: any = {};
  try { stored = JSON.parse(raw ?? (typeof localStorage === 'undefined' ? '{}' : localStorage.getItem(ANNUAL_STORAGE_KEY) || '{}')); } catch {}
  const settings: SchoolCalendarSettings = stored.globalCalendarSettings || getDefaultCalendarSettings(schoolYear);
  const rows = {} as AnnualPlan['rows'];
  const settingsByLevel = {} as AnnualPlan['settingsByLevel'];
  const journal = readJournalStore();
  for (const level of ANNUAL_LEVELS) {
    const entry = stored[level];
    const base = entry?.curriculumDataVersion === annualDistributionVersion(level) && Array.isArray(entry.items) && entry.items.length
      ? entry.items : DEFAULT_ROWS[level];
    settingsByLevel[level] = stored.globalCalendarSettings || entry?.calendarSettings || settings;
    const imported = journal.references.weeks.filter(w => w.level === level && w.schoolYear === schoolYear && w.subject === journal.settings.subject);
    rows[level] = imported.length ? imported.map(w => {
      const matches = journal.references.program.filter(p => p.level === level && p.subject === w.subject
        && p.resource.trim() === w.resource.trim() && (!w.segment || p.segment.trim() === w.segment.trim()));
      const program = matches.length === 1 ? matches[0] : undefined;
      return {
        id: w.id, week: w.week, month: '', dates: `${w.from} / ${w.to}`,
        midan: w.domaine, maqta: w.segment, mawrid: w.resource,
        session1: w.session1, session2: w.session2, sourceYear: schoolYear,
        percent: w.percent === null ? undefined : String(w.percent),
        isHoliday: w.kind === 'holiday', isExam: w.kind === 'exam',
        holidayLabel: w.kind === 'holiday' ? w.label : undefined,
        learningUnit: program?.sousResource, taqwim: program?.evaluation,
      };
    }) : recalculateDistributionRows(base, settingsByLevel[level]);
  }
  return { rows, settings, settingsByLevel };
}

/** صف عطلة لحصة من استعمال الزمن يقع في يوم عطلة. */
function holidayLogEntry(date: string, day: string, time: string, section: string, level: string, label: string): LogEntry {
  return {
    id: `annual-holiday-${date}-${section}-${timeRank(time)}`,
    dayName: day,
    dateStr: date,
    time: time.replace(/\s*[-–—→←]\s*/g, ' ➔ '),
    section,
    level: level as LogEntry['level'],
    content: label,
    note: 'عطلة — لا توجد حصة',
    lessonType: 'holiday',
    activitiesList: [],
    completionStatus: 'postponed',
  };
}

function plusDays(iso: string, count: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + count);
  return formatDateToIsoString(d);
}
function sundayOf(iso: string): string {
  const date = new Date(`${iso}T12:00:00`);
  date.setDate(date.getDate() - date.getDay());
  return formatDateToIsoString(date);
}

/** ISO dates in reference rows are authoritative; other rows follow their calendar week. */
export function annualRowWeek(row: OfficialAnnualDistributionRow, index: number, settings: SchoolCalendarSettings): string | null {
  const iso = (row.dates || '').match(/\d{4}-\d{2}-\d{2}/g);
  if (iso?.length) {
    const start = new Date(`${iso[0]}T12:00:00`);
    if (Number.isNaN(start.getTime()) || formatDateToIsoString(start) !== iso[0]) return null;
    return sundayOf(iso[0]);
  }
  // Fixed reference schedules must never be projected onto a different year.
  if (row.referenceMonthlySchedule) return null;
  const anchor = alignToSunday(settings.startDate);
  const week = typeof row.week === 'number' && row.week > 0 ? row.week : index + 1;
  const expected = formatDateToIsoString(anchor);
  const expectedWeek = plusDays(expected, (week - 1) * 7);
  // The annual view permits changing short day ranges. Resolve them near the
  // calculated week, and reject ambiguous/unrecognised edits rather than guess.
  const short = (row.dates || '').match(/^\s*(\d{1,2})\s*[-−–—]\s*(\d{1,2})\s*$/);
  if (short) {
    const first = Number(short[1]), last = Number(short[2]);
    const candidates: string[] = [];
    for (let delta = -21; delta <= 21; delta++) {
      const date = plusDays(expectedWeek, delta);
      if (Number(date.slice(8)) !== first) continue;
      for (let span = 0; span <= 6; span++) {
        if (Number(plusDays(date, span).slice(8)) === last) candidates.push(date);
      }
    }
    const sorted = candidates.sort((a, b) => Math.abs(new Date(a).getTime() - new Date(expectedWeek).getTime()) - Math.abs(new Date(b).getTime() - new Date(expectedWeek).getTime()));
    return sorted.length ? sundayOf(sorted[0]) : null;
  }
  // Recalculated formatted dates are generated from the configured calendar.
  if (settings.dateFormat !== 'short') return expectedWeek;
  return null;
}

interface Slot { date: string; day: string; time: string; section: string; base: string; level: string; group: number; isGroup: boolean }
const days = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
const timeRank = (time: string) => { const m = time.match(/(\d{1,2})[:h](\d{2})/i); return m ? +m[1] * 60 + +m[2] : 9999; };

export type LogbookSessionSortMode = 'progression' | 'chronological';

/** استخراج أول تاريخ بصيغة YYYY-MM-DD من خانة التاريخ حتى في الحصص المدمجة للأفواج. */
export function extractPrimaryIsoDate(dateStr?: string): string {
  const match = String(dateStr || '').match(/\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : String(dateStr || '').trim();
}

function getLevelOrderRank(level?: string): number {
  const s = String(level || '').trim();
  if (s.startsWith('1')) return 1;
  if (s.startsWith('2')) return 2;
  if (s.startsWith('3')) return 3;
  if (s.startsWith('4')) return 4;
  return 9;
}

function compareSectionNatural(aSection?: string, bSection?: string): number {
  const aBase = extractGroupInfo(String(aSection || '')).baseSection;
  const bBase = extractGroupInfo(String(bSection || '')).baseSection;
  const aNumMatch = aBase.match(/م(\d+)/);
  const bNumMatch = bBase.match(/م(\d+)/);
  if (aNumMatch && bNumMatch && aBase[0] === bBase[0]) {
    const diff = Number(aNumMatch[1]) - Number(bNumMatch[1]);
    if (diff !== 0) return diff;
  }
  return String(aSection || '').localeCompare(String(bSection || ''), 'ar');
}

/**
 * إعادة ترتيب حصص الدفتر اليومي وفق التدرجات السنوية:
 * - في وضع 'progression' (الافتراضي): الأسبوع الدراسي ← المستوى (1م..4م) ← ترتيب الوحدة/الأسبوع في التدرج ← الحصة 1 ثم الحصة 2 ← القسم ← التاريخ والتوقيت.
 * - في وضع 'chronological': الأسبوع الدراسي ← التاريخ الأساسي ← التوقيت ← المستوى ← ترتيب التدرج ← الحصة 1 ثم الحصة 2 ← القسم.
 */
export function orderLogbookRowsByProgression<T extends LogEntry>(
  rows: T[],
  mode: LogbookSessionSortMode = 'progression'
): T[] {
  const weekOf = (row: T) => {
    const iso = extractPrimaryIsoDate(row.dateStr);
    return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? sundayOf(iso) : iso;
  };
  const progRank = (row: T) =>
    typeof row.progressionOrder === 'number'
      ? row.progressionOrder
      : typeof row.weekNumber === 'number'
      ? row.weekNumber
      : 9999;
  const sessionRank = (row: T) =>
    typeof row.sourceAnnualSession === 'number'
      ? row.sourceAnnualSession
      : typeof row.sessionNumberInUnit === 'number'
      ? row.sessionNumberInUnit
      : typeof row.resourceIndex === 'number'
      ? row.resourceIndex
      : 99;

  return [...rows].sort((a, b) => {
    const weekDiff = weekOf(a).localeCompare(weekOf(b));
    if (weekDiff !== 0) return weekDiff;

    if (mode === 'progression') {
      const levelDiff = getLevelOrderRank(a.level) - getLevelOrderRank(b.level);
      if (levelDiff !== 0) return levelDiff;

      const progDiff = progRank(a) - progRank(b);
      if (progDiff !== 0) return progDiff;

      const sessDiff = sessionRank(a) - sessionRank(b);
      if (sessDiff !== 0) return sessDiff;

      const secDiff = compareSectionNatural(a.section, b.section);
      if (secDiff !== 0) return secDiff;

      const dateDiff = extractPrimaryIsoDate(a.dateStr).localeCompare(extractPrimaryIsoDate(b.dateStr));
      if (dateDiff !== 0) return dateDiff;

      return timeRank(a.time || '') - timeRank(b.time || '');
    }

    const dateDiff = extractPrimaryIsoDate(a.dateStr).localeCompare(extractPrimaryIsoDate(b.dateStr));
    if (dateDiff !== 0) return dateDiff;

    const timeDiff = timeRank(a.time || '') - timeRank(b.time || '');
    if (timeDiff !== 0) return timeDiff;

    const levelDiff = getLevelOrderRank(a.level) - getLevelOrderRank(b.level);
    if (levelDiff !== 0) return levelDiff;

    const progDiff = progRank(a) - progRank(b);
    if (progDiff !== 0) return progDiff;

    const sessDiff = sessionRank(a) - sessionRank(b);
    if (sessDiff !== 0) return sessDiff;

    return compareSectionNatural(a.section, b.section);
  });
}

/** تحديد أحد أول أسبوع فعلي في التدرج السنوي للمستويات المسندة في استعمال الزمن. */
export function resolveProgressionAlignedStartDate(params: {
  schoolYear: string;
  gridRows: TimetableGridRow[];
  plan?: AnnualPlan;
}): string {
  const { schoolYear, gridRows } = params;
  const plan = params.plan || readAnnualPlan(schoolYear);
  const assigned = new Set<AnnualLevel>();
  for (const grid of gridRows) {
    for (const day of days) {
      const sec = grid.cells?.[day]?.trim();
      if (!sec) continue;
      const lvl = detectLevelFromSection(sec);
      if (lvl) assigned.add(`${lvl[0]}am` as AnnualLevel);
    }
  }
  const targetLevels = assigned.size > 0 ? [...assigned] : ANNUAL_LEVELS;
  const firstWeeks: string[] = [];
  for (const level of targetLevels) {
    const levelRows = plan.rows[level] || [];
    for (let i = 0; i < levelRows.length; i++) {
      const row = levelRows[i];
      if (row.sourceYear && row.sourceYear !== schoolYear) continue;
      if (row.isHoliday || row.lessonType === 'holiday') continue;
      const wk = annualRowWeek(row, i, plan.settingsByLevel[level] || plan.settings);
      if (wk) {
        firstWeeks.push(wk);
        break;
      }
    }
  }
  if (firstWeeks.length > 0) {
    firstWeeks.sort();
    return firstWeeks[0];
  }
  const match = String(schoolYear || '').match(/(20\d{2})/);
  const year = match ? Number(match[1]) : 2026;
  const sepDate = new Date(year, 8, 20, 12, 0, 0);
  while (sepDate.getDay() !== 0) sepDate.setDate(sepDate.getDate() + 1);
  return formatDateToIsoString(sepDate);
}

const normalizedLogbookText = (value: unknown) => String(value || '').replace(/\s+/g, ' ').trim();

/**
 * Resolve a source unit only when the match is unambiguous. Annual distribution
 * text and pedagogical-progression text use different numbering conventions in
 * places, so a fuzzy or partial match is deliberately not accepted.
 */
function resolveAnnualProgressionUnit(
  level: AnnualLevel,
  annual: OfficialAnnualDistributionRow,
  content: string,
): PedagogicalUnitRecord | undefined {
  const units = LOGBOOK_PROGRESSIONS[level] || [];
  if (annual.sourceLearningUnitId) {
    return units.find((unit) => unit.id === annual.sourceLearningUnitId);
  }
  const activity = normalizedLogbookText(content);
  const activityMatches = activity ? units.filter((unit) =>
    unit.activities.some((title) => normalizedLogbookText(title) === activity)
  ) : [];
  if (activityMatches.length === 1) return activityMatches[0];
  if (activityMatches.length > 1) return undefined;

  const learningUnit = normalizedLogbookText(annual.learningUnit);
  const resource = normalizedLogbookText(annual.mawrid);
  const section = normalizedLogbookText(annual.maqta);
  const hierarchyMatches = units.filter((unit) =>
    (!learningUnit || normalizedLogbookText(unit.ta3alom) === learningUnit) &&
    (!resource || normalizedLogbookText(unit.mawrid) === resource) &&
    (!section || normalizedLogbookText(unit.maqta) === section)
  );
  return hierarchyMatches.length === 1 ? hierarchyMatches[0] : undefined;
}

/** Match timetable jobs to the two sessions of their actual annual-plan school week. */
export function generateAnnualLogbookWeek(params: {
  startDate: string; gridRows: TimetableGridRow[]; holidays: HolidayEntry[]; plan: AnnualPlan; schoolYear: string; period?: string; repeatLast?: boolean;
}): { rows: LogEntry[]; warnings: string[] } {
  const { startDate, gridRows, holidays, plan, schoolYear, period = 'أسبوع' } = params;
  const end = getLogbookPeriodEnd(startDate, period);
  if (!startDate || !end) return { rows: [], warnings: ['تاريخ البداية غير صالح.'] };
  const rows: LogEntry[] = [], warnings = new Set<string>();
  const journal = readJournalStore();
  const byWeek = {} as Record<AnnualLevel, Map<string, OfficialAnnualDistributionRow[]>>;
  for (const level of ANNUAL_LEVELS) {
    byWeek[level] = new Map();
    plan.rows[level].forEach((row, i) => {
      if (row.sourceYear && row.sourceYear !== schoolYear) return;
      const key = annualRowWeek(row, i, plan.settingsByLevel[level] || plan.settings);
      if (!key) return;
      const group = byWeek[level].get(key) || [];
      group.push(row);
      byWeek[level].set(key, group);
    });
    for (const [key, group] of byWeek[level].entries()) {
      if (group.length > 1) {
        const teaching = group.filter(r => !r.isHoliday && r.lessonType !== 'holiday');
        if (teaching.length > 0 && teaching.length < group.length) {
          byWeek[level].set(key, teaching);
        }
      }
    }
  }
  let week = sundayOf(startDate);
  while (week < end) {
    const slots: Slot[] = [];
    const specialSlots: (Slot & { examEvent: HolidayEntry })[] = [];
    for (let day = 0; day < 5; day++) {
      const date = plusDays(week, day);
      const dayEvents = holidays.filter(h => date >= h.startDate && date <= (h.endDate || h.startDate));
      const holidayEvent = dayEvents.find(h => !h.type || h.type === 'holiday');
      if (holidayEvent) {
        // يوم عطلة: تبقى كل أقسام ذلك اليوم في الدفتر بتوقيتها، كصفوف عطلة.
        if (date >= startDate && date < end) {
          for (const grid of gridRows) {
            const section = grid.cells?.[days[day]]?.trim();
            if (!section || !isValidTimetablePeriod(grid.time)) continue;
            const level = detectLevelFromSection(section);
            if (!level) continue;
            rows.push(holidayLogEntry(date, days[day], grid.time, section, level, holidayEvent.label?.trim() || 'عطلة'));
          }
        }
        continue;
      }
      const examEvent = dayEvents.find(h => h.type === 'test' || h.type === 'exam' || h.type === 'official_exam');
      for (const grid of gridRows) {
        const section = grid.cells?.[days[day]]?.trim();
        if (!section || !isValidTimetablePeriod(grid.time)) continue;
        const level = detectLevelFromSection(section);
        if (!level) { warnings.add(`تعذر تحديد مستوى القسم ${section}.`); continue; }
        const info = extractGroupInfo(section);
        const slot: Slot = { date, day: days[day], time: grid.time, section, base: info.baseSection, level, group: info.groupNumber, isGroup: info.isGroup };
        if (examEvent) {
          specialSlots.push({ ...slot, examEvent });
        } else {
          slots.push(slot);
        }
      }
    }
    for (const s of specialSlots) {
      if (s.date < startDate || s.date >= end) continue;
      const isTest = s.examEvent.type === 'test';
      const content = isTest ? 'لم ينجز بسبب إجراء فرض.' : 'لم ينجز بسبب إجراء اختبار.';
      const note = [isTest ? 'إجراء فرض' : 'إجراء اختبار', s.examEvent.label?.trim()].filter(Boolean).join(' — ');
      rows.push({
        id: `annual-special-${s.date}-${s.base}-${timeRank(s.time)}-${s.group}`,
        dayName: s.day,
        dateStr: s.date,
        time: s.time.replace(/\s*[-–—→←]\s*/g, ' ➔ '),
        section: s.isGroup ? `${s.base} (فوج ${s.group})` : s.base,
        level: s.level,
        content,
        note,
        lessonType: 'assessment',
        completionStatus: 'postponed',
        activitiesList: [],
        sourceAnnualRowId: `special-${s.examEvent.id || s.examEvent.startDate}`,
      });
    }
    slots.sort((a, b) => a.date.localeCompare(b.date) || timeRank(a.time) - timeRank(b.time));
    const used = new Set<Slot>();
    const jobs: Slot[][] = [];
    for (const slot of slots) {
      if (used.has(slot)) continue;
      used.add(slot);
      const job = [slot];
      if (slot.isGroup) {
        const groups = new Set([slot.group]);
        for (const partner of slots) {
          if (used.has(partner) || !partner.isGroup || partner.base !== slot.base || groups.has(partner.group)) continue;
          used.add(partner); groups.add(partner.group); job.push(partner);
        }
      }
      jobs.push(job);
    }
    const sectionCounts: Record<string, number> = {};
    for (const job of jobs) {
      const first = job[0];
      const ordinal = sectionCounts[first.base] = (sectionCounts[first.base] || 0) + 1;
      const visible = job.filter(slot => slot.date >= startDate && slot.date < end);
      if (!visible.length) continue;
      const level = `${first.level[0]}am` as AnnualLevel;
      const candidates = byWeek[level].get(week) || [];
      if (candidates.length !== 1) {
        warnings.add(`${first.level}: ${candidates.length ? 'توجد أسابيع متعارضة' : 'لا يوجد أسبوع مطابق في التدرج السنوي'} (${week}).`);
      }
      const annual = (candidates.length === 1 ? candidates[0] : {}) as OfficialAnnualDistributionRow;
      const isHolidayWeek = Boolean(annual.isHoliday || annual.lessonType === 'holiday');
      const sourceSession = ordinal === 1 ? 1 : ordinal === 2 || params.repeatLast ? 2 : 0;
      const rawContent = sourceSession === 1 ? annual.session1 : sourceSession === 2 ? annual.session2 : '';
      const content = isHolidayWeek
        ? (annual.holidayLabel || annual.mawrid || 'عطلة').trim()
        : annual.isExam && !/اختبار|إختبار|امتحان/.test(rawContent || '')
        ? ['اختبار', rawContent?.trim()].filter(Boolean).join(' — ') : rawContent?.trim() || '';
      if (candidates.length === 1 && !isHolidayWeek && !content?.trim()) warnings.add(`${first.base}: لا توجد حصة ${ordinal} مقابلة في تدرج الأسبوع ${week}؛ تركت فارغة.`);
      const sameDay = visible.every(s => s.date === visible[0].date);
      const group = first.isGroup;
      const numbers = visible.map(s => s.group).sort((a, b) => a - b);
      const section = group ? `${first.base} (${numbers.map(n => `فوج ${n}`).join(' + ')})` : first.base;
      const rowId = annual.id || `${level}-week-${annual.week || week}`;
      const assessment = Boolean(annual.isExam || /اختبار|إختبار|فرض|تصحيح/.test(content || ''));
      const progressionUnit = resolveAnnualProgressionUnit(level, annual, content);
      const programs = journal.references.program.filter(p => p.level === level && p.subject === journal.settings.subject
        && p.resource.trim() === (annual.mawrid || '').trim() && (!annual.maqta || p.segment.trim() === annual.maqta.trim()));
      const program = programs.length === 1 ? programs[0] : undefined;
      rows.push({
        id: `annual-${visible[0].date}-${first.base}-${timeRank(first.time)}-${ordinal}`,
        dayName: sameDay ? visible[0].day : visible.map(s => s.day).join(' / '),
        dateStr: sameDay ? visible[0].date : visible.map(s => `${s.date} (ف${s.group})`).join(' / '),
        time: visible.map(s => `${s.time.replace(/\s*[-–—→←]\s*/g, ' ➔ ')}${group ? ` (ف${s.group})` : ''}`).join(' / '),
        section, level: first.level, content: content || '',
        midan: annual.midan, maqta: annual.maqta, mawrid: annual.mawrid,
        ta3alom: annual.learningUnit || program?.sousResource, taqwim: annual.taqwim || program?.evaluation,
        moshkila: program?.problem,
        sourceSequenceId: annual.sourceSequenceId,
        sourceResourceId: annual.sourceResourceId,
        sourceLearningUnitId: annual.sourceLearningUnitId || progressionUnit?.id,
        progressionUnitId: progressionUnit?.id,
        sourceFile: progressionUnit?.sourceFile,
        officialDurationSessions: progressionUnit?.officialDurationSessions,
        sourceActivityId: ordinal === 1 ? annual.sourceActivityId : annual.sourceActivityId2,
        sourceActivityId2: annual.sourceActivityId2,
        activitiesList: content && !isHolidayWeek ? [content] : [],
        note: isHolidayWeek ? 'عطلة — لا توجد حصة' : content ? (group ? 'عمل بالأفواج' : 'حصة جماعية') : 'لا توجد حصة مقابلة في التدرج السنوي؛ تُستكمل يدوياً.',
        lessonType: isHolidayWeek ? 'holiday' : assessment ? 'assessment' : annual.isIntroductory ? 'introductory' : annual.isRemediation ? 'remediation' : 'curriculum',
        sourceAnnualRowId: rowId, sourceAnnualSession: sourceSession ? sourceSession as 1 | 2 : undefined,
        progressionOrder: typeof annual.week === 'number' ? annual.week : undefined,
        weekNumber: typeof annual.week === 'number' ? annual.week : undefined,
        completionStatus: 'scheduled',
      });
    }
    for (const [section, count] of Object.entries(sectionCounts)) {
      if (count !== 1) continue;
      const first = jobs.find(job => job[0].base === section)?.[0];
      if (!first || !jobs.some(job => job[0].base === section && job.some(slot => slot.date >= startDate && slot.date < end))) continue;
      const level = `${first.level[0]}am` as AnnualLevel;
      const candidates = byWeek[level].get(week) || [];
      if (candidates.length === 1 && !candidates[0].isHoliday && candidates[0].session2?.trim()) {
        warnings.add(`${section}: توجد حصة ثانية في التدرج للأسبوع ${week} لكن لا توجد خانة ثانية في استعمال الزمن.`);
      }
    }
    week = plusDays(week, 7);
  }
  return { rows: orderLogbookRowsByProgression(rows, 'progression'), warnings: [...warnings] };
}
