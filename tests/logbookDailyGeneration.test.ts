import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateAnnualLogbookWeek,
  readAnnualPlan,
  annualRowWeek,
} from '../src/utils/annualLogbook';
import type { TimetableGridRow, HolidayEntry } from '../src/components/DailyLogbook';

const schoolYear = '2026-2027';
const grid: TimetableGridRow[] = [
  { id: '1', time: '08:00 - 09:00', cells: { الأحد: '1م1', الإثنين: '2م1', الثلاثاء: '3م1', الأربعاء: '4م1' } },
  { id: '2', time: '09:00 - 10:00', cells: { الأحد: '1م2', الإثنين: '2م1', الثلاثاء: '3م1', الأربعاء: '4م1' } },
  { id: '3', time: '10:00 - 11:00', cells: { الأحد: '1م1 فوج 1', الإثنين: '1م1 فوج 2', الثلاثاء: '1م2' } },
];

const generateDay = (startDate: string, timetable: TimetableGridRow[] = grid, holidays: HolidayEntry[] = []) =>
  generateAnnualLogbookWeek({ startDate, gridRows: timetable, holidays, plan: readAnnualPlan(schoolYear), schoolYear, period: 'يوم' });

test('daily window returns only the selected day, with session ordinals kept from the whole school week', () => {
  // الثلاثاء 2026-10-13 من الأسبوع الممتد من الأحد 2026-10-11
  const { rows } = generateDay('2026-10-13');
  assert.ok(rows.length > 0);
  assert.ok(rows.every((row) => (row.dateStr.match(/\d{4}-\d{2}-\d{2}/g) || []).every((d) => d === '2026-10-13')));
  const plan = readAnnualPlan(schoolYear);
  const expected = plan.rows['3am'].find((r, i) => annualRowWeek(r, i, plan.settingsByLevel['3am']) === '2026-10-11')!;
  // 3م1 له خانتان في الثلاثاء: الحصة الأولى ثم الثانية بنفس ترتيب الأسبوع الكامل
  assert.deepEqual(rows.filter((row) => row.section === '3م1').map((row) => row.content), [expected.session1, expected.session2]);
  // لا يُستدعى أي مستوى لا يُدرَّس في هذا اليوم
  assert.ok(rows.every((row) => row.section !== '1م1' && !row.section.startsWith('2م') && !row.section.startsWith('4م')));
});

test('daily window on a day with no filled timetable cells returns an honest empty day', () => {
  const onlySunday: TimetableGridRow[] = [
    { id: '1', time: '08:00 - 09:00', cells: { الأحد: '1م1' } },
  ];
  const { rows } = generateDay('2026-10-13', onlySunday);
  assert.deepEqual(rows, []);
});

test('a holiday on the selected day suppresses every slot of that day', () => {
  const holidays: HolidayEntry[] = [
    { id: 'h1', label: 'عطلة ميدانية', type: 'holiday', startDate: '2026-10-13', endDate: '2026-10-13' },
  ];
  const { rows } = generateDay('2026-10-13', grid, holidays);
  assert.deepEqual(rows, []);
  // لكن نفس الأسبوع دون عطلة يولّد حصصه بصورة طبيعية
  assert.ok(generateDay('2026-10-14', grid, holidays).rows.length > 0);
});

test('week mode stays the default and is unchanged by the day option', () => {
  const plan = readAnnualPlan(schoolYear);
  const weekly = generateAnnualLogbookWeek({ startDate: '2026-10-11', gridRows: grid, holidays: [], plan, schoolYear });
  const explicit = generateAnnualLogbookWeek({ startDate: '2026-10-11', gridRows: grid, holidays: [], plan, schoolYear, period: 'أسبوع' });
  assert.deepEqual(weekly.rows, explicit.rows);
  assert.ok(weekly.rows.some((row) => (row.dateStr.match(/\d{4}-\d{2}-\d{2}/g) || []).some((d) => d === '2026-10-11')));
  assert.ok(weekly.rows.some((row) => (row.dateStr.match(/\d{4}-\d{2}-\d{2}/g) || []).some((d) => d === '2026-10-12')));
  assert.ok(weekly.rows.some((row) => (row.dateStr.match(/\d{4}-\d{2}-\d{2}/g) || []).some((d) => d === '2026-10-13')));
});

test('daily generation never crosses into another year or duplicates a section slot', () => {
  const { rows } = generateDay('2026-10-12');
  const keys = rows.map((row) => `${row.dateStr}|${row.time}|${row.section}`);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(rows.every((row) => !row.sourceYear || row.sourceYear === schoolYear));
});
