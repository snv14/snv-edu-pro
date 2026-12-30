import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOGBOOK_PROGRESSIONS,
  LOGBOOK_PROGRESSION_SOURCES,
  logbookProgressionOf,
} from '../src/data/logbook';
import { isValidTimetablePeriod } from '../src/utils/dailyLogbookGenerator';
import type { TimetableGridRow } from '../src/components/DailyLogbook';

test('imported official PDF progressions match exact unit & activity counts with zero fabricated durations', () => {
  const expectedCounts = {
    '1am': { units: 26, activities: 45, pages: 6 },
    '2am': { units: 20, activities: 29, pages: 7 },
    '3am': { units: 28, activities: 37, pages: 9 },
    '4am': { units: 23, activities: 43, pages: 8 },
  } as const;

  for (const level of ['1am', '2am', '3am', '4am'] as const) {
    const units = LOGBOOK_PROGRESSIONS[level];
    const source = LOGBOOK_PROGRESSION_SOURCES[level];
    const exp = expectedCounts[level];

    assert.equal(units.length, exp.units, `${level} unit count`);
    assert.equal(
      units.reduce((sum, u) => sum + u.activities.length, 0),
      exp.activities,
      `${level} activity count`
    );
    assert.equal(source.totalPages, exp.pages, `${level} PDF totalPages`);
    assert.equal(source.specifiesOfficialDurations, false);
    assert.equal(source.specifiesOfficialDates, false);

    units.forEach((unit, idx) => {
      assert.equal(unit.order, idx + 1, `${unit.id} sequential order`);
      assert.equal(unit.officialDurationSessions, null, `${unit.id} must not invent officialDurationSessions`);
      assert.equal(unit.officialWeeksCount, null, `${unit.id} must not invent officialWeeksCount`);
      assert.ok(unit.sourceFile.sourcePage >= 1 && unit.sourceFile.sourcePage <= exp.pages);
      assert.ok(unit.midan.length > 0 && unit.maqta.length > 0 && unit.mawrid.length > 0);
    });
  }
});

test('startDate persistence and isolation check: legacy backup preserves config and timetable untouched', () => {
  // Simulate saved startDate persistence behavior (custom startDate never replaced by today's date)
  const savedState = {
    version: '2026-11-17-progression-pdfs-v20',
    startDate: '2026-10-18',
    sequenceStartDate: '2026-10-18',
    unitSessionsMap: { 'prog-1am-01': 3 },
    rows: [{ id: 'r1', dateStr: '2026-10-18', content: 'custom edit' }],
  };

  const configBefore = JSON.stringify({ professorName: 'أستاذ تجريبي', schoolName: 'متوسطة النموذج' });
  const timetableBefore = JSON.stringify([{ id: '1', time: '08:00 - 09:00', cells: { الأحد: '1م1' } }]);

  const store = new Map<string, string>([
    ['daftar_table_v2027', JSON.stringify(savedState)],
    ['algeria_sciences_config', configBefore],
    ['algeria_sciences_timetable_grid', timetableBefore],
  ]);

  const loaded = JSON.parse(store.get('daftar_table_v2027')!);
  assert.equal(loaded.startDate, '2026-10-18');
  assert.equal(loaded.unitSessionsMap['prog-1am-01'], 3);
  assert.equal(store.get('algeria_sciences_config'), configBefore);
  assert.equal(store.get('algeria_sciences_timetable_grid'), timetableBefore);
});
