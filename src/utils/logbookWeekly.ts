import type { LogEntry } from '../components/DailyLogbook';
import { getLogbookPeriodEnd } from './dailyLogbookGenerator';

/** Exclusive end of the generated range, including weeks with no lessons. */
export function getGeneratedThrough(startDate: string, saved: {
  generatedThrough?: unknown;
  period?: unknown;
  rows?: LogEntry[];
}): string {
  if (typeof saved.generatedThrough === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(saved.generatedThrough) && saved.generatedThrough > startDate) {
    return saved.generatedThrough;
  }
  if (!Array.isArray(saved.rows) || !saved.rows.length) return getLogbookPeriodEnd(startDate, 'أسبوع');
  // Older notebooks may already contain more than one week. Do not overwrite them.
  let end = getLogbookPeriodEnd(startDate, typeof saved.period === 'string' ? saved.period : 'أسبوع');
  const lastDate = saved.rows.flatMap(row => row.dateStr?.match(/\d{4}-\d{2}-\d{2}/g) || []).sort().at(-1);
  while (end && lastDate && end <= lastDate) end = getLogbookPeriodEnd(end, 'أسبوع');
  return end;
}
