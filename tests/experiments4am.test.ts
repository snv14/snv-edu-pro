import test from 'node:test';
import assert from 'node:assert/strict';
import { ARCHIVE_4AM_DB, ARCHIVE_4AM_EXPERIMENTS } from '../src/data/archive4am';
import { recallArchiveForLevel, getLessonArchiveResources } from '../src/data/levelArchives';
import { getArchiveLessonKey } from '../src/data/memos/archiveBuilder';
import { LESSONS_4AM } from '../src/data/memos/lessons4am';

const lessonOf = (memoNumber: string) => {
  const lesson = LESSONS_4AM.find((l) => l.memoNumber === memoNumber);
  assert.ok(lesson, `memo ${memoNumber} exists`);
  return lesson!;
};

test('every derived 4AM experiment links to a real lesson and activity of the same memo', () => {
  assert.equal(ARCHIVE_4AM_EXPERIMENTS.length, 11);
  const ids = new Set<string>();
  for (const exp of ARCHIVE_4AM_EXPERIMENTS) {
    assert.ok(!ids.has(exp.id), `unique id ${exp.id}`);
    ids.add(exp.id);
    const lesson = lessonOf(exp.memoNumber);
    assert.equal(exp.relatedLessonId, getArchiveLessonKey(lesson));
    const activity = lesson.anshita.find((a) => a.sourceActivityId === exp.relatedActivityId);
    assert.ok(activity, `activity ${exp.relatedActivityId} exists in memo ${exp.memoNumber}`);
    assert.equal(exp.title, activity!.title);
    assert.equal(exp.level, '4am');
  }
});

test('derived experiments carry honest provenance: no pages, no photos, memo-derived source', () => {
  for (const exp of ARCHIVE_4AM_EXPERIMENTS) {
    assert.equal(exp.trace.sourcePage, 0);
    assert.deepEqual(exp.originalPhotoIds, []);
    assert.deepEqual(exp.diagramIds, []);
    assert.ok(exp.trace.sourceFile.includes('مشتق من المذكرات'));
    assert.equal(exp.trace.memoNumber, exp.memoNumber);
  }
});

test('tools and materials are verbatim substrings of the owning memo (no invented content)', () => {
  for (const exp of ARCHIVE_4AM_EXPERIMENTS) {
    const lesson = lessonOf(exp.memoNumber);
    const haystack = JSON.stringify(lesson);
    for (const item of [...exp.tools, ...exp.materials]) {
      assert.ok(haystack.includes(item), `item «${item}» appears verbatim in memo ${exp.memoNumber}`);
    }
  }
});

const compact = (value: string) => value.replace(/\s+/g, ' ').trim();

test('observation/conclusion are verbatim parts of the memo answer or its attached irsae حصيلة', () => {
  const IRSAE_NOTE = ' (كما وردت في حصيلة «الإرساء» للمذكرة)';
  for (const exp of ARCHIVE_4AM_EXPERIMENTS) {
    const lesson = lessonOf(exp.memoNumber);
    const activity = lesson.anshita.find((a) => a.sourceActivityId === exp.relatedActivityId)!;
    assert.ok(compact(activity.ajwiba).includes(compact(exp.observation)),
      `observation verbatim in answer (${exp.id})`);
    if (exp.conclusion.endsWith(IRSAE_NOTE)) {
      assert.ok(compact(lesson.irsae || '').includes(compact(exp.conclusion.slice(0, -IRSAE_NOTE.length))),
        `conclusion quoted from irsae (${exp.id})`);
    } else {
      assert.ok(compact(activity.ajwiba).includes(compact(exp.conclusion)),
        `conclusion verbatim in answer (${exp.id})`);
    }
  }
});

test('derived experiments surface through the unified archive: DB, sidebar resources, recall', () => {
  assert.equal(ARCHIVE_4AM_DB.experiments.length, 11);
  // المذكرة 01 فيها تجربتان مرتبطتان بنشاطيها
  const lesson01 = LESSONS_4AM.find((l) => l.memoNumber === '01')!;
  const resources = getLessonArchiveResources('4am', lesson01);
  assert.equal(resources.experiments.length, 2);
  assert.deepEqual(new Set(resources.experiments.map((e) => e.relatedActivityId)),
    new Set(['4am:01:activity-1', '4am:01:activity-2']));
  // الاستدعاء بالكود العربي للدفتر يربط النشاط بتجارب مذكرته (نفس دلالة الاستدعاء في السنة الأولى)
  const bundle = recallArchiveForLevel('4م', '4am:01:activity-2');
  assert.ok(bundle);
  assert.deepEqual(
    bundle!.experiments.map((e) => e.id).sort(),
    ['exp_4am_01_a1', 'exp_4am_01_a2'],
  );
  // كل تجربة ترتبط بنشاط في بنك أنشطة القاعدة ولا تتسرب إلى سنوات أخرى
  for (const exp of ARCHIVE_4AM_DB.experiments) {
    assert.ok(ARCHIVE_4AM_DB.activities.some((a) => a.id === exp.relatedActivityId));
  }
});
