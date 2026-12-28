import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { getArchiveImageFileName } from '../src/utils/archiveImageDownload';

test('getArchiveImageFileName builds clean Arabic page-prefixed names and preserves extensions', () => {
  assert.equal(
    getArchiveImageFileName('تجربة تسخين قطعة خبز (الكشف عن الأصل العضوي)', '/assets/1am_archive/p03_fig01.jpg', 3),
    'ص3_تجربة_تسخين_قطعة_خبز_(الكشف_عن_الأصل_العضوي).jpg'
  );

  assert.equal(
    getArchiveImageFileName('ورقة عمل: تحليل / الحليب?*', '/assets/1am_archive/p09_worksheet_page.png?v=1', 9),
    'ص9_ورقة_عمل_تحليل_الحليب.png'
  );

  assert.equal(
    getArchiveImageFileName('رسم تخطيطي', '/assets/2am_archive/x.jpeg'),
    'رسم_تخطيطي.jpg'
  );

  assert.equal(
    getArchiveImageFileName('', '/assets/3am_archive/y.webp', 12),
    'ص12_image.webp'
  );
});

test('All four archive viewers include download buttons across all original media image views', () => {
  const viewers: Array<{ file: string; expected: number }> = [
    { file: 'src/components/SourceMemo1AMViewer.tsx', expected: 8 },
    { file: 'src/components/SourceMemo2AMViewer.tsx', expected: 8 },
    { file: 'src/components/SourceMemo3AMViewer.tsx', expected: 8 },
    { file: 'src/components/SourceMemo4AMViewer.tsx', expected: 6 },
  ];

  for (const { file, expected } of viewers) {
    const src = fs.readFileSync(file, 'utf8');
    const matches = src.match(/download=\{getArchiveImageFileName\(/g) || [];
    assert.equal(
      matches.length,
      expected,
      `Expected ${expected} image download buttons in ${file}, found ${matches.length}`
    );
    assert.match(src, /تحميل الصورة/, `Missing prominent download label in ${file}`);
  }
});
