import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getOfficialCurriculumDatabase } from '../src/data/memos/curriculumDb';
import { ARCHIVE_2AM_DB } from '../src/data/archive2am';
import { ARCHIVE_3AM_DB } from '../src/data/archive3am';
import { ARCHIVE_4AM_DB } from '../src/data/archive4am';
import { hydrateCurriculumResources } from '../src/data/memos/hydrateMemoResources';
import { detectArchiveImageFormat, getArchiveImageFileName } from '../src/utils/archiveImageDownload';
import { ARCHIVES, getLessonArchiveResources } from '../src/data/levelArchives';

for (const archive of [ARCHIVE_2AM_DB, ARCHIVE_3AM_DB, ARCHIVE_4AM_DB]) {
  test(`${archive.level} memo resources retain linked images, experiments and tables`, () => {
    const lessons = getOfficialCurriculumDatabase().filter(l => l.level === archive.level);
    const activities = lessons.flatMap(l => l.anshita);
    const diagrams = lessons.flatMap(l => [
      ...(l.diagrams || []), ...(l.taqwimDiagrams || []), ...l.anshita.flatMap(a => a.diagrams || []),
    ]);
    const urls = new Set(diagrams.map(d => d.imageUrl));
    for (const media of archive.media.filter(m => m.relatedActivityId && m.canReuseInMemos)) {
      assert.ok(urls.has(media.imageUrl), media.id);
      const bytes = readFileSync(`public${media.imageUrl}`);
      assert.ok(detectArchiveImageFormat(bytes), media.imageUrl);
    }
    const experiments = new Set(activities.flatMap(a => a.experiments || []).map(e => e.id));
    for (const experiment of archive.experiments) assert.ok(experiments.has(experiment.id), experiment.id);
    const tables = lessons.flatMap(l => [
      ...(l.wadiyaTables || []), ...(l.irsaeTables || []), ...(l.taqwimTables || []),
      ...(l.supplementaryTables || []), ...l.anshita.flatMap(a => a.tables || []),
    ]);
    const tableContents = new Set(tables.map(t => JSON.stringify([t.headers, t.rows])));
    for (const table of archive.tables) {
      assert.ok(tableContents.has(JSON.stringify([table.table.headers, table.table.rows])), table.id);
    }
    assert.deepEqual(hydrateCurriculumResources(lessons), lessons, 'hydration is idempotent');
    if (archive.level !== '1am') {
      const lesson = lessons.find(l => l.anshita.some(a => a.experiments?.length))!;
      assert.ok(getLessonArchiveResources(archive.level, lesson).experiments.length > 0);
      assert.equal(typeof ARCHIVES[archive.level].recallActivityBundle, 'function');
    }
  });
}

test('image downloads use the actual format and reject HTML responses', () => {
  assert.equal(detectArchiveImageFormat(new Uint8Array([255, 216, 255, 224]))?.extension, 'jpg');
  assert.equal(detectArchiveImageFormat(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))?.extension, 'png');
  assert.equal(detectArchiveImageFormat(new TextEncoder().encode('<html>Not found</html>')), null);
  assert.equal(getArchiveImageFileName('صورة', 'image.jpg', 2), 'ص2_صورة.jpg');
});
