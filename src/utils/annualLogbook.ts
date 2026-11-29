import type { HolidayEntry, LogEntry, TimetableGridRow } from '../components/DailyLogbook';
import {
  OFFICIAL_1AM_DISTRIBUTION, OFFICIAL_2AM_DISTRIBUTION,
  OFFICIAL_3AM_DISTRIBUTION, OFFICIAL_4AM_DISTRIBUTION,
  type OfficialAnnualDistributionRow,
} from '../data/curriculum/officialAnnualDistributionData';
import { ANNUAL_STORAGE_KEY, getDefaultCalendarSettings, recalculateDistributionRows, alignToSunday, type SchoolCalendarSettings } from './annualDistributionDateUtils';
import { annualDistributionVersion } from './annualDistributionMigration';
import { detectLevelFromSection, extractGroupInfo, formatDateToIsoString, getLogbookPeriodEnd, isValidTimetablePeriod } from './dailyLogbookGenerator';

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
  for (const level of ANNUAL_LEVELS) {
    const entry = stored[level];
    const base = entry?.curriculumDataVersion === annualDistributionVersion(level) && Array.isArray(entry.items) && entry.items.length
      ? entry.items : DEFAULT_ROWS[level];
    settingsByLevel[level] = stored.globalCalendarSettings || entry?.calendarSettings || settings;
    rows[level] = recalculateDistributionRows(base, settingsByLevel[level]);
  }
  return { rows, settings, settingsByLevel };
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

/** Match timetable jobs to the two sessions of their actual annual-plan school week. */
export function generateAnnualLogbookWeek(params: {
  startDate: string; gridRows: TimetableGridRow[]; holidays: HolidayEntry[]; plan: AnnualPlan; schoolYear: string;
}): { rows: LogEntry[]; warnings: string[] } {
  const { startDate, gridRows, holidays, plan, schoolYear } = params;
  const end = getLogbookPeriodEnd(startDate, 'أسبوع');
  if (!startDate || !end) return { rows: [], warnings: ['تاريخ البداية غير صالح.'] };
  const rows: LogEntry[] = [], warnings = new Set<string>();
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
  }
  let week = sundayOf(startDate);
  while (week < end) {
    const slots: Slot[] = [];
    for (let day = 0; day < 5; day++) {
      const date = plusDays(week, day);
      if (holidays.some(h => (!h.type || h.type === 'holiday') && date >= h.startDate && date <= (h.endDate || h.startDate))) continue;
      for (const grid of gridRows) {
        const section = grid.cells?.[days[day]]?.trim();
        if (!section || !isValidTimetablePeriod(grid.time)) continue;
        const level = detectLevelFromSection(section);
        if (!level) { warnings.add(`تعذر تحديد مستوى القسم ${section}.`); continue; }
        const info = extractGroupInfo(section);
        slots.push({ date, day: days[day], time: grid.time, section, base: info.baseSection, level, group: info.groupNumber, isGroup: info.isGroup });
      }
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
        continue;
      }
      const annual = candidates[0];
      if (annual.isHoliday || annual.lessonType === 'holiday') continue;
      const content = ordinal === 1 ? annual.session1 : ordinal === 2 ? annual.session2 : '';
      if (!content?.trim()) warnings.add(`${first.base}: لا توجد حصة ${ordinal} مقابلة في تدرج الأسبوع ${week}؛ تركت فارغة.`);
      const sameDay = visible.every(s => s.date === visible[0].date);
      const group = first.isGroup;
      const numbers = visible.map(s => s.group).sort((a, b) => a - b);
      const section = group ? `${first.base} (${numbers.map(n => `فوج ${n}`).join(' + ')})` : first.base;
      const rowId = annual.id || `${level}-week-${annual.week || week}`;
      const assessment = Boolean(annual.isExam || /اختبار|إختبار|فرض|تصحيح/.test(content || ''));
      rows.push({
        id: `annual-${visible[0].date}-${first.base}-${timeRank(first.time)}-${ordinal}`,
        dayName: sameDay ? visible[0].day : visible.map(s => s.day).join(' / '),
        dateStr: sameDay ? visible[0].date : visible.map(s => `${s.date} (ف${s.group})`).join(' / '),
        time: visible.map(s => `${s.time.replace(/\s*[-–—→←]\s*/g, ' ➔ ')}${group ? ` (ف${s.group})` : ''}`).join(' / '),
        section, level: first.level, content: content || '',
        midan: annual.midan, maqta: annual.maqta, mawrid: annual.mawrid,
        ta3alom: annual.learningUnit, taqwim: annual.taqwim,
        activitiesList: content ? [content] : [],
        note: content ? (group ? 'عمل بالأفواج' : 'حصة جماعية') : 'لا توجد حصة مقابلة في التدرج السنوي؛ تُستكمل يدوياً.',
        lessonType: assessment ? 'assessment' : annual.isIntroductory ? 'introductory' : annual.isRemediation ? 'remediation' : 'curriculum',
        sourceAnnualRowId: rowId, sourceAnnualSession: ordinal <= 2 ? ordinal as 1 | 2 : undefined,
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
  return { rows, warnings: [...warnings] };
}
