import type { TimetableGridRow } from '../components/DailyLogbook';
import { addJournalDays, weekStart } from './journalWorkflow';
import { extractGroupInfo, isValidTimetablePeriod } from '../utils/dailyLogbookGenerator';

const DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس'];
const minutes = (s: string) => {
  const m = s.match(/(\d{1,2})[:h](\d{2})/i);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 9999;
};
/** Return the real timetable slots for a section, including separately scheduled groups. */
export function getWeekSlots(section: string, date: string, grid: TimetableGridRow[]) {
  const start = weekStart(date);
  if (!start) return [];
  const base = extractGroupInfo(section).baseSection;
  return DAYS.flatMap((day, index) => grid.flatMap(row => {
    const name = row.cells?.[day]?.trim();
    if (!name || !isValidTimetablePeriod(row.time)) return [];
    const group = extractGroupInfo(name);
    return group.baseSection === base ? [{ id: `${row.id}:${index}`, date: addJournalDays(start, index),
      day, time: row.time, section: name, group: group.isGroup ? group.groupNumber : null }] : [];
  })).sort((a, b) => a.date.localeCompare(b.date) || minutes(a.time) - minutes(b.time));
}
