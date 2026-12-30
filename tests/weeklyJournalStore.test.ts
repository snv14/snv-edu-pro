import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROTECTED_JOURNAL_KEYS, WEEKLY_JOURNAL_BACKUP_KEY, WEEKLY_JOURNAL_KEY, WEEKLY_JOURNAL_SCHEMA_KEY,
  checkWeeklyRequest, createOrOpenWeeklyRecord, ensureWeeklyJournalSchema, findWeeklyRecord,
  linkedEntryIds, listTimetableSections, normalizeSectionKey, readWeeklyRecords, refreshWeeklyRecordLinks,
  restoreProtectedFromBackup, rollbackWeeklyJournal, type KeyValueStorage,
} from '../src/dailybook/weeklyJournalStore';
import { getWeekSlots } from '../src/dailybook/schedule';
import type { LogEntry, TimetableGridRow } from '../src/components/DailyLogbook';

class MemoryStorage implements KeyValueStorage {
  data = new Map<string, string>();
  writes: string[] = [];
  failKeys = new Set<string>();
  getItem(key: string) { return this.data.has(key) ? this.data.get(key)! : null; }
  setItem(key: string, value: string) {
    if (this.failKeys.has(key)) throw new Error('quota');
    this.writes.push(key);
    this.data.set(key, value);
  }
  removeItem(key: string) { this.writes.push(key); this.data.delete(key); }
  snapshot(keys: readonly string[]) { return Object.fromEntries(keys.map(k => [k, this.getItem(k)])); }
}

const NOW = '2026-10-15T09:00:00.000Z';
const LATER = '2026-10-16T09:00:00.000Z';
const WEEK = '2026-10-11';   // الأحد
const NEXT_WEEK = '2026-10-18';

const grid: TimetableGridRow[] = [
  { id: 'r1', time: '08:00 - 09:00', cells: { الأحد: '2م1', الإثنين: '1م1', الثلاثاء: '2م1 (فوج 1)' } },
  { id: 'r2', time: '09:00 - 10:00', cells: { الثلاثاء: '2م1 (فوج 2)', الأربعاء: '3م2' } },
];

const entry = (id: string, dateStr: string, section: string, extra: Partial<LogEntry> = {}): LogEntry => ({
  id, dayName: 'الأحد', dateStr, time: '08:00 - 09:00', section, level: '2م', content: 'درس', note: '',
  completionStatus: 'scheduled', ...extra,
} as LogEntry);

const rows = (): LogEntry[] => [
  entry('a1', '2026-10-11', '2م1'),
  entry('a2', '2026-10-13', '2م1 (فوج 1)'),
  entry('a3', '2026-10-13', '2م1 (فوج 2)'),
  entry('b1', '2026-10-11', '1م1'),
  entry('c1', '2026-10-11', '3م2'),
  entry('n1', '2026-10-18', '2م1'),
];

test('section keys strip group suffixes and the picker lists only timetable sections', () => {
  assert.equal(normalizeSectionKey('2م1 (فوج 1)'), '2م1');
  assert.equal(normalizeSectionKey('  2م1   '), '2م1');
  assert.deepEqual(listTimetableSections(grid), ['1م1', '2م1', '3م2']);
});

test('a section shows only its own slots from the timetable for the week', () => {
  const slots = getWeekSlots('2م1', WEEK, grid).map(s => s.section);
  assert.ok(slots.length > 0);
  assert.ok(slots.every(name => normalizeSectionKey(name) === '2م1'));
  assert.deepEqual(linkedEntryIds(rows(), '2م1', WEEK), ['a1', 'a2', 'a3']);
});

test('creating a week does not change other weeks or sections', () => {
  const storage = new MemoryStorage();
  const before = rows();
  const first = createOrOpenWeeklyRecord(storage, { section: '2م1', date: WEEK }, grid, before, NOW);
  assert.ok(first.ok && first.status === 'created');
  const second = createOrOpenWeeklyRecord(storage, { section: '1م1', date: WEEK }, grid, before, NOW);
  assert.ok(second.ok && second.status === 'created');
  const records = readWeeklyRecords(storage);
  assert.equal(records.length, 2);
  // أسبوع آخر لنفس القسم يبقى غير منشأ، وكذلك لا يتغير سجل القسم الأول.
  assert.equal(findWeeklyRecord(records, '2م1', NEXT_WEEK), undefined);
  assert.deepEqual(findWeeklyRecord(records, '2م1', WEEK)!.entryIds, ['a1', 'a2', 'a3']);
  assert.deepEqual(findWeeklyRecord(records, '1م1', WEEK)!.entryIds, ['b1']);
});

test('creating a journal never writes to the timetable or the logbook data keys', () => {
  const storage = new MemoryStorage();
  storage.setItem('algeria_sciences_timetable_grid', JSON.stringify(grid));
  storage.setItem('daftar_table_v2027', JSON.stringify({ rows: rows() }));
  storage.writes = [];
  const protectedBefore = storage.snapshot(PROTECTED_JOURNAL_KEYS);
  createOrOpenWeeklyRecord(storage, { section: '2م1', date: WEEK }, grid, rows(), NOW);
  refreshWeeklyRecordLinks(storage, readWeeklyRecords(storage)[0], rows(), LATER);
  assert.deepEqual(storage.snapshot(PROTECTED_JOURNAL_KEYS), protectedBefore);
  assert.ok(storage.writes.every(k => k === WEEKLY_JOURNAL_KEY || k === WEEKLY_JOURNAL_SCHEMA_KEY || k === WEEKLY_JOURNAL_BACKUP_KEY));
});

test('a duplicate week for the same section is reported and opened, not created again', () => {
  const storage = new MemoryStorage();
  createOrOpenWeeklyRecord(storage, { section: '2م1', date: WEEK }, grid, rows(), NOW);
  // تاريخ منتصف الأسبوع يطابق نفس الأسبوع.
  const again = createOrOpenWeeklyRecord(storage, { section: '2م1 (فوج 2)', date: '2026-10-14' }, grid, rows(), LATER);
  assert.ok(again.ok);
  assert.equal(again.ok && again.status, 'exists');
  assert.equal(readWeeklyRecords(storage).length, 1);
  assert.equal(again.ok && again.record.createdAt, NOW);
});

test('invalid dates, unknown sections and sections without slots are rejected in Arabic', () => {
  assert.equal(checkWeeklyRequest('', WEEK, grid).ok, false);
  assert.equal(checkWeeklyRequest('2م1', '2026-02-31', grid).ok, false);
  assert.equal(checkWeeklyRequest('2م1', 'غير صالح', grid).ok, false);
  const unknown = checkWeeklyRequest('4م9', WEEK, grid);
  assert.ok(!unknown.ok && unknown.message.includes('غير مسجل في استعمال الزمن'));
  // قسم يظهر فقط في فترة زمنية غير صالحة لا يُعتبر مسجلاً في استعمال الزمن.
  const invalidTime = checkWeeklyRequest('4م1', WEEK, [{ id: 'x', time: '20:00 - 21:00', cells: { الأحد: '4م1' } }]);
  assert.equal(invalidTime.ok, false);
  const ok = checkWeeklyRequest('2م1 (فوج 1)', '2026-10-14', grid);
  assert.deepEqual(ok, { ok: true, sectionKey: '2م1', weekStart: WEEK });
});

test('a saved journal reopens with the same links after a fresh read', () => {
  const storage = new MemoryStorage();
  createOrOpenWeeklyRecord(storage, { section: '2م1', date: WEEK }, grid, rows(), NOW);
  const reread = readWeeklyRecords(storage);
  assert.equal(reread.length, 1);
  assert.deepEqual(reread[0].entryIds, ['a1', 'a2', 'a3']);
  assert.equal(reread[0].updatedAt, NOW);
});

test('refreshing links changes only that record and only when links actually changed', () => {
  const storage = new MemoryStorage();
  createOrOpenWeeklyRecord(storage, { section: '2م1', date: WEEK }, grid, rows(), NOW);
  createOrOpenWeeklyRecord(storage, { section: '2م1', date: NEXT_WEEK }, grid, rows(), NOW);
  const [week1, week2] = readWeeklyRecords(storage);
  const unchanged = refreshWeeklyRecordLinks(storage, week1, rows(), LATER);
  assert.equal(unchanged.updatedAt, NOW);
  const extended = [...rows(), entry('a4', '2026-10-12', '2م1')];
  const updated = refreshWeeklyRecordLinks(storage, week1, extended, LATER);
  assert.deepEqual(updated.entryIds, ['a1', 'a2', 'a3', 'a4']);
  const after = readWeeklyRecords(storage);
  assert.deepEqual(after.find(r => r.id === week2.id), week2);
});

test('migration backs up protected keys, verifies them, and rollback restores the prior state', () => {
  const storage = new MemoryStorage();
  storage.setItem('algeria_sciences_timetable_grid', JSON.stringify(grid));
  storage.setItem('daftar_table_v2027', JSON.stringify({ rows: rows() }));
  const before = storage.snapshot([...PROTECTED_JOURNAL_KEYS, WEEKLY_JOURNAL_KEY, WEEKLY_JOURNAL_SCHEMA_KEY]);

  assert.equal(ensureWeeklyJournalSchema(storage, NOW), 'migrated');
  assert.equal(storage.getItem(WEEKLY_JOURNAL_SCHEMA_KEY), '1');
  const backup = JSON.parse(storage.getItem(WEEKLY_JOURNAL_BACKUP_KEY)!);
  assert.equal(backup.version, 1);
  assert.equal(backup.values.daftar_table_v2027, before.daftar_table_v2027);
  assert.equal(ensureWeeklyJournalSchema(storage, LATER), 'ready');

  rollbackWeeklyJournal(storage);
  assert.deepEqual(storage.snapshot(PROTECTED_JOURNAL_KEYS), {
    algeria_sciences_timetable_grid: before.algeria_sciences_timetable_grid,
    daftar_table_v2027: before.daftar_table_v2027,
    snv_dailyjournal_v1: before.snv_dailyjournal_v1,
  });
  assert.equal(storage.getItem(WEEKLY_JOURNAL_KEY), null);
  assert.equal(storage.getItem(WEEKLY_JOURNAL_SCHEMA_KEY), null);
});

test('a failing backup aborts the migration before anything is added', () => {
  const storage = new MemoryStorage();
  storage.failKeys.add(WEEKLY_JOURNAL_BACKUP_KEY);
  const result = createOrOpenWeeklyRecord(storage, { section: '2م1', date: WEEK }, grid, rows(), NOW);
  assert.equal(result.ok, false);
  assert.equal(storage.getItem(WEEKLY_JOURNAL_KEY), null);
  assert.equal(storage.getItem(WEEKLY_JOURNAL_SCHEMA_KEY), null);
});

test('explicit restore from the backup brings protected keys back to their pre-migration values', () => {
  const storage = new MemoryStorage();
  storage.setItem('daftar_table_v2027', '{"v":1}');
  ensureWeeklyJournalSchema(storage, NOW);
  storage.setItem('daftar_table_v2027', '{"v":2}');
  assert.equal(restoreProtectedFromBackup(storage), true);
  assert.equal(storage.getItem('daftar_table_v2027'), '{"v":1}');
  assert.equal(storage.getItem('algeria_sciences_timetable_grid'), null);
});

test('corrupt index entries are ignored without losing valid ones', () => {
  const storage = new MemoryStorage();
  createOrOpenWeeklyRecord(storage, { section: '2م1', date: WEEK }, grid, rows(), NOW);
  const valid = readWeeklyRecords(storage);
  storage.setItem(WEEKLY_JOURNAL_KEY, JSON.stringify([...valid, { id: 5 }, null]));
  assert.deepEqual(readWeeklyRecords(storage), valid);
});
