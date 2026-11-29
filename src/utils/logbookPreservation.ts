import type { LogEntry } from '../components/DailyLogbook';
import { getLogbookPeriodEnd, isLogbookRowOnOrAfter } from './dailyLogbookGenerator';

/** Normalize equivalent timetable time separators when matching generated and manual slots. */
export function logbookRowKey(row: LogEntry): string {
  const times = (row.time || '').match(/\d{1,2}[:h]\d{2}/gi) || [];
  const time = times.map(value => value.toLowerCase().replace('h', ':').padStart(5, '0')).join('|');
  return `${row.dateStr || ''}|${time || row.time || ''}|${(row.section || '').trim()}`;
}

/** Retain explicitly edited records even when the visible date range changes. */
export function collectPreservedRows(archived: LogEntry[], current: LogEntry[]): LogEntry[] {
  const byKey = new Map<string, LogEntry>();
  for (const row of [...archived, ...current]) {
    if (String(row.id || '').startsWith('manual-') || (!row.sourceLearningUnitId && !row.sourceAnnualRowId) || row.manualContent || row.attendance || row.manualEdited) {
      byKey.set(logbookRowKey(row), row);
    }
  }
  return [...byKey.values()];
}

export function preservedRowsInPeriod(rows: LogEntry[], start: string, period: string): LogEntry[] {
  const end = getLogbookPeriodEnd(start, period);
  return rows.filter(row => isLogbookRowOnOrAfter(row.dateStr || '', start)
    && (row.dateStr.match(/\d{4}-\d{2}-\d{2}/g) || [] as string[]).every(date => date < end));
}

/** Update only matching automatic timetable slots; retain manual work and unmatched history. */
export function mergeAnnualSynchronizedRows(current: LogEntry[], updated: LogEntry[]): LogEntry[] {
  const updatedKeys = new Set(updated.map(logbookRowKey));
  const merged = new Map<string, LogEntry>();
  for (const row of [...current.filter(row => !updatedKeys.has(logbookRowKey(row))), ...updated]) {
    merged.set(logbookRowKey(row), row);
  }
  for (const row of collectPreservedRows([], current)) merged.set(logbookRowKey(row), row);
  return [...merged.values()].sort((a, b) => (a.dateStr || '').localeCompare(b.dateStr || '') || (a.time || '').localeCompare(b.time || '') || (a.section || '').localeCompare(b.section || ''));
}
