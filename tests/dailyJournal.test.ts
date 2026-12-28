import test from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, strToU8 } from 'fflate';
import { classifyWeek, parsePercent, parseWeekDates, parseProgramTables, parseProgressionTables, readWordTables } from '../src/dailybook/wordImport';
import { approveJournalWeek, annotateJournalRows, createJournalRevision, journalDelay, monthlyJournalReport, preserveApprovedJournalRows, submitJournalWeek } from '../src/dailybook/journalWorkflow';
import { DEFAULT_JOURNAL_SETTINGS } from '../src/dailybook/model';
import { journalHolidays, mergeJournalReferences } from '../src/dailybook/store';
import { getWeekSlots } from '../src/dailybook/schedule';
import { generateAnnualLogbookWeek, readAnnualPlan } from '../src/utils/annualLogbook';
import type { LogEntry, TimetableGridRow } from '../src/components/DailyLogbook';

const row = (id = 'a'): LogEntry => ({ id, dayName: 'الأحد', dateStr: '2026-10-11', time: '08:00 - 09:00',
  section: '2م1', level: '2م', content: 'درس', note: '', completionStatus: 'scheduled' });

test('Word tables import dates, percentages and holiday/exam weeks', () => {
  const table = [['الشهر', 'التاريخ', 'الميدان', 'المقطع', 'المورد', 'الحصة الأولى', 'الحصة الثانية', 'النسبة'],
    ['ديسمبر', '20-24', '', '', 'عطلة الشتاء', '', '', '25%'],
    ['جانفي', '03-07', '', '', 'اختبارات الفصل الأول', '', '', '٣٠٪']];
  const xml = '<w:tbl>' + table.map(r => '<w:tr>' + r.map(c => '<w:tc><w:p><w:r><w:t>' + c + '</w:t></w:r></w:p></w:tc>').join('') + '</w:tr>').join('') + '</w:tbl>';
  const bytes = zipSync({ 'word/document.xml': strToU8(xml) });
  const parsed = parseProgressionTables(readWordTables(bytes), '2am', 'علوم الطبيعة والحياة', '2026-2027');
  assert.equal(parsed.records.length, 2);
  assert.deepEqual(parsed.records.map(w => w.kind), ['holiday', 'exam']);
  assert.equal(parsed.records[1].from, '2027-01-03');
  assert.equal(parsed.records[1].percent, 30);
  assert.equal(journalHolidays(parsed.records).length, 1);
  assert.equal(classifyWeek('أسبوع عادي'), 'teaching');
  assert.equal(parsePercent('101%'), null);
  assert.equal(parseWeekDates('31-35', 'ديسمبر', '2026-2027'), null);
  const program = parseProgramTables([[['الميدان', 'المقطع', 'المورد', 'المشكلة', 'الأنشطة', 'التقويم'],
    ['ميدان', 'مقطع', 'مورد', 'مشكلة', 'نشاط', 'تقويم']]], '2am', 'علوم');
  assert.equal(program.records[0].problem, 'مشكلة');
  assert.equal(mergeJournalReferences({ program: [], weeks: [] }, { weeks: parsed.records }).weeks.length, 2);
});

test('third slot repeats second when enabled and timetable slots are chronological', () => {
  const grid: TimetableGridRow[] = [{ id: '1', time: '08:00 - 09:00', cells: { الأحد: '1م1', الإثنين: '1م1', الثلاثاء: '1م1' } }];
  assert.deepEqual(getWeekSlots('1م1', '2026-10-11', grid).map(s => s.date), ['2026-10-11', '2026-10-12', '2026-10-13']);
  const result = generateAnnualLogbookWeek({ startDate: '2026-10-11', gridRows: grid, holidays: [],
    plan: readAnnualPlan('2026-2027'), schoolYear: '2026-2027', repeatLast: true });
  assert.equal(result.rows.length, 3);
  assert.equal(result.rows[2].content, result.rows[1].content);
  assert.equal(result.rows[2].sourceAnnualSession, 2);
});

test('review order, immutable approvals and linked revisions', () => {
  const draft = annotateJournalRows([row()]);
  const submitted = submitJournalWeek(draft, '2026-10-11', 'الأستاذ', 't1');
  assert.equal(submitted[0].journal?.status, 'submitted');
  assert.throws(() => approveJournalWeek(submitted, '2026-10-11', 'inspector', 'المفتش'));
  const manager = approveJournalWeek(submitted, '2026-10-11', 'manager', 'المدير', DEFAULT_JOURNAL_SETTINGS, 't2');
  const approved = approveJournalWeek(manager, '2026-10-11', 'inspector', 'المفتش', DEFAULT_JOURNAL_SETTINGS, 't3');
  assert.equal(approved[0].journal?.status, 'approved');
  assert.deepEqual(preserveApprovedJournalRows(approved, []), approved);
  const revision = createJournalRevision(approved[0], 'تصحيح', 'الأستاذ', 'b', 't4');
  assert.equal(revision.journal?.revisionOf, 'a');
  assert.equal(revision.journal?.status, 'draft');
  assert.equal(monthlyJournalReport([...approved, revision], '2026-10')[0].total, 1);
  assert.equal(journalDelay(20, 30, 8), 10);
  assert.equal(journalDelay(20, 28, 8), null);
});
