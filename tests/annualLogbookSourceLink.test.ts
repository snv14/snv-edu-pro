import test from 'node:test';
import assert from 'node:assert/strict';
import { generateAnnualLogbookWeek, readAnnualPlan } from '../src/utils/annualLogbook';
import { LOGBOOK_PROGRESSIONS } from '../src/data/logbook';
import type { TimetableGridRow } from '../src/components/DailyLogbook';

const schoolYear = '2026-2027';

test('annual generation links an exact activity to its progression source without changing content', () => {
  const plan = readAnnualPlan(schoolYear);
  const unit = LOGBOOK_PROGRESSIONS['1am'][0];
  const annual = {
    ...plan.rows['1am'][0],
    id: 'source-link-test',
    sourceYear: schoolYear,
    referenceMonthlySchedule: false,
    dates: '2026-10-11 - 2026-10-15',
    week: 4,
    session1: unit.activities[0],
    session2: '',
    midan: unit.midan,
    maqta: unit.maqta,
    mawrid: unit.mawrid,
    learningUnit: unit.ta3alom,
    isHoliday: false,
    isExam: false,
  };
  const testPlan = {
    ...plan,
    rows: { ...plan.rows, '1am': [annual], '2am': [], '3am': [], '4am': [] },
  };
  const grid: TimetableGridRow[] = [{
    id: 'one', time: '08:00 - 09:00', cells: { الأحد: '1م1' },
  }];
  const { rows } = generateAnnualLogbookWeek({
    startDate: '2026-10-11', gridRows: grid, holidays: [], plan: testPlan, schoolYear,
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].content, unit.activities[0]);
  assert.equal(rows[0].sourceLearningUnitId, unit.id);
  assert.equal(rows[0].progressionUnitId, unit.id);
  assert.deepEqual(rows[0].sourceFile, unit.sourceFile);
});
