import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARCHIVE_LEVEL_LABELS,
  ARCHIVE_LEVELS,
  ARCHIVES,
  getLessonArchiveResources,
  recallArchiveForLevel,
} from '../src/data/levelArchives';
import { LESSONS_2AM } from '../src/data/memos/lessons2am';
import { LESSONS_3AM } from '../src/data/memos/lessons3am';
import { LESSONS_4AM } from '../src/data/memos/lessons4am';
import { LESSONS_1AM } from '../src/data/memos/lessons1am';

test('level registry exposes all four levels with honest labels', () => {
  assert.deepEqual([...ARCHIVE_LEVELS], ['1am', '2am', '3am', '4am']);
  for (const level of ARCHIVE_LEVELS) {
    assert.ok(ARCHIVES[level]);
    assert.ok(ARCHIVE_LEVEL_LABELS[level].includes('متوسط'));
    assert.equal(typeof ARCHIVES[level].recallActivityBundle, 'function');
  }
});

test('recall works from the Arabic logbook level codes for every year', () => {
  const samples: Array<[string, string]> = [
    ['1م', 'act_1am_1_1_1_1'],
    ['2م', 'act_1_1_1_1'],
    ['3م', LESSONS_3AM[0].anshita[0]?.sourceActivityId || ''],
    ['4م', LESSONS_4AM[0].anshita[0]?.sourceActivityId || ''],
  ];
  for (const [code, id] of samples) {
    if (!id) continue;
    const bundle = recallArchiveForLevel(code, id);
    assert.ok(bundle, `bundle for ${code} ${id}`);
    assert.ok(bundle!.activity.id.length > 0);
    assert.equal(String(bundle!.lesson.level), code === '1م' ? '1am' : code === '2م' ? '2am' : code === '3م' ? '3am' : '4am');
  }
});

test('recall from latin level codes also works', () => {
  const bundle = recallArchiveForLevel('2am', 'act_1_1_1_1');
  assert.ok(bundle);
  assert.equal(bundle!.lesson.level, '2am');
});

test('unknown level or id yields null honestly instead of throwing', () => {
  assert.equal(recallArchiveForLevel('5م', 'act_1_1_1_1'), null);
  assert.equal(recallArchiveForLevel('2am', 'لا-يوجد-هذا-النشاط'), null);
});

test('lesson resources resolve for every year; derived years are honestly empty', () => {
  const r1 = getLessonArchiveResources('1am', LESSONS_1AM[0]);
  assert.ok(r1.experiments.length + r1.media.length + r1.tables.length + r1.worksheets.length > 0,
    'the literal 1AM archive carries extracted resources');
  for (const [level, lesson] of [
    ['2am', LESSONS_2AM[0]],
    ['3am', LESSONS_3AM[0]],
    ['4am', LESSONS_4AM[0]],
  ] as const) {
    const r = getLessonArchiveResources(level, lesson);
    // الاشتقاق قد يحمل جداول داخل المذكرات نفسها فقط؛ لا تُختلق صور أو تجارب.
    assert.ok(Array.isArray(r.tables));
    assert.equal(r.media.length, 0);
    assert.equal(r.worksheets.length, 0);
    if (level === '4am') {
      // الرابعة: الأولى وحدها من المذكرات المشتقة تحمل تجارب مشتقة من نصوصها (المذكرة 01 فيها تجربتان)
      assert.equal(r.experiments.length, 2);
    } else {
      assert.equal(r.experiments.length, 0);
    }
  }
});
