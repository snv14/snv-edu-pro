import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  ARCHIVE_3AM_ACTIVITIES,
  ARCHIVE_3AM_DB,
  ARCHIVE_3AM_EVALUATIONS,
  ARCHIVE_3AM_EXPERIMENTS,
  ARCHIVE_3AM_EXTRA_TABLES,
  ARCHIVE_3AM_LESSONS,
  ARCHIVE_3AM_MEDIA,
  ARCHIVE_3AM_PAGES,
  ARCHIVE_3AM_SOURCE_PDF_URL,
  ARCHIVE_3AM_TABLES,
  ARCHIVE_3AM_WORKSHEETS,
  recall3AMActivityBundle,
  search3AMArchive,
} from '../src/data/archive3am';
import { SourceMemo3AMViewer } from '../src/components/SourceMemo3AMViewer';

const publicRoot = path.resolve('public');

test('3AM archive contains all 32 memos and all 101 contiguous pages', () => {
  assert.equal(ARCHIVE_3AM_LESSONS.length, 32);
  assert.equal(ARCHIVE_3AM_EVALUATIONS.length, 32);
  assert.equal(ARCHIVE_3AM_PAGES.length, 101);
  assert.equal(ARCHIVE_3AM_DB.totalPages, 101);

  const pageNumbers = ARCHIVE_3AM_PAGES.map((p) => p.pageNumber);
  for (let i = 1; i <= 101; i++) {
    assert.equal(pageNumbers[i - 1], i, `Missing or out-of-order page ${i}`);
  }

  // Verify PDF Memo 30 («التربة ثروة هشة») and correct numbering of Memos 31–32
  assert.match(ARCHIVE_3AM_LESSONS[29].ta3alom, /التربة ثروة هشة/);
  assert.equal(ARCHIVE_3AM_LESSONS[29].sourcePage, 93);
  assert.match(ARCHIVE_3AM_LESSONS[30].mawrid, /تشكل التربة/);
  assert.equal(ARCHIVE_3AM_LESSONS[30].sourcePage, 95);
  assert.match(ARCHIVE_3AM_LESSONS[31].mawrid, /حماية التربة/);
  assert.equal(ARCHIVE_3AM_LESSONS[31].sourcePage, 98);

  assert.ok(ARCHIVE_3AM_ACTIVITIES.length >= 32);
  assert.ok(ARCHIVE_3AM_EXPERIMENTS.length >= 8);
  assert.ok(ARCHIVE_3AM_TABLES.length >= 12);
  assert.ok(ARCHIVE_3AM_WORKSHEETS.length >= 20);
  assert.ok(ARCHIVE_3AM_MEDIA.length >= 55);
});

test('3AM archive PDF and every referenced media image exist on disk', () => {
  const pdfDiskPath = path.join(publicRoot, ARCHIVE_3AM_SOURCE_PDF_URL.replace(/^\//, ''));
  assert.ok(fs.existsSync(pdfDiskPath), `Missing PDF at ${pdfDiskPath}`);

  for (const item of ARCHIVE_3AM_MEDIA) {
    assert.ok(item.imageUrl.startsWith('/assets/3am_archive/'), `Unexpected media path: ${item.imageUrl}`);
    const imgPath = path.join(publicRoot, item.imageUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(imgPath), `Missing extracted asset for ${item.id}: ${imgPath}`);
  }
});

test('3AM archive relational lesson IDs are valid across all collections', () => {
  const lessonIds = new Set(ARCHIVE_3AM_LESSONS.map((l) => l.sourceLearningUnitId));
  assert.equal(lessonIds.size, 32);

  for (const item of ARCHIVE_3AM_MEDIA) {
    if (item.relatedLessonId) {
      assert.ok(lessonIds.has(item.relatedLessonId), `Invalid relatedLessonId ${item.relatedLessonId} on media ${item.id}`);
    }
  }
  for (const exp of ARCHIVE_3AM_EXPERIMENTS) {
    assert.ok(lessonIds.has(exp.relatedLessonId), `Invalid relatedLessonId ${exp.relatedLessonId} on exp ${exp.id}`);
  }
  for (const tbl of ARCHIVE_3AM_EXTRA_TABLES) {
    if (tbl.relatedLessonId) {
      assert.ok(lessonIds.has(tbl.relatedLessonId), `Invalid relatedLessonId ${tbl.relatedLessonId} on table ${tbl.id}`);
    }
  }
  for (const ws of ARCHIVE_3AM_WORKSHEETS) {
    if (ws.relatedLessonId) {
      assert.ok(lessonIds.has(ws.relatedLessonId), `Invalid relatedLessonId ${ws.relatedLessonId} on worksheet ${ws.id}`);
    }
  }
});

test('search3AMArchive supports Arabic normalization and page queries', () => {
  const quake = search3AMArchive('البوره');
  assert.ok(quake.lessons.length > 0 || quake.media.length > 0);

  const berlese = search3AMArchive('برلز');
  assert.ok(berlese.experiments.length > 0 || berlese.media.length > 0);

  const petroleum = search3AMArchive('البترول');
  assert.ok(petroleum.lessons.length > 0 && petroleum.experiments.length > 0);

  const page33 = search3AMArchive('ص 33');
  assert.ok(page33.media.some((m) => m.sourcePage === 33) || page33.lessons.some((l) => l.sourcePageEnd === 33));
});

test('recall3AMActivityBundle resolves by activity ID, lesson ID, and memo number', () => {
  const firstAct = ARCHIVE_3AM_ACTIVITIES[0];
  const byAct = recall3AMActivityBundle(firstAct.id);
  assert.ok(byAct);
  assert.equal(byAct.activity.id, firstAct.id);

  const byLesson = recall3AMActivityBundle('lu_3am_memo_30');
  assert.ok(byLesson);
  assert.equal(byLesson.lesson.memoNumber, '30');

  const byMemo = recall3AMActivityBundle('28');
  assert.ok(byMemo);
  assert.equal(byMemo.lesson.memoNumber, '28');
  assert.ok(byMemo.experiments.length > 0);
});

test('SourceMemo3AMViewer renders all 8 tabs, search, filter, and PDF link in RTL', () => {
  const html = renderToStaticMarkup(
    React.createElement(SourceMemo3AMViewer, {
      lessons: ARCHIVE_3AM_LESSONS,
    })
  );

  assert.match(html, /dir="rtl"/);
  assert.match(html, /101 صفحة/);
  assert.match(html, /المذكرات الكاملة/);
  assert.match(html, /بنك الأنشطة/);
  assert.match(html, /التجارب العلمية/);
  assert.match(html, /مكتبة الوسائط الأصلية/);
  assert.match(html, /الجداول الرقمية/);
  assert.match(html, /التقويمات والحلول/);
  assert.match(html, /أوراق العمل والمختبر/);
  assert.match(html, /فهرس 101 صفحة \+ PDF/);
  assert.match(html, /تصفية حسب المقطع التعلمي/);
  assert.match(html, new RegExp(ARCHIVE_3AM_SOURCE_PDF_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('App.tsx wires SourceMemo3AMViewer for 3am alongside 1am, 4am, and 2am viewers', () => {
  const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /SourceMemo3AMViewer/);
  assert.match(appSrc, /selectedLevel === '3am'/);
  assert.match(appSrc, /SourceMemo4AMViewer/);
  assert.match(appSrc, /SourceMemo1AMViewer/);
  assert.match(appSrc, /SourceContentViewer/);
});

test('3AM lessons are faithfully hydrated with all linked media, experiments, extra tables, and 4 SVG diagrams', () => {
  const activityIds = new Set(
    ARCHIVE_3AM_LESSONS.flatMap((l) => l.anshita.map((a) => a.sourceActivityId)).filter(Boolean)
  );

  // Every lesson-linked media item must be attached to an existing activity or tagged تقويم
  for (const med of ARCHIVE_3AM_MEDIA) {
    if (!med.relatedLessonId) continue;
    const isLinkedToActivity = Boolean(med.relatedActivityId && activityIds.has(med.relatedActivityId));
    const isTaqwim = med.tags.includes('تقويم');
    assert.ok(
      isLinkedToActivity || isTaqwim,
      `Media ${med.id} linked to ${med.relatedLessonId} is neither attached to a valid activity nor tagged تقويم`
    );
  }

  // All 9 experiments must be hydrated onto valid activities
  const hydratedExpIds = new Set(
    ARCHIVE_3AM_LESSONS.flatMap((l) => l.anshita.flatMap((a) => (a.experiments || []).map((e) => e.id)))
  );
  assert.equal(ARCHIVE_3AM_EXPERIMENTS.length, 9);
  for (const exp of ARCHIVE_3AM_EXPERIMENTS) {
    assert.ok(activityIds.has(exp.relatedActivityId), `Invalid relatedActivityId on ${exp.id}`);
    assert.ok(hydratedExpIds.has(exp.id), `Experiment ${exp.id} was not hydrated onto its activity`);
  }

  // All 13 extra tables must be hydrated and ARCHIVE_3AM_TABLES must have zero duplicate IDs
  const hydratedTableIds = new Set(
    ARCHIVE_3AM_LESSONS.flatMap((l) => [
      ...l.anshita.flatMap((a) => (a.tables || []).map((t) => t.table_id)),
      ...(l.taqwimTables || []).map((t) => t.table_id),
    ]).filter(Boolean)
  );
  assert.equal(ARCHIVE_3AM_EXTRA_TABLES.length, 13);
  for (const rec of ARCHIVE_3AM_EXTRA_TABLES) {
    assert.ok(hydratedTableIds.has(rec.id), `Extra table ${rec.id} was not hydrated onto lesson/activity`);
  }
  const allTableIds = ARCHIVE_3AM_TABLES.map((t) => t.id);
  assert.equal(new Set(allTableIds).size, allTableIds.length, 'Duplicate IDs found in ARCHIVE_3AM_TABLES');

  // Verify swapped p046 & p052 titles were corrected
  const p046_01 = ARCHIVE_3AM_MEDIA.find((m) => m.id === 'med_3am_p046_01');
  const p046_02 = ARCHIVE_3AM_MEDIA.find((m) => m.id === 'med_3am_p046_02');
  const p046_03 = ARCHIVE_3AM_MEDIA.find((m) => m.id === 'med_3am_p046_03');
  assert.match(p046_01?.title || '', /أثناء/);
  assert.match(p046_02?.title || '', /بعد/);
  assert.match(p046_03?.title || '', /قبل/);

  const p052_03 = ARCHIVE_3AM_MEDIA.find((m) => m.id === 'med_3am_p052_03');
  const p052_04 = ARCHIVE_3AM_MEDIA.find((m) => m.id === 'med_3am_p052_04');
  assert.match(p052_03?.title || '', /طية صخرية/);
  assert.match(p052_04?.title || '', /متراكبة أفقياً/);

  // Verify the 4 SmartArt SVG taqwimDiagrams exist
  for (const unitId of ['lu_3am_memo_15', 'lu_3am_memo_21', 'lu_3am_memo_22', 'lu_3am_memo_28']) {
    const lesson = ARCHIVE_3AM_LESSONS.find((l) => l.sourceLearningUnitId === unitId);
    assert.ok(lesson, `Missing lesson ${unitId}`);
    assert.ok(
      (lesson.taqwimDiagrams || []).some((d) => Boolean(d.svg)),
      `Expected inline SVG taqwimDiagram on ${unitId}`
    );
  }

  // Verify SourceMemo3AMViewer renders inline image thumbnails, experiments, and SVG diagrams
  const viewerSrc = fs.readFileSync('src/components/SourceMemo3AMViewer.tsx', 'utf8');
  assert.match(viewerSrc, /act\.experiments/);
  assert.match(viewerSrc, /lesson\.taqwimDiagrams/);
  assert.match(viewerSrc, /تكبير المخطط/);
});
