import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { generateTimetableLogbookWeek, defaultLogbookStartDate } from '../src/utils/annualLogbook';
import { DailyLogbook, type TimetableGridRow, type HolidayEntry } from '../src/components/DailyLogbook';

const schoolYear = '2026-2027';
const grid: TimetableGridRow[] = [
  { id: '1', time: '08:00 - 09:00', cells: { الأحد: '1م1', الإثنين: '2م1', الثلاثاء: '3م1', الأربعاء: '4م1' } },
  { id: '2', time: '09:00 - 10:00', cells: { الأحد: '1م2', الإثنين: '2م1', الثلاثاء: '3م1', الأربعاء: '4م1' } },
  { id: '3', time: '10:00 - 11:00', cells: { الأحد: '1م1 فوج 1', الإثنين: '1م1 فوج 2', الثلاثاء: '1م2' } },
];
const generate = (startDate: string, timetable: TimetableGridRow[] = grid, holidays: HolidayEntry[] = [], period = 'أسبوع') =>
  generateTimetableLogbookWeek({ startDate, gridRows: timetable, holidays, period });

test('each timetable section gets its own row with its own timing and empty content', () => {
  const { rows, warnings } = generate('2026-10-11');
  assert.deepEqual(warnings, []);
  // الأحد: 1م1 و1م2 وفوج 1 — الإثنين: 2م1 مرتين — الثلاثاء: 3م1 مرتين و1م2 — الأربعاء: 4م1 مرتين
  // فوج 1 (الأحد) وفوج 2 (الإثنين) في الحصة نفسها تُدمج في صف واحد.
  assert.equal(rows.length, 10);
  for (const row of rows) {
    assert.equal(row.content, '', 'the timetable never fills lesson content');
    assert.equal(row.completionStatus, 'scheduled');
    assert.equal((row as any).sourceAnnualRowId, undefined);
    assert.equal((row as any).progressionOrder, undefined);
  }
  const sec = rows.find((row) => row.section === '2م1' && row.dateStr === '2026-10-12');
  assert.ok(sec, '2م1 appears on Monday');
  assert.equal(sec!.time, '08:00 ➔ 09:00');
});

test('group sections are listed together with their group numbers and timing', () => {
  const { rows } = generate('2026-10-11');
  const groups = rows.filter((row) => row.section.startsWith('1م1 (فوج'));
  assert.equal(groups.length, 1, 'a group slot on one day becomes a single row');
  assert.match(groups[0].section, /فوج 1 \+ فوج 2|فوج 2 \+ فوج 1|1م1 \(فوج/);
});

test('a holiday day keeps every section of that day as a holiday row with the holiday label', () => {
  const holidays: HolidayEntry[] = [{ id: 'h1', label: 'عطلة ميدانية', type: 'holiday', startDate: '2026-10-13', endDate: '2026-10-13' }];
  const { rows } = generate('2026-10-11', grid, holidays);
  const tuesday = rows.filter((row) => row.dateStr === '2026-10-13');
  assert.equal(tuesday.length, 3, 'every timetable section of Tuesday is kept');
  for (const row of tuesday) {
    assert.equal(row.lessonType, 'holiday');
    assert.equal(row.content, 'عطلة ميدانية');
    assert.equal(row.completionStatus, 'postponed');
  }
  assert.ok(rows.some((row) => row.dateStr === '2026-10-14' && row.lessonType !== 'holiday'), 'the next day is a normal day');
});

test('a test or exam calendar event turns the day into postponed assessment rows', () => {
  const holidays: HolidayEntry[] = [{ id: 'e1', label: 'فرض الثلاثي', type: 'test', startDate: '2026-10-12', endDate: '2026-10-12' }];
  const { rows } = generate('2026-10-11', grid, holidays);
  const monday = rows.filter((row) => row.dateStr === '2026-10-12');
  assert.equal(monday.length, 3, 'the two 2م1 sessions and the group session of Monday');
  for (const row of monday) {
    assert.equal(row.lessonType, 'assessment');
    assert.equal(row.completionStatus, 'postponed');
    assert.match(row.note, /إجراء فرض/);
  }
});

test('an invalid start date returns no rows and a clear warning', () => {
  const { rows, warnings } = generate('');
  assert.deepEqual(rows, []);
  assert.deepEqual(warnings, ['تاريخ البداية غير صالح.']);
});

test('a section whose level cannot be read is skipped with a warning', () => {
  const timetable: TimetableGridRow[] = [{ id: 'x', time: '08:00 - 09:00', cells: { الأحد: 'قسم غير معروف' } }];
  const { rows, warnings } = generate('2026-10-11', timetable);
  assert.deepEqual(rows, []);
  assert.equal(warnings.length, 1);
});

test('the default logbook start is the first Sunday on or after 20 September of the school year', () => {
  assert.equal(defaultLogbookStartDate(schoolYear), '2026-09-20');
});

test('DailyLogbook renders Page 1 and Page 2 initially, hides session pages until generation, and omits legacy duplicate sidebar', () => {
  const html = renderToStaticMarkup(
    React.createElement(DailyLogbook, {
      config: {
        teacherName: 'أستاذ العلوم',
        schoolName: 'متوسطة الرائد',
        directorate: 'تيارت',
        schoolYear,
        academicLevel: '1am',
        sections: '1م1',
      } as any,
      showToast: () => {},
    })
  );

  // 1. Legacy duplicate sidebar (<aside>) and duplicate <header> must NOT exist
  assert.equal(html.includes('<aside'), false, 'Legacy duplicate sidebar must be removed');
  assert.equal(html.includes('<header'), false, 'Legacy duplicate header banner must be removed');

  // 2. Page 1 (merged opening page) and Page 2 (weekly timetable template) MUST be rendered
  assert.ok(html.includes('الصفحة الافتتاحية'), 'Page 1 merged opening sheet must be visible');
  assert.ok(html.includes('page-sheet--logbook-cover'), 'Page 2 timetable sheet must be visible');
  assert.ok(html.includes('صفحة استعمال الزمن'), 'Page 2 weekly timetable template must be visible');
  assert.ok(html.includes('الأقسام المسندة:'), 'Page 1 merged teacher assignment info must be visible');

  // 3. Logbook session sheets (DailyLogSheetTemplate / TealLogSheetTemplate) MUST NOT be rendered before generation
  assert.equal(html.includes('المحتوى المفاهيمي والأنشطة'), false, 'Session table header must stay hidden before generation');
  assert.equal(html.includes('page-sheet--logbook-session'), false, 'Session sheets must not render before generation');
  assert.equal(html.includes('توليد الدفتر'), false, 'progression generate button was removed by request');
});

