import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { KeyValueStorage } from '../src/dailybook/weeklyJournalStore';
import type { TimetableGridRow } from '../src/components/DailyLogbook';
import {
  LOGBOOK_RECORDS_KEY,
  LogbookAutosaver,
  addSession,
  createLogbookRecord,
  deleteSession,
  hideRepeatedValues,
  readLogbookRecords,
  recordToLogEntries,
  recordsForSection,
  saveLogbookRecord,
  shouldWarnBeforeLeaving,
  updateSession,
  validateSessionTiming,
  type LogbookRecord,
} from '../src/dailybook/logbookRecords';

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: k => (data.has(k) ? data.get(k)! : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: k => { data.delete(k); },
  };
}

// استعمال زمن: قسمان (1م1 وفيه فوجان، و2م1)
const GRID: TimetableGridRow[] = [
  { id: 'r1', time: '08:00 - 09:00', cells: { 'الأحد': '1م1', 'الإثنين': '', 'الثلاثاء': '2م1', 'الأربعاء': '', 'الخميس': '' } },
  { id: 'r2', time: '09:00 - 10:00', cells: { 'الأحد': '', 'الإثنين': '1م1', 'الثلاثاء': '', 'الأربعاء': '', 'الخميس': '' } },
  { id: 'r3', time: '10:00 - 11:00', cells: { 'الأحد': '', 'الإثنين': '', 'الثلاثاء': '', 'الأربعاء': '2م1', 'الخميس': '' } },
];
// الأسبوع الذي يبدأ الأحد 2026-12-27
const WEEK1_DATE = '2026-12-29';
const WEEK2_DATE = '2027-01-05';
const NOW = '2026-12-29T09:00:00.000Z';

function gridSnapshot(): string {
  return JSON.stringify(GRID);
}

test('creation builds sessions only for the chosen section from the timetable', () => {
  const s = memoryStorage();
  const r = createLogbookRecord(s, GRID, '1م1', WEEK1_DATE, NOW);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.value.sectionKey, '1م1');
  assert.equal(r.value.weekStart, '2026-12-27');
  assert.equal(r.value.sessions.length, 2);
  assert.ok(r.value.sessions.every(x => x.section === '1م1'));
  assert.deepEqual(r.value.sessions.map(x => x.date), ['2026-12-27', '2026-12-28']);
});

test('section choices come only from the timetable; unknown sections are rejected', () => {
  const s = memoryStorage();
  const r = createLogbookRecord(s, GRID, '3م9', WEEK1_DATE, NOW);
  assert.equal(r.ok, false);
  if (r.ok) return;
  assert.match(r.message, /غير مسجل في استعمال الزمن/);
  assert.equal(s.data.has(LOGBOOK_RECORDS_KEY), false);
});

test('invalid dates and weeks without timetable slots get Arabic messages', () => {
  const s = memoryStorage();
  const bad = createLogbookRecord(s, GRID, '1م1', '2026-02-31', NOW);
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.match(bad.message, /غير صالح/);

  const empty = createLogbookRecord(s, GRID, '1م1', '', NOW);
  assert.equal(empty.ok, false);
});

test('duplicate (section, week) is blocked and returns the existing record id', () => {
  const s = memoryStorage();
  assert.equal(createLogbookRecord(s, GRID, '1م1', WEEK1_DATE, NOW).ok, true);
  const dup = createLogbookRecord(s, GRID, '1م1', '2026-12-30', NOW);
  assert.equal(dup.ok, false);
  if (dup.ok) return;
  assert.equal(dup.duplicateId, '1م1|2026-12-27');
  assert.match(dup.message, /يوجد دفتر/);
});

test('creating another week leaves the first week untouched (byte-identical)', () => {
  const s = memoryStorage();
  const first = createLogbookRecord(s, GRID, '1م1', WEEK1_DATE, NOW);
  assert.equal(first.ok, true);
  const before = s.data.get(LOGBOOK_RECORDS_KEY);
  const week2 = createLogbookRecord(s, GRID, '1م1', WEEK2_DATE, NOW);
  assert.equal(week2.ok, true);
  const all = readLogbookRecords(s);
  assert.equal(Object.keys(all).length, 2);
  const after = JSON.parse(s.data.get(LOGBOOK_RECORDS_KEY)!);
  assert.deepEqual(after['1م1|2026-12-27'], JSON.parse(before!)['1م1|2026-12-27']);
});

test('edits in one section stay local and never change the timetable', () => {
  const s = memoryStorage();
  const snap = gridSnapshot();
  const a = createLogbookRecord(s, GRID, '1م1', WEEK1_DATE, NOW);
  const b = createLogbookRecord(s, GRID, '2م1', WEEK1_DATE, NOW);
  assert.equal(a.ok && b.ok, true);
  if (!a.ok || !b.ok) return;
  const sessionA = a.value.sessions[0];
  const edited = updateSession(a.value, sessionA.id, { content: 'مقطع الكائنات', kind: 'test' }, NOW);
  assert.equal(edited.ok, true);
  if (!edited.ok) return;
  assert.equal(saveLogbookRecord(s, edited.value), true);

  const all = readLogbookRecords(s);
  assert.equal(all['2م1|2026-12-27'].sessions.every(x => x.content === ''), true, 'other section unchanged');
  assert.equal(all['1م1|2026-12-27'].sessions[0].content, 'مقطع الكائنات');
  assert.equal(gridSnapshot(), snap, 'timetable not modified');
});

test('section filter returns only the records of that section', () => {
  const s = memoryStorage();
  createLogbookRecord(s, GRID, '1م1', WEEK1_DATE, NOW);
  createLogbookRecord(s, GRID, '1م1', WEEK2_DATE, NOW);
  createLogbookRecord(s, GRID, '2م1', WEEK1_DATE, NOW);
  const records = readLogbookRecords(s);
  const only1 = recordsForSection(records, '1م1 (فوج 2)');
  assert.deepEqual(only1.map(r => r.weekStart), ['2026-12-27', '2027-01-03']);
  assert.ok(only1.every(r => r.sectionKey === '1م1'));
  assert.equal(recordsForSection(records, '2م1').length, 1);
});

test('reopening restores the saved state', () => {
  const s = memoryStorage();
  const r = createLogbookRecord(s, GRID, '1م1', WEEK1_DATE, NOW);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const u = updateSession(r.value, r.value.sessions[1].id, { field: 'الإنسان والصحة', topic: 'الجهاز العصبي', note: 'ملاحظة' }, NOW);
  assert.equal(u.ok, true);
  if (!u.ok) return;
  saveLogbookRecord(s, u.value);
  const reopened = readLogbookRecords(s)['1م1|2026-12-27'];
  assert.deepEqual(reopened, u.value);
});

test('session timing is validated with Arabic messages', () => {
  const s = memoryStorage();
  const r = createLogbookRecord(s, GRID, '1م1', WEEK1_DATE, NOW);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const rec: LogbookRecord = r.value;
  assert.match(validateSessionTiming(rec, { date: '2026-12-26', time: '08:00 - 09:00' }) ?? '', /خارج أسبوع/);  // Saturday before the week
  assert.match(validateSessionTiming(rec, { date: '2027-01-01', time: '08:00 - 09:00' }) ?? '', /خارج أسبوع/);  // Friday
  assert.match(validateSessionTiming(rec, { date: '2026-12-27', time: '99:00 - 100:00' }) ?? '', /توقيت/);
  assert.match(validateSessionTiming(rec, { date: '2026-12-27', time: '08:00 - 09:00' }) ?? '', /نفس اليوم والتوقيت/);
  assert.equal(validateSessionTiming(rec, { date: '2026-12-30', time: '10:00 - 11:00' }), null);
});

test('add, update and delete session stay inside one record', () => {
  const s = memoryStorage();
  const r = createLogbookRecord(s, GRID, '1م1', WEEK1_DATE, NOW);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  const added = addSession(r.value, { date: '2026-12-30', time: '13:30 - 14:30', kind: 'extra' }, NOW);
  assert.equal(added.ok, true);
  if (!added.ok) return;
  assert.equal(added.value.sessions.length, 3);
  const newId = added.value.sessions[2].id;
  const del = deleteSession(added.value, newId, NOW);
  assert.equal(del.ok && del.value.sessions.length, 2);
  assert.equal(r.value.sessions.length, 2, 'original object not mutated');
});

test('autosave shows states, fails visibly, and retries', () => {
  const s = memoryStorage();
  const r = createLogbookRecord(s, GRID, '1م1', WEEK1_DATE, NOW);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  let failNext = true;
  const saver = new LogbookAutosaver(rec => {
    if (failNext) return false;
    return saveLogbookRecord(s, rec);
  });
  assert.equal(saver.state, 'idle');
  const u = updateSession(r.value, r.value.sessions[0].id, { content: 'درس' }, NOW);
  assert.equal(u.ok, true);
  if (!u.ok) return;
  saver.change(u.value);
  assert.equal(saver.state, 'dirty');
  assert.equal(shouldWarnBeforeLeaving(saver), true);
  assert.equal(saver.flush(), 'failed');
  assert.match(saver.error ?? '', /تعذر الحفظ/);
  assert.equal(shouldWarnBeforeLeaving(saver), true);
  failNext = false;
  assert.equal(saver.retry(), 'saved');
  assert.equal(shouldWarnBeforeLeaving(saver), false);
  assert.equal(readLogbookRecords(s)['1م1|2026-12-27'].sessions[0].content, 'درس');
});

test('repeated section, field and topic are hidden after first appearance in the week', () => {
  const sessions = [
    { id: 'a', slotId: '', kind: 'lesson' as const, date: '2026-12-27', time: '08:00 - 09:00', section: '1م1', field: 'الصحة', topic: 'الدم', content: '', note: '' },
    { id: 'b', slotId: '', kind: 'lesson' as const, date: '2026-12-28', time: '09:00 - 10:00', section: '1م1', field: 'الصحة', topic: 'القلب', content: '', note: '' },
    { id: 'c', slotId: '', kind: 'lesson' as const, date: '2026-12-29', time: '08:00 - 09:00', section: '1م1', field: 'المحيط', topic: 'القلب', content: '', note: '' },
  ];
  const shown = hideRepeatedValues(sessions);
  assert.deepEqual(shown.map(x => [x.showSection, x.showField, x.showTopic]), [
    [true, true, true],
    [false, false, true],
    [false, true, false],
  ]);
  assert.equal(sessions[1].field, 'الصحة', 'stored data untouched');
});

test('session kinds map onto the template fields used by print and export', () => {
  const s = memoryStorage();
  const r = createLogbookRecord(s, GRID, '1م1', WEEK1_DATE, NOW);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  let rec = r.value;
  const kinds = ['teacher_absent', 'students_absent', 'test', 'exam', 'correction', 'extra'] as const;
  // أوقات صالحة فقط: الفاصل بين الفترتين (12:00 - 13:00) ليس توقيت حصة
  const slots: Array<[string, string]> = [
    ['2026-12-27', '10:00 - 11:00'], ['2026-12-27', '11:00 - 12:00'], ['2026-12-28', '08:00 - 09:00'],
    ['2026-12-28', '10:00 - 11:00'], ['2026-12-28', '11:00 - 12:00'], ['2026-12-27', '13:30 - 14:30'],
  ];
  kinds.forEach((kind, i) => {
    const [date, time] = slots[i];
    const added = addSession(rec, { date, time, kind }, NOW);
    assert.equal(added.ok, true, `add ${kind}`);
    if (added.ok) rec = added.value;
  });
  const entries = recordToLogEntries(rec);
  assert.equal(entries.length, rec.sessions.length);
  const at = (date: string, time: string) => entries.find(e => e.dateStr === date && e.time === time)!;
  assert.equal(at('2026-12-27', '10:00 - 11:00').attendance, 'غياب الأستاذ');
  assert.equal(at('2026-12-27', '11:00 - 12:00').attendance, 'غياب التلاميذ');
  assert.equal(at('2026-12-28', '08:00 - 09:00').lessonType, 'assessment');
  assert.match(at('2026-12-28', '08:00 - 09:00').note, /^فرض/);
  assert.equal(at('2026-12-28', '10:00 - 11:00').lessonType, 'assessment');
  assert.match(at('2026-12-28', '10:00 - 11:00').note, /^اختبار/);
  assert.equal(at('2026-12-28', '11:00 - 12:00').lessonType, 'correction');
  assert.match(at('2026-12-27', '13:30 - 14:30').note, /^حصة إضافية/);
  assert.equal(entries[0].level, '1م');
  assert.equal(entries[0].dayName, 'الأحد');
});

test('corrupt storage is ignored without crashing or losing other entries', () => {
  const s = memoryStorage();
  s.setItem(LOGBOOK_RECORDS_KEY, '{not json');
  assert.deepEqual(readLogbookRecords(s), {});
  s.setItem(LOGBOOK_RECORDS_KEY, JSON.stringify({ good: { sectionKey: '1م1', weekStart: '2026-12-27', sessions: [] }, bad: 5 }));
  assert.deepEqual(Object.keys(readLogbookRecords(s)), ['good']);
});

test('full week includes every group slot of the section, one session per slot, no content', () => {
  const grid: TimetableGridRow[] = [
    { id: 'a', time: '08:00 - 09:00', cells: { 'الأحد': '1م1 (فوج 1)', 'الإثنين': '', 'الثلاثاء': '', 'الأربعاء': '', 'الخميس': '' } },
    { id: 'b', time: '09:00 - 10:00', cells: { 'الأحد': '', 'الإثنين': '1م1 (فوج 2)', 'الثلاثاء': '', 'الأربعاء': '', 'الخميس': '' } },
    { id: 'c', time: '10:00 - 11:00', cells: { 'الأحد': '', 'الإثنين': '', 'الثلاثاء': '1م1', 'الأربعاء': '', 'الخميس': '' } },
    { id: 'd', time: '11:00 - 12:00', cells: { 'الأحد': '', 'الإثنين': '', 'الثلاثاء': '', 'الأربعاء': '2م1', 'الخميس': '' } },
    { id: 'e', time: '13:30 - 14:30', cells: { 'الأحد': '1م1', 'الإثنين': '', 'الثلاثاء': '', 'الأربعاء': '', 'الخميس': '' } },
  ];
  const s = memoryStorage();
  const r = createLogbookRecord(s, grid, '1م1', WEEK1_DATE, NOW);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.value.sessions.length, 4, 'one session per 1م1 slot, groups included, 2م1 excluded');
  assert.deepEqual(r.value.sessions.map(x => x.section), ['1م1 (فوج 1)', '1م1', '1م1 (فوج 2)', '1م1']); // ترتيب زمني: الأحد 08:00، الأحد 13:30، الاثنين، الثلاثاء
  assert.ok(r.value.sessions.every(x => x.content === '' && x.kind === 'lesson' && x.field === '' && x.topic === ''));
  assert.equal(new Set(r.value.sessions.map(x => `${x.date}|${x.time}`)).size, 4, 'no two sessions at the same day and time');
});

test('groups sharing the same day and time collapse into one session', () => {
  const grid: TimetableGridRow[] = [
    { id: 'a', time: '08:00 - 09:00', cells: { 'الأحد': '1م1 (فوج 1)', 'الإثنين': '', 'الثلاثاء': '', 'الأربعاء': '', 'الخميس': '' } },
    { id: 'b', time: '08:00 - 09:00', cells: { 'الأحد': '1م1 (فوج 2)', 'الإثنين': '', 'الثلاثاء': '', 'الأربعاء': '', 'الخميس': '' } },
  ];
  const s = memoryStorage();
  const r = createLogbookRecord(s, grid, '1م1', WEEK1_DATE, NOW);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.value.sessions.length, 1);
  assert.equal(r.value.sessions[0].section, '1م1 (فوج 1) + 1م1 (فوج 2)');
});
