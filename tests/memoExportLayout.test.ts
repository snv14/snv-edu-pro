import test from 'node:test';
import assert from 'node:assert/strict';
import { canSplitMemoRows } from '../src/utils/memoPageLayout';
import { normalizeDiagramSvg } from '../src/utils/docxExport';

test('page breaks preserve vertically merged cells', () => {
  const rows = [[1, 2, 1], [1, 1], [1, 1]];
  assert.equal(canSplitMemoRows(rows, 1), false);
  assert.equal(canSplitMemoRows(rows, 2), true);
  assert.equal(canSplitMemoRows(rows, 3), false);
});
test('standalone SVGs get a namespace and intrinsic dimensions', () => {
  const svg = normalizeDiagramSvg('<svg viewBox="0 0 540 280"><text>الوسط الحي</text></svg>');
  assert.match(svg, /xmlns="http:\/\/www.w3.org\/2000\/svg"/);
  assert.match(svg, /width="540" height="280"/);
  assert.equal((normalizeDiagramSvg(svg).match(/xmlns="/g) || []).length, 1);
});
