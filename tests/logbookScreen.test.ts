import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LogbookScreen } from '../src/components/LogbookScreen';
import { DailyLogbook } from '../src/components/DailyLogbook';
import { LOGBOOK_RECORDS_KEY, createLogbookRecord, saveLogbookRecord } from '../src/dailybook/logbookRecords';
import type { TimetableGridRow } from '../src/components/DailyLogbook';

const GRID: TimetableGridRow[] = [
  { id: 'a', time: '08:00 - 09:00', cells: { 'الأحد': '1م1 (فوج 1)', 'الإثنين': '', 'الثلاثاء': '', 'الأربعاء': '', 'الخميس': '' } },
  { id: 'b', time: '09:00 - 10:00', cells: { 'الأحد': '', 'الإثنين': '2م1', 'الثلاثاء': '', 'الأربعاء': '', 'الخميس': '' } },
  { id: 'c', time: '10:00 - 11:00', cells: { 'الأحد': '', 'الإثنين': '', 'الثلاثاء': '1م1 (فوج 2)', 'الأربعاء': '', 'الخميس': '' } },
];

function installStorage(data: Record<string, string>) {
  const map = new Map(Object.entries(data));
  (globalThis as any).localStorage = {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => { map.set(k, String(v)); },
    removeItem: (k: string) => { map.delete(k); },
  };
  return map;
}

let previous: unknown;
beforeEach(() => { previous = (globalThis as any).localStorage; });
afterEach(() => { (globalThis as any).localStorage = previous; });

test('screen lists only timetable sections and shows the saved week with its group sessions', () => {
  const store = installStorage({ algeria_sciences_timetable_grid: JSON.stringify(GRID) });
  const mem = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
  const created = createLogbookRecord(mem, GRID, '1م1', '2026-12-29', '2026-12-29T09:00:00.000Z');
  assert.equal(created.ok, true);

  const html = renderToStaticMarkup(React.createElement(LogbookScreen));
  assert.match(html, /<option value="1م1">/);
  assert.match(html, /<option value="2م1">/);
  assert.doesNotMatch(html, /<option value="3م1">/);
  assert.match(html, /إنشاء دفتر الأسبوع/);
  assert.match(html, /استعمال الزمن/);
});

test('screen renders without storage and asks for a section first', () => {
  installStorage({});
  const html = renderToStaticMarkup(React.createElement(LogbookScreen));
  assert.match(html, /اختر القسم من استعمال الزمن للبدء/);
});

test('timetable-only mode renders the timetable modal and not the old logbook workspace', () => {
  installStorage({
    algeria_sciences_timetable_grid: JSON.stringify(GRID),
  });
  const html = renderToStaticMarkup(React.createElement(DailyLogbook, {
    timetableOnly: true,
    initialOpenTimetable: true,
    config: { teacherName: 'أستاذ', schoolName: 'متوسطة', directorate: 'تيارت', academicLevel: '1am', sections: '1م1' } as any,
    showToast: () => {},
  } as any));
  assert.match(html, /timetable-print-root/);
  assert.doesNotMatch(html, /نطاق التوليد/);
  assert.doesNotMatch(html, /تصدير وأدوات/);
});
