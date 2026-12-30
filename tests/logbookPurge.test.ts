import test from 'node:test';
import assert from 'node:assert/strict';
import { LOGBOOK_MAIN_KEY, LOGBOOK_PURGE_MARKER_KEY, purgeGeneratedPayload, runLogbookPurgeOnce, type PurgeStorage } from '../src/dailybook/logbookPurge';

class Mem implements PurgeStorage {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.has(k) ? this.data.get(k)! : null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
}

const grid = [{ id: 'r1', time: '08:00 - 09:00', cells: { الأحد: '2م1' } }];
const payload = {
  logbookDataVersion: 9, wilaya: 'تيارت', teacher: 'أستاذ', gridRows: grid, holidays: [{ id: 'h' }],
  rows: [{ id: 'a', dateStr: '2026-10-11', section: '2م1' }],
  archivedRows: [{ id: 'old' }], hasGeneratedPages: true, explicitlyGeneratedByUser_v2: true,
  generatedThrough: '2026-10-15',
};

test('purge removes generated pages and keeps the timetable and identity', () => {
  const s = new Mem();
  s.setItem(LOGBOOK_MAIN_KEY, JSON.stringify(payload));
  s.setItem('snv_weekly_journal_v1', '[{"id":"x"}]');
  s.setItem('snv_weekly_journal_schema', '1');
  s.setItem('daftar_logbook_legacy_backup_v1', '{"keys":{}}');
  s.setItem('algeria_sciences_timetable_grid', JSON.stringify(grid));
  assert.equal(runLogbookPurgeOnce(s), true);
  const kept = JSON.parse(s.getItem(LOGBOOK_MAIN_KEY)!);
  assert.deepEqual(kept.gridRows, grid);
  assert.deepEqual(kept.holidays, payload.holidays);
  assert.equal(kept.teacher, 'أستاذ');
  assert.deepEqual(kept.rows, []);
  assert.deepEqual(kept.archivedRows, []);
  assert.equal(kept.hasGeneratedPages, false);
  assert.equal(s.getItem('snv_weekly_journal_v1'), null);
  assert.equal(s.getItem('snv_weekly_journal_schema'), null);
  assert.equal(s.getItem('daftar_logbook_legacy_backup_v1'), null);
  assert.equal(s.getItem('algeria_sciences_timetable_grid'), JSON.stringify(grid));
});

test('purge runs once only', () => {
  const s = new Mem();
  s.setItem(LOGBOOK_MAIN_KEY, JSON.stringify(payload));
  assert.equal(runLogbookPurgeOnce(s), true);
  assert.equal(s.getItem(LOGBOOK_PURGE_MARKER_KEY), '1');
  s.setItem(LOGBOOK_MAIN_KEY, JSON.stringify({ ...payload, rows: [{ id: 'new' }] }));
  assert.equal(runLogbookPurgeOnce(s), false);
  assert.equal(JSON.parse(s.getItem(LOGBOOK_MAIN_KEY)!).rows.length, 1);
});

test('corrupt main key is left untouched, not deleted', () => {
  const s = new Mem();
  s.setItem(LOGBOOK_MAIN_KEY, '{broken');
  runLogbookPurgeOnce(s);
  assert.equal(s.getItem(LOGBOOK_MAIN_KEY), '{broken');
});

test('purgeGeneratedPayload does not mutate its input', () => {
  const copy = JSON.parse(JSON.stringify(payload));
  purgeGeneratedPayload(payload);
  assert.deepEqual(payload, copy);
});
