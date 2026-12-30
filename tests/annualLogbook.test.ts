import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  generateAnnualLogbookWeek,
  readAnnualPlan,
  annualRowWeek,
  orderLogbookRowsByProgression,
  resolveProgressionAlignedStartDate,
} from '../src/utils/annualLogbook';
import { annualDistributionVersion } from '../src/utils/annualDistributionMigration';
import { collectPreservedRows } from '../src/utils/logbookPreservation';
import { DailyLogbook, AUTO_FILLED_TIMETABLE_ROWS, type TimetableGridRow } from '../src/components/DailyLogbook';

const schoolYear = '2026-2027';
const grid: TimetableGridRow[] = [
  { id: '1', time: '08:00 - 09:00', cells: { الأحد: '1م1', الإثنين: '2م1', الثلاثاء: '3م1', الأربعاء: '4م1' } },
  { id: '2', time: '09:00 - 10:00', cells: { الأحد: '1م2', الإثنين: '2م1', الثلاثاء: '3م1', الأربعاء: '4م1' } },
  { id: '3', time: '10:00 - 11:00', cells: { الأحد: '1م1 فوج 1', الإثنين: '1م1 فوج 2', الثلاثاء: '1م2' } },
];
const generate = (startDate: string, plan = readAnnualPlan(schoolYear), timetable = grid) => generateAnnualLogbookWeek({ startDate, gridRows: timetable, holidays: [], plan, schoolYear });

test('each class gets its own annual week and its first and second sessions in timetable order', () => {
  const plan = readAnnualPlan(schoolYear);
  const { rows } = generate('2026-10-11', plan);
  for (const [level, code, section] of [['1م','1am','1م1'], ['2م','2am','2م1'], ['3م','3am','3م1'], ['4م','4am','4م1']] as const) {
    const expected = plan.rows[code].find((row, index) => annualRowWeek(row, index, plan.settingsByLevel[code]) === '2026-10-11')!;
    const actual = rows.filter(row => row.level === level && row.section.startsWith(section));
    assert.equal(actual.length, 2, section);
    assert.deepEqual(actual.map(row => row.content), [expected.session1, expected.session2]);
    assert.ok(actual.every(row => row.sourceAnnualRowId === expected.id));
  }
  const groups = rows.find(row => row.section.includes('فوج 1 + فوج 2'))!;
  assert.equal(groups.sourceAnnualSession, 2);
  assert.match(groups.dateStr, /2026-10-11.*2026-10-12/);
});

test('reads saved annual edits and does not replace manually edited logbook entries', () => {
  const defaults = readAnnualPlan(schoolYear);
  const revised = defaults.rows['1am'].map(row => row.dates.startsWith('2026-10-11') ? { ...row, session1: 'حصة أعدّها الأستاذ', mawrid: 'مورد معدّل' } : row);
  const plan = readAnnualPlan(schoolYear, JSON.stringify({ '1am': { curriculumDataVersion: annualDistributionVersion('1am'), items: revised } }));
  const { rows } = generate('2026-10-11', plan);
  const first = rows.find(row => row.section === '1م1')!;
  assert.equal(first.content, 'حصة أعدّها الأستاذ');
  assert.equal(first.mawrid, 'مورد معدّل');
  assert.deepEqual(collectPreservedRows([], [first]), []);
  assert.deepEqual(collectPreservedRows([], [{ ...first, manualEdited: true, content: 'تعديل داخل الدفتر' }]).map(r => r.content), ['تعديل داخل الدفتر']);
});

test('partial calendar windows retain the session number from the whole school week', () => {
  const { rows } = generate('2026-10-13');
  const plan = readAnnualPlan(schoolYear);
  const expected = plan.rows['3am'].find((r, i) => annualRowWeek(r, i, plan.settingsByLevel['3am']) === '2026-10-11')!;
  assert.deepEqual(rows.filter(r => r.section === '3م1').slice(0, 2).map(r => r.content), [expected.session1, expected.session2]);
  assert.ok(rows.every(r => (r.dateStr.match(/\d{4}-\d{2}-\d{2}/g) || []).every(d => d >= '2026-10-13' && d < '2026-10-20')));
});

test('missing and conflicting weeks never borrow content; extra slots remain empty', () => {
  const plan = readAnnualPlan(schoolYear);
  const extra: TimetableGridRow[] = [{ id: 'x', time: '08:00 - 09:00', cells: { الأحد: '1م1', الإثنين: '1م1', الثلاثاء: '1م1' } }];
  const result = generate('2026-10-11', plan, extra);
  assert.equal(result.rows.length, 3);
  assert.equal(result.rows[2].content, '');
  assert.ok(result.warnings.some(w => w.includes('حصة 3')));
  // الأسبوع الناقص: تبقى الحصة في الدفتر بتوقيتها، دون محتوى مستعار
  const missing = generate('2026-11-01', plan, extra);
  assert.equal(missing.rows.length, 3);
  assert.ok(missing.rows.every(r => r.content === '' && r.section === '1م1'));
  assert.ok(missing.warnings.some(w => w.includes('لا يوجد أسبوع مطابق')));
  const dup = plan.rows['1am'].find(r => r.dates.startsWith('2026-10-11'))!;
  plan.rows['1am'].push({ ...dup, id: 'duplicate' });
  const conflict = generate('2026-10-11', plan, extra);
  assert.equal(conflict.rows.length, 3);
  assert.ok(conflict.rows.every(r => r.content === ''));
  assert.ok(conflict.warnings.some(w => w.includes('متعارضة')));
});

test('reference schedule is not projected to another school year and holidays suppress slots', () => {
  const plan = readAnnualPlan(schoolYear);
  const timetable: TimetableGridRow[] = [{ id: 'x', time: '08:00 - 09:00', cells: { الأحد: '1م1', الإثنين: '1م1' } }];
  const wrongYear = generateAnnualLogbookWeek({ startDate: '2026-10-11', gridRows: timetable, holidays: [], plan, schoolYear: '2027-2028' });
  assert.equal(wrongYear.rows.length, 2, 'every timetable section stays in the week');
  assert.ok(wrongYear.rows.every(r => r.content === ''), 'no content is projected from another year');
  assert.ok(wrongYear.warnings.length);
  // يوم العطلة: تبقى حصته كصف عطلة، ويبقى يوم الاثنين حصة عادية
  const holiday = generateAnnualLogbookWeek({ startDate: '2026-10-11', gridRows: timetable, holidays: [{ startDate: '2026-10-11', label: 'عطلة', type: 'holiday' }], plan, schoolYear });
  assert.equal(holiday.rows.length, 2);
  const onHoliday = holiday.rows.find(r => r.dateStr === '2026-10-11')!;
  assert.equal(onHoliday.lessonType, 'holiday');
  assert.equal(onHoliday.content, 'عطلة');
  const onMonday = holiday.rows.find(r => r.dateStr === '2026-10-12')!;
  assert.equal(onMonday.lessonType, 'curriculum');
  assert.equal(onMonday.sourceAnnualSession, 1);
  assert.ok(holiday.warnings.some(w => w.includes('حصة ثانية')));
});

test('synchronization replaces only matching automatic rows and keeps manual work and unmatched history', async () => {
  const { mergeAnnualSynchronizedRows } = await import('../src/utils/logbookPreservation');
  const current = generate('2026-10-11').rows;
  const one = current.find(r => r.section === '1م1')!;
  const two = current.find(r => r.section === '2م1')!;
  const manual = { ...two, id: 'manual-absence', time: two.time.replace(' ➔ ', ' - '), content: 'غياب الأستاذ', manualEdited: true };
  const fresh = [{ ...one, content: 'التدرج المعدّل' }, { ...two, content: 'حصة معدلة' }];
  const result = mergeAnnualSynchronizedRows([one, manual, ...current.filter(r => r !== one && r !== two)], fresh);
  assert.equal(result.find(r => r.id === one.id)?.content, 'التدرج المعدّل');
  assert.equal(result.find(r => r.id === 'manual-absence')?.content, 'غياب الأستاذ');
  assert.equal(result.some(r => r.id === two.id), false);
  assert.equal(result.length, current.length);
});

test('orders sessions strictly by annual progressions and resolves merged group date sorting', () => {
  const plan = readAnnualPlan(schoolYear);
  const { rows } = generateAnnualLogbookWeek({
    startDate: '2026-10-11',
    gridRows: AUTO_FILLED_TIMETABLE_ROWS,
    holidays: [],
    plan,
    schoolYear,
  });
  assert.ok(rows.length > 0);
  // Every section (1م1..1م5) must have Session 1 (حصة جماعية) strictly before Session 2 (الأفواج)
  for (const sec of ['1م1', '1م2', '1م3', '1م4', '1م5']) {
    const secRows = rows.filter(r => r.section.startsWith(sec));
    assert.equal(secRows.length, 2, `Expected 2 progression rows for ${sec}`);
    assert.deepEqual(secRows.map(r => r.sourceAnnualSession), [1, 2]);
  }

  // Verify orderLogbookRowsByProgression keeps progression sequence across levels & sessions even if input is scrambled
  const multiResult = generate('2026-10-11', plan);
  const reversed = [...multiResult.rows].reverse();
  const byProgression = orderLogbookRowsByProgression(reversed, 'progression');
  const levels = byProgression.map(r => r.level);
  const levelRank = (l: string) => ({ '1م': 1, '2م': 2, '3م': 3, '4م': 4 }[l] ?? 9);
  for (let i = 1; i < levels.length; i++) {
    assert.ok(levelRank(levels[i]) >= levelRank(levels[i - 1]), 'Levels must be ordered 1م -> 2م -> 3م -> 4م');
  }

  // Verify chronological mode never puts "2026-10-11" session 2 ahead of "2026-10-11 (ف1) / 2026-10-12 (ف2)" session 1 on the same day/slot
  const syntheticPair = [
    { ...byProgression[0], id: 's2', dateStr: '2026-10-11', time: '08:00 ➔ 09:00', sessionNumberInUnit: 2, sourceAnnualSession: 2 as const },
    { ...byProgression[0], id: 's1', dateStr: '2026-10-11 (ف1) / 2026-10-12 (ف2)', time: '08:00 ➔ 09:00', sessionNumberInUnit: 1, sourceAnnualSession: 1 as const },
  ];
  const chrono = orderLogbookRowsByProgression(syntheticPair, 'chronological');
  assert.deepEqual(chrono.map(r => r.id), ['s1', 's2']);
});

test('3am and 4am week-6 (2026-10-25) generates teaching sessions without colliding with adjacent autumn holiday row', () => {
  const plan = readAnnualPlan(schoolYear);
  const { rows, warnings } = generate('2026-10-25', plan);
  const rows3am = rows.filter(r => r.level === '3م');
  const rows4am = rows.filter(r => r.level === '4م');
  assert.equal(rows3am.length, 2);
  assert.equal(rows4am.length, 2);
  assert.equal(warnings.some(w => w.includes('متعارضة')), false);
});

test('resolveProgressionAlignedStartDate snaps 1am-only schedule to first active progression week while preserving 2am-4am week 1', () => {
  const only1am: TimetableGridRow[] = [{ id: '1', time: '08:00 - 09:00', cells: { الأحد: '1م1', الإثنين: '1م1 ف1' } }];
  const with2am: TimetableGridRow[] = [{ id: '1', time: '08:00 - 09:00', cells: { الأحد: '1م1', الإثنين: '2م1' } }];
  assert.equal(resolveProgressionAlignedStartDate({ schoolYear, gridRows: only1am }), '2026-09-27');
  assert.equal(resolveProgressionAlignedStartDate({ schoolYear, gridRows: with2am }), '2026-09-20');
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


test('generated week lists every timetable section with its own timing, including holiday weeks and weeks without a plan row', () => {
  const plan = readAnnualPlan(schoolYear);
  const timetable: TimetableGridRow[] = [
    { id: 'a', time: '08:00 - 09:00', cells: { الأحد: '1م1', الإثنين: '2م1', الثلاثاء: '3م1', الأربعاء: '4م1' } },
    { id: 'b', time: '10:00 - 11:00', cells: { الإثنين: '1م2', الأربعاء: '1م1 (فوج 2)' } },
  ];
  const sectionTimes = (rows: { section: string; time: string }[]) =>
    rows.map(r => `${r.section}@${r.time.replace(/\s*➔\s*/g, '-')}`).sort();
  const expected = [
    '1م1 (فوج 2)@10:00-11:00 (ف2)', '1م1@08:00-09:00', '1م2@10:00-11:00',
    '2م1@08:00-09:00', '3م1@08:00-09:00', '4م1@08:00-09:00',
  ].sort();

  // أسبوع دراسي عادي
  const normal = generateAnnualLogbookWeek({ startDate: '2027-01-03', gridRows: timetable, holidays: [], plan, schoolYear });
  assert.deepEqual(sectionTimes(normal.rows), expected);

  // أسبوع عطلة الشتاء في تدرج 1م و2م: تبقى أقسامهما كصفوف عطلة، وتبقى أقسام 3م و4م
  const winter = generateAnnualLogbookWeek({ startDate: '2026-12-27', gridRows: timetable, holidays: [], plan, schoolYear });
  assert.deepEqual(sectionTimes(winter.rows), expected);
  assert.ok(winter.rows.filter(r => r.level === '1م' || r.level === '2م').every(r => r.lessonType === 'holiday'));
  assert.ok(winter.rows.filter(r => r.level === '3م' || r.level === '4م').every(r => r.lessonType !== 'holiday'));

  // أسبوع لا يوجد له صف في تدرج 3م و4م: تبقى الأقسام بتوقيتها دون محتوى
  const noPlan = generateAnnualLogbookWeek({ startDate: '2026-12-20', gridRows: timetable, holidays: [], plan, schoolYear });
  assert.deepEqual(sectionTimes(noPlan.rows), expected);
  assert.ok(noPlan.rows.filter(r => r.level === '3م' || r.level === '4م').every(r => r.content === ''));
});
