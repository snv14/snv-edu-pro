import test from 'node:test';
import assert from 'node:assert/strict';
import { generateLogbookEntries, getLogbookPeriodEnd } from '../src/utils/dailyLogbookGenerator';
import { getGeneratedThrough } from '../src/utils/logbookWeekly';
import type { TimetableGridRow } from '../src/components/DailyLogbook';

const grid: TimetableGridRow[] = [
  { id: '1', time: '08:00 - 09:00', cells: { الأحد: '1م1', الإثنين: '1م1', الثلاثاء: '1م1', الأربعاء: '1م1', الخميس: '1م1' } },
];
const startDate = '2026-10-04';

test('the next week continues the same progression and includes no prior dates', () => {
  const first = generateLogbookEntries({ startDate, gridRows: grid, period: 'أسبوع' });
  const nextStart = getLogbookPeriodEnd(startDate, 'أسبوع');
  const next = generateLogbookEntries({ startDate: nextStart, sequenceStartDate: startDate, gridRows: grid, period: 'أسبوع' });
  const full = generateLogbookEntries({ startDate, gridRows: grid, period: 'أسبوعين' });
  assert.deepEqual([...first, ...next].map(r => [r.dateStr, r.content]), full.map(r => [r.dateStr, r.content]));
  assert.ok(next.every(r => r.dateStr >= nextStart && r.dateStr < getLogbookPeriodEnd(nextStart, 'أسبوع')));
});

test('a postponed last lesson pauses the sequence into the next week, without affecting other classes', () => {
  const twoClasses: TimetableGridRow[] = [...grid, { id: '2', time: '09:00 - 10:00', cells: { الأحد: '2م1', الخميس: '2م1' } }];
  const first = generateLogbookEntries({ startDate, gridRows: twoClasses, period: 'أسبوع' });
  const last = first.filter(r => r.section === '1م1').at(-1)!;
  const postponed = first.map(r => r.id === last.id ? { ...r, completionStatus: 'postponed' as const } : r);
  const nextStart = getLogbookPeriodEnd(startDate, 'أسبوع');
  const next = generateLogbookEntries({ startDate: nextStart, sequenceStartDate: startDate, gridRows: twoClasses, period: 'أسبوع', postponedRows: postponed });
  const normal = generateLogbookEntries({ startDate: nextStart, sequenceStartDate: startDate, gridRows: twoClasses, period: 'أسبوع' });
  assert.equal(next.find(r => r.section === '1م1')?.content, last.content);
  assert.equal(next.find(r => r.section === '2م1')?.content, normal.find(r => r.section === '2م1')?.content);
});

test('generated range survives an empty holiday week and migrates older notebooks', () => {
  assert.equal(getGeneratedThrough(startDate, { generatedThrough: '2026-10-18', rows: [] }), '2026-10-18');
  const oldRows = generateLogbookEntries({ startDate, gridRows: grid, period: 'شهر' });
  const end = getGeneratedThrough(startDate, { period: 'شهر', rows: oldRows });
  assert.equal(end, '2026-11-03');
  assert.ok(oldRows.every(row => row.dateStr < end));
  assert.equal(getGeneratedThrough(startDate, {}), '2026-10-11');
});
