import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  ARCHIVE_4AM_ACTIVITIES,
  ARCHIVE_4AM_DB,
  ARCHIVE_4AM_EVALUATIONS,
  ARCHIVE_4AM_EXPERIMENTS,
  ARCHIVE_4AM_EXTRA_TABLES,
  ARCHIVE_4AM_LESSONS,
  ARCHIVE_4AM_MEDIA,
  ARCHIVE_4AM_PAGES,
  ARCHIVE_4AM_SOURCE_PDF_URL,
  ARCHIVE_4AM_TABLES,
  ARCHIVE_4AM_WORKSHEETS,
  recall4AMActivityBundle,
  search4AMArchive,
} from '../src/data/archive4am';
import { SourceMemo4AMViewer } from '../src/components/SourceMemo4AMViewer';

const publicRoot = path.resolve('public');

test('4AM archive contains all 26 memos and all 117 contiguous pages', () => {
  assert.equal(ARCHIVE_4AM_LESSONS.length, 26);
  assert.equal(ARCHIVE_4AM_EVALUATIONS.length, 26);
  assert.equal(ARCHIVE_4AM_PAGES.length, 117);
  assert.equal(ARCHIVE_4AM_DB.totalPages, 117);

  const pageNumbers = ARCHIVE_4AM_PAGES.map((p) => p.pageNumber);
  for (let i = 1; i <= 117; i++) {
    assert.equal(pageNumbers[i - 1], i, `Missing or out-of-order page ${i}`);
  }

  assert.ok(ARCHIVE_4AM_ACTIVITIES.length >= 26);
  assert.ok(ARCHIVE_4AM_EXPERIMENTS.length >= 10);
  assert.ok(ARCHIVE_4AM_TABLES.length >= 25);
  assert.ok(ARCHIVE_4AM_WORKSHEETS.length >= 25);
  assert.ok(ARCHIVE_4AM_MEDIA.length >= 50);
});

test('4AM archive PDF and every referenced media image exist on disk', () => {
  const pdfDiskPath = path.join(publicRoot, ARCHIVE_4AM_SOURCE_PDF_URL.replace(/^\//, ''));
  assert.ok(fs.existsSync(pdfDiskPath), `Missing PDF at ${pdfDiskPath}`);

  for (const item of ARCHIVE_4AM_MEDIA) {
    assert.ok(item.imageUrl.startsWith('/assets/4am_archive/'), `Unexpected media path: ${item.imageUrl}`);
    const imgPath = path.join(publicRoot, item.imageUrl.replace(/^\//, ''));
    assert.ok(fs.existsSync(imgPath), `Missing extracted asset for ${item.id}: ${imgPath}`);
  }
});

test('4AM archive relational lesson IDs are valid across all collections', () => {
  const lessonIds = new Set(ARCHIVE_4AM_LESSONS.map((l) => l.sourceLearningUnitId));
  assert.equal(lessonIds.size, 26);

  for (const item of ARCHIVE_4AM_MEDIA) {
    if (item.relatedLessonId) {
      assert.ok(lessonIds.has(item.relatedLessonId), `Invalid relatedLessonId ${item.relatedLessonId} on media ${item.id}`);
    }
  }
  for (const exp of ARCHIVE_4AM_EXPERIMENTS) {
    assert.ok(lessonIds.has(exp.relatedLessonId), `Invalid relatedLessonId ${exp.relatedLessonId} on exp ${exp.id}`);
  }
  for (const tbl of ARCHIVE_4AM_EXTRA_TABLES) {
    if (tbl.relatedLessonId) {
      assert.ok(lessonIds.has(tbl.relatedLessonId), `Invalid relatedLessonId ${tbl.relatedLessonId} on table ${tbl.id}`);
    }
  }
  for (const ws of ARCHIVE_4AM_WORKSHEETS) {
    if (ws.relatedLessonId) {
      assert.ok(lessonIds.has(ws.relatedLessonId), `Invalid relatedLessonId ${ws.relatedLessonId} on worksheet ${ws.id}`);
    }
  }
});

test('search4AMArchive supports Arabic normalization and page queries', () => {
  const villus = search4AMArchive('الزغابه المعويه');
  assert.ok(villus.lessons.length > 0 || villus.media.length > 0 || villus.tables.length > 0);

  const phago = search4AMArchive('البلعمة');
  assert.ok(phago.lessons.length > 0 || phago.media.length > 0 || phago.experiments.length > 0);

  const chrom = search4AMArchive('الصبغيات');
  assert.ok(chrom.lessons.length > 0 || chrom.media.length > 0 || chrom.tables.length > 0);

  const page40 = search4AMArchive('ص 40');
  assert.ok(page40.media.some((m) => m.sourcePage === 40) || page40.lessons.some((l) => l.sourcePage === 39));
});

test('recall4AMActivityBundle resolves by activity ID, lesson ID, and memo number', () => {
  const firstAct = ARCHIVE_4AM_ACTIVITIES[0];
  const byAct = recall4AMActivityBundle(firstAct.id);
  assert.ok(byAct);
  assert.equal(byAct.activity.id, firstAct.id);

  const byLesson = recall4AMActivityBundle('lu_4am_memo_01');
  assert.ok(byLesson);
  assert.equal(byLesson.lesson.memoNumber, '01');

  const byMemo = recall4AMActivityBundle('18');
  assert.ok(byMemo);
  assert.equal(byMemo.lesson.memoNumber, '18');
  assert.ok(byMemo.media.length > 0);
});

test('SourceMemo4AMViewer renders all 8 tabs, search, filter, and PDF link in RTL', () => {
  const html = renderToStaticMarkup(
    React.createElement(SourceMemo4AMViewer, {
      lessons: ARCHIVE_4AM_LESSONS,
    })
  );

  assert.match(html, /dir="rtl"/);
  assert.match(html, /117 صفحة/);
  assert.match(html, /المذكرات الكاملة/);
  assert.match(html, /بنك الأنشطة/);
  assert.match(html, /التجارب العلمية/);
  assert.match(html, /مكتبة الوسائط الأصلية/);
  assert.match(html, /الجداول الرقمية/);
  assert.match(html, /التقويمات والحلول/);
  assert.match(html, /أوراق العمل والمختبر/);
  assert.match(html, /فهرس 117 صفحة \+ PDF/);
  assert.match(html, /تصفية حسب المقطع التعلمي/);
  assert.match(html, new RegExp(ARCHIVE_4AM_SOURCE_PDF_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('App.tsx wires SourceMemo4AMViewer for 4am while preserving 1am, 2am, and 3am viewers', () => {
  const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
  assert.match(appSrc, /SourceMemo4AMViewer/);
  assert.match(appSrc, /selectedLevel === '4am'/);
  assert.match(appSrc, /SourceMemo1AMViewer/);
  assert.match(appSrc, /SourceContentViewer/);
});
